import { Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { emitStudentNewsTx } from '../events/student-news-event.js';
import { assertMayFinalize, cancelLaterMonthsTx, familyAccounts, feesOpenMessage, hasLeftSchool, notify, readClearance, readStudentRecordPolicy } from '../student-records/student-record-policy.js';
import { YearResultsService } from './year-results.service.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OPEN_ENROLLMENT = ['Active', 'Repeating', 'Pending'];
const PAGE = 25;

export type CaseKind = 'Transfer' | 'Withdrawal' | 'Graduation';
interface Caller {
  userId: string;
  actorCode: string;
}
export interface OpenLeavingCaseInput {
  studentId: string;
  kind: 'Transfer' | 'Withdrawal';
  reason: string;
  destinationSchool?: string;
  effectiveDate?: string;
  /** The Registrar has looked at the open fees shown to them. */
  clearanceReviewed?: boolean;
}

const uniqueViolation = (err: unknown) => (err as { code?: string })?.code === 'P2002';

/**
 * A student leaves the active school only through a case: the Registrar verifies and opens it, then approves it, or the
 * Director does where school policy asks for that (students.director_approval).
 * Approval changes the student's status and closes the open enrollment. Marks, registers, enrollments, the account
 * and issued documents stay.
 */
@Injectable()
export class StudentCaseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly yearResults: YearResultsService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  async list(query: { status?: string; kind?: string; page?: string }) {
    const page = Math.max(1, Math.floor(Number(query.page) || 1));
    const where: Prisma.StudentStatusCaseWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.kind ? { kind: query.kind } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.studentStatusCase.count({ where }),
      this.prisma.studentStatusCase.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * PAGE,
        take: PAGE,
        include: {
          student: { select: { studentCode: true, currentLifecycleStatus: true, person: { select: { firstName: true, middleName: true, lastName: true } } } },
          enrollment: { select: { gradeId: true, academicYearId: true } },
          annualDecision: { select: { overallAnnualAverage: true } },
        },
      }),
    ]);
    const userIds = [...new Set(rows.flatMap((r) => [r.verifiedByUserId, r.decidedByUserId]).filter((x): x is string => Boolean(x)))];
    const [grades, years, users] = await Promise.all([
      this.prisma.grade.findMany({ select: { id: true, name: true }, take: 50 }),
      this.prisma.academicYear.findMany({ select: { id: true, name: true, code: true }, take: 100 }),
      this.prisma.userAccount.findMany({ where: { id: { in: userIds } }, select: { id: true, person: { select: { firstName: true, lastName: true } } }, take: 2 * PAGE }),
    ]);
    const nameOf = (id: string | null) => {
      const p = users.find((u) => u.id === id)?.person;
      return p ? `${p.firstName} ${p.lastName}` : null;
    };
    return {
      total,
      page,
      pageSize: PAGE,
      items: rows.map((r) => {
        const year = years.find((y) => y.id === r.enrollment?.academicYearId);
        return {
          id: r.id,
          kind: r.kind,
          status: r.status,
          studentId: r.studentId,
          studentCode: r.student.studentCode,
          studentName: [r.student.person.firstName, r.student.person.middleName, r.student.person.lastName].filter(Boolean).join(' '),
          studentStatus: r.student.currentLifecycleStatus,
          gradeName: grades.find((g) => g.id === r.enrollment?.gradeId)?.name ?? null,
          academicYear: year?.name || year?.code || null,
          annualAverage: r.annualDecision?.overallAnnualAverage ? Number(r.annualDecision.overallAnnualAverage) : null,
          reason: r.reason,
          destinationSchool: r.destinationSchool,
          effectiveDate: r.effectiveDate.toISOString().slice(0, 10),
          clearance: r.clearanceJson,
          verifiedByName: nameOf(r.verifiedByUserId),
          verifiedAt: r.verifiedAt,
          decidedByName: nameOf(r.decidedByUserId),
          decidedAt: r.decidedAt,
          decisionNote: r.decisionNote,
        };
      }),
    };
  }

  /**
   * Registrar: verifies a transfer or withdrawal. The student stays active until it is approved.
   * `transferRequestId` is set by StudentTransferService only: a family's open request is finished there.
   */
  async openLeaving(input: OpenLeavingCaseInput, caller: Caller, { transferRequestId }: { transferRequestId?: string } = {}) {
    if (input?.kind !== 'Transfer' && input?.kind !== 'Withdrawal') throw Errors.validation("kind must be 'Transfer' or 'Withdrawal'.");
    if (!UUID_RE.test(String(input.studentId ?? ''))) throw Errors.validation('studentId must be a UUID.');
    const reason = String(input.reason ?? '').trim();
    if (reason.length < 10) throw Errors.validation('Write a reason of at least 10 characters.');
    const destination = String(input.destinationSchool ?? '').trim();
    if (input.kind === 'Transfer' && destination.length < 2) throw Errors.validation('Name the school the student is moving to.');
    if (destination.length > 200) throw Errors.validation('The school name is too long.');
    const effectiveDate = input.effectiveDate ? new Date(input.effectiveDate) : new Date();
    if (Number.isNaN(effectiveDate.getTime())) throw Errors.validation('The leaving date is not valid.');

    const [student, clearance] = await Promise.all([
      this.prisma.student.findUnique({
        where: { id: input.studentId },
        select: {
          id: true,
          studentCode: true,
          currentLifecycleStatus: true,
          enrollments: { where: { status: { in: OPEN_ENROLLMENT } }, orderBy: { enrolledAt: 'desc' }, take: 1, select: { id: true } },
          transferRequests: { where: { status: { notIn: ['COMPLETED', 'REJECTED', 'CANCELLED'] } }, take: 1, select: { id: true, requestNumber: true } },
        },
      }),
      readClearance(this.prisma, input.studentId, { leavingOn: effectiveDate }),
    ]);
    if (!student) throw Errors.notFound('Student not found.');
    if (hasLeftSchool(student.currentLifecycleStatus)) throw Errors.conflict('This student has already left the school.', 'STUDENT_ALREADY_LEFT');
    const request = student.transferRequests[0];
    if (request && request.id !== transferRequestId) {
      throw Errors.conflict(`Transfer request ${request.requestNumber} of this student is open. Complete, reject or cancel it in Transfers.`, 'TRANSFER_REQUEST_OPEN');
    }
    if (clearance.blocks && input.kind === 'Transfer') throw Errors.conflict(feesOpenMessage(clearance), 'CLEARANCE_REQUIRED');
    if (clearance.policy !== 'Off' && !clearance.exception && clearance.outstandingEtb > 0 && input.clearanceReviewed !== true) {
      throw Errors.conflict(`This student has an open balance of ETB ${clearance.outstandingEtb.toFixed(2)}. Confirm that you reviewed it.`, 'CLEARANCE_REVIEW_REQUIRED');
    }

    const created = await this.create(
      {
        kind: input.kind,
        studentId: student.id,
        enrollmentId: student.enrollments[0]?.id ?? null,
        reason,
        destinationSchool: input.kind === 'Transfer' ? destination : null,
        effectiveDate,
        clearanceJson: { ...clearance } as Prisma.InputJsonObject,
        previousStatus: student.currentLifecycleStatus,
        verifiedByUserId: caller.userId,
      },
      caller,
      transferRequestId,
    );
    this.changed(student.id);
    if ((await readStudentRecordPolicy(this.prisma)).directorApproval === 'Required') void notify(this.prisma, this.realtime, { actor: ActorCode.ACT_03 }, `${input.kind} waiting for approval`, `The Registrar verified the ${input.kind.toLowerCase()} of student ${student.studentCode}. It is waiting in Approvals.`, student.id);
    return { id: created.id, status: created.status };
  }

  /**
   * Registrar: verifies Grade 12 completion of the chosen students. Each is reported. With `finalize` they graduate at
   * once, unless school policy asks for the Director; then, and without it, they wait for approval.
   */
  async openGraduations(input: { decisionIds: string[]; notes?: string; graduationDate?: string; finalize?: boolean }, caller: Caller) {
    const ids = [...new Set((Array.isArray(input?.decisionIds) ? input.decisionIds : []).map((x) => String(x).trim()))];
    if (ids.length === 0) throw Errors.validation('Choose at least one student.');
    if (ids.length > 100) throw Errors.validation('Send at most 100 students at a time.');
    if (ids.some((id) => !UUID_RE.test(id))) throw Errors.validation('decisionIds must be UUIDs.');
    const graduationDate = input.graduationDate ? new Date(input.graduationDate) : new Date();
    if (Number.isNaN(graduationDate.getTime()) || graduationDate.getTime() > Date.now()) throw Errors.validation('The graduation date must be today or earlier.');
    const { directorApproval } = await readStudentRecordPolicy(this.prisma);
    const finalize = input.finalize === true && directorApproval === 'Optional';
    const decisions = await this.prisma.annualAcademicDecision.findMany({
      where: { id: { in: ids } },
      take: 100,
      select: { id: true, studentId: true, student: { select: { studentCode: true, person: { select: { firstName: true, middleName: true, lastName: true } } } } },
    });
    const results = [];
    for (let i = 0; i < ids.length; i += 10) {
      results.push(
        ...(await Promise.all(
          ids.slice(i, i + 10).map(async (id) => {
            const d = decisions.find((x) => x.id === id);
            const p = d?.student.person;
            const who = {
              decisionId: id,
              studentId: d?.studentId ?? null,
              studentCode: d?.student.studentCode ?? null,
              studentName: p ? [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ') : null,
            };
            try {
              const { decision, issues } = await this.graduationIssues(id);
              if (issues.length > 0) return { ...who, success: false, outcome: null, reason: issues.join(' ') };
              const clearance = await readClearance(this.prisma, decision!.studentId);
              if (clearance.blocks) return { ...who, success: false, outcome: null, reason: feesOpenMessage(clearance) };
              if (input.graduationDate && graduationDate < decision!.studentEnrollment.enrolledAt) {
                return { ...who, success: false, outcome: null, reason: 'The graduation date is before the student was registered in Grade 12.' };
              }
              const opened = await this.create(
                {
                  kind: 'Graduation',
                  studentId: decision!.studentId,
                  enrollmentId: decision!.studentEnrollmentId,
                  annualDecisionId: id,
                  reason: String(input.notes ?? '').trim().slice(0, 1000) || 'Grade 12 completed',
                  effectiveDate: graduationDate,
                  clearanceJson: { ...clearance } as Prisma.InputJsonObject,
                  previousStatus: decision!.student.currentLifecycleStatus,
                  verifiedByUserId: caller.userId,
                },
                caller,
              );
              if (finalize) await this.decide(opened.id, 'Approved', undefined, caller);
              return { ...who, success: true, outcome: finalize ? 'Graduated' : 'SentForApproval', reason: null };
            } catch (err) {
              // A rule the Registrar can act on is this student's reason; anything else stops the request.
              if ((err as { subCode?: string }).subCode !== 'CASE_ALREADY_OPEN') throw err;
              return { ...who, success: false, outcome: null, reason: (err as Error).message };
            }
          }),
        )),
      );
    }
    const succeeded = results.filter((r) => r.success).length;
    if (succeeded > 0) {
      this.changed();
      if (directorApproval === 'Required') void notify(this.prisma, this.realtime, { actor: ActorCode.ACT_03 }, 'Graduation waiting for approval', `The Registrar verified ${succeeded} Grade 12 ${succeeded === 1 ? 'student' : 'students'} for graduation. They are waiting in Approvals.`);
    }
    return { requested: ids.length, succeeded, failed: ids.length - succeeded, results };
  }

  /** For the Registrar's check before approving. */
  async graduationCheck(decisionId: string) {
    const { decision, issues } = await this.graduationIssues(decisionId);
    if (!decision) throw Errors.notFound('The annual decision was not found.');
    return { studentId: decision.studentId, issues, clearance: await readClearance(this.prisma, decision.studentId) };
  }

  /** What still stands between a student and graduation; empty when Grade 12 is complete, passed and approved. */
  private async graduationIssues(decisionId: string) {
    const decision = await this.prisma.annualAcademicDecision.findUnique({
      where: { id: decisionId },
      include: {
        grade: { select: { gradeNumber: true } },
        student: { select: { currentLifecycleStatus: true, transferRequests: { where: { status: { notIn: ['COMPLETED', 'REJECTED', 'CANCELLED'] } }, take: 1, select: { requestNumber: true } } } },
        studentEnrollment: { select: { id: true, academicYearId: true, gradeId: true, status: true, enrolledAt: true } },
        supplementaryExams: { where: { status: { in: ['Authorized', 'Scheduled', 'Completed'] } }, select: { id: true }, take: 1 },
      },
    });
    if (!decision) return { decision: null, issues: ['The annual decision was not found.'] };
    const issues: string[] = [];
    if (decision.grade.gradeNumber !== 12) issues.push('Only Grade 12 students graduate.');
    if (decision.status === 'Graduated') issues.push('The student has already graduated.');
    else if (decision.decisionOutcome === 'Pending') issues.push('Results are not complete yet.');
    else if (decision.decisionOutcome !== 'Pass' || decision.status !== 'Passed') issues.push('The student did not meet the passing requirements.');
    if (decision.supplementaryExams.length > 0) issues.push('A supplementary examination is still open.');
    if (decision.student.transferRequests[0]) issues.push(`Transfer request ${decision.student.transferRequests[0].requestNumber} is still open.`);
    if (hasLeftSchool(decision.student.currentLifecycleStatus) && decision.status !== 'Graduated') issues.push('The student has left the school.');
    if (issues.length === 0) {
      // The published register itself, so a mark withdrawn after the decision is noticed.
      const { row } = await this.yearResults.forEnrollment(decision.studentEnrollment);
      if (!row?.yearly.complete || row.yearly.average === null) issues.push('Grade 12 results of both semesters are not all published.');
    }
    return { decision, issues };
  }

  private async create(data: Prisma.StudentStatusCaseUncheckedCreateInput, caller: Caller, transferRequestId?: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const row = await tx.studentStatusCase.create({ data });
        if (transferRequestId) {
          const linked = await tx.studentTransferRequest.updateMany({ where: { id: transferRequestId, status: 'APPROVED', statusCaseId: null }, data: { statusCaseId: row.id } });
          if (linked.count !== 1) throw Errors.conflict('The transfer request was changed by someone else. Refresh and try again.', 'INVALID_TRANSFER_TRANSITION');
        }
        await this.audit.log(
          {
            actorUserId: caller.userId,
            actorCode: caller.actorCode,
            action: `STUDENT_${data.kind.toUpperCase()}_VERIFIED`,
            entityType: 'StudentStatusCase',
            entityId: row.id,
            reason: data.reason,
            afterState: { studentId: data.studentId, kind: data.kind, status: 'PendingApproval', destinationSchool: data.destinationSchool ?? null },
          },
          tx,
        );
        return row;
      });
    } catch (err) {
      if (uniqueViolation(err)) throw Errors.conflict('A transfer, withdrawal or graduation of this student is already waiting for approval.', 'CASE_ALREADY_OPEN');
      throw err;
    }
  }

  /** Registrar or Director, by school policy: approves or rejects. Registrar: takes back a case that is still waiting. */
  async decide(caseId: string, outcome: 'Approved' | 'Rejected' | 'Cancelled', note: string | undefined, caller: Caller) {
    const cleaned = String(note ?? '').trim().slice(0, 1000) || null;
    if (outcome === 'Rejected' && (cleaned?.length ?? 0) < 5) throw Errors.validation('Write why the case is rejected (at least 5 characters).');
    const found = await this.prisma.studentStatusCase.findUnique({ where: { id: caseId } });
    if (!found) throw Errors.notFound('Case not found.');
    if (outcome !== 'Cancelled') await assertMayFinalize(this.prisma, caller.actorCode);
    if (outcome === 'Approved' && found.kind === 'Graduation') {
      const { issues } = await this.graduationIssues(found.annualDecisionId!);
      if (issues.length > 0) throw Errors.conflict(`Graduation cannot be approved. ${issues.join(' ')}`, 'GRADUATION_REQUIREMENTS_NOT_MET');
    }
    if (outcome === 'Approved' && found.kind !== 'Withdrawal') {
      // Checked again: a payment may have been refunded since the Registrar verified it.
      const clearance = await readClearance(this.prisma, found.studentId, found.kind === 'Transfer' ? { leavingOn: found.effectiveDate } : {});
      if (clearance.blocks) throw Errors.conflict(feesOpenMessage(clearance), 'CLEARANCE_REQUIRED');
    }
    const policy = await readStudentRecordPolicy(this.prisma);

    const student = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const taken = await tx.studentStatusCase.updateMany({
        where: { id: caseId, status: 'PendingApproval' },
        data: { status: outcome, decidedByUserId: caller.userId, decidedAt: now, decisionNote: cleaned },
      });
      if (taken.count !== 1) throw Errors.conflict('This case was already decided.', 'CASE_ALREADY_DECIDED');
      const before = await tx.student.findUniqueOrThrow({ where: { id: found.studentId }, select: { id: true, personId: true, studentCode: true, currentLifecycleStatus: true } });
      let after = before.currentLifecycleStatus;
      if (outcome === 'Approved') {
        if (hasLeftSchool(before.currentLifecycleStatus)) throw Errors.conflict('This student has already left the school.', 'STUDENT_ALREADY_LEFT');
        after = found.kind === 'Graduation' ? 'Graduated' : found.kind === 'Transfer' ? 'Transferred_Out' : 'Withdrawn';
        if (found.kind === 'Graduation') await this.graduate(tx, found, caller, now);
        else await this.leave(tx, found);
        if (found.kind === 'Transfer') {
          const cancelledMonths = await cancelLaterMonthsTx(tx, { studentId: found.studentId, leavingOn: found.effectiveDate, userId: caller.userId });
          if (cancelledMonths.length > 0) {
            await tx.studentStatusCase.update({ where: { id: caseId }, data: { clearanceJson: { ...(found.clearanceJson as Prisma.JsonObject), cancelledMonths } as unknown as Prisma.InputJsonObject } });
          }
        }
        await tx.student.update({ where: { id: before.id }, data: { currentLifecycleStatus: after } });
        await tx.$executeRaw`
          UPDATE digital_id_card SET status = 'Revoked', revoked_at = ${now}, revoked_reason = ${`Student ${after === 'Graduated' ? 'graduated' : 'left the school'}`}, updated_at = ${now}
          WHERE status = 'Active' AND student_enrollment_id IN (SELECT id FROM student_enrollment WHERE student_id = ${before.id}::uuid)`;
        if (policy.formerPortalAccess === 'Close') {
          await tx.userAccount.updateMany({ where: { personId: before.personId, status: 'Active', person: { employee: { is: null } } }, data: { status: 'Archived' } });
        }
        if (found.kind === 'Graduation') {
          const { academicYearId } = await tx.studentEnrollment.findUniqueOrThrow({ where: { id: found.enrollmentId! }, select: { academicYearId: true } });
          const academicYear = await tx.academicYear.findUniqueOrThrow({ where: { id: academicYearId }, select: { name: true, code: true } });
          await emitStudentNewsTx(tx, [{ studentEnrollmentId: found.enrollmentId!, news: 'GraduationApproved', caseId, yearName: academicYear.name || academicYear.code }]);
        }
      }
      const requested = found.kind === 'Transfer' && (await this.closeTransferRequest(tx, found, outcome, caller, now));
      await this.audit.log(
        {
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          action: `STUDENT_${found.kind.toUpperCase()}_${outcome.toUpperCase()}`,
          entityType: 'StudentStatusCase',
          entityId: caseId,
          reason: cleaned ?? undefined,
          beforeState: { status: 'PendingApproval', studentStatus: before.currentLifecycleStatus },
          afterState: { status: outcome, studentStatus: after, studentCode: before.studentCode },
        },
        tx,
      );
      return { ...before, status: after, requested };
    });

    this.changed(found.studentId);
    void notify(
      this.prisma,
      this.realtime,
      { userIds: [found.verifiedByUserId].filter((id) => id !== caller.userId) },
      `${found.kind} ${outcome.toLowerCase()}`,
      `The ${found.kind.toLowerCase()} of student ${student.studentCode} was ${outcome.toLowerCase()}.${cleaned ? ` Note: ${cleaned}` : ''}`,
      found.studentId,
    );
    // Graduations and requested transfers are announced by the event saved with them.
    if (outcome === 'Approved' && found.kind !== 'Graduation' && !student.requested) {
      const family = await familyAccounts(this.prisma, found.studentId).catch(() => []);
      void notify(
        this.prisma,
        this.realtime,
        { userIds: family },
        `${found.kind} approved`,
        `The ${found.kind.toLowerCase()} was approved. All academic records are kept, and an official transcript can still be requested.`,
        found.studentId,
      );
    }
    return { id: caseId, status: outcome, studentStatus: student.status };
  }

  /** The family's request behind a transfer: finished with it, or free again when the case was not approved. */
  private async closeTransferRequest(tx: Prisma.TransactionClient, c: { id: string }, outcome: string, caller: Caller, now: Date): Promise<boolean> {
    const request = await tx.studentTransferRequest.findUnique({ where: { statusCaseId: c.id } });
    if (!request) return false;
    const approved = outcome === 'Approved';
    await tx.studentTransferRequest.update({
      where: { id: request.id },
      data: approved ? { status: 'COMPLETED', closedByUserId: caller.userId, closedAt: now } : { statusCaseId: null },
    });
    if (approved) {
      await this.audit.log(
        { actorUserId: caller.userId, actorCode: caller.actorCode, action: 'TRANSFER_COMPLETED', entityType: 'StudentTransferRequest', entityId: request.id, beforeState: { status: request.status }, afterState: { status: 'COMPLETED', requestNumber: request.requestNumber, destinationSchool: request.destinationSchool } },
        tx,
      );
      await emitStudentNewsTx(tx, [{ studentEnrollmentId: request.enrollmentId, news: 'TransferCompleted', transferRequestId: request.id, destinationSchool: request.destinationSchool }]);
    }
    return approved;
  }

  private async leave(tx: Prisma.TransactionClient, c: { studentId: string; kind: string; enrollmentId: string | null; reason: string; destinationSchool: string | null; effectiveDate: Date; verifiedByUserId: string }) {
    const enrollment = c.enrollmentId ? await tx.studentEnrollment.findUnique({ where: { id: c.enrollmentId }, select: { academicYearId: true } }) : null;
    const reason = c.kind === 'Transfer' ? `Transferred to ${c.destinationSchool}: ${c.reason}` : c.reason;
    await tx.studentWithdrawal.create({
      data: {
        studentId: c.studentId,
        academicYearId: enrollment?.academicYearId ?? null,
        enrollmentId: c.enrollmentId,
        withdrawalDate: c.effectiveDate,
        reason,
        recordedByUserId: c.verifiedByUserId,
      },
    });
    await tx.student.update({ where: { id: c.studentId }, data: { withdrawalDate: c.effectiveDate, withdrawalReason: reason, withdrawnByUserId: c.verifiedByUserId } });
    // Completed years keep their status: only the enrollment still open ends here.
    await tx.studentEnrollment.updateMany({
      where: { studentId: c.studentId, status: { in: OPEN_ENROLLMENT } },
      data: { status: c.kind === 'Transfer' ? 'TransferredOut' : 'Withdrawn' },
    });
  }

  private async graduate(tx: Prisma.TransactionClient, c: { annualDecisionId: string | null; enrollmentId: string | null; reason: string; effectiveDate: Date }, caller: Caller, now: Date) {
    const done = await tx.annualAcademicDecision.updateMany({
      where: { id: c.annualDecisionId!, status: 'Passed', decisionOutcome: 'Pass', progressionEnrollmentId: null },
      data: { status: 'Graduated', progressionStatus: 'Graduated', progressedByUserId: caller.userId, progressedAt: now, progressionNotes: c.reason },
    });
    if (done.count !== 1) throw Errors.conflict('The results changed since the Registrar verified them.', 'GRADUATION_REQUIREMENTS_NOT_MET');
    await tx.studentEnrollment.update({ where: { id: c.enrollmentId! }, data: { status: 'Completed', graduatedAt: c.effectiveDate } });
  }

  private changed(studentId?: string) {
    for (const domain of ['registrar', 'students', 'results', 'academics', 'parents'] as const) {
      this.realtime?.publish({ domain, action: 'STUDENT_CASE_UPDATED', ...(studentId ? { targetStudentId: studentId } : {}) });
    }
  }
}
