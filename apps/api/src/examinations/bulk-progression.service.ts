import { randomUUID } from 'node:crypto';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { hasLeftSchool } from '../student-records/student-record-policy.js';
import { RealtimeService } from '../events/realtime.service.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { emitStudentNewsTx } from '../events/student-news-event.js';
import { planCurriculumCourses, type PlannedCourse } from '../academics/course-enrollment.js';
import { readStreamChoices } from './stream-choice.js';
import { billEnrollmentAfterCommit } from '../finance/enrollment-billing.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FINALIZED = new Set(['Promoted', 'Repeating', 'Graduated']);
export const MAX_BULK_PROGRESSION = 100;

export interface BulkProgressionInput {
  action: 'promote' | 'repeat';
  decisionIds: string[];
  targetAcademicYearId?: string;
  /** One section for everyone; without it each student gets a section with free seats (same name first). */
  targetSectionId?: string | null;
  /** Repeating only: the stream of a student whose record has none. A promoted student's stream is the student's choice. */
  targetStreamId?: string | null;
  notes?: string;
}

export interface BulkProgressionRow {
  decisionId: string;
  studentId: string | null;
  studentCode: string | null;
  studentName: string | null;
  success: boolean;
  outcome: 'Promoted' | 'Repeating' | null;
  gradeName?: string | null;
  sectionName?: string | null;
  enrollmentId?: string;
  reason?: string;
}

/**
 * Confirms promotion or repeating for many students at once. Every student is judged by the same rules as a single
 * confirmation; those who do not qualify are reported and never stop the others. Everything saved is written in one
 * transaction with set-based statements, so the time does not grow with a round trip per student.
 */
