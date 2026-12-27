import { Injectable, Logger, Optional } from '@nestjs/common';
import { ActorCode, Errors } from '@mafed/shared';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { filterRecipientsByPreference } from '../notification-preferences/notification-preference.policy.js';
import type { SmisSession } from '../auth/session.service.js';
import { MarkEntryService } from './mark-entry.service.js';
import { eager } from '../academic-ops/eager.js';


/**
 * Complaints students raised about marks. The assigned teacher reviews an open complaint and may correct the mark
 * while the sheet is still with them. Published results are never changed here: they follow the Registrar's
 * correction-request process. Nothing here returns an unpublished mark to a student or guardian.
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
    return { id: updated.id, status: updated.status };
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
        ? 'Your teacher corrected the mark. You will see it when the Registrar publishes the results.'
        : 'Your teacher reviewed the mark and it stands. You will see it when the Registrar publishes the results.',
    );
    this.realtime?.publish({ domain: 'academics', action: 'result-complaint.resolved', targetUserIds: [complaint.submittedByUserId, session.userId] });
    return this.complaintView(updated, subject);
  }
}
