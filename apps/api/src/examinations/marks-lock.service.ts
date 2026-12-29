import { Injectable, Logger, Optional } from '@nestjs/common';
import { deferredWrite } from '../database/deferred-write.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { GradeScaleService } from './grade-scale.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { MarksWorkflowNotifierService } from './marks-workflow-notifier.service.js';
import { AcademicProgressionService } from './academic-progression.service.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { semesterForTerm } from '../academics/course-enrollment.js';
import { canonicalGradeLabel, canonicalYearLabel } from '../portals/previous-history-slots.js';
import { Errors, OutboxEventType } from '@mafed/shared';
import { Prisma } from '@prisma/client';

const PREVIOUS_SOURCES = ['TransferHistorical', 'Transfer', 'DirectEntry', 'ExcelImport'];

export interface PublishExaminationResultsDto {
  examinationId: string;
  gradeId: string;
  sectionId?: string; // Optional: publish for a specific section or entire grade
}

/**
 * Enterprise Marks Publication & Snapshot Locking Service
 * Source Authority: MOD-08, BR-019, PR-05, IC-06, WF-07, EV-06, TC-036, TC-039, UAT-04
 *
 * Rules:
 * - BR-019: Registrar is the official publisher (final approver) of Head-of-Grade-approved results
 * - TC-039: Missing GradeApproved submissions strictly blocks publication (APPROVALS_INCOMPLETE)
 * - PR-05 / IC-06: Snapshots grades into immutable published_result records protected against updates/deletes
 * - EV-06: Emits results.published event to notify students and verified parents
 */
@Injectable()
export class MarksLockService {
  private readonly logger = new Logger(MarksLockService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly outbox: OutboxService,
    private readonly gradeScale: GradeScaleService,
    @Optional() private readonly mailer?: IamMailerService,
    @Optional() private readonly notifier?: MarksWorkflowNotifierService,
    @Optional() private readonly progression?: AcademicProgressionService,
  ) { }

