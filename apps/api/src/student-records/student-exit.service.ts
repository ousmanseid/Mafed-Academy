import { Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import type { SmisSession } from '../auth/session.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { SETTLED_PAYMENT_STATUSES } from '../finance/invoice-builder.js';
import { StudentAcademicResultsService } from '../portals/student-academic-results.service.js';
import { documentTypeLabel, isOfficialDocumentType } from '../student-services/document-request-workflow.js';
import { hasLeftSchool, notify, outstandingFees, POLICY_KEYS, readClearance, readStudentRecordPolicy } from './student-record-policy.js';

const PAGE = 25;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const GRADUATION_STATES = ['eligible', 'not_ready', 'waiting', 'graduated'] as const;
export const FEE_STATES = ['Unpaid', 'Pending', 'Paid', 'Failed', 'Cancelled'] as const;
const FORMER = ['Graduated', 'Transferred_Out', 'Withdrawn'];
interface ListQuery {
  q?: string;
  page?: string;
  yearId?: string;
}

const pageOf = (value: unknown) => Math.max(1, Math.floor(Number(value) || 1));
const NAME = Prisma.sql`concat_ws(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name)`;
/** Every word must be in the name or the student ID. */
function search(q: string | undefined, extra: Prisma.Sql[] = []): Prisma.Sql {
  const words = String(q ?? '').trim().slice(0, 100).split(/\s+/).filter(Boolean).slice(0, 4);
  if (words.length === 0) return Prisma.sql`TRUE`;
  return Prisma.join(
    words.map((w) => {
      const like = `%${w.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      return Prisma.sql`(${Prisma.join([Prisma.sql`s.student_code`, NAME, ...extra].map((column) => Prisma.sql`${column} ILIKE ${like}`), ' OR ')})`;
    }),
    ' AND ',
  );
}
const inYear = (yearId?: string) => {
  if (!yearId) return Prisma.sql`TRUE`;
  if (!UUID_RE.test(yearId)) throw Errors.validation('The academic year is not valid.');
  return Prisma.sql`e.academic_year_id = ${yearId}::uuid`;
};

/** One row per Grade 12 enrollment, with where it stands on the way to graduation. */
const GRADUATION_ROWS = Prisma.sql`
  SELECT e.id AS "enrollmentId", s.id AS "studentId", s.student_code AS "studentCode", ${NAME} AS "studentName",
         sec.name AS "sectionName", COALESCE(NULLIF(ay.name, ''), ay.code) AS "academicYear", ay.start_date AS "yearStart",
         d.id AS "decisionId", d.overall_annual_average::float8 AS "annualAverage", e.graduated_at AS "graduatedAt",
         c.id AS "caseId", c.status AS "caseStatus", c.decided_at AS "approvedAt", c.effective_date AS "graduationDate",
         NULLIF(concat_ws(' ', dp.first_name, dp.last_name), '') AS "approvedByName",
         (SELECT od.id FROM official_document od WHERE od.student_id = s.id AND od.doc_type = 'GraduationCertificate' AND od.status = 'Valid' LIMIT 1) AS "certificateId",
         (SELECT od.id FROM official_document od WHERE od.student_id = s.id AND od.doc_type = 'Transcript' AND od.status = 'Valid'
            AND od.issued_at >= c.decided_at ORDER BY od.issued_at DESC LIMIT 1) AS "transcriptId",
         CASE
           WHEN s.current_lifecycle_status = 'Graduated' THEN CASE WHEN e.graduated_at IS NOT NULL THEN 'graduated' END
           WHEN s.current_lifecycle_status IN ('Transferred_Out', 'Withdrawn', 'Deceased') THEN NULL
           WHEN c.status = 'PendingApproval' THEN 'waiting'
           WHEN d.status = 'Passed' AND d.decision_outcome = 'Pass' AND x.supplementary IS NULL AND x.transfer IS NULL THEN 'eligible'
           WHEN e.status IN ('Active', 'Repeating', 'Pending') THEN 'not_ready'
         END AS state,
         CASE
           WHEN x.transfer IS NOT NULL THEN 'Transfer request ' || x.transfer || ' is open.'
           WHEN x.supplementary IS NOT NULL THEN 'A supplementary examination is still open.'
           WHEN d.id IS NULL OR d.decision_outcome = 'Pending' THEN 'Results of the year are not complete yet.'
           ELSE 'The passing requirements are not met.'
         END AS reason
    FROM student_enrollment e
    JOIN grade g ON g.id = e.grade_id AND g.grade_number = 12
    JOIN student s ON s.id = e.student_id
    JOIN person p ON p.id = s.person_id
    JOIN academic_year ay ON ay.id = e.academic_year_id
    LEFT JOIN section sec ON sec.id = e.section_id
    LEFT JOIN annual_academic_decision d ON d.student_enrollment_id = e.id
    LEFT JOIN LATERAL (
      SELECT * FROM student_status_case sc WHERE sc.enrollment_id = e.id AND sc.kind = 'Graduation' AND sc.status IN ('PendingApproval', 'Approved')
       ORDER BY sc.created_at DESC LIMIT 1) c ON TRUE
    LEFT JOIN user_account du ON du.id = c.decided_by_user_id
    LEFT JOIN person dp ON dp.id = du.person_id
    CROSS JOIN LATERAL (
      SELECT (SELECT 1 FROM supplementary_exam_record r WHERE r.annual_decision_id = d.id AND r.status IN ('Authorized', 'Scheduled', 'Completed') LIMIT 1) AS supplementary,
             (SELECT t.request_number FROM student_transfer_request t WHERE t.student_id = s.id AND t.status NOT IN ('COMPLETED', 'REJECTED', 'CANCELLED') LIMIT 1) AS transfer) x`;

/** Document fee invoices with their state, from the ledger. */
const FEE_ROWS = Prisma.sql`
  SELECT i.id AS "invoiceId", i.invoice_number AS "invoiceNumber", i.issued_at AS "issuedAt", i.total_amount_etb::float8 AS "amountEtb",
         COALESCE(t.request_number, 'DOC-' || upper(left(dq.id::text, 8))) AS "requestNumber", t.destination_school AS "destinationSchool",
         COALESCE(t.status, dq.status) AS "requestStatus", CASE WHEN t.id IS NULL THEN 'Official transcript' ELSE 'Transfer letter and transcript' END AS "documentLabel",
         s.id AS "studentId", s.student_code AS "studentCode", ${NAME} AS "studentName",
         pay.collected::float8 AS "collectedEtb", pay.refunded::float8 AS "refundedEtb",
         CASE
           WHEN i.status = 'Cancelled' THEN 'Cancelled'
           WHEN i.status = 'Paid' THEN 'Paid'
           WHEN pay.waiting THEN 'Pending'
           WHEN pay.attempts > 0 AND pay.collected = 0 THEN 'Failed'
           ELSE 'Unpaid'
         END AS state
    FROM invoice i
    LEFT JOIN student_transfer_request t ON t.id = i.transfer_request_id
    LEFT JOIN document_request dq ON dq.id = i.document_request_id
    JOIN student s ON s.id = COALESCE(t.student_id, dq.student_id)
    JOIN person p ON p.id = s.person_id
    CROSS JOIN LATERAL (
      SELECT count(*) AS attempts,
             COALESCE(bool_or(y.status IN ('Initiated', 'Pending')), FALSE) AS waiting,
             COALESCE(sum(y.amount) FILTER (WHERE y.status IN (${Prisma.join([...SETTLED_PAYMENT_STATUSES, 'Refunded'])})), 0) AS collected,
             COALESCE(sum((SELECT sum(r.amount_etb) FROM refund r WHERE r.payment_id = y.id AND r.status IN ('Approved', 'Processed'))), 0) AS refunded
        FROM payment y WHERE y.invoice_id = i.id) pay`;

/** Graduation, former students and document fees: lists for the offices, and what a former student sees. */
@Injectable()
export class StudentExitService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly results: StudentAcademicResultsService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  async summary() {
    const [graduation, transfers, former, documents, fees, byYear, policy] = await Promise.all([
      this.prisma.$queryRaw<Array<{ k: string; n: number }>>`SELECT state AS k, count(*)::int AS n FROM (${GRADUATION_ROWS}) b WHERE state IS NOT NULL GROUP BY state`,
      this.prisma.$queryRaw<Array<{ k: string; n: number }>>`SELECT status AS k, count(*)::int AS n FROM student_transfer_request GROUP BY status`,
      this.prisma.$queryRaw<Array<{ k: string; n: number }>>`SELECT current_lifecycle_status AS k, count(*)::int AS n FROM student WHERE current_lifecycle_status IN (${Prisma.join(FORMER)}) GROUP BY 1`,
      this.prisma.$queryRaw<Array<{ k: string; n: number }>>`SELECT doc_type AS k, count(*)::int AS n FROM official_document WHERE status = 'Valid' GROUP BY doc_type`,
      this.feeTotals(),
      this.prisma.$queryRaw<Array<{ year: string; graduated: number; transferred: number; withdrawn: number }>>`
        SELECT year, sum(g)::int AS graduated, sum(t)::int AS transferred, sum(w)::int AS withdrawn FROM (
          SELECT COALESCE(NULLIF(ay.name, ''), ay.code) AS year, ay.start_date,
                 (e.graduated_at IS NOT NULL)::int AS g, (e.status = 'TransferredOut')::int AS t, (e.status = 'Withdrawn')::int AS w
            FROM student_enrollment e JOIN academic_year ay ON ay.id = e.academic_year_id
           WHERE e.graduated_at IS NOT NULL OR e.status IN ('TransferredOut', 'Withdrawn')) x
        GROUP BY year, start_date ORDER BY start_date DESC LIMIT 6`,
      readStudentRecordPolicy(this.prisma),
    ]);
    const counts = (rows: Array<{ k: string; n: number }>) => Object.fromEntries(rows.map((r) => [r.k, r.n]));
    return { graduation: counts(graduation), transfers: counts(transfers), former: counts(former), documents: counts(documents), fees, byYear, directorApproval: policy.directorApproval };
  }

  async graduation(query: ListQuery & { state?: string }) {
    const state = query.state ?? 'eligible';
    if (!(GRADUATION_STATES as readonly string[]).includes(state)) throw Errors.validation('Unknown list.');
    const page = pageOf(query.page);
    const rows = await this.prisma.$queryRaw<Array<Record<string, unknown> & { total: number }>>`
      SELECT *, count(*) OVER ()::int AS total FROM (${GRADUATION_ROWS} WHERE ${search(query.q)} AND ${inYear(query.yearId)}) b
       WHERE state = ${state} ORDER BY "yearStart" DESC, "studentName", "enrollmentId" LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`;
    return { page, pageSize: PAGE, total: rows[0]?.total ?? 0, items: rows.map(({ total: _total, yearStart: _yearStart, ...r }) => r) };
  }

  async former(query: ListQuery & { status?: string }) {
    if (query.status && !FORMER.includes(query.status)) throw Errors.validation('Unknown status.');
    const page = pageOf(query.page);
    const rows = await this.prisma.$queryRaw<Array<Record<string, unknown> & { total: number }>>`
      SELECT s.id AS "studentId", s.student_code AS "studentCode", ${NAME} AS "studentName", s.current_lifecycle_status AS status,
             g.name AS "gradeName", COALESCE(NULLIF(ay.name, ''), ay.code) AS "academicYear",
             COALESCE(CASE WHEN s.current_lifecycle_status = 'Graduated' THEN e.graduated_at::date END, c.effective_date, s.withdrawal_date::date) AS "leftOn",
             c.destination_school AS "destinationSchool",
             (SELECT count(*)::int FROM official_document od WHERE od.student_id = s.id AND od.status = 'Valid') AS documents,
             count(*) OVER ()::int AS total
        FROM student s
        JOIN person p ON p.id = s.person_id
        LEFT JOIN LATERAL (SELECT * FROM student_enrollment x WHERE x.student_id = s.id ORDER BY x.enrolled_at DESC LIMIT 1) e ON TRUE
        LEFT JOIN grade g ON g.id = e.grade_id
        LEFT JOIN academic_year ay ON ay.id = e.academic_year_id
        LEFT JOIN LATERAL (SELECT * FROM student_status_case x WHERE x.student_id = s.id AND x.status = 'Approved' ORDER BY x.decided_at DESC LIMIT 1) c ON TRUE
       WHERE s.current_lifecycle_status IN (${Prisma.join(query.status ? [query.status] : FORMER)}) AND ${search(query.q)} AND ${inYear(query.yearId)}
       ORDER BY "leftOn" DESC NULLS LAST, s.id LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`;
    return { page, pageSize: PAGE, total: rows[0]?.total ?? 0, items: rows.map(({ total: _total, ...r }) => r) };
  }

  async documents(query: ListQuery & { type?: string }) {
    if (query.type && !isOfficialDocumentType(query.type)) throw Errors.validation('Unknown document type.');
    const page = pageOf(query.page);
    const rows = await this.prisma.$queryRaw<Array<Record<string, unknown> & { total: number; docType: string }>>`
      SELECT od.id, od.document_number AS "documentNumber", od.doc_type AS "docType", od.status, od.issued_at AS "issuedAt",
             od.revoked_at AS "revokedAt", od.revoked_reason AS "revokedReason", s.id AS "studentId", s.student_code AS "studentCode", ${NAME} AS "studentName",
             NULLIF(concat_ws(' ', ip.first_name, ip.last_name), '') AS "issuedByName", count(*) OVER ()::int AS total
        FROM official_document od
        JOIN student s ON s.id = od.student_id
        JOIN person p ON p.id = s.person_id
        LEFT JOIN user_account iu ON iu.id = od.issued_by_user_id
        LEFT JOIN person ip ON ip.id = iu.person_id
       WHERE ${search(query.q, [Prisma.sql`od.document_number`])} AND ${query.type ? Prisma.sql`od.doc_type = ${query.type}` : Prisma.sql`TRUE`}
       ORDER BY od.issued_at DESC, od.id LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`;
    return { page, pageSize: PAGE, total: rows[0]?.total ?? 0, items: rows.map(({ total: _total, ...r }) => ({ ...r, docTypeLabel: documentTypeLabel(r.docType) })) };
  }

  private async feeTotals() {
    const rows = await this.prisma.$queryRaw<Array<{ state: string; n: number; billed: number; collected: number; refunded: number }>>`
      SELECT state, count(*)::int AS n, sum("amountEtb")::float8 AS billed, sum("collectedEtb")::float8 AS collected, sum("refundedEtb")::float8 AS refunded
        FROM (${FEE_ROWS}) f GROUP BY state`;
    const sum = (pick: (r: (typeof rows)[number]) => number) => Math.round(rows.reduce((s, r) => s + pick(r), 0) * 100) / 100;
    return {
      counts: Object.fromEntries(rows.map((r) => [r.state, r.n])),
      collectedEtb: sum((r) => r.collected - r.refunded),
      refundedEtb: sum((r) => r.refunded),
      waitingEtb: sum((r) => (['Unpaid', 'Pending', 'Failed'].includes(r.state) ? r.billed : 0)),
    };
  }

  /** Finance and the Director: document fees only, apart from every school fee figure. */
  async fees(query: ListQuery & { state?: string }) {
    if (query.state && !(FEE_STATES as readonly string[]).includes(query.state)) throw Errors.validation('Unknown payment state.');
    const page = pageOf(query.page);
    const [totals, rows] = await Promise.all([
      this.feeTotals(),
      this.prisma.$queryRaw<Array<Record<string, unknown> & { invoiceId: string; total: number }>>`
        SELECT *, count(*) OVER ()::int AS total FROM (${FEE_ROWS} WHERE ${search(query.q, [Prisma.sql`i.invoice_number`, Prisma.sql`t.request_number`])}) f
         WHERE ${query.state ? Prisma.sql`state = ${query.state}` : Prisma.sql`TRUE`}
         ORDER BY "issuedAt" DESC, "invoiceId" LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`,
    ]);
    const payments = await this.prisma.payment.findMany({
      where: { invoiceId: { in: rows.map((r) => r.invoiceId) } },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: { id: true, invoiceId: true, provider: true, providerReference: true, amount: true, status: true, createdAt: true, verifiedAt: true, receipt: { select: { id: true, receiptNumber: true } } },
    });
    return {
      page,
      pageSize: PAGE,
      total: rows[0]?.total ?? 0,
      totals,
      items: rows.map(({ total: _total, ...r }) => ({ ...r, payments: payments.filter((p) => p.invoiceId === r.invoiceId).map(({ invoiceId: _invoiceId, amount, ...p }) => ({ ...p, amountEtb: Number(amount) })) })),
    };
  }

  /**
   * One student's leaving and documents: themself, a guardian with academic access, or the school's offices. Results are
   * read by their own pages when asked for.
   */
  async record(session: SmisSession, requested?: string) {
    const studentId = await this.results.resolveStudentForSession(session, requested);
    const [student, grades, years, documents, outstandingEtb] = await Promise.all([
      this.prisma.student.findUniqueOrThrow({
        where: { id: studentId },
        select: {
          id: true,
          studentCode: true,
          currentLifecycleStatus: true,
          person: { select: { firstName: true, middleName: true, lastName: true, dateOfBirth: true, gender: true, primaryPhone: true, primaryEmail: true } },
          enrollments: { orderBy: { enrolledAt: 'desc' }, take: 20, select: { id: true, gradeId: true, academicYearId: true, status: true, graduatedAt: true } },
          statusCases: { where: { status: 'Approved' }, orderBy: { decidedAt: 'desc' }, take: 1, select: { kind: true, destinationSchool: true, effectiveDate: true, decidedAt: true, decidedByUserId: true } },
          parentStudentLinks: { where: { isActive: true, verificationStatus: 'Verified' }, take: 10, select: { relationshipType: true, isPrimary: true, guardian: { select: { person: { select: { firstName: true, middleName: true, lastName: true } } } } } },
        },
      }),
      this.prisma.grade.findMany({ select: { id: true, name: true }, take: 50 }),
      this.prisma.academicYear.findMany({ select: { id: true, name: true, code: true }, take: 100 }),
      this.prisma.officialDocument.findMany({ where: { studentId }, orderBy: { issuedAt: 'desc' }, take: 50, select: { id: true, documentNumber: true, docType: true, status: true, issuedAt: true, revokedAt: true } }),
      outstandingFees(this.prisma, studentId),
    ]);
    const status = student.currentLifecycleStatus;
    const left = hasLeftSchool(status);
    const attended = student.enrollments.map((e) => {
      const year = years.find((y) => y.id === e.academicYearId);
      return { enrollmentId: e.id, grade: grades.find((g) => g.id === e.gradeId)?.name ?? null, academicYear: year?.name || year?.code || null, status: e.status, graduatedAt: e.graduatedAt };
    });
    const last = (status === 'Graduated' && attended.find((e) => e.graduatedAt)) || attended[0] || null;
    const closing = left ? student.statusCases[0] : undefined;
    const approver = closing?.decidedByUserId
      ? (await this.prisma.userAccount.findUnique({ where: { id: closing.decidedByUserId }, select: { person: { select: { firstName: true, lastName: true } } } }))?.person
      : null;
    const nameOf = (p: { firstName: string; middleName?: string | null; lastName: string }) => [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ');
    return {
      studentId,
      studentCode: student.studentCode,
      studentName: nameOf(student.person),
      status,
      left,
      lastGrade: last?.grade ?? null,
      academicYear: last?.academicYear ?? null,
      leftOn: status === 'Graduated' ? last?.graduatedAt ?? closing?.effectiveDate ?? null : closing?.effectiveDate ?? null,
      approvedAt: closing?.decidedAt ?? null,
      approvedByName: approver ? nameOf(approver) : null,
      destinationSchool: closing?.destinationSchool ?? null,
      attended,
      documents: documents.map((d) => ({ ...d, docTypeLabel: documentTypeLabel(d.docType) })),
      outstandingEtb,
      contact: { phone: student.person.primaryPhone, email: student.person.primaryEmail, dateOfBirth: student.person.dateOfBirth, gender: student.person.gender },
      guardians: student.parentStudentLinks.map((l) => ({ name: nameOf(l.guardian.person), relationship: l.relationshipType, isPrimary: l.isPrimary })),
    };
  }

  /**
   * What a student has to pay before leaving, graduating or coming back: for the family and the offices. The Director and
   * the Registrar may name the student by ID.
   */
  async clearance(session: SmisSession, query: { studentId?: string; date?: string; purpose?: string }) {
    const office = session.actorCode !== ActorCode.ACT_11 && session.actorCode !== ActorCode.ACT_12;
    const code = query.studentId?.trim();
    const byCode = office && code && !UUID_RE.test(code) ? await this.prisma.student.findFirst({ where: { studentCode: { equals: code, mode: 'insensitive' } }, select: { id: true } }) : null;
    if (office && code && !UUID_RE.test(code) && !byCode) throw Errors.notFound('No student has this student ID.');
    const studentId = await this.results.resolveStudentForSession(session, byCode?.id ?? code);
    const student = await this.prisma.student.findUniqueOrThrow({ where: { id: studentId }, select: { studentCode: true, currentLifecycleStatus: true, person: { select: { firstName: true, middleName: true, lastName: true } } } });
    const leavingOn = query.date ? new Date(`${query.date.slice(0, 10)}T00:00:00Z`) : null;
    if (leavingOn && Number.isNaN(leavingOn.getTime())) throw Errors.validation('The date is not valid.');
    const purpose = query.purpose === 'Returning' ? 'Returning' as const : 'Leaving' as const;
    return {
      studentId,
      studentCode: student.studentCode,
      studentName: [student.person.firstName, student.person.middleName, student.person.lastName].filter(Boolean).join(' '),
      studentStatus: student.currentLifecycleStatus,
      purpose,
      ...(await readClearance(this.prisma, studentId, { leavingOn, purpose })),
    };
  }

  /** The Director lets a student leave, graduate or come back although fees are open. The fees stay owed. */
  async allowOpenFees(body: { studentId?: string; date?: string; purpose?: string; reason?: string }, session: SmisSession) {
    if (session.actorCode !== ActorCode.ACT_03) throw Errors.forbidden('Only the Director makes this exception.');
    const reason = String(body?.reason ?? '').trim().slice(0, 1000);
    if (reason.length < 10) throw Errors.validation('Write the reason (at least 10 characters).');
    if (!body?.studentId) throw Errors.validation('Choose the student.');
    const now = await this.clearance(session, body);
    if (now.outstandingEtb <= 0) throw Errors.conflict('This student has no open school fees, so no exception is needed.', 'NOTHING_OPEN');
    await this.prisma.$transaction(async (tx) => {
      // The newest one counts; an earlier one for the same purpose is closed.
      await tx.feeClearanceException.updateMany({ where: { studentId: now.studentId, purpose: now.purpose, endedAt: null }, data: { endedAt: new Date() } });
      const row = await tx.feeClearanceException.create({ data: { studentId: now.studentId, purpose: now.purpose, amountEtb: now.outstandingEtb, reason, approvedByUserId: session.userId } });
      await this.audit.log(
        { actorUserId: session.userId, actorCode: session.actorCode, action: 'FEE_CLEARANCE_EXCEPTION', entityType: 'Student', entityId: now.studentId, reason, afterState: { exceptionId: row.id, purpose: now.purpose, amountEtb: now.outstandingEtb } },
        tx,
      );
    });
    this.realtime?.publish({ domain: 'registrar', action: 'FEE_CLEARANCE_EXCEPTION', targetStudentId: now.studentId });
    void notify(this.prisma, this.realtime, { actor: ActorCode.ACT_04 }, 'The Director made a fee exception', `${now.studentName} (${now.studentCode}) may ${now.purpose === 'Returning' ? 'come back' : 'leave'} with ETB ${now.outstandingEtb.toFixed(2)} of school fees open.`, now.studentId);
    return this.clearance(session, body);
  }

  settings() {
    return readStudentRecordPolicy(this.prisma);
  }

  async saveSettings(body: { directorApproval?: string }, session: SmisSession) {
    if (session.actorCode !== ActorCode.ACT_01) throw Errors.forbidden('Only the Super Admin changes this.');
    if (body?.directorApproval !== 'Optional' && body?.directorApproval !== 'Required') throw Errors.validation("directorApproval must be 'Optional' or 'Required'.");
    const before = await this.settings();
    const value = body.directorApproval;
    await this.prisma.$transaction(async (tx) => {
      await tx.systemConfig.upsert({
        where: { key: POLICY_KEYS.directorApproval },
        create: { key: POLICY_KEYS.directorApproval, category: 'students', valueJson: value, updatedByUserId: session.userId },
        update: { valueJson: value, updatedByUserId: session.userId },
      });
      await this.audit.log(
        { actorUserId: session.userId, actorCode: session.actorCode, action: 'STUDENT_EXIT_POLICY_CHANGED', entityType: 'SystemConfig', entityId: POLICY_KEYS.directorApproval, beforeState: { directorApproval: before.directorApproval }, afterState: { directorApproval: value } },
        tx,
      );
    });
    return this.settings();
  }
}
