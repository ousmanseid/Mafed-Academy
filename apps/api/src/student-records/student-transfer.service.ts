import { Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { emitStudentNewsTx, type StudentNews } from '../events/student-news-event.js';
import type { SmisSession } from '../auth/session.service.js';
import { closeUnpaidTransferFeeTx, ensureTransferFeeInvoiceTx, isTransferFeePaid, TRANSFER_TRANSCRIPT_FEE_ETB } from '../finance/document-fee.js';
import { StudentCaseService } from '../examinations/student-case.service.js';
import { StudentAcademicResultsService } from '../portals/student-academic-results.service.js';
import { hasLeftSchool, notify, readStudentRecordPolicy } from './student-record-policy.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE = 25;
export const TRANSFER_STATUSES = ['REQUESTED', 'UNDER_REVIEW', 'PAYMENT_PENDING', 'PAYMENT_VERIFIED', 'APPROVED', 'COMPLETED', 'REJECTED', 'CANCELLED'] as const;
type TransferStatus = (typeof TRANSFER_STATUSES)[number];
/** Not yet decided. */
const UNDECIDED: TransferStatus[] = ['REQUESTED', 'UNDER_REVIEW', 'PAYMENT_PENDING', 'PAYMENT_VERIFIED'];
const OPEN: TransferStatus[] = [...UNDECIDED, 'APPROVED'];
type Tx = Prisma.TransactionClient;
type RequestRow = Prisma.StudentTransferRequestGetPayload<object>;

export interface CreateTransferInput {
  studentId?: string;
  destinationSchool: string;
  reason: string;
  /** Asks for the official transfer transcript, which has a document fee. Default: yes. */
  transcript?: boolean;
}

const dayStart = (d: Date) => new Date(d.toISOString().slice(0, 10));
const fullName = (p: { firstName: string; middleName?: string | null; lastName: string }) => [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ');
const text = (value: unknown, label: string, min: number, max: number): string => {
  const clean = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length < min) throw Errors.validation(`${label} needs at least ${min} characters.`);
  if (clean.length > max) throw Errors.validation(`${label} can have at most ${max} characters.`);
  return clean;
};

/**
 * Transfer to another school, asked for by the student or a guardian (or filed by the Registrar for them).
 * Request -> document fee, when the official transcript is asked for -> Registrar approves -> transcript issued ->
 * Registrar completes. Only completing changes the student, through StudentCaseService.
 */
@Injectable()
export class StudentTransferService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly cases: StudentCaseService,
    private readonly results: StudentAcademicResultsService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  async create(input: CreateTransferInput, session: SmisSession) {
    const destinationSchool = text(input?.destinationSchool, 'The name of the new school', 2, 200);
    const reason = text(input?.reason, 'The reason', 10, 1000);
    const transcript = input.transcript !== false;
    if (session.actorCode === ActorCode.ACT_12 && !input.studentId) throw Errors.validation('Choose the student.');
    // Own record, a verified child with academic access, or any student for the Registrar; refused otherwise.
    const studentId = await this.results.resolveStudentForSession(session, input.studentId);
    const student = await this.prisma.student.findUniqueOrThrow({
      where: { id: studentId },
      select: {
        currentLifecycleStatus: true,
        studentCode: true,
        person: { select: { firstName: true, middleName: true, lastName: true } },
        enrollments: { where: { status: { in: ['Active', 'Repeating', 'Pending'] } }, orderBy: { enrolledAt: 'desc' }, take: 1, select: { id: true } },
        statusCases: { where: { status: 'PendingApproval' }, take: 1, select: { kind: true } },
      },
    });
    if (hasLeftSchool(student.currentLifecycleStatus)) throw Errors.conflict('This student has already left the school.', 'STUDENT_ALREADY_LEFT');
    const enrollment = student.enrollments[0];
    if (!enrollment) throw Errors.conflict('This student is not registered in a grade now.', 'NO_ACTIVE_ENROLLMENT');
    if (student.statusCases[0]) throw Errors.conflict(`A ${student.statusCases[0].kind.toLowerCase()} of this student is already being decided.`, 'CASE_ALREADY_OPEN');

    let row: RequestRow;
    try {
      row = await this.prisma.$transaction(
        async (tx) => {
          const [seq] = await tx.$queryRaw<Array<{ n: bigint }>>`SELECT nextval('student_transfer_request_number_seq') AS n`;
          const created = await tx.studentTransferRequest.create({
            data: {
              requestNumber: `TRF-${new Date().getFullYear()}-${String(seq!.n).padStart(6, '0')}`,
              studentId,
              enrollmentId: enrollment.id,
              requestedByUserId: session.userId,
              requesterRole: session.actorCode === ActorCode.ACT_11 ? 'Student' : session.actorCode === ActorCode.ACT_12 ? 'Guardian' : 'Registrar',
              destinationSchool,
              reason,
              transcriptRequested: transcript,
              status: transcript ? 'PAYMENT_PENDING' : 'REQUESTED',
            },
          });
          if (transcript) await this.addTranscriptTx(tx, created, session);
          await this.log(tx, created.id, 'TRANSFER_REQUESTED', session, { afterState: { status: created.status, requestNumber: created.requestNumber, studentId, destinationSchool, transcript } });
          await emitStudentNewsTx(tx, [{ studentEnrollmentId: enrollment.id, news: 'TransferRequested', transferRequestId: created.id, destinationSchool }]);
          return created;
        },
        { timeout: 20_000 },
      );
    } catch (err) {
      if ((err as { code?: string })?.code === 'P2002') throw Errors.conflict('A transfer request of this student is already open.', 'TRANSFER_ALREADY_OPEN');
      throw err;
    }
    this.changed(studentId);
    if (session.actorCode !== ActorCode.ACT_04) {
      void notify(this.prisma, this.realtime, { actor: ActorCode.ACT_04 }, 'New transfer request', `${fullName(student.person)} (${student.studentCode}) asks to transfer to ${destinationSchool}. It is waiting in Transfers.`, studentId);
    }
    return this.one(row.id);
  }

  /** The transcript request with its fee. The invoice is found or created under one lock, so it is billed once. */
  private async addTranscriptTx(tx: Tx, request: { id: string; studentId: string; enrollmentId: string; destinationSchool: string }, session: SmisSession) {
    // Nobody pays for a transcript that would be empty.
    if (!(await tx.publishedResult.findFirst({ where: { studentEnrollment: { studentId: request.studentId } }, select: { id: true } }))) {
      throw Errors.conflict('No results of this student are published yet, so there is nothing to print. Send the request without the transcript; you can ask for it later.', 'NO_RESULTS_TO_PRINT');
    }
    const invoice = await ensureTransferFeeInvoiceTx(tx, { transferRequestId: request.id, studentEnrollmentId: request.enrollmentId, userId: session.userId });
    const open = await tx.documentRequest.findFirst({ where: { studentId: request.studentId, docType: 'TransferTranscript', status: { in: ['Submitted', 'Processing', 'Verified'] } }, select: { id: true } });
    if (!open) {
      const doc = await tx.documentRequest.create({
        data: { studentId: request.studentId, requestedByUserId: session.userId, docType: 'TransferTranscript', purpose: `Transfer to ${request.destinationSchool}`, transferRequestId: request.id },
      });
      await this.audit.log(
        { actorUserId: session.userId, actorCode: session.actorCode, action: 'DOCUMENT_REQUESTED', entityType: 'DocumentRequest', entityId: doc.id, afterState: { status: 'Submitted', studentId: request.studentId, docType: 'TransferTranscript', invoiceNumber: invoice.invoiceNumber } },
        tx,
      );
    }
    return invoice;
  }

  /** The official transcript for a request that was made without it, also after the student has left. */
  async addTranscript(id: string, session: SmisSession) {
    const request = await this.authorized(id, session);
    await this.prisma.$transaction(
      async (tx) => {
        const now = await this.lock(tx, id);
        if (now.transcriptRequested) throw Errors.conflict('The transcript was already asked for.', 'TRANSCRIPT_ALREADY_REQUESTED');
        if (['REJECTED', 'CANCELLED'].includes(now.status)) throw Errors.conflict('This transfer request is closed.', 'TRANSFER_CLOSED');
        const status = ['REQUESTED', 'UNDER_REVIEW'].includes(now.status) ? 'PAYMENT_PENDING' : now.status;
        await tx.studentTransferRequest.update({ where: { id }, data: { transcriptRequested: true, status } });
        await this.addTranscriptTx(tx, now, session);
        await this.log(tx, id, 'TRANSFER_TRANSCRIPT_REQUESTED', session, { beforeState: { status: now.status }, afterState: { status } });
      },
      { timeout: 20_000 },
    );
    this.changed(request.studentId);
    return this.one(id);
  }

  async review(id: string, session: SmisSession) {
    const row = await this.move(id, ['REQUESTED'], session, 'TRANSFER_UNDER_REVIEW', async () => ({ status: 'UNDER_REVIEW', reviewedByUserId: session.userId, reviewedAt: new Date() }));
    this.changed(row.studentId);
    return this.one(id);
  }

  /** Registrar: agrees to the transfer. The student goes on studying here until the transfer is completed. */
  async approve(id: string, body: { effectiveDate?: string; note?: string }, session: SmisSession) {
    const effectiveDate = body?.effectiveDate ? new Date(body.effectiveDate) : dayStart(new Date());
    if (Number.isNaN(effectiveDate.getTime())) throw Errors.validation('The transfer date is not valid.');
    const row = await this.move(
      id,
      ['REQUESTED', 'UNDER_REVIEW', 'PAYMENT_VERIFIED', 'PAYMENT_PENDING'],
      session,
      'TRANSFER_APPROVED',
      async (tx, now) => {
        if (now.transcriptRequested && !(await isTransferFeePaid(tx, id))) {
          throw Errors.conflict(`The document fee of ETB ${TRANSFER_TRANSCRIPT_FEE_ETB} is not paid yet.`, 'DOCUMENT_FEE_UNPAID');
        }
        return { status: 'APPROVED', approvedByUserId: session.userId, approvedAt: new Date(), effectiveDate, decisionNote: body.note?.trim().slice(0, 1000) || null };
      },
      { news: 'TransferApproved' },
    );
    this.changed(row.studentId);
    return this.one(id);
  }

  async reject(id: string, note: string | undefined, session: SmisSession) {
    const why = text(note, 'The reason', 5, 1000);
    const row = await this.close(id, 'REJECTED', why, OPEN, session);
    this.changed(row.studentId);
    return this.one(id);
  }

  /** The family takes it back until it is approved; the Registrar until it is completed. */
  async cancel(id: string, note: string | undefined, session: SmisSession) {
    await this.authorized(id, session);
    const row = await this.close(id, 'CANCELLED', note?.trim().slice(0, 1000) || null, session.actorCode === ActorCode.ACT_04 ? OPEN : UNDECIDED, session);
    this.changed(row.studentId);
    return this.one(id);
  }

  private close(id: string, status: 'REJECTED' | 'CANCELLED', note: string | null, from: TransferStatus[], session: SmisSession) {
    return this.move(
      id,
      from,
      session,
      `TRANSFER_${status}`,
      async (tx, now) => {
        if (now.statusCaseId) throw Errors.conflict('The transfer is waiting for the Director. Take that back first.', 'CASE_ALREADY_OPEN');
        await closeUnpaidTransferFeeTx(tx, id);
        await tx.documentRequest.updateMany({
          where: { transferRequestId: id, status: { in: ['Submitted', 'Processing', 'Verified'] } },
          data: { status: 'Rejected', decidedAt: new Date(), handledByUserId: session.userId, decisionNote: 'The transfer request was closed.' },
        });
        return { status, closedByUserId: session.userId, closedAt: new Date(), decisionNote: note };
      },
      status === 'REJECTED' ? { news: 'TransferRejected', note } : null,
    );
  }

  /** Registrar: the student leaves. Uses the same case as every other leaving, which closes the enrollment and keeps all records. */
  async complete(id: string, body: { clearanceReviewed?: boolean }, session: SmisSession) {
    const request = await this.prisma.studentTransferRequest.findUnique({ where: { id }, include: { statusCase: { select: { status: true } } } });
    if (!request) throw Errors.notFound('Transfer request not found.');
    if (request.status !== 'APPROVED') throw Errors.conflict('Approve the transfer first, or refresh: it was changed.', 'INVALID_TRANSFER_TRANSITION');
    if (request.effectiveDate && request.effectiveDate.getTime() > Date.now()) {
      throw Errors.conflict(`The transfer date is ${request.effectiveDate.toISOString().slice(0, 10)}. Complete it on or after that day.`, 'TRANSFER_DATE_AHEAD');
    }
    let caseId = request.statusCaseId;
    if (!caseId) {
      const opened = await this.cases.openLeaving(
        {
          studentId: request.studentId,
          kind: 'Transfer',
          reason: request.reason,
          destinationSchool: request.destinationSchool,
          effectiveDate: request.effectiveDate?.toISOString(),
          clearanceReviewed: body?.clearanceReviewed,
        },
        session,
        { transferRequestId: id },
      );
      caseId = opened.id;
    }
    if ((await readStudentRecordPolicy(this.prisma)).directorApproval === 'Optional') await this.cases.decide(caseId, 'Approved', undefined, session);
    return this.one(id);
  }

  async list(query: { status?: string; q?: string; page?: string }) {
    const page = Math.max(1, Math.floor(Number(query.page) || 1));
    if (query.status && !TRANSFER_STATUSES.includes(query.status as TransferStatus)) throw Errors.validation('Unknown status.');
    const words = String(query.q ?? '').trim().slice(0, 100).split(/\s+/).filter(Boolean).slice(0, 4);
    const contains = (w: string) => ({ contains: w, mode: 'insensitive' as const });
    const where: Prisma.StudentTransferRequestWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      AND: words.map((w) => ({
        OR: [
          { requestNumber: contains(w) },
          { student: { studentCode: contains(w) } },
          { student: { person: { OR: [{ firstName: contains(w) }, { middleName: contains(w) }, { lastName: contains(w) }] } } },
        ],
      })),
    };
    const [total, rows] = await Promise.all([
      this.prisma.studentTransferRequest.count({ where }),
      this.prisma.studentTransferRequest.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * PAGE, take: PAGE, select: { id: true } }),
    ]);
    return { total, page, pageSize: PAGE, items: await this.rows({ id: { in: rows.map((r) => r.id) } }) };
  }

  /** The requests of one student: their own, a guardian's child, or any student for the school's offices. */
  async ofStudent(session: SmisSession, studentId?: string) {
    const id = await this.results.resolveStudentForSession(session, studentId);
    return { feeEtb: TRANSFER_TRANSCRIPT_FEE_ETB, items: await this.rows({ studentId: id }) };
  }

  private async one(id: string) {
    const [row] = await this.rows({ id });
    if (!row) throw Errors.notFound('Transfer request not found.');
    return row;
  }

  private async rows(where: Prisma.StudentTransferRequestWhereInput) {
    const rows = await this.prisma.studentTransferRequest.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: PAGE,
      include: {
        student: { select: { studentCode: true, currentLifecycleStatus: true, person: { select: { firstName: true, middleName: true, lastName: true } } } },
        enrollment: { select: { gradeId: true, sectionId: true, academicYearId: true } },
        statusCase: { select: { status: true } },
        invoices: { where: { status: { not: 'Cancelled' } }, take: 1, select: { id: true, invoiceNumber: true, status: true } },
        documentRequests: { orderBy: { createdAt: 'desc' }, take: 5, select: { id: true, status: true, officialDocument: { select: { id: true, documentNumber: true, status: true } } } },
      },
    });
    const ids = <T>(xs: Array<T | null>) => [...new Set(xs.filter((x): x is T => x !== null))];
    const [grades, sections, years, users] = await Promise.all([
      this.prisma.grade.findMany({ where: { id: { in: ids(rows.map((r) => r.enrollment.gradeId)) } }, select: { id: true, name: true }, take: PAGE }),
      this.prisma.section.findMany({ where: { id: { in: ids(rows.map((r) => r.enrollment.sectionId)) } }, select: { id: true, name: true }, take: PAGE }),
      this.prisma.academicYear.findMany({ where: { id: { in: ids(rows.map((r) => r.enrollment.academicYearId)) } }, select: { id: true, name: true, code: true }, take: PAGE }),
      this.prisma.userAccount.findMany({
        where: { id: { in: ids(rows.flatMap((r) => [r.requestedByUserId, r.approvedByUserId, r.closedByUserId])) } },
        select: { id: true, person: { select: { firstName: true, middleName: true, lastName: true } } },
        take: 3 * PAGE,
      }),
    ]);
    const who = (id: string | null) => {
      const p = users.find((u) => u.id === id)?.person;
      return p ? fullName(p) : null;
    };
    return rows.map((r) => {
      const year = years.find((y) => y.id === r.enrollment.academicYearId);
      const valid = r.documentRequests.find((d) => d.officialDocument?.status === 'Valid')?.officialDocument;
      const invoice = r.invoices[0];
      return {
        id: r.id,
        requestNumber: r.requestNumber,
        status: r.status as TransferStatus,
        studentId: r.studentId,
        studentCode: r.student.studentCode,
        studentName: fullName(r.student.person),
        studentStatus: r.student.currentLifecycleStatus,
        gradeName: grades.find((g) => g.id === r.enrollment.gradeId)?.name ?? null,
        sectionName: sections.find((s) => s.id === r.enrollment.sectionId)?.name ?? null,
        academicYear: year?.name || year?.code || null,
        destinationSchool: r.destinationSchool,
        reason: r.reason,
        requestedAt: r.createdAt,
        requestedByName: who(r.requestedByUserId),
        requesterRole: r.requesterRole,
        effectiveDate: r.effectiveDate?.toISOString().slice(0, 10) ?? null,
        approvedByName: who(r.approvedByUserId),
        approvedAt: r.approvedAt,
        closedByName: who(r.closedByUserId),
        closedAt: r.closedAt,
        decisionNote: r.decisionNote,
        waitingForDirector: r.status === 'APPROVED' && r.statusCase?.status === 'PendingApproval',
        transcript: r.transcriptRequested
          ? {
              feeEtb: TRANSFER_TRANSCRIPT_FEE_ETB,
              paidAt: r.paidAt,
              invoiceId: invoice?.id ?? null,
              invoiceNumber: invoice?.invoiceNumber ?? null,
              documentId: valid?.id ?? null,
              documentNumber: valid?.documentNumber ?? null,
              openRequestStatus: r.documentRequests.find((d) => ['Submitted', 'Processing', 'Verified'].includes(d.status))?.status ?? null,
            }
          : null,
      };
    });
  }

  private async authorized(id: string, session: SmisSession) {
    const request = await this.prisma.studentTransferRequest.findUnique({ where: { id }, select: { studentId: true } });
    if (!request) throw Errors.notFound('Transfer request not found.');
    await this.results.resolveStudentForSession(session, request.studentId);
    return request;
  }

  private async lock(tx: Tx, id: string): Promise<RequestRow> {
    if (!UUID_RE.test(id)) throw Errors.notFound('Transfer request not found.');
    await tx.$queryRaw`SELECT id FROM student_transfer_request WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await tx.studentTransferRequest.findUnique({ where: { id } });
    if (!row) throw Errors.notFound('Transfer request not found.');
    return row;
  }

  /** One step of the request. The row is locked, so two people cannot decide it at once. */
  private async move(
    id: string,
    from: TransferStatus[],
    session: SmisSession,
    action: string,
    change: (tx: Tx, now: RequestRow) => Promise<Prisma.StudentTransferRequestUncheckedUpdateInput>,
    news?: { news: Extract<StudentNews['news'], 'TransferApproved' | 'TransferRejected'>; note?: string | null } | null,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const now = await this.lock(tx, id);
      if (!from.includes(now.status as TransferStatus)) throw Errors.conflict('This request was changed by someone else, or this step is not possible now. Refresh and try again.', 'INVALID_TRANSFER_TRANSITION');
      const data = await change(tx, now);
      const row = await tx.studentTransferRequest.update({ where: { id }, data });
      await this.log(tx, id, action, session, { reason: (data.decisionNote as string | null) ?? undefined, beforeState: { status: now.status }, afterState: { status: row.status, requestNumber: row.requestNumber } });
      if (news) await emitStudentNewsTx(tx, [{ studentEnrollmentId: row.enrollmentId, transferRequestId: id, destinationSchool: row.destinationSchool, ...news }]);
      return row;
    });
  }

  private log(tx: Tx, id: string, action: string, session: SmisSession, extra: { reason?: string; beforeState?: object; afterState?: object }) {
    return this.audit.log({ actorUserId: session.userId, actorCode: session.actorCode, action, entityType: 'StudentTransferRequest', entityId: id, ...extra } as Parameters<AuditLogService['log']>[0], tx);
  }

  private changed(studentId: string) {
    for (const domain of ['registrar', 'students', 'parents', 'finance'] as const) this.realtime?.publish({ domain, action: 'TRANSFER_REQUEST_UPDATED', targetStudentId: studentId });
  }
}