  /**
   * Officially publish approved examination results (BR-019, IC-06, EV-06)
   */
  async publishExaminationResults(dto: PublishExaminationResultsDto, publisherUserId: string) {
    // Every version of every (section, subject) package for this exam; only the newest version of
    // each package counts — older rows superseded after a return must never block publication.
    const [exam, allSubmissions] = await Promise.all([
      this.prisma.examination.findUnique({ where: { id: dto.examinationId } }),
      this.prisma.markSubmission.findMany({
        where: {
          examinationId: dto.examinationId,
          ...(dto.sectionId ? { sectionId: dto.sectionId } : {}),
        },
        include: { markSubmissionLines: true },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    if (!exam) {
      throw Errors.notFound(`Examination ${dto.examinationId} not found.`);
    }

    if (exam.status === 'Closed') {
      throw Errors.conflict('Cannot publish results for a closed examination.');
    }

    if (exam.gradeId && exam.gradeId !== dto.gradeId) {
      throw Errors.validation('The grade does not match the examination grade.');
    }


    const latestByPackage = new Map<string, (typeof allSubmissions)[number]>();
    for (const sub of allSubmissions) {
      const key = `${sub.sectionId}:${sub.subjectId}`;
      if (!latestByPackage.has(key)) latestByPackage.set(key, sub);
    }
    const submissions = [...latestByPackage.values()];

    if (submissions.length === 0) {
      throw Errors.validation('No mark submissions found for publication.');
    }

    // Required packages = every (section, subject) that has students registered in the course for
    // the semester this examination assesses (the real course registrations, not a generic list).
    const term = exam.termId
      ? await this.prisma.term.findUnique({ where: { id: exam.termId }, select: { name: true, sequenceNo: true } })
      : null;
    const semester = semesterForTerm(term);
    const registrations = await this.prisma.studentCourseRegistration.findMany({
      where: {
        academicYearId: exam.academicYearId,
        gradeId: dto.gradeId,
        status: 'Registered',
        ...(semester ? { semester } : {}),
        ...(dto.sectionId ? { sectionId: dto.sectionId } : {}),
        enrollment: {
          status: { in: ['Active', 'Repeating'] },
          ...(semester === 'Semester 1' ? { OR: [{ admissionSemester: null }, { admissionSemester: { lt: 2 } }] } : {}),
        },
      },
      select: { sectionId: true, subjectId: true },
      distinct: ['sectionId', 'subjectId'],
    });
    const missingPackages = registrations.filter(
      (r) => r.sectionId && !latestByPackage.has(`${r.sectionId}:${r.subjectId}`),
    );
    if (missingPackages.length > 0) {
      throw Errors.validation(
        `APPROVALS_INCOMPLETE: ${missingPackages.length} registered course package(s) have no submitted marks.`,
      );
    }

    // TC-039: every current package must have passed Head of Grade review (or already be published)
    const incompleteSubmissions = submissions.filter((s) => !['GradeApproved', 'Published'].includes(s.status));
    if (incompleteSubmissions.length > 0) {
      throw Errors.conflict(
        `APPROVALS_INCOMPLETE: ${incompleteSubmissions.length} mark submission(s) have not passed GradeApproved review.`,
      );
    }
    if (!submissions.some((s) => s.status === 'GradeApproved')) {
      throw Errors.conflict('NOTHING_TO_PUBLISH: all approved results for this scope are already published.');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Determine next version number for this examination & grade/section
      const previousPublication = await tx.resultPublication.findFirst({
        where: {
          examinationId: dto.examinationId,
          gradeId: dto.gradeId,
          sectionId: dto.sectionId || null,
        },
        orderBy: { versionNo: 'desc' },
      });

      const nextVersionNo = previousPublication ? previousPublication.versionNo + 1 : 1;

      // Mark prior current publications in scope as superseded (PR-05):
      // when publishing grade-wide (sectionId null), supersede any prior section-specific OR grade-wide publications for this exam+grade;
      // when publishing a single section, supersede prior publications matching that section OR any whole-grade snapshot if re-issuing.
      const raw = typeof tx.$executeRaw === 'function';
      if (raw) {
        await deferredWrite(tx, Prisma.sql`
          UPDATE result_publication SET is_current = false
          WHERE examination_id = ${dto.examinationId}::uuid AND grade_id = ${dto.gradeId}::uuid AND is_current
            ${dto.sectionId ? Prisma.sql`AND section_id = ${dto.sectionId}::uuid` : Prisma.empty}`);
      } else await tx.resultPublication.updateMany({
        where: {
          examinationId: dto.examinationId,
          gradeId: dto.gradeId,
          isCurrent: true,
          ...(dto.sectionId ? { sectionId: dto.sectionId } : {}),
        },
        data: { isCurrent: false },
      });

      // 2. Create new ResultPublication header
      const publication = await tx.resultPublication.create({
        data: {
          examinationId: dto.examinationId,
          gradeId: dto.gradeId,
          sectionId: dto.sectionId || null,
          versionNo: nextVersionNo,
          isCurrent: true,
          publishedByUserId: publisherUserId,
        },
      });

      // 3. Snapshot lines into immutable published_result table (IC-06)
      const rowsToCreate: Array<{
        resultPublicationId: string;
        studentEnrollmentId: string;
        subjectId: string;
        finalScore: Prisma.Decimal;
        letterGrade: null;
        componentSnapshotJson: any;
      }> = [];
      for (const submission of submissions) {
        for (const line of submission.markSubmissionLines) {
          const finalScore = Number(line.totalWeightedScore);
          this.gradeScale.evaluateScore(finalScore);
          rowsToCreate.push({
            resultPublicationId: publication.id,
            studentEnrollmentId: line.studentEnrollmentId,
            subjectId: submission.subjectId,
            finalScore: new Prisma.Decimal(finalScore),
            letterGrade: null,
            componentSnapshotJson: line.componentBreakdown as any,
          });
        }
      }

      if (rowsToCreate.length > 0) {
        if (raw) {
          await deferredWrite(tx, Prisma.sql`
            INSERT INTO published_result (id, result_publication_id, student_enrollment_id, subject_id, final_score, component_snapshot_json)
            SELECT gen_random_uuid(), ${publication.id}::uuid, u.enrollment_id::uuid, u.subject_id::uuid, u.score::numeric(6,2), u.snapshot::jsonb
            FROM UNNEST(
              ${rowsToCreate.map((r) => r.studentEnrollmentId)}::text[],
              ${rowsToCreate.map((r) => r.subjectId)}::text[],
              ${rowsToCreate.map((r) => r.finalScore.toString())}::text[],
              ${rowsToCreate.map((r) => JSON.stringify(r.componentSnapshotJson ?? null))}::text[]
            ) AS u(enrollment_id, subject_id, score, snapshot)`);
        } else if (typeof (tx.publishedResult as any).createMany === 'function') {
          await (tx.publishedResult as any).createMany({ data: rowsToCreate });
        } else {
          await Promise.all(rowsToCreate.map((data) => tx.publishedResult.create({ data })));
        }
      }

      const submissionIds = submissions.map((s) => s.id);
      if (submissionIds.length > 0) {
        if (raw) {
          await deferredWrite(tx, Prisma.sql`UPDATE mark_submission SET status = 'Published' WHERE id = ANY(${submissionIds}::uuid[])`);
        } else if (typeof (tx.markSubmission as any).updateMany === 'function') {
          await (tx.markSubmission as any).updateMany({
            where: { id: { in: submissionIds } },
            data: { status: 'Published' },
          });
        } else {
          await Promise.all(
            submissionIds.map((id) =>
              tx.markSubmission.update({
                where: { id },
                data: { status: 'Published' },
              }),
            ),
          );
        }
      }
      const publishedResults = rowsToCreate;

      // 4. Emit EV-06: results.published event
      await this.outbox.emit(
        {
          eventType: OutboxEventType.EV_06_RESULTS_PUBLISHED,
          aggregateType: 'result_publication',
          aggregateId: publication.id,
          payload: {
            resultPublicationId: publication.id,
            examinationId: dto.examinationId,
            gradeId: dto.gradeId,
            sectionId: dto.sectionId || null,
            examinationName: exam.name,
            versionNo: nextVersionNo,
            publishedResultCount: publishedResults.length,
            publishedByUserId: publisherUserId,
          },
        },
        tx,
      );

      // 5. Audit log (SC-21)
      await this.audit.log(
        {
          actorUserId: publisherUserId,
          action: 'EXAMINATION_RESULTS_PUBLISHED',
          entityType: 'ResultPublication',
          entityId: publication.id,
          details: {
            examinationId: dto.examinationId,
            gradeId: dto.gradeId,
            versionNo: nextVersionNo,
            totalPublishedRows: publishedResults.length,
          },
        },
        tx,
      );

      this.logger.log(
        `Results officially published: publication ${publication.id} v${nextVersionNo} (${publishedResults.length} marks)`,
      );

      return {
        publication,
        publishedCount: publishedResults.length,
        enrollmentIds: Array.from(new Set(publishedResults.map((r) => r.studentEnrollmentId))),
        submissionIds,
      };
    });

    // Best effort (the notifier logs its own failures): publication does not wait for the notices.
    void this.notifier?.notifyPublished(result.enrollmentIds, exam.name);
    void this.notifier?.notifyTeachersPublished(result.submissionIds, exam.name);
    // The results are published at this point. The pass/fail decisions follow by themselves, and open pages refresh
    // once more when they are ready.
    void this.progression
      ?.evaluateAcademicYearGrade(exam.academicYearId, dto.gradeId, publisherUserId)
      .then(() => {
        for (const scope of ['results', 'academics', 'registrar', 'students', 'parents'] as const) bumpSyncEpoch(scope);
      })
      .catch((err: any) => {
        this.logger.warn(`Post-publication annual decision evaluation skipped: ${err?.message || err}`);
      });
    bumpSyncEpoch('results');
    bumpSyncEpoch('academics');
    bumpSyncEpoch('registrar');
    bumpSyncEpoch('academics');
    bumpSyncEpoch('students');
    bumpSyncEpoch('parents');

    if (
      this.mailer &&
      result.enrollmentIds.length > 0 &&
      typeof (this.prisma as any).studentEnrollment?.findMany === 'function'
    ) {
      const mailer = this.mailer;
      const enrollmentIds = result.enrollmentIds;
      const examName = exam.name;
      const gradeId = dto.gradeId;
      // Non-blocking, bounded-concurrency batch so result publication never waits on SMTP bursts.
      void (async () => {
        try {
          const gradeObj =
            typeof (this.prisma as any).grade?.findUnique === 'function'
              ? await this.prisma.grade.findUnique({ where: { id: gradeId }, select: { name: true } })
              : null;
          const enrollments = await this.prisma.studentEnrollment.findMany({
            where: { id: { in: enrollmentIds } },
            include: {
              student: {
                include: {
                  person: {
                    select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { email: true } } },
                  },
                  parentStudentLinks: {
                    where: { verificationStatus: 'Verified', isActive: true, notificationAccess: true },
                    include: {
                      guardian: {
                        include: {
                          person: {
                            select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { email: true } } },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          });
          const jobs: Array<() => Promise<unknown>> = [];
          for (const enr of enrollments) {
            const sName =
              `${enr.student?.person?.firstName ?? ''} ${enr.student?.person?.lastName ?? ''}`.trim() ||
              enr.student?.studentCode ||
              'Student';
            const recipients = new Map<string, { toEmail: string; recipientName: string }>();
            const sEmail = (enr.student?.person?.primaryEmail || enr.student?.person?.userAccount?.email || '').trim();
            if (sEmail) recipients.set(sEmail.toLowerCase(), { toEmail: sEmail, recipientName: sName });
            for (const l of enr.student?.parentStudentLinks || []) {
              const gPerson = l.guardian?.person;
              const gEmail = (gPerson?.primaryEmail || gPerson?.userAccount?.email || '').trim();
              if (!gEmail) continue;
              const gName =
                `${gPerson?.firstName ?? ''} ${gPerson?.lastName ?? ''}`.trim() ||
                'Parent / Guardian';
              if (!recipients.has(gEmail.toLowerCase())) {
                recipients.set(gEmail.toLowerCase(), { toEmail: gEmail, recipientName: gName });
              }
            }
            for (const { toEmail, recipientName } of recipients.values()) {
              jobs.push(() =>
                mailer.sendExamResultsPublishedEmail({
                  toEmail,
                  recipientName,
                  studentName: sName,
                  examTitle: examName,
                  gradeName: gradeObj?.name,
                }),
              );
            }
          }
          for (let i = 0; i < jobs.length; i += 4) {
            await Promise.allSettled(jobs.slice(i, i + 4).map((fn) => fn()));
          }
        } catch (err: any) {
          this.logger.warn(`Non-blocking exam result email failed: ${err?.message || err}`);
        }
      })();
    }

    return {
      publication: result.publication,
      publishedCount: result.publishedCount,
    };
  }

  /**
   * Registrar final-approval queue: one package per (examination, section) with the latest status of
   * every registered course subject, so the Registrar can see exactly what is ready, what is missing
   * and what each reviewer decided before publishing (final approval) or returning.
   */
  async listPublicationPackages(filter: { academicYearId?: string; examinationId?: string } = {}) {
    const yearRead = this.prisma.academicYear.findFirst({
      where: filter.academicYearId ? { id: filter.academicYearId } : {},
      orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
      select: { id: true, name: true, code: true },
    });
    // The year asked for, or the one shown last time, is read while the year is looked up. If the current year has
    // changed since, that read is thrown away and the right year is read.
    const guess = filter.academicYearId ?? this.lastYearId;
    const early = guess ? this.readPackageRows(guess, filter.examinationId) : null;
    early?.catch(() => undefined);
    const yearRow = await yearRead;
    const year = filter.academicYearId ?? yearRow?.id;
    if (!year) return { academicYearId: null, examinations: [] };
    if (!filter.academicYearId) this.lastYearId = year;
    const { exams, terms, grades, sections, subjects, submissions, approvals, publications, allRegRows, lateJoiners, prevRecords, submitters } =
      await (early && guess === year ? early : this.readPackageRows(year, filter.examinationId));
    if (exams.length === 0) return { academicYearId: year, examinations: [] };
    const termById = new Map(terms.map((t) => [t.id, t]));
    const gradeName = new Map(grades.map((g) => [g.id, g.name]));
    const subjectById = new Map(subjects.map((s) => [s.id, s]));
    const latest = new Map<string, (typeof submissions)[number]>();
    for (const sub of submissions) {
      const key = `${sub.examinationId}:${sub.sectionId}:${sub.subjectId}`;
      if (!latest.has(key)) latest.set(key, sub);
    }

    const joinedLate = new Set(lateJoiners.map((e) => e.id));
    const submitterName = new Map(submitters.map((u) => [u.id, u.name.trim()]));
    const yearKeys = new Set([yearRow?.name, yearRow?.code].filter(Boolean).map((y) => canonicalYearLabel(y!)));
    const prevCovered = new Set<string>();
    for (const rec of prevRecords) {
      if (rec.academicYearId !== year && !yearKeys.has(canonicalYearLabel(rec.academicYear))) continue;
      const gk = rec.gradeId ?? canonicalGradeLabel(rec.grade);
      for (const s of Array.isArray(rec.subjectsJson) ? (rec.subjectsJson as Array<Record<string, unknown>>) : []) {
        if (typeof s.subjectId === 'string') prevCovered.add(`${rec.studentId}|${gk}|${rec.semester}|${s.subjectId}`);
        const nm = String(s.subjectName ?? '').trim().toLowerCase();
        if (nm) prevCovered.add(`${rec.studentId}|${gk}|${rec.semester}|name:${nm}`);
      }
    }

    const examinations = [];
    for (const exam of exams) {
      const semester = semesterForTerm(exam.termId ? termById.get(exam.termId) ?? null : null);
      const gkName = gradeName.get(exam.gradeId);
      const gkCanon = gkName ? canonicalGradeLabel(gkName) : '';
      const regTotals = new Map<string, { sectionId: string; subjectId: string; count: number }>();
      for (const r of allRegRows) {
        if (r.gradeId !== exam.gradeId) continue;
        if (semester && r.semester !== semester) continue;
        if (!r.sectionId) continue;
        if (r.semester === 'Semester 1' && r.studentEnrollmentId && joinedLate.has(r.studentEnrollmentId)) continue;
        const subName = (subjectById.get(r.subjectId)?.name ?? '').trim().toLowerCase();
        if (
          prevCovered.has(`${r.studentId}|${r.gradeId}|${r.semester}|${r.subjectId}`) ||
          (gkCanon && prevCovered.has(`${r.studentId}|${gkCanon}|${r.semester}|${r.subjectId}`)) ||
          (subName &&
            (prevCovered.has(`${r.studentId}|${r.gradeId}|${r.semester}|name:${subName}`) ||
              (gkCanon && prevCovered.has(`${r.studentId}|${gkCanon}|${r.semester}|name:${subName}`))))
        ) {
          continue;
        }
        const rk = `${r.sectionId}:${r.subjectId}`;
        const prev = regTotals.get(rk);
        if (prev) prev.count += r.count;
        else regTotals.set(rk, { sectionId: r.sectionId, subjectId: r.subjectId, count: r.count });
      }
      const regs = [...regTotals.values()];
      const sectionPackages = sections
        .filter((sec) => sec.gradeId === exam.gradeId)
        .map((sec) => {
          const subjectsInSection = regs.filter((r) => r.sectionId === sec.id);
          const lines = subjectsInSection.map((r) => {
            const sub = latest.get(`${exam.id}:${sec.id}:${r.subjectId}`);
            const subj = subjectById.get(r.subjectId);
            return {
              subjectId: r.subjectId,
              subjectName: subj?.name ?? 'Subject',
              subjectCode: subj?.code ?? null,
              registeredStudents: r.count,
              markSubmissionId: sub?.id ?? null,
              status: sub?.status ?? 'NotSubmitted',
              submittedAt: sub?.submittedAt ?? null,
              teacherName: sub ? submitterName.get(sub.submittedByUserId) || null : null,
              studentLines: sub?._count.markSubmissionLines ?? 0,
              approvals: sub ? approvals.filter((a) => a.markSubmissionId === sub.id).map(({ markSubmissionId: _sheet, ...a }) => a) : [],
            };
          });
          const publication = publications.find((p) => p.examinationId === exam.id && p.sectionId === sec.id)
            ?? publications.find((p) => p.examinationId === exam.id && p.sectionId === null);
          const readyToPublish =
            lines.length > 0 &&
            lines.every((l) => ['GradeApproved', 'Published'].includes(l.status)) &&
            lines.some((l) => l.status === 'GradeApproved');
          return {
            sectionId: sec.id,
            sectionName: sec.name,
            subjects: lines,
            readyToPublish,
            published: publication ? { versionNo: publication.versionNo, publishedAt: publication.publishedAt } : null,
          };
        })
        .filter((p) => p.subjects.length > 0);
      examinations.push({
        examinationId: exam.id,
        name: exam.name,
        status: exam.status,
        gradeId: exam.gradeId,
        gradeName: gradeName.get(exam.gradeId) ?? null,
        semester,
        sections: sectionPackages,
      });
    }
    return { academicYearId: year, examinations };
  }

  /** The default year of the last read, so the next one does not wait for the lookup. */
  private lastYearId: string | null = null;

  private async readPackageRows(year: string, examinationId?: string) {
    const ofExams = { academicYearId: year, ...(examinationId ? { id: examinationId } : {}) };
    const enrolled = { status: { in: ['Active', 'Repeating', 'Completed'] } }; // a finished year keeps its students and results
    // Everything the year decides is read side by side; nested relations would be fetched one after the other.
    const [exams, terms, grades, sections, subjects, submissions, approvals, publications, allRegRows, lateJoiners, prevRecords, submitters] = await Promise.all([
      this.prisma.examination.findMany({
        where: ofExams,
        orderBy: [{ examWindowStart: 'asc' }, { name: 'asc' }],
        select: { id: true, name: true, status: true, gradeId: true, termId: true },
      }),
      this.prisma.term.findMany({ where: { academicYearId: year }, select: { id: true, name: true, sequenceNo: true } }),
      this.prisma.grade.findMany({ select: { id: true, name: true } }),
      this.prisma.section.findMany({ where: { academicYearId: year }, select: { id: true, name: true, gradeId: true } }),
      this.prisma.subject.findMany({ select: { id: true, name: true, code: true } }),
      this.prisma.markSubmission.findMany({
        where: { examination: ofExams },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          examinationId: true,
          sectionId: true,
          subjectId: true,
          status: true,
          submittedAt: true,
          submittedByUserId: true,
          _count: { select: { markSubmissionLines: true } },
        },
      }),
      this.prisma.markApproval.findMany({
        where: { markSubmission: { examination: ofExams } },
        orderBy: { createdAt: 'asc' },
        select: { markSubmissionId: true, approvalStage: true, decision: true, comments: true, createdAt: true },
      }),
      this.prisma.resultPublication.findMany({
        where: { examination: ofExams, isCurrent: true },
        select: { examinationId: true, sectionId: true, versionNo: true, publishedAt: true },
      }),
      // Counted by the database: a year has thousands of these rows. Only students whose earlier marks or later start
      // can take them off a count come one by one; for all others the two student columns are empty.
      this.prisma.$queryRaw<
        Array<{ gradeId: string; sectionId: string | null; subjectId: string; semester: string; studentEnrollmentId: string | null; studentId: string | null; count: number }>
      >`
        SELECT x.grade_id::text AS "gradeId", x.section_id::text AS "sectionId", x.subject_id::text AS "subjectId", x.semester,
               x.enrollment_id::text AS "studentEnrollmentId", x.student_id::text AS "studentId", COUNT(*)::int AS count
          FROM (
            SELECT r.grade_id, r.section_id, r.subject_id, r.semester,
                   CASE WHEN special.yes THEN r.student_enrollment_id END AS enrollment_id,
                   CASE WHEN special.yes THEN r.student_id END AS student_id
              FROM course_registration r
              JOIN student_enrollment e ON e.id = r.student_enrollment_id
              CROSS JOIN LATERAL (
                SELECT COALESCE(e.admission_semester, 1) >= 2
                    OR r.student_id IN (SELECT ar.student_id FROM student_academic_record ar WHERE ar.source_type = ANY(${PREVIOUS_SOURCES}::text[])) AS yes
              ) special
             WHERE r.academic_year_id = ${year}::uuid AND r.status = 'Registered' AND e.status = ANY(${enrolled.status.in}::text[])
          ) x
         GROUP BY 1, 2, 3, 4, 5, 6`,
      // Students who joined in the second semester have no first-semester marks here.
      this.prisma.studentEnrollment.findMany({
        where: { academicYearId: year, admissionSemester: { gte: 2 } },
        select: { id: true },
        take: 20000,
      }),
      this.prisma.studentAcademicRecord.findMany({
        where: {
          sourceType: { in: PREVIOUS_SOURCES },
          semester: { in: ['Semester 1', 'Semester 2'] },
          student: { enrollments: { some: { academicYearId: year, ...enrolled } } },
        },
        select: { studentId: true, academicYearId: true, academicYear: true, gradeId: true, grade: true, semester: true, subjectsJson: true },
        take: 5000,
      }),
      this.prisma.$queryRaw<Array<{ id: string; name: string }>>`
        SELECT DISTINCT ua.id::text AS id, CONCAT_WS(' ', p.first_name, p.last_name) AS name
        FROM mark_submission ms
        JOIN examination e ON e.id = ms.examination_id
        JOIN user_account ua ON ua.id = ms.submitted_by_user_id
        JOIN person p ON p.id = ua.person_id
        WHERE e.academic_year_id = ${year}::uuid`,
    ]);
    return { exams, terms, grades, sections, subjects, submissions, approvals, publications, allRegRows, lateJoiners, prevRecords, submitters };
  }

  /** Student-level lines of one package, for the Registrar's verification before final approval. */
  async getPackageLines(markSubmissionId: string) {
    const submission = await this.prisma.markSubmission.findUnique({
      where: { id: markSubmissionId },
      select: {
        id: true,
        status: true,
        sectionId: true,
        subjectId: true,
        examinationId: true,
        markSubmissionLines: {
          select: {
            studentEnrollmentId: true,
            totalWeightedScore: true,
            componentBreakdown: true,
            studentEnrollment: {
              select: {
                student: {
                  select: { studentCode: true, person: { select: { firstName: true, middleName: true, lastName: true } } },
                },
              },
            },
          },
        },
        markApprovals: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!submission) throw Errors.notFound(`Mark submission ${markSubmissionId} not found.`);
    const lines = submission.markSubmissionLines
      .map((l) => ({
        studentEnrollmentId: l.studentEnrollmentId,
        studentCode: l.studentEnrollment.student.studentCode,
        studentName: [
          l.studentEnrollment.student.person?.firstName,
          l.studentEnrollment.student.person?.middleName,
          l.studentEnrollment.student.person?.lastName,
        ]
          .filter(Boolean)
          .join(' '),
        score: Number(l.totalWeightedScore),
        componentBreakdown: l.componentBreakdown ?? null,
      }))
      .sort((a, b) => a.studentName.localeCompare(b.studentName));
    return { ...submission, markSubmissionLines: undefined, lines };
  }

  /**
   * Retrieve published results for a student enrollment (visible to student & verified parents)
   */
  async getStudentPublishedResults(studentEnrollmentId: string, examinationId?: string) {
    const whereClause: any = {
      studentEnrollmentId,
      resultPublication: {
        isCurrent: true,
      },
    };

    if (examinationId) {
      whereClause.resultPublication.examinationId = examinationId;
    }

    return await this.prisma.publishedResult.findMany({
      where: whereClause,
      include: {
        resultPublication: {
          include: {
            examination: true,
          },
        },
      },
      orderBy: { publishedAt: 'desc' },
    });
  }
}