@Injectable()
export class BulkProgressionService {
  private readonly logger = new Logger(BulkProgressionService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  async run(input: BulkProgressionInput, caller: { userId: string; actorCode: string }) {
    const action = input?.action;
    if (action !== 'promote' && action !== 'repeat') throw Errors.validation("action must be 'promote' or 'repeat'.");
    const ids = [...new Set((Array.isArray(input.decisionIds) ? input.decisionIds : []).map((x) => String(x).trim()))];
    if (ids.length === 0) throw Errors.validation('Select at least one student.');
    if (ids.length > MAX_BULK_PROGRESSION) throw Errors.validation(`At most ${MAX_BULK_PROGRESSION} students can be processed at once.`);
    for (const [label, v] of [['targetAcademicYearId', input.targetAcademicYearId], ['targetSectionId', input.targetSectionId], ['targetStreamId', input.targetStreamId], ...ids.map((x) => ['decisionIds', x])] as Array<[string, string | null | undefined]>) {
      if (v && !UUID_RE.test(v)) throw Errors.validation(`${label} must be a valid UUID.`);
    }
    const notes = input.notes?.trim() || null;

    const [decisions, grades, targetYear] = await Promise.all([
      this.prisma.annualAcademicDecision.findMany({
        where: { id: { in: ids } },
        include: {
          student: { select: { studentCode: true, currentLifecycleStatus: true, person: { select: { firstName: true, middleName: true, lastName: true } } } },
          studentEnrollment: { select: { streamId: true } },
          academicYear: { select: { startDate: true } },
          grade: { select: { id: true, name: true, gradeNumber: true, requiresStream: true } },
          supplementaryExams: { where: { status: { in: ['Authorized', 'Scheduled', 'Completed'] } }, select: { id: true }, take: 1 },
        },
      }),
      this.prisma.grade.findMany({ where: { isActive: true } }),
      input.targetAcademicYearId ? this.prisma.academicYear.findUnique({ where: { id: input.targetAcademicYearId } }) : null,
    ]);
    if (input.targetAcademicYearId && !targetYear) throw Errors.notFound('Target academic year not found.');
    if (targetYear && ['Closed', 'Archived'].includes(targetYear.status)) {
      throw Errors.conflict(`Academic year '${targetYear.name}' is closed and cannot accept registrations.`, 'YEAR_NOT_OPEN');
    }

    const results = new Map<string, BulkProgressionRow>();
    const byId = new Map(decisions.map((d) => [d.id, d]));
    type Decision = (typeof decisions)[number];
    const describe = (id: string): Pick<BulkProgressionRow, 'decisionId' | 'studentId' | 'studentCode' | 'studentName'> => {
      const d = byId.get(id);
      const p = d?.student.person;
      return {
        decisionId: id,
        studentId: d?.studentId ?? null,
        studentCode: d?.student.studentCode ?? null,
        studentName: p ? [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ') : null,
      };
    };
    const fail = (id: string, reason: string) => results.set(id, { ...describe(id), success: false, outcome: null, reason });

    const movers: Array<{ d: Decision; grade: { id: string; name: string; requiresStream: boolean } }> = [];
    for (const id of ids) {
      const d = byId.get(id);
      if (!d) fail(id, 'The annual decision was not found.');
      else if (hasLeftSchool(d.student.currentLifecycleStatus)) fail(id, 'The student has left the school.');
      else if (d.progressionEnrollmentId || FINALIZED.has(d.status)) fail(id, 'Already confirmed for this year.');
      else if (action === 'promote' && (d.decisionOutcome !== 'Pass' || d.status !== 'Passed')) {
        fail(id, d.decisionOutcome === 'Pending' ? 'Results are not complete yet.' : 'The student did not meet the passing requirements.');
      } else if (action === 'repeat' && d.decisionOutcome !== 'Fail') {
        fail(id, d.decisionOutcome === 'Pending' ? 'Results are not complete yet.' : 'The student passed and does not repeat the grade.');
      } else if (action === 'repeat' && d.supplementaryExams.length > 0) fail(id, 'A supplementary examination is still open.');
      else if (action === 'promote' && d.grade.gradeNumber >= 12) fail(id, 'Grade 12 students graduate. Send them for graduation approval.');
      else if (!targetYear) fail(id, 'Choose the next academic year.');
      else if (new Date(targetYear.startDate).getTime() <= new Date(d.academicYear.startDate).getTime()) {
        fail(id, 'The chosen academic year is not later than the year of these results.');
      } else {
        const grade = action === 'repeat' ? d.grade : grades.find((g) => g.gradeNumber === d.grade.gradeNumber + 1);
        if (!grade) fail(id, `Grade ${d.grade.gradeNumber + 1} is not available.`);
        else movers.push({ d, grade });
      }
    }

    // Sections, current names and duplicates for those who move.
    const gradeIds = [...new Set(movers.map((m) => m.grade.id))];
    const [sections, existing, sourceSections] = movers.length
      ? await Promise.all([
          this.prisma.section.findMany({
            where: {
              academicYearId: targetYear!.id,
              gradeId: { in: gradeIds },
              isActive: true,
              ...(input.targetSectionId ? { id: input.targetSectionId } : {}),
            },
            select: { id: true, name: true, gradeId: true, streamId: true, capacity: true },
            orderBy: { name: 'asc' },
          }),
          this.prisma.studentEnrollment.findMany({
            where: { academicYearId: targetYear!.id, studentId: { in: movers.map((m) => m.d.studentId) } },
            select: { studentId: true },
          }),
          this.prisma.section.findMany({
            where: { id: { in: movers.map((m) => m.d.sectionId).filter((x): x is string => Boolean(x)) } },
            select: { id: true, name: true },
          }),
        ])
      : [[], [], []];
    if (input.targetSectionId && movers.length && sections.length === 0) {
      throw Errors.validation('The chosen section does not belong to the next grade and academic year.');
    }
    const sourceName = new Map(sourceSections.map((s) => [s.id, s.name.trim().toLowerCase()]));
    const already = new Set(existing.map((e) => e.studentId));

    // Students entering the streams go where they chose themselves; nobody is placed in a stream without a choice.
    const choosing = action === 'promote' ? movers.filter((m) => m.grade.requiresStream && !m.d.studentEnrollment.streamId).map((m) => m.d.studentId) : [];
    const choices = await readStreamChoices(this.prisma, choosing, targetYear ? [targetYear.id] : []);

    // Courses once per (grade, stream, section); a curriculum gap fails only the students it concerns.
    const plans = new Map<string, Promise<PlannedCourse[] | string>>();
    const coursesFor = (grade: { id: string; name: string; requiresStream: boolean }, streamId: string | null, sectionId: string) => {
      const key = `${grade.id}|${streamId}|${sectionId}`;
      if (!plans.has(key)) {
        plans.set(
          key,
          planCurriculumCourses(this.prisma, {
            academicYearId: targetYear!.id,
            academicYearName: targetYear!.name,
            gradeId: grade.id,
            gradeName: grade.name,
            requiresStream: grade.requiresStream,
            streamId,
            sectionId,
          }).catch((err: any) => {
            // Only a rule the Registrar can act on is a per-student reason; a broken read stops the whole request.
            if (['CURRICULUM_NOT_CONFIGURED', 'STREAM_REQUIRED'].includes(err?.subCode)) return String(err.message);
            throw err;
          }),
        );
      }
      return plans.get(key)!;
    };
    const candidates: Array<{ d: Decision; grade: { id: string; name: string; requiresStream: boolean }; options: Array<{ section: (typeof sections)[number]; streamId: string | null; courses: PlannedCourse[] }> }> = [];
    for (const { d, grade } of movers) {
      if (already.has(d.studentId)) {
        fail(d.id, `Already enrolled in ${targetYear!.name}.`);
        continue;
      }
      const stream = grade.requiresStream
        ? d.studentEnrollment.streamId ?? (action === 'promote' ? choices.get(d.studentId)?.streamId : input.targetStreamId) ?? null
        : null;
      const ofGrade = sections.filter((s) => s.gradeId === grade.id);
      if (ofGrade.length === 0) {
        fail(d.id, `No section has been created for ${grade.name} in ${targetYear!.name}.`);
        continue;
      }
      if (grade.requiresStream && !stream) {
        fail(d.id, action === 'promote' ? `The student has not chosen a stream for ${grade.name} yet.` : `${grade.name} needs a stream. Choose Natural or Social Science.`);
        continue;
      }
      const fitting = ofGrade.filter((s) => !grade.requiresStream || !s.streamId || s.streamId === stream);
      if (fitting.length === 0) {
        fail(d.id, `No ${grade.name} section of the student's stream exists in ${targetYear!.name}.`);
        continue;
      }
      const options: (typeof candidates)[number]['options'] = [];
      let gap = '';
      for (const section of fitting) {
        const plan = await coursesFor(grade, stream, section.id);
        if (typeof plan === 'string') gap = plan;
        else options.push({ section, streamId: stream, courses: plan });
      }
      if (options.length === 0) fail(d.id, gap);
      else candidates.push({ d, grade, options });
    }

    const saved: Array<{ d: Decision; enrollmentId: string }> = [];
    if (candidates.length > 0) {
      await this.prisma.$transaction(
        async (tx) => {
          saved.length = 0;
          const wanted = candidates.map((c) => c.d.id);
          // The decisions first, then the sections, always in id order: two registrars never deadlock or save twice.
          const open = new Set(
            (
              await tx.$queryRaw<Array<{ id: string }>>`
                SELECT id::text FROM annual_academic_decision
                WHERE id = ANY(${wanted}::uuid[]) AND progression_enrollment_id IS NULL
                  AND status <> ALL(ARRAY['Promoted','Repeating','Graduated']) AND decision_outcome = ${action === 'promote' ? 'Pass' : 'Fail'}
                ORDER BY id FOR UPDATE`
            ).map((r) => r.id),
          );
          // Read again now that the decisions are locked: a choice changed a moment ago is never overruled.
          const latest = await readStreamChoices(tx, choosing, [targetYear!.id]);
          const free = new Map<string, number>();
          const size = new Map<string, number>();
          if (candidates.length > 0) {
            const sectionIds = [...new Set(candidates.flatMap((c) => c.options.map((o) => o.section.id)))];
            const locked = await tx.$queryRaw<Array<{ id: string; capacity: number }>>`
              SELECT id::text, capacity FROM section WHERE id = ANY(${sectionIds}::uuid[]) ORDER BY id FOR UPDATE`;
            const taken = await tx.studentEnrollment.groupBy({
              by: ['sectionId'],
              where: { sectionId: { in: sectionIds }, status: { in: ['Active', 'Repeating'] } },
              _count: { id: true },
            });
            const used = new Map(taken.map((t) => [t.sectionId, t._count.id]));
            for (const s of locked) {
              size.set(s.id, s.capacity);
              free.set(s.id, s.capacity - (used.get(s.id) ?? 0));
            }
          }

          const enrollments: Prisma.StudentEnrollmentCreateManyInput[] = [];
          const registrations: Prisma.StudentCourseRegistrationCreateManyInput[] = [];
          const audits: Prisma.RegistrationAuditCreateManyInput[] = [];
          const logs: Prisma.AuditLogCreateManyInput[] = [];
          const moved: Array<{ id: string; enrollmentId: string; gradeId: string; sectionId: string }> = [];
          const label = action === 'promote' ? 'Promoted' : 'Repeating';
          const gradeNames = new Map(candidates.map((c) => [c.grade.id, c.grade.name]));
          const now = new Date();

          for (const c of candidates) {
            if (!open.has(c.d.id)) {
              fail(c.d.id, 'Already confirmed by someone else, or the results changed.');
              continue;
            }
            if (choosing.includes(c.d.studentId) && latest.get(c.d.studentId)?.streamId !== choices.get(c.d.studentId)?.streamId) {
              fail(c.d.id, 'The student has just changed the stream. Confirm again.');
              continue;
            }
            // Classmates stay together when their section name exists and has seats; otherwise the emptiest section.
            const roomy = c.options.filter((o) => (free.get(o.section.id) ?? 0) > 0);
            const own = c.d.sectionId ? sourceName.get(c.d.sectionId) : undefined;
            const pick =
              roomy.find((o) => o.section.name.trim().toLowerCase() === own) ??
              roomy.sort((a, b) => free.get(b.section.id)! / (size.get(b.section.id) || 1) - free.get(a.section.id)! / (size.get(a.section.id) || 1))[0];
            if (!pick) {
              fail(c.d.id, `Every fitting ${c.grade.name} section in ${targetYear!.name} is full.`);
              continue;
            }
            free.set(pick.section.id, free.get(pick.section.id)! - 1);
            const enrollmentId = randomUUID();
            enrollments.push({
              id: enrollmentId,
              studentId: c.d.studentId,
              academicYearId: targetYear!.id,
              gradeId: c.grade.id,
              sectionId: pick.section.id,
              streamId: c.grade.requiresStream ? pick.section.streamId ?? pick.streamId : null,
              pathway: 'Returning',
              admissionSemester: 1,
              status: action === 'promote' ? 'Active' : 'Repeating',
            });
            for (const course of pick.courses) {
              registrations.push({
                studentId: c.d.studentId,
                studentEnrollmentId: enrollmentId,
                academicYearId: targetYear!.id,
                gradeId: c.grade.id,
                sectionId: pick.section.id,
                subjectId: course.subjectId,
                semester: course.semester,
                maxMarks: course.maxMarks,
                status: 'Registered',
                registeredByUserId: caller.userId,
              });
            }
            const detail = {
              studentCode: c.d.student.studentCode,
              sourceEnrollmentId: c.d.studentEnrollmentId,
              targetEnrollmentId: enrollmentId,
              academicYear: targetYear!.code,
              fromGrade: c.d.grade.name,
              toGrade: c.grade.name,
              sectionId: pick.section.id,
              coursesCount: pick.courses.length,
              bulk: true,
            };
            audits.push({ studentId: c.d.studentId, registeredById: caller.userId, method: action === 'promote' ? 'Promotion' : 'Repeating', detailsJson: detail });
            logs.push(this.auditRow(caller, action === 'promote' ? 'STUDENT_PROMOTED' : 'STUDENT_REGISTERED_REPEATING', c.d.id, detail));
            moved.push({ id: c.d.id, enrollmentId, gradeId: c.grade.id, sectionId: pick.section.id });
            saved.push({ d: c.d, enrollmentId });
            results.set(c.d.id, { ...describe(c.d.id), success: true, outcome: label, gradeName: c.grade.name, sectionName: pick.section.name, enrollmentId });
          }

          if (moved.length > 0) {
            await tx.studentEnrollment.createMany({ data: enrollments });
            await tx.studentCourseRegistration.createMany({ data: registrations });
            await tx.$executeRaw`
              UPDATE annual_academic_decision d
              SET status = ${label}, progression_status = ${label}, progression_enrollment_id = m.enrollment_id,
                  target_academic_year_id = ${targetYear!.id}::uuid, target_grade_id = m.grade_id, target_section_id = m.section_id,
                  progressed_by_user_id = ${caller.userId}::uuid, progressed_at = ${now}, progression_notes = ${notes}, updated_at = ${now}
              FROM unnest(${moved.map((m) => m.id)}::uuid[], ${moved.map((m) => m.enrollmentId)}::uuid[], ${moved.map((m) => m.gradeId)}::uuid[], ${moved.map((m) => m.sectionId)}::uuid[])
                AS m(id, enrollment_id, grade_id, section_id)
              WHERE d.id = m.id`;
            await tx.studentEnrollment.updateMany({ where: { id: { in: saved.map((s) => s.d.studentEnrollmentId) } }, data: { status: 'Completed' } });
            await tx.student.updateMany({ where: { id: { in: saved.map((s) => s.d.studentId) } }, data: { currentLifecycleStatus: 'Active' } });
            await tx.registrationAudit.createMany({ data: audits });
            await emitStudentNewsTx(
              tx,
              moved.map((m) => ({ news: label, studentEnrollmentId: m.enrollmentId, gradeName: gradeNames.get(m.gradeId)!, yearName: targetYear!.name })),
            );
          }

          if (logs.length > 0) await tx.auditLog.createMany({ data: logs });
        },
        { timeout: 60000, maxWait: 15000 },
      );
    }

    // Fees are billed one after another behind the response (billing is serialized by a school-wide lock anyway);
    // a failure is logged and the regular fee distribution sweep bills that enrollment later.
    void (async () => {
      for (const { enrollmentId } of saved) {
        await billEnrollmentAfterCommit(this.prisma, enrollmentId, (msg) =>
          this.logger.warn(`Fee billing deferred for enrollment ${enrollmentId}: ${msg}`),
        );
      }
      if (saved.length > 0) for (const epoch of ['finance', 'students', 'parents'] as const) bumpSyncEpoch(epoch);
    })();

    const rows = ids.map((id) => results.get(id)!);
    const succeeded = rows.filter((r) => r.success);
    if (succeeded.length > 0) {
      for (const epoch of ['registrar', 'students', 'parents', 'academics', 'results'] as const) bumpSyncEpoch(epoch);
      for (const domain of ['registrar', 'students', 'parents'] as const) {
        this.realtime?.publish({ domain, action: action === 'promote' ? 'STUDENT_PROMOTED' : 'STUDENT_REPEATING' });
      }
    }
    return { action, requested: ids.length, succeeded: succeeded.length, failed: rows.length - succeeded.length, results: rows };
  }

  private auditRow(caller: { userId: string; actorCode: string }, action: string, decisionId: string, after: Prisma.InputJsonObject): Prisma.AuditLogCreateManyInput {
    return {
      actorUserId: caller.userId,
      actorRole: caller.actorCode,
      eventCategory: 'AnnualAcademicDecision',
      action,
      targetEntity: 'AnnualAcademicDecision',
      targetId: decisionId,
      afterRedacted: after,
    };
  }
}
