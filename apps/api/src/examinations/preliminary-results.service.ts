import { Injectable, Logger, Optional } from '@nestjs/common';
import { ActorCode, Errors } from '@mafed/shared';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { filterRecipientsByPreference } from '../notification-preferences/notification-preference.policy.js';
import { semesterForTerm } from '../academics/course-enrollment.js';
import { canonicalGradeLabel, canonicalYearLabel } from '../portals/previous-history-slots.js';
import type { SmisSession } from '../auth/session.service.js';
import { MarkEntryService } from './mark-entry.service.js';
import { componentCategory, componentOrder } from './assessment-structure.js';
import { round2, weightedCourseTotal } from './academic-calculation.js';
import { eager } from '../academic-ops/eager.js';

const ACTIVE_ENROLLMENT = ['Active', 'Repeating'];
const PREVIOUS_SOURCES = ['TransferHistorical', 'Transfer', 'DirectEntry', 'ExcelImport'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Where a mark sheet is in the Teacher → Department Head → Head of Grade → Registrar chain. */
export type PreliminaryStage = 'WithTeacher' | 'WithDepartmentHead' | 'WithGradeHead' | 'WithRegistrar' | 'Official';

export const PRELIMINARY_LABEL = 'Preliminary Result – Awaiting Department Head Approval';

function stageOf(submissionStatus: string | null | undefined): PreliminaryStage {
  switch (submissionStatus) {
    case 'Submitted':
    case 'ReturnedToDeptHead':
      return 'WithDepartmentHead';
    case 'SubjectApproved':
      return 'WithGradeHead';
    case 'GradeApproved':
      return 'WithRegistrar';
    case 'Published':
      return 'Official';
    default:
      return 'WithTeacher';
  }
}

function stageLabel(stage: PreliminaryStage): string {
  switch (stage) {
    case 'WithTeacher':
      return PRELIMINARY_LABEL;
    case 'WithDepartmentHead':
      return 'Preliminary Result – Submitted, awaiting Department Head approval';
    case 'WithGradeHead':
      return 'Preliminary Result – Approved by the Department Head, with the Grade Head';
    case 'WithRegistrar':
      return 'Preliminary Result – With the Registrar for finalization';
    default:
      return 'Official result published';
  }
}

/**
 * Preliminary results: the marks a teacher has saved, shown to the student before they become official,
 * clearly labelled with the stage of the approval chain, and the student's complaints about them. A complaint
 * is reviewed by the assigned teacher, who may correct the mark while the sheet is still with them. Official
 * (published) results are never changed here: they follow the Registrar's correction-request process.
 */
@Injectable()
export class PreliminaryResultsService {
  private readonly logger = new Logger(PreliminaryResultsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly markEntry: MarkEntryService,
    @Optional() private readonly realtime?: RealtimeService,
  ) { }

  /** The student a session may read: a student reads their own; a guardian a verified, academically linked child. */
  private async studentForSession(session: SmisSession, requestedStudentId?: string): Promise<string> {
    const requested = requestedStudentId?.trim() || undefined;
    if (session.actorCode === ActorCode.ACT_11) {
      const own = await this.prisma.student.findFirst({
        where: { person: { userAccount: { id: session.userId } } },
        select: { id: true, studentCode: true },
      });
      if (!own) throw Errors.notFound('No student record is linked to this account.');
      if (requested && requested !== own.id && requested !== own.studentCode) {
        throw Errors.forbidden('Students may only view their own results.');
      }
      return own.id;
    }
    if (session.actorCode === ActorCode.ACT_12) {
      const links = await this.prisma.parentStudentLink.findMany({
        where: {
          verificationStatus: 'Verified',
          isActive: true,
          academicAccess: true,
          guardian: { person: { userAccount: { id: session.userId } } },
        },
        select: { studentId: true, student: { select: { studentCode: true } } },
        orderBy: { isPrimary: 'desc' },
        take: 50,
      });
      if (links.length === 0) throw Errors.forbidden('No verified child with academic access is linked to this account.');
      if (!requested) return links[0]!.studentId;
      const match = links.find((l) => l.studentId === requested || l.student?.studentCode === requested);
      if (!match) throw Errors.forbidden('This student is not linked to your account.');
      return match.studentId;
    }
    throw Errors.forbidden('Only students and guardians can view preliminary results.');
  }

  private async activeEnrollment(student: Prisma.StudentEnrollmentWhereInput) {
    return await this.prisma.studentEnrollment.findFirst({
      where: { ...student, status: { in: ACTIVE_ENROLLMENT } },
      orderBy: { enrolledAt: 'desc' },
      select: { id: true, studentId: true, academicYearId: true, gradeId: true, sectionId: true, admissionSemester: true },
    });
  }

  /**
   * The student the session may read and their active enrollment. The enrollment is read at the same time for the
   * student the request points to, and used only when it belongs to the student the access check returned.
   */
  private async studentAndEnrollment(session: SmisSession, requestedStudentId?: string) {
    const requested = requestedStudentId?.trim() || undefined;
    const likely: Prisma.StudentEnrollmentWhereInput | null =
      session.actorCode === ActorCode.ACT_11
        ? { student: { person: { userAccount: { id: session.userId } } } }
        : session.actorCode === ActorCode.ACT_12 && requested
          ? UUID_RE.test(requested) ? { studentId: requested } : { student: { studentCode: requested } }
          : null;
    const early = likely ? eager(() => this.activeEnrollment(likely)) : null;
    const studentId = await this.studentForSession(session, requestedStudentId);
    const found = early ? await early : null;
    return { studentId, enrollment: found?.studentId === studentId ? found : await this.activeEnrollment({ studentId }) };
  }

  /**
   * Every registered course of the current enrollment per open examination, with the component marks saved so
   * far, the calculated course total (only when every component has a mark), the approval stage and complaints.
   */
  async getPreliminaryResults(session: SmisSession, requestedStudentId?: string) {
    const { studentId, enrollment } = await this.studentAndEnrollment(session, requestedStudentId);
    if (!enrollment) return { studentId, label: PRELIMINARY_LABEL, examinations: [], complaints: [] };

    const [exams, regs, yearRow, gradeRow, externalRecords, allPublished, complaints, marks] = await Promise.all([
      this.prisma.examination.findMany({
        where: { academicYearId: enrollment.academicYearId, gradeId: enrollment.gradeId, status: { not: 'Draft' } },
        select: { id: true, name: true, status: true, termId: true, examWindowStart: true },
        orderBy: { examWindowStart: 'desc' },
        take: 20,
      }),
      this.prisma.studentCourseRegistration.findMany({
        where: { studentEnrollmentId: enrollment.id, status: 'Registered' },
        select: { subjectId: true, semester: true },
        take: 200,
      }),
      typeof (this.prisma as any).academicYear?.findUnique === 'function'
        ? this.prisma.academicYear.findUnique({ where: { id: enrollment.academicYearId }, select: { name: true, code: true } })
        : Promise.resolve(null),
      typeof (this.prisma as any).grade?.findUnique === 'function'
        ? this.prisma.grade.findUnique({ where: { id: enrollment.gradeId }, select: { name: true } })
        : Promise.resolve(null),
      typeof (this.prisma as any).studentAcademicRecord?.findMany === 'function'
        ? this.prisma.studentAcademicRecord.findMany({
          where: { studentId, sourceType: { in: PREVIOUS_SOURCES }, semester: { in: ['Semester 1', 'Semester 2'] } },
          select: { academicYearId: true, academicYear: true, gradeId: true, grade: true, semester: true, subjectsJson: true },
          take: 100,
        })
        : Promise.resolve([]),
      this.prisma.publishedResult.findMany({
        where: { studentEnrollmentId: enrollment.id, resultPublication: { isCurrent: true } },
        select: { subjectId: true, resultPublication: { select: { examinationId: true } } },
        take: 2000,
      }),
      this.prisma.resultComplaint.findMany({
        where: { studentEnrollmentId: enrollment.id },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      // Every saved mark of the enrollment; only those of the examinations' components below are used.
      this.prisma.studentMark.findMany({
        where: { studentEnrollmentId: enrollment.id },
        select: { assessmentComponentId: true, rawScore: true, updatedAt: true },
        take: 2000,
      }),
    ]);
    if (exams.length === 0) return { studentId, label: PRELIMINARY_LABEL, examinations: [], complaints: [] };

    const yearKeys = new Set([yearRow?.name, yearRow?.code].filter(Boolean).map((y) => canonicalYearLabel(y!)));
    const gradeKey = gradeRow?.name ? canonicalGradeLabel(gradeRow.name) : '';
    const prevCovered = new Set<string>();
    for (const rec of externalRecords) {
      if (
        (rec.academicYearId !== enrollment.academicYearId && !yearKeys.has(canonicalYearLabel(rec.academicYear))) ||
        (rec.gradeId !== enrollment.gradeId && (!gradeKey || canonicalGradeLabel(rec.grade) !== gradeKey))
      ) {
        continue;
      }
      for (const s of Array.isArray(rec.subjectsJson) ? (rec.subjectsJson as Array<Record<string, unknown>>) : []) {
        if (typeof s.subjectId === 'string') prevCovered.add(`${rec.semester}|${s.subjectId}`);
        const nm = String(s.subjectName ?? '').trim().toLowerCase();
        if (nm) prevCovered.add(`${rec.semester}|name:${nm}`);
      }
    }

    const examIds = exams.map((e) => e.id);
    const subjectIds = [...new Set(regs.map((r) => r.subjectId))];
    const published = allPublished.filter((p) => examIds.includes(p.resultPublication.examinationId));
    const [terms, components, subjects, submissions] = await Promise.all([
      this.prisma.term.findMany({
        where: { id: { in: [...new Set(exams.map((e) => e.termId))] } },
        select: { id: true, name: true, sequenceNo: true },
        take: 50,
      }),
      subjectIds.length
        ? this.prisma.assessmentComponent.findMany({
          where: { examinationId: { in: examIds }, subjectId: { in: subjectIds } },
          select: { id: true, examinationId: true, subjectId: true, name: true, maxScore: true, weightPercent: true },
          take: 2000,
        })
        : Promise.resolve([]),
      subjectIds.length
        ? this.prisma.subject.findMany({ where: { id: { in: subjectIds } }, select: { id: true, name: true, code: true }, take: subjectIds.length })
        : Promise.resolve([]),
      enrollment.sectionId && subjectIds.length
        ? this.prisma.markSubmission.findMany({
          where: { examinationId: { in: examIds }, sectionId: enrollment.sectionId, subjectId: { in: subjectIds } },
          select: { examinationId: true, subjectId: true, status: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 2000,
        })
        : Promise.resolve([]),
    ]);

    const termById = new Map(terms.map((t) => [t.id, t]));
    const subjectById = new Map(subjects.map((s) => [s.id, s]));
    const markByComponent = new Map(marks.map((m) => [m.assessmentComponentId, m]));
    const latestSubmission = new Map<string, string>();
    for (const s of submissions) {
      const key = `${s.examinationId}|${s.subjectId}`;
      if (!latestSubmission.has(key)) latestSubmission.set(key, s.status);
    }
    const officialKeys = new Set(published.map((p) => `${p.resultPublication.examinationId}|${p.subjectId}`));

    const examinations = exams.map((exam) => {
      const semester = semesterForTerm(termById.get(exam.termId) ?? null);
      // Only courses the teacher has started and not already covered by Previous School / S2-admission exemption.
      const courseIds = [...new Set(regs.filter((r) => !semester || r.semester === semester).map((r) => r.subjectId))].filter(
        (subjectId) => {
          const official = officialKeys.has(`${exam.id}|${subjectId}`);
          if (!official && semester) {
            if (semester === 'Semester 1' && Number(enrollment.admissionSemester ?? 0) >= 2) return false;
            const subName = (subjectById.get(subjectId)?.name ?? '').trim().toLowerCase();
            if (prevCovered.has(`${semester}|${subjectId}`) || (subName && prevCovered.has(`${semester}|name:${subName}`))) {
              return false;
            }
          }
          return (
            official ||
            latestSubmission.has(`${exam.id}|${subjectId}`) ||
            components.some((c) => c.examinationId === exam.id && c.subjectId === subjectId && markByComponent.has(c.id))
          );
        },
      );
      const courses = courseIds
        .map((subjectId) => {
          const key = `${exam.id}|${subjectId}`;
          const official = officialKeys.has(key);
          const stage: PreliminaryStage = official ? 'Official' : stageOf(latestSubmission.get(key));
          const comps = components
            .filter((c) => c.examinationId === exam.id && c.subjectId === subjectId)
            .sort((a, b) => componentOrder(a.name) - componentOrder(b.name));
          const { total, missing } = weightedCourseTotal(comps, (id) => {
            const m = markByComponent.get(id);
            return m ? Number(m.rawScore) : null;
          });
          const subject = subjectById.get(subjectId);
          return {
            subjectId,
            subjectName: subject?.name ?? 'Course',
            courseCode: subject?.code ?? '',
            stage,
            stageLabel: stageLabel(stage),
            official,
            /** Marks are hidden here once official: the official result is the one to read. */
            components: official
              ? []
              : comps.map((c) => {
                const m = markByComponent.get(c.id);
                return {
                  assessmentComponentId: c.id,
                  name: c.name,
                  category: componentCategory(c.name),
                  maxScore: Number(c.maxScore),
                  score: m ? Number(m.rawScore) : null,
                  savedAt: m?.updatedAt?.toISOString() ?? null,
                };
              }),
            total: official ? null : total,
            maxTotal: round2(comps.reduce((s, c) => s + Number(c.maxScore), 0)),
            missingComponents: official ? [] : missing,
            canComplain: !official && stage === 'WithTeacher' && comps.some((c) => markByComponent.has(c.id)),
          };
        })
        .sort((a, b) => a.subjectName.localeCompare(b.subjectName));
      return {
        examinationId: exam.id,
        name: exam.name,
        status: exam.status,
        semester,
        courses,
      };
    });

    return {
      studentId,
      label: PRELIMINARY_LABEL,
      examinations: examinations.filter((e) => e.courses.length > 0),
      complaints: complaints.map((c) => this.complaintView(c, subjectById.get(c.subjectId), components.find((x) => x.id === c.assessmentComponentId))),
    };
  }

  private complaintView(
    c: {
      id: string; examinationId: string; subjectId: string; assessmentComponentId: string | null; description: string; status: string;
      scoreAtSubmission: Prisma.Decimal | null; correctedScore: Prisma.Decimal | null; response: string | null;
      reviewedAt: Date | null; createdAt: Date;
    },
    subject?: { name: string; code: string } | null,
    component?: { name: string } | null,
  ) {
    return {
      id: c.id,
      examinationId: c.examinationId,
      subjectId: c.subjectId,
      subjectName: subject?.name ?? null,
      courseCode: subject?.code ?? null,
      assessmentComponentId: c.assessmentComponentId,
      assessmentName: component?.name ?? (c.assessmentComponentId ? null : 'Course total'),
      description: c.description,
      status: c.status,
      scoreAtSubmission: c.scoreAtSubmission !== null ? Number(c.scoreAtSubmission) : null,
      correctedScore: c.correctedScore !== null ? Number(c.correctedScore) : null,
      response: c.response,
      reviewedAt: c.reviewedAt?.toISOString() ?? null,
      createdAt: c.createdAt.toISOString(),
    };
  }

  /** Users of the teachers assigned to a section and subject in a year (Primary first). */
  private async teacherUserIds(academicYearId: string, sectionId: string, subjectId: string): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<Array<{ user_id: string }>>`
      SELECT DISTINCT ua.id AS user_id
        FROM teacher_assignment ta
        JOIN employee e ON e.id = ta.employee_id
        JOIN user_account ua ON ua.person_id = e.person_id AND ua.status = 'Active'
       WHERE ta.academic_year_id = ${academicYearId}::uuid AND ta.section_id = ${sectionId}::uuid
         AND ta.subject_id = ${subjectId}::uuid AND ta.is_active = true`;
    return rows.map((r) => r.user_id);
  }

  private async notify(userIds: string[], title: string, body: string) {
    try {
      const recipients = await filterRecipientsByPreference(this.prisma, userIds, 'Academic');
      if (recipients.length === 0) return;
      await this.prisma.notification.createMany({
        data: recipients.map((recipientUserId) => ({ recipientUserId, category: 'Academic', title: title.slice(0, 160), body })),
      });
      this.realtime?.pushNotifications(recipients);
    } catch (err) {
      this.logger.warn(`Complaint notification failed: ${(err as Error).message}`);
    }
  }

  /** A student questions a preliminary mark (or the course total). Only while the marks are with the teacher. */
  async submitComplaint(
    session: SmisSession,
    body: { examinationId?: unknown; subjectId?: unknown; assessmentComponentId?: unknown; description?: unknown },
  ) {
    if (session.actorCode !== ActorCode.ACT_11) throw Errors.forbidden('Only the student can raise a result complaint.');
    const examinationId = String(body?.examinationId ?? '').trim();
    const subjectId = String(body?.subjectId ?? '').trim();
    const componentRaw = body?.assessmentComponentId ? String(body.assessmentComponentId).trim() : '';
    const description = String(body?.description ?? '').trim();
    if (!UUID_RE.test(examinationId) || !UUID_RE.test(subjectId) || (componentRaw && !UUID_RE.test(componentRaw))) {
      throw Errors.validation('Choose the examination, course and mark you are questioning.');
    }
    if (description.length < 10) throw Errors.validation('Describe the problem with the mark (at least 10 characters).');
    if (description.length > 2000) throw Errors.validation('The description is too long (2000 characters at most).');

    const { enrollment } = await this.studentAndEnrollment(session);
    if (!enrollment?.sectionId) throw Errors.conflict('You have no active class enrollment.', 'NO_ACTIVE_ENROLLMENT');
    const { academicYearId, sectionId } = enrollment;
    const mark$ = componentRaw
      ? eager(() =>
        this.prisma.studentMark.findUnique({
          where: { assessmentComponentId_studentEnrollmentId: { assessmentComponentId: componentRaw, studentEnrollmentId: enrollment.id } },
          select: { rawScore: true },
        }),
      )
      : null;
    const teachers$ = eager(() => this.teacherUserIds(academicYearId, sectionId, subjectId));

    const [exam, registration, component, latest, official] = await Promise.all([
      this.prisma.examination.findUnique({ where: { id: examinationId }, select: { id: true, name: true, academicYearId: true, gradeId: true } }),
      this.prisma.studentCourseRegistration.findFirst({
        where: { studentEnrollmentId: enrollment.id, subjectId, status: 'Registered' },
        select: { id: true, subject: { select: { name: true, code: true } } },
      }),
      componentRaw
        ? this.prisma.assessmentComponent.findUnique({ where: { id: componentRaw }, select: { id: true, examinationId: true, subjectId: true, name: true } })
        : Promise.resolve(null),
      this.prisma.markSubmission.findFirst({
        where: { examinationId, sectionId: enrollment.sectionId, subjectId },
        orderBy: { createdAt: 'desc' },
        select: { status: true },
      }),
      this.prisma.publishedResult.findFirst({
        where: { studentEnrollmentId: enrollment.id, subjectId, resultPublication: { examinationId, isCurrent: true } },
        select: { id: true },
      }),
    ]);
    if (!exam || exam.academicYearId !== enrollment.academicYearId || exam.gradeId !== enrollment.gradeId) {
      throw Errors.notFound('Examination not found for your class.');
    }
    if (!registration) throw Errors.forbidden('You are not registered in this course.');
    if (componentRaw && (!component || component.examinationId !== examinationId || component.subjectId !== subjectId)) {
      throw Errors.validation('That assessment does not belong to this course and examination.');
    }
    if (official || latest?.status === 'Published') {
      throw Errors.conflict(
        'This result is already official. A published result can only be corrected through the Registrar (ask your Registrar for a result correction).',
        'RESULT_ALREADY_OFFICIAL',
      );
    }
    if (latest && !['Draft', 'ReturnedToTeacher'].includes(latest.status)) {
      throw Errors.conflict(
        'Your teacher has already submitted these marks for approval. Ask your teacher or the Department Head to review them.',
        'MARKS_ALREADY_SUBMITTED',
      );
    }
    const mark = component && mark$ ? await mark$ : null;
    if (component && !mark) throw Errors.conflict('No mark has been saved for this assessment yet.', 'MARK_NOT_ENTERED');

    let created;
    try {
      created = await this.prisma.resultComplaint.create({
        data: {
          studentEnrollmentId: enrollment.id,
          examinationId,
          subjectId,
          sectionId: enrollment.sectionId,
          assessmentComponentId: component?.id ?? null,
          submittedByUserId: session.userId,
          description,
          scoreAtSubmission: mark ? mark.rawScore : null,
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw Errors.conflict('You already have an open complaint about this mark.', 'COMPLAINT_ALREADY_OPEN');
      }
      throw err;
    }
    await this.audit.log({
      actorUserId: session.userId,
      actorCode: ActorCode.ACT_11,
      action: 'RESULT_COMPLAINT_SUBMITTED',
      entityType: 'ResultComplaint',
      entityId: created.id,
      eventCategory: 'ACADEMIC',
      afterState: { examinationId, subjectId, assessmentComponentId: component?.id ?? null, scoreAtSubmission: mark ? Number(mark.rawScore) : null },
    });
    const teachers = await teachers$;
    const courseName = registration.subject?.name ?? 'your course';
    void this.notify(
      teachers,
      `Result complaint: ${courseName}`,
      `A student questioned the ${component?.name ?? 'course total'} mark in ${courseName} (${exam.name}). Review it in Result complaints before submitting the marks.`,
    );
    this.realtime?.publish({ domain: 'academics', action: 'result-complaint.created', targetUserIds: [...teachers, session.userId] });
    return this.complaintView(created, registration.subject, component);
  }

  /** The student withdraws their own open complaint. */
  async withdrawComplaint(session: SmisSession, id: string) {
    if (session.actorCode !== ActorCode.ACT_11) throw Errors.forbidden('Only the student can withdraw their complaint.');
    const complaint = await this.prisma.resultComplaint.findUnique({ where: { id } });
    if (!complaint || complaint.submittedByUserId !== session.userId) throw Errors.notFound('Complaint not found.');
    if (complaint.status !== 'Open') throw Errors.conflict('Only an open complaint can be withdrawn.', 'COMPLAINT_NOT_OPEN');
    const updated = await this.prisma.resultComplaint.update({ where: { id }, data: { status: 'Withdrawn' } });
    await this.audit.log({
      actorUserId: session.userId,
      actorCode: ActorCode.ACT_11,
      action: 'RESULT_COMPLAINT_WITHDRAWN',
      entityType: 'ResultComplaint',
      entityId: id,
      eventCategory: 'ACADEMIC',
    });
    return this.complaintView(updated);
  }

  private async employeeFor(session: SmisSession) {
    const employee = await this.prisma.employee.findUnique({ where: { personId: session.personId }, select: { id: true } });
    if (!employee) throw Errors.forbidden('No employee profile is linked to this account.', 'TEACHER_EMPLOYEE_NOT_FOUND');
    return employee;
  }

  /** Complaints about the classes and courses the signed-in teacher is assigned to. */
  async listForTeacher(session: SmisSession, status?: string) {
    const assignments$ = eager(() =>
      this.prisma.teacherAssignment.findMany({
        where: { employee: { personId: session.personId }, isActive: true },
        select: { sectionId: true, subjectId: true },
        take: 500,
      }),
    );
    await this.employeeFor(session);
    const assignments = await assignments$;
    if (assignments.length === 0) return [];
    const wanted = status && ['Open', 'Corrected', 'Rejected', 'Withdrawn'].includes(status) ? status : undefined;
    const rows = await this.prisma.resultComplaint.findMany({
      where: {
        OR: assignments.map((a) => ({ sectionId: a.sectionId, subjectId: a.subjectId })),
        ...(wanted ? { status: wanted } : {}),
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 300,
    });
    if (rows.length === 0) return [];
    const [enrollments, subjects, components, exams, sections, marks, sheets] = await Promise.all([
      this.prisma.studentEnrollment.findMany({
        where: { id: { in: [...new Set(rows.map((r) => r.studentEnrollmentId))] } },
        select: { id: true, student: { select: { studentCode: true, person: { select: { firstName: true, lastName: true } } } } },
        take: rows.length,
      }),
      this.prisma.subject.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.subjectId))] } }, select: { id: true, name: true, code: true }, take: rows.length }),
      this.prisma.assessmentComponent.findMany({
        where: { id: { in: rows.map((r) => r.assessmentComponentId).filter((x): x is string => !!x) } },
        select: { id: true, name: true, maxScore: true },
        take: rows.length,
      }),
      this.prisma.examination.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.examinationId))] } }, select: { id: true, name: true }, take: rows.length }),
      this.prisma.section.findMany({
        where: { id: { in: [...new Set(rows.map((r) => r.sectionId).filter((x): x is string => !!x))] } },
        select: { id: true, name: true },
        take: rows.length,
      }),
      this.prisma.studentMark.findMany({
        where: {
          OR: rows
            .filter((r) => r.assessmentComponentId)
            .map((r) => ({ assessmentComponentId: r.assessmentComponentId!, studentEnrollmentId: r.studentEnrollmentId })),
        },
        select: { assessmentComponentId: true, studentEnrollmentId: true, rawScore: true },
        take: rows.length,
      }),
      this.prisma.markSubmission.findMany({
        where: { OR: rows.map((r) => ({ examinationId: r.examinationId, sectionId: r.sectionId ?? undefined, subjectId: r.subjectId })) },
        select: { examinationId: true, sectionId: true, subjectId: true, status: true },
        orderBy: { createdAt: 'desc' },
        take: 3000,
      }),
    ]);
    const enr = new Map(enrollments.map((e) => [e.id, e]));
    const sub = new Map(subjects.map((s) => [s.id, s]));
    const comp = new Map(components.map((c) => [c.id, c]));
    const ex = new Map(exams.map((e) => [e.id, e.name]));
    const sec = new Map(sections.map((s) => [s.id, s.name]));
    const markOf = new Map(marks.map((m) => [`${m.assessmentComponentId}|${m.studentEnrollmentId}`, Number(m.rawScore)]));
    const sheetStatus = new Map<string, string>();
    for (const s of sheets) {
      const k = `${s.examinationId}|${s.sectionId}|${s.subjectId}`;
      if (!sheetStatus.has(k)) sheetStatus.set(k, s.status);
    }
    return rows.map((r) => {
      const e = enr.get(r.studentEnrollmentId);
      const c = r.assessmentComponentId ? comp.get(r.assessmentComponentId) : undefined;
      const sheet = sheetStatus.get(`${r.examinationId}|${r.sectionId}|${r.subjectId}`) ?? 'Draft';
      return {
        ...this.complaintView(r, sub.get(r.subjectId), c),
        studentEnrollmentId: r.studentEnrollmentId,
        studentName: [e?.student?.person?.firstName, e?.student?.person?.lastName].filter(Boolean).join(' ') || 'Student',
        studentCode: e?.student?.studentCode ?? '',
        examinationName: ex.get(r.examinationId) ?? '',
        sectionId: r.sectionId,
        sectionName: r.sectionId ? sec.get(r.sectionId) ?? '' : '',
        maxScore: c ? Number(c.maxScore) : null,
        currentScore: r.assessmentComponentId ? markOf.get(`${r.assessmentComponentId}|${r.studentEnrollmentId}`) ?? null : null,
        sheetStatus: sheet,
        canCorrect: r.status === 'Open' && !!r.assessmentComponentId && ['Draft', 'ReturnedToTeacher'].includes(sheet),
      };
    });
  }

  /**
   * The assigned teacher answers a complaint: Rejected (the mark stands, with a reason) or Corrected (the mark is
   * changed through the normal gradebook save, so every gradebook rule and lock applies, and audited with the
   * old and new values).
   */
  async resolveComplaint(
    session: SmisSession,
    id: string,
    body: { decision?: unknown; correctedScore?: unknown; response?: unknown },
  ) {
    const decision = String(body?.decision ?? '');
    if (decision !== 'Corrected' && decision !== 'Rejected') throw Errors.validation('decision must be Corrected or Rejected.');
    const response = String(body?.response ?? '').trim();
    if (response.length < 3) throw Errors.validation('Write a short response for the student.');
    const employee$ = eager(() => this.employeeFor(session));
    const complaint = await this.prisma.resultComplaint.findUnique({ where: { id } });
    if (!complaint || !complaint.sectionId) throw Errors.notFound('Complaint not found.');
    if (complaint.status !== 'Open') throw Errors.conflict('This complaint has already been answered.', 'COMPLAINT_NOT_OPEN');

    const subject$ = eager(() => this.prisma.subject.findUnique({ where: { id: complaint.subjectId }, select: { name: true, code: true } }));
    const employee = await employee$;
    const exam = await this.prisma.examination.findUnique({ where: { id: complaint.examinationId }, select: { academicYearId: true, name: true } });
    if (!exam) throw Errors.notFound('Examination not found.');
    const assigned = await this.prisma.teacherAssignment.findFirst({
      where: { employeeId: employee.id, sectionId: complaint.sectionId, subjectId: complaint.subjectId, academicYearId: exam.academicYearId, isActive: true },
      select: { id: true },
    });
    if (!assigned) throw Errors.forbidden('Only the teacher assigned to this class and course can answer this complaint.');

    let oldScore: number | null = null;
    let newScore: number | null = null;
    if (decision === 'Corrected') {
      if (!complaint.assessmentComponentId) {
        throw Errors.validation('This complaint is about the course total: correct the component marks in the gradebook, then answer it as Rejected or Corrected on a component.');
      }
      const value = Number(body?.correctedScore);
      if (body?.correctedScore === null || body?.correctedScore === undefined || String(body.correctedScore).trim() === '' || !Number.isFinite(value)) {
        throw Errors.validation('Enter the corrected mark.');
      }
      const current = await this.prisma.studentMark.findUnique({
        where: {
          assessmentComponentId_studentEnrollmentId: {
            assessmentComponentId: complaint.assessmentComponentId,
            studentEnrollmentId: complaint.studentEnrollmentId,
          },
        },
        select: { rawScore: true },
      });
      oldScore = current ? Number(current.rawScore) : null;
      // The gradebook save enforces the teacher assignment, the open examination, the 0..max range, course
      // registration and that the sheet is still with the teacher; nothing changes if any check fails.
      const saved = await this.markEntry.saveDraftMarksBulk(
        {
          examinationId: complaint.examinationId,
          sectionId: complaint.sectionId,
          subjectId: complaint.subjectId,
          employeeId: employee.id,
          entries: [{ studentEnrollmentId: complaint.studentEnrollmentId, assessmentComponentId: complaint.assessmentComponentId, rawScore: value }],
        },
        session.userId,
      );
      if (!saved || (saved as { saved?: number }).saved === 0) {
        throw Errors.conflict('The mark is locked in a submission and was not changed.', 'MARKS_LOCKED');
      }
      newScore = value;
    }

    const updated = await this.prisma.resultComplaint.update({
      where: { id },
      data: {
        status: decision,
        response,
        correctedScore: newScore !== null ? new Prisma.Decimal(newScore) : null,
        reviewedByUserId: session.userId,
        reviewedAt: new Date(),
      },
    });
    await this.audit.log({
      actorUserId: session.userId,
      actorCode: session.actorCode,
      action: decision === 'Corrected' ? 'MARK_CORRECTED_FROM_COMPLAINT' : 'RESULT_COMPLAINT_REJECTED',
      entityType: 'ResultComplaint',
      entityId: id,
      eventCategory: 'ACADEMIC',
      reason: response,
      beforeState: { status: 'Open', score: oldScore ?? (complaint.scoreAtSubmission !== null ? Number(complaint.scoreAtSubmission) : null) },
      afterState: {
        status: decision,
        score: newScore,
        assessmentComponentId: complaint.assessmentComponentId,
        studentEnrollmentId: complaint.studentEnrollmentId,
      },
    });

    const subject = await subject$;
    const courseName = subject?.name ?? 'your course';
    void this.notify(
      [complaint.submittedByUserId],
      decision === 'Corrected' ? `Mark corrected: ${courseName}` : `Complaint answered: ${courseName}`,
      decision === 'Corrected'
        ? `Your teacher corrected the mark from ${oldScore ?? '—'} to ${newScore}. ${response}`
        : `Your teacher reviewed the mark and it stands. ${response}`,
    );
    this.realtime?.publish({ domain: 'academics', action: 'result-complaint.resolved', targetUserIds: [complaint.submittedByUserId, session.userId] });
    return this.complaintView(updated, subject);
  }
}
