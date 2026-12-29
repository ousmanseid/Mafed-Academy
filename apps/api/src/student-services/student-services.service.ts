import { Injectable, Logger, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { FileDownloadService } from '../storage/file-download.service.js';
import { filterRecipientsByPreference } from '../notification-preferences/notification-preference.policy.js';
import type { SmisSession } from '../auth/session.service.js';
import { ActorCode, Errors } from '@mafed/shared';
import { closeUnpaidDocumentFeeTx, documentFeeState, ensureDocumentFeeInvoiceTx, TRANSCRIPT_FEE_ETB } from '../finance/document-fee.js';
import {
  allowedNextStatuses,
  assertDocumentRequestTransition,
  documentTypeLabel,
  isAcademicDocumentType,
  isDocumentRequestStatus,
  MAX_PURPOSE_LENGTH,
  normalizeNote,
  type AcademicDocumentType,
  type DocumentRequestStatus,
} from './document-request-workflow.js';

export interface CreateLostFoundDto {
  itemTitle: string;
  foundLocation: string;
}

export interface RequestOfficialDocumentDto {
  /** Required for guardians and registry staff; students always request for themselves. */
  studentId?: string;
  docType: AcademicDocumentType;
  /** Optional note: why the document is needed. */
  purpose?: string;
}

export interface DocumentRequestTransitionDto {
  status: DocumentRequestStatus;
  /** Mandatory (min. 5 characters) when rejecting; optional otherwise. */
  note?: string;
  /** Optional issued document (a file uploaded through /files/upload), only when issuing. */
  issuedFileId?: string;
}

export interface DocumentRequestListFilters {
  status?: string;
  docType?: string;
  /** academic = transcript / certificate / recommendation; inquiry = guardian inquiries. */
  category?: string;
  q?: string;
  studentId?: string;
  page?: number | string;
  pageSize?: number | string;
}

/** Actors who see and decide every request: Super Admin, Admin, Registrar. */
const REGISTRY_ACTORS = new Set<string>([ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_04]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RequestScope =
  | { kind: 'all' }
  | { kind: 'own'; userId: string }
  | { kind: 'students'; studentIds: string[]; userId: string };

interface DocumentRequestRow {
  id: string;
  studentId: string;
  docType: string;
  status: string;
  requestedByUserId: string;
  [key: string]: unknown;
}

function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; meta?: { code?: string }; message?: string };
  return e?.code === 'P2002' || e?.meta?.code === '23505' || /23505|unique constraint/i.test(e?.message ?? '');
}

/**
 * Enterprise Digital Student Services Auxiliary Service (MOD-14, FR-023)
 * Source Authority: ARCHITECTURE.md, FR-023, TBD-19
 *
 * Manages official document requests, lost & found registry, transport routes, and library resources.
 */
@Injectable()
export class StudentServicesService {
  private readonly logger = new Logger(StudentServicesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly fileDownload?: FileDownloadService,
  ) { }

  // ==========================================================================
  // ACADEMIC DOCUMENT REQUESTS (MOD-14): create, list, detail, decision workflow
  // ==========================================================================

  /** Who the caller may see: every request (registry staff) or only their own / their children's. */
  private async resolveRequestScope(session: SmisSession): Promise<RequestScope> {
    // The Director approves transcripts and certificates, so sees the requests too; only registry staff handle them.
    if (REGISTRY_ACTORS.has(session.actorCode) || session.actorCode === ActorCode.ACT_03) return { kind: 'all' };
    if (session.actorCode === ActorCode.ACT_11) {
      const student = await this.prisma.student.findUnique({
        where: { personId: session.personId },
        select: { id: true },
      });
      return { kind: 'students', studentIds: student ? [student.id] : [], userId: session.userId };
    }
    if (session.actorCode === ActorCode.ACT_12) {
      const links = await this.prisma.parentStudentLink.findMany({
        where: { isActive: true, verificationStatus: 'Verified', guardian: { personId: session.personId } },
        select: { studentId: true },
        take: 50,
      });
      return { kind: 'students', studentIds: links.map((l) => l.studentId), userId: session.userId };
    }
    return { kind: 'own', userId: session.userId };
  }

  private scopeCondition(scope: RequestScope): Prisma.Sql {
    if (scope.kind === 'all') return Prisma.sql`TRUE`;
    if (scope.kind === 'own') return Prisma.sql`dr.requested_by_user_id = ${scope.userId}::uuid`;
    if (scope.studentIds.length === 0) return Prisma.sql`dr.requested_by_user_id = ${scope.userId}::uuid`;
    return Prisma.sql`(dr.student_id = ANY(${scope.studentIds}::uuid[]) OR dr.requested_by_user_id = ${scope.userId}::uuid)`;
  }

  private canSee(scope: RequestScope, row: { studentId: string; requestedByUserId: string }): boolean {
    if (scope.kind === 'all') return true;
    if (row.requestedByUserId === scope.userId) return true;
    return scope.kind === 'students' && scope.studentIds.includes(row.studentId);
  }

  /** Columns of one request row as the docket and the detail panel show it (expects aliases dr, s, p). */
  private static readonly ROW_SELECT = Prisma.sql`
    dr.id,
    dr.student_id AS "studentId",
    s.student_code AS "studentCode",
    trim(concat_ws(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name)) AS "studentName",
    en.grade_name AS "gradeName",
    en.section_name AS "sectionName",
    dr.doc_type AS "docType",
    (dr.doc_type IN ('Transcript', 'GraduationCertificate', 'EnrollmentCertificate', 'Recommendation', 'TransferTranscript')) AS "isAcademicDocument",
    dr.purpose,
    dr.status,
    dr.decision_note AS "decisionNote",
    dr.requested_by_user_id AS "requestedByUserId",
    NULLIF(trim(concat_ws(' ', rp.first_name, NULLIF(rp.middle_name, ''), rp.last_name)), '') AS "requesterName",
    CASE
      WHEN ru.id IS NULL THEN 'Unknown'
      WHEN ru.person_id = s.person_id THEN 'Student'
      WHEN EXISTS (SELECT 1 FROM guardian g WHERE g.person_id = ru.person_id) THEN 'Guardian'
      ELSE 'Staff'
    END AS "requesterRole",
    COALESCE(dr.handled_by_user_id, dr.issued_by_user_id) AS "handledByUserId",
    NULLIF(trim(concat_ws(' ', hp.first_name, NULLIF(hp.middle_name, ''), hp.last_name)), '') AS "handledByName",
    dr.issued_file_id IS NOT NULL AS "hasIssuedFile",
    od.id AS "officialDocumentId",
    od.document_number AS "documentNumber",
    od.status AS "documentStatus",
    fee.id AS "feeInvoiceId",
    fee.total_amount_etb::float8 AS "feeEtb",
    dr.fee_paid_at AS "feePaidAt",
    dr.verified_at AS "verifiedAt",
    dr.created_at AS "createdAt",
    dr.processing_started_at AS "processingStartedAt",
    dr.issued_at AS "issuedAt",
    dr.decided_at AS "decidedAt",
    dr.updated_at AS "updatedAt"`;

  private static readonly ROW_JOINS = Prisma.sql`
    JOIN student s ON s.id = dr.student_id
    JOIN person p ON p.id = s.person_id
    LEFT JOIN user_account ru ON ru.id = dr.requested_by_user_id
    LEFT JOIN person rp ON rp.id = ru.person_id
    LEFT JOIN user_account hu ON hu.id = COALESCE(dr.handled_by_user_id, dr.issued_by_user_id)
    LEFT JOIN person hp ON hp.id = hu.person_id
    LEFT JOIN official_document od ON od.document_request_id = dr.id
    LEFT JOIN invoice fee ON fee.document_request_id = dr.id AND fee.status <> 'Cancelled'
    LEFT JOIN LATERAL (
      SELECT g.name AS grade_name, sec.name AS section_name
        FROM student_enrollment e
        JOIN grade g ON g.id = e.grade_id
        LEFT JOIN section sec ON sec.id = e.section_id
       WHERE e.student_id = dr.student_id
       ORDER BY (e.status = 'Active') DESC, e.enrolled_at DESC
       LIMIT 1
    ) en ON TRUE`;

  /**
   * Lists requests. Registry staff (Registrar, Admin, Super Admin) see every request; students see their
   * own, guardians those of their verified children, anyone else only the ones they filed. Filters, counts
   * per status and the page are computed in one statement.
   */
  async listDocumentRequests(session: SmisSession, filters: DocumentRequestListFilters = {}) {
    const scope = await this.resolveRequestScope(session);
    const page = Math.max(1, Math.floor(Number(filters.page) || 1));
    const pageSize = Math.min(100, Math.max(1, Math.floor(Number(filters.pageSize) || 25)));

    const conds: Prisma.Sql[] = [this.scopeCondition(scope)];
    if (filters.studentId) {
      if (!UUID_RE.test(filters.studentId)) throw Errors.validation('studentId must be a UUID.');
      conds.push(Prisma.sql`dr.student_id = ${filters.studentId}::uuid`);
    }
    if (filters.docType) {
      if (!isAcademicDocumentType(filters.docType)) {
        throw Errors.validation(`Unknown document type '${filters.docType}'.`);
      }
      conds.push(Prisma.sql`dr.doc_type = ${filters.docType}`);
    }
    if (filters.category === 'academic') conds.push(Prisma.sql`dr.doc_type IN ('Transcript', 'GraduationCertificate', 'EnrollmentCertificate', 'Recommendation', 'TransferTranscript')`);
    else if (filters.category === 'inquiry') conds.push(Prisma.sql`dr.doc_type NOT IN ('Transcript', 'GraduationCertificate', 'EnrollmentCertificate', 'Recommendation', 'TransferTranscript')`);
    const q = (filters.q ?? '').trim().slice(0, 100);
    if (q) {
      const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      conds.push(Prisma.sql`(
        s.student_code ILIKE ${like}
        OR concat_ws(' ', p.first_name, p.middle_name, p.last_name) ILIKE ${like}
        OR concat_ws(' ', p.first_name, p.last_name) ILIKE ${like}
      )`);
    }

    let statusCond = Prisma.sql`TRUE`;
    if (filters.status && filters.status !== 'All') {
      if (filters.status === 'Open') statusCond = Prisma.sql`b.status IN ('Submitted', 'Processing', 'Verified')`;
      else if (isDocumentRequestStatus(filters.status)) statusCond = Prisma.sql`b.status = ${filters.status}`;
      else throw Errors.validation(`Unknown status '${filters.status}'.`);
    }

    const rows = await this.prisma.$queryRaw<Array<{ total: number; counts: Record<string, number>; items: unknown[] }>>`
      WITH base AS (
        SELECT dr.id, dr.status, dr.created_at
          FROM document_request dr
          JOIN student s ON s.id = dr.student_id
          JOIN person p ON p.id = s.person_id
         WHERE ${Prisma.join(conds, ' AND ')}
      ),
      counts AS (SELECT status, count(*)::int AS n FROM base GROUP BY status),
      pg AS (
        SELECT b.id FROM base b WHERE ${statusCond}
         ORDER BY b.created_at DESC, b.id
         LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
      )
      SELECT
        (SELECT count(*)::int FROM base b WHERE ${statusCond}) AS total,
        COALESCE((SELECT json_object_agg(status, n) FROM counts), '{}'::json) AS counts,
        COALESCE((
          SELECT json_agg(r ORDER BY r."createdAt" DESC, r.id)
            FROM (
              SELECT ${StudentServicesService.ROW_SELECT}
                FROM pg
                JOIN document_request dr ON dr.id = pg.id
                ${StudentServicesService.ROW_JOINS}
            ) r
        ), '[]'::json) AS items`;

    const result = rows[0] ?? { total: 0, counts: {}, items: [] };
    const counts: Record<string, number> = { Submitted: 0, Processing: 0, Verified: 0, Issued: 0, Rejected: 0 };
    for (const [k, v] of Object.entries(result.counts ?? {})) counts[k] = Number(v) || 0;
    return {
      items: (result.items ?? []).map((r) => this.decorateRow(r as DocumentRequestRow)),
      total: Number(result.total) || 0,
      page,
      pageSize,
      counts,
      scope: scope.kind === 'all' ? 'all' : 'own',
    };
  }

  private decorateRow(row: DocumentRequestRow) {
    return {
      ...row,
      reference: `DOC-${String(row.id).slice(0, 8).toUpperCase()}`,
      docTypeLabel: documentTypeLabel(row.docType),
      // Nobody works on a transcript before its fee is paid.
      allowedNextStatuses: allowedNextStatuses(row.status, row.docType).filter((s) => s === 'Rejected' || !row.feeInvoiceId || row.feePaidAt),
    };
  }

  /** One request with its full history (audit trail). Same visibility rules as the list. */
  async getDocumentRequest(id: string, session: SmisSession) {
    const [scope, rows, history] = await Promise.all([
      this.resolveRequestScope(session),
      this.prisma.$queryRaw<DocumentRequestRow[]>`
        SELECT ${StudentServicesService.ROW_SELECT}
          FROM document_request dr
          ${StudentServicesService.ROW_JOINS}
         WHERE dr.id = ${id}::uuid`,
      this.prisma.$queryRaw<Array<Record<string, unknown>>>`
        SELECT a.id, a.action, a.reason, a.actor_role AS "actorRole", a.created_at AS "createdAt",
               a.before_redacted->>'status' AS "fromStatus", a.after_redacted->>'status' AS "toStatus",
               NULLIF(trim(concat_ws(' ', ap.first_name, NULLIF(ap.middle_name, ''), ap.last_name)), '') AS "actorName"
          FROM audit_log a
          LEFT JOIN user_account au ON au.id = a.actor_user_id
          LEFT JOIN person ap ON ap.id = au.person_id
         WHERE a.target_entity = 'DocumentRequest' AND a.target_id = ${id}
         ORDER BY a.created_at ASC
         LIMIT 50`,
    ]);
    const row = rows[0];
    if (!row || !this.canSee(scope, row)) throw Errors.notFound('Document request not found.');
    return { ...this.decorateRow(row), history };
  }

  /**
   * Files a new academic document request. Students request for themselves; guardians for a verified child
   * they hold academic access for; registry staff on behalf of any student. One open request per student and
   * document type (409 otherwise, also enforced by a partial unique index). An official transcript a family asks for
   * is billed at once; the Registrar gets the request when the fee is paid.
   */
  async requestDocument(dto: RequestOfficialDocumentDto, session: SmisSession) {
    if (!isAcademicDocumentType(dto?.docType)) {
      throw Errors.validation(
        `Invalid document type '${String(dto?.docType)}'. Use Transcript, GraduationCertificate, EnrollmentCertificate or Recommendation.`,
      );
    }
    if (dto.docType === 'TransferTranscript') {
      throw Errors.validation('An official transfer transcript is requested with a transfer request.', undefined, 'USE_TRANSFER_REQUEST');
    }
    const docType = dto.docType;
    const purpose = normalizeNote(dto.purpose, 'Purpose', MAX_PURPOSE_LENGTH);
    const requestedStudentId = typeof dto.studentId === 'string' && dto.studentId.trim() ? dto.studentId.trim() : null;
    if (requestedStudentId && !UUID_RE.test(requestedStudentId)) throw Errors.validation('studentId must be a UUID.');

    const readFacts = (id: string) =>
      Promise.all([
        this.prisma.$queryRaw<Array<{ id: string; name: string; code: string; lifecycle: string }>>`
          SELECT s.id, s.student_code AS code, s.current_lifecycle_status AS lifecycle,
                 trim(concat_ws(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name)) AS name
            FROM student s JOIN person p ON p.id = s.person_id
           WHERE s.id = ${id}::uuid`,
        this.prisma.$queryRaw<Array<{ id: string; status: string }>>`
          SELECT id, status FROM document_request
           WHERE student_id = ${id}::uuid AND doc_type = ${docType}
             AND status IN ('Submitted', 'Processing', 'Verified')
           LIMIT 1`,
      ]);
    // Read together with the guardian link check; used only once the caller is authorized for this student.
    const guardianFacts = session.actorCode === ActorCode.ACT_12 && requestedStudentId ? readFacts(requestedStudentId) : null;
    guardianFacts?.catch(() => undefined);

    let studentId: string;
    if (session.actorCode === ActorCode.ACT_11) {
      const own = await this.prisma.student.findUnique({ where: { personId: session.personId }, select: { id: true } });
      if (!own) throw Errors.notFound('No student record is linked to this account.');
      if (requestedStudentId && requestedStudentId !== own.id) {
        throw Errors.forbidden('Students can request documents only for themselves.');
      }
      studentId = own.id;
    } else if (session.actorCode === ActorCode.ACT_12) {
      if (!requestedStudentId) throw Errors.validation('studentId is required.');
      const link = await this.prisma.parentStudentLink.findFirst({
        where: {
          studentId: requestedStudentId,
          isActive: true,
          verificationStatus: 'Verified',
          guardian: { personId: session.personId },
        },
        select: { academicAccess: true },
      });
      if (!link) throw Errors.notFound('Verified guardian link for this student was not found.');
      if (!link.academicAccess) {
        throw Errors.forbidden('Academic access for this student has not been granted.', 'ACADEMIC_ACCESS_REQUIRED');
      }
      studentId = requestedStudentId;
    } else if (REGISTRY_ACTORS.has(session.actorCode)) {
      if (!requestedStudentId) throw Errors.validation('studentId is required.');
      studentId = requestedStudentId;
    } else {
      throw Errors.forbidden('Your role cannot file academic document requests.');
    }

    const [student, open] = await (guardianFacts ?? readFacts(studentId));
    if (!student[0]) throw Errors.notFound(`Student ${studentId} not found.`);
    if (open[0]) throw this.duplicateRequestError(docType, open[0]);
    if (docType === 'GraduationCertificate' && student[0].lifecycle !== 'Graduated') {
      throw Errors.conflict('A graduation certificate can be requested once the graduation is approved.', 'NOT_GRADUATED');
    }

    const billed = docType === 'Transcript' && !REGISTRY_ACTORS.has(session.actorCode);
    let created: { id: string; createdAt: Date };
    let invoice: { id: string; invoiceNumber: string } | null = null;
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const inserted = await tx.$queryRaw<Array<{ id: string; createdAt: Date }>>`
          INSERT INTO document_request (id, student_id, requested_by_user_id, doc_type, status, purpose, created_at, updated_at)
          VALUES (gen_random_uuid(), ${studentId}::uuid, ${session.userId}::uuid, ${docType}, 'Submitted', ${purpose},
                  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
          RETURNING id, created_at AS "createdAt"`;
        const row = inserted[0]!;
        if (billed) invoice = await this.billTranscriptTx(tx, row.id, studentId, session);
        await this.audit.log(
          {
            actorUserId: session.userId,
            actorCode: session.actorCode,
            action: 'DOCUMENT_REQUESTED',
            entityType: 'DocumentRequest',
            entityId: row.id,
            afterState: { status: 'Submitted', studentId, docType, purpose, ...(invoice ? { invoiceNumber: invoice.invoiceNumber } : {}) },
          },
          tx,
        );
        return row;
      }, { timeout: 20_000 });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw this.duplicateRequestError(docType, { id: '', status: 'Submitted' });
      }
      throw err;
    }

    this.realtime?.publish({ domain: 'registrar', action: 'DOCUMENT_REQUEST_CREATED', targetStudentId: studentId });
    this.realtime?.publish({ domain: 'students', action: 'DOCUMENT_REQUEST_CREATED', targetStudentId: studentId });
    if (billed) this.realtime?.publish({ domain: 'finance', action: 'DOCUMENT_REQUEST_CREATED', targetStudentId: studentId });
    // A billed request is announced to the Registrar when it is paid.
    else void this.notifyRegistrars(
      `New ${documentTypeLabel(docType).toLowerCase()} request`,
      `${student[0].name} (${student[0].code}) requested an ${documentTypeLabel(docType).toLowerCase()}${purpose ? ` — purpose: ${purpose.slice(0, 160)}` : ''
      }. It is waiting in Academic Requests.`,
    );

    return {
      id: created.id,
      reference: `DOC-${created.id.slice(0, 8).toUpperCase()}`,
      studentId,
      studentName: student[0].name,
      studentCode: student[0].code,
      docType,
      docTypeLabel: documentTypeLabel(docType),
      purpose,
      status: 'Submitted' as const,
      createdAt: created.createdAt,
      feeInvoiceId: (invoice as { id: string } | null)?.id ?? null,
      feeEtb: billed ? TRANSCRIPT_FEE_ETB : null,
    };
  }

  private async billTranscriptTx(tx: Prisma.TransactionClient, documentRequestId: string, studentId: string, session: SmisSession) {
    // Nobody pays for a transcript that would be empty.
    if (!(await tx.publishedResult.findFirst({ where: { studentEnrollment: { studentId } }, select: { id: true } }))) {
      throw Errors.conflict('No results of this student are published yet, so there is nothing to print. Ask again when results are published.', 'NO_RESULTS_TO_PRINT');
    }
    const enrollment = await tx.studentEnrollment.findFirstOrThrow({ where: { studentId }, orderBy: { enrolledAt: 'desc' }, select: { id: true } });
    return ensureDocumentFeeInvoiceTx(tx, { documentRequestId }, { studentEnrollmentId: enrollment.id, userId: session.userId });
  }

  private duplicateRequestError(docType: string, open: { id: string; status: string }) {
    return Errors.conflict(
      `An ${documentTypeLabel(docType).toLowerCase()} request for this student is already open${open.id ? ` (DOC-${open.id.slice(0, 8).toUpperCase()}, ${open.status})` : ''
      }. Wait until it is issued or rejected before filing another.`,
      'DUPLICATE_OPEN_REQUEST',
    );
  }

  /**
   * Registrar decision: Submitted → Processing → Issued, or → Rejected with a mandatory reason. The row is
   * locked and updated only from the status it was read in, so two registrars cannot decide the same request.
   */
  async transitionDocumentRequest(id: string, body: DocumentRequestTransitionDto, session: SmisSession) {
    if (!REGISTRY_ACTORS.has(session.actorCode)) {
      throw Errors.forbidden('Only the Registrar or an administrator can decide document requests.');
    }
    const to = body?.status;
    const issuedFileId =
      typeof body?.issuedFileId === 'string' && body.issuedFileId.trim() ? body.issuedFileId.trim() : null;
    if (issuedFileId && !UUID_RE.test(issuedFileId)) throw Errors.validation('issuedFileId must be a UUID.');
    if (issuedFileId && to !== 'Issued') throw Errors.validation('A document file can only be attached when issuing.');

    const outcome = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string; status: string; studentId: string; docType: string; requestedByUserId: string; studentName: string; studentPersonId: string }>
      >`
        SELECT dr.id, dr.status, dr.student_id AS "studentId", dr.doc_type AS "docType",
               dr.requested_by_user_id AS "requestedByUserId", s.person_id AS "studentPersonId",
               trim(concat_ws(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name)) AS "studentName"
          FROM document_request dr
          JOIN student s ON s.id = dr.student_id
          JOIN person p ON p.id = s.person_id
         WHERE dr.id = ${id}::uuid
         FOR UPDATE OF dr`;
      const current = locked[0];
      if (!current) throw Errors.notFound('Document request not found.');

      const note = assertDocumentRequestTransition(current.status, to, body?.note, current.docType);
      const target = to as DocumentRequestStatus;
      if (target === 'Rejected') await closeUnpaidDocumentFeeTx(tx, { documentRequestId: id });
      else if ((await documentFeeState(tx, { documentRequestId: id })) === 'Unpaid') {
        throw Errors.conflict(`The document fee of ETB ${TRANSCRIPT_FEE_ETB} is not paid yet.`, 'DOCUMENT_FEE_UNPAID');
      }

      if (issuedFileId) {
        const file = await tx.$queryRaw<Array<{ scanStatus: string; uploadedByUserId: string | null }>>`
          SELECT scan_status AS "scanStatus", uploaded_by_user_id::text AS "uploadedByUserId"
            FROM document_file WHERE id = ${issuedFileId}::uuid`;
        if (!file[0]) throw Errors.notFound('The attached document file was not found. Upload it again.');
        if (file[0].scanStatus !== 'Clean') throw Errors.validation('The attached document file did not pass screening.');
        if (file[0].uploadedByUserId && file[0].uploadedByUserId !== session.userId && session.actorCode !== ActorCode.ACT_01) {
          throw Errors.forbidden('You can only attach an official document file uploaded by your own account.', 'FILE_OWNERSHIP_MISMATCH');
        }
      }

      const updated = await tx.$queryRaw<Array<{ updatedAt: Date; decisionNote: string | null }>>`
        UPDATE document_request
           SET status = ${target},
               decision_note = ${note}::text, -- note of the latest decision; earlier notes stay in the audit trail
               handled_by_user_id = ${session.userId}::uuid,
               processing_started_at = CASE WHEN ${target} = 'Processing' THEN CURRENT_TIMESTAMP ELSE processing_started_at END,
               issued_by_user_id = CASE WHEN ${target} = 'Issued' THEN ${session.userId}::uuid ELSE issued_by_user_id END,
               issued_at = CASE WHEN ${target} = 'Issued' THEN CURRENT_TIMESTAMP ELSE issued_at END,
               issued_file_id = CASE WHEN ${target} = 'Issued' THEN ${issuedFileId}::uuid ELSE issued_file_id END,
               decided_at = CASE WHEN ${target} IN ('Issued', 'Rejected') THEN CURRENT_TIMESTAMP ELSE decided_at END,
               updated_at = CURRENT_TIMESTAMP
         WHERE id = ${id}::uuid AND status = ${current.status}
         RETURNING updated_at AS "updatedAt", decision_note AS "decisionNote"`;
      if (!updated[0]) {
        throw Errors.conflict('This request was changed by someone else. Refresh and try again.', 'INVALID_DOCUMENT_REQUEST_TRANSITION');
      }

      await this.audit.log(
        {
          actorUserId: session.userId,
          actorCode: session.actorCode,
          action: `DOCUMENT_REQUEST_${target.toUpperCase()}`,
          entityType: 'DocumentRequest',
          entityId: id,
          reason: note ?? undefined,
          beforeState: { status: current.status },
          afterState: { status: target, note, issuedFileId: target === 'Issued' ? issuedFileId : undefined },
        },
        tx,
      );
      return { current, target, note, updatedAt: updated[0].updatedAt, decisionNote: updated[0].decisionNote };
    });

    const { current, target, note } = outcome;
    this.realtime?.publish({ domain: 'registrar', action: 'DOCUMENT_REQUEST_UPDATED', targetStudentId: current.studentId });
    this.realtime?.publish({ domain: 'students', action: 'DOCUMENT_REQUEST_UPDATED', targetStudentId: current.studentId });
    void this.notifyRequester(current, target, note, Boolean(issuedFileId));

    return {
      id,
      status: target,
      previousStatus: current.status,
      decisionNote: outcome.decisionNote,
      hasIssuedFile: target === 'Issued' ? Boolean(issuedFileId) : undefined,
      updatedAt: outcome.updatedAt,
      allowedNextStatuses: allowedNextStatuses(target, current.docType),
    };
  }

  /** Short-lived download link for the issued document, for anyone who may see the request. */
  async getIssuedDocumentLink(id: string, session: SmisSession) {
    const [scope, rows] = await Promise.all([
      this.resolveRequestScope(session),
      this.prisma.$queryRaw<Array<{ studentId: string; requestedByUserId: string; issuedFileId: string | null; status: string }>>`
        SELECT student_id AS "studentId", requested_by_user_id AS "requestedByUserId",
               issued_file_id AS "issuedFileId", status
          FROM document_request WHERE id = ${id}::uuid`,
    ]);
    const row = rows[0];
    if (!row || !this.canSee(scope, row)) throw Errors.notFound('Document request not found.');
    if (row.status !== 'Issued' || !row.issuedFileId) {
      throw Errors.notFound('No document file was attached to this request.');
    }
    if (!this.fileDownload) throw Errors.notFound('Document downloads are not available.');
    const { token, expiresAt } = this.fileDownload.generateSignedToken(row.issuedFileId, 15);
    return {
      fileId: row.issuedFileId,
      expiresAt,
      downloadUrl: `/api/v1/files/${row.issuedFileId}/download?token=${encodeURIComponent(token)}&expiresAt=${expiresAt}`,
    };
  }

  /** In-app notification to every active Registrar. Best effort: the request exists either way. */
  private async notifyRegistrars(title: string, body: string): Promise<void> {
    try {
      const registrars = await this.prisma.userRole.findMany({
        where: { revokedAt: null, role: { code: ActorCode.ACT_04 }, user: { status: 'Active' } },
        select: { userId: true },
        take: 200,
      });
      const recipients = await filterRecipientsByPreference(this.prisma, registrars.map((r) => r.userId), 'Academic');
      if (recipients.length === 0) return;
      await this.prisma.notification.createMany({
        data: recipients.map((recipientUserId) => ({ recipientUserId, category: 'Academic', title, body })),
      });
      this.realtime?.pushNotifications(recipients);
    } catch (err) {
      this.logger.warn(`Registrar notification for a document request failed: ${(err as Error).message}`);
    }
  }

  /** Tells the requester (and the student, when someone else filed it) about a status change. */
  private async notifyRequester(
    req: { id: string; studentId: string; docType: string; requestedByUserId: string; studentName: string; studentPersonId: string },
    status: DocumentRequestStatus,
    note: string | null,
    hasFile: boolean,
  ): Promise<void> {
    try {
      const studentUsers = await this.prisma.userAccount.findMany({
        where: { personId: req.studentPersonId, status: 'Active' },
        select: { id: true },
        take: 2,
      });
      const recipients = await filterRecipientsByPreference(
        this.prisma,
        [req.requestedByUserId, ...studentUsers.map((u) => u.id)],
        'Academic',
      );
      if (recipients.length === 0) return;
      const label = documentTypeLabel(req.docType);
      const ref = `DOC-${req.id.slice(0, 8).toUpperCase()}`;
      const subject = `${label} for ${req.studentName} (${ref})`;
      const title =
        status === 'Processing'
          ? `${label} request in processing`
          : status === 'Issued'
            ? `${label} issued`
            : `${label} request rejected`;
      const body =
        status === 'Processing'
          ? `The Registrar has started processing the request for the ${subject}.${note ? ` Note: ${note}` : ''}`
          : status === 'Issued'
            ? `The ${subject} has been issued.${hasFile ? ' You can download it from your requests page.' : ' Collect it from the Registrar office.'}${note ? ` Note: ${note}` : ''}`
            : `The request for the ${subject} was rejected. Reason: ${note ?? 'not given'}`;
      await this.prisma.notification.createMany({
        data: recipients.map((recipientUserId) => ({
          recipientUserId,
          studentContextId: req.studentId,
          category: 'Academic',
          title,
          body,
        })),
      });
      this.realtime?.pushNotifications(recipients);
    } catch (err) {
      this.logger.warn(`Requester notification for document request ${req.id} failed: ${(err as Error).message}`);
    }
  }

  /**
   * Log a found item in the institutional lost-and-found registry
   */
  async logLostFoundItem(dto: CreateLostFoundDto, loggedByUserId: string) {
    if (!dto.itemTitle || dto.itemTitle.trim().length < 3) {
      throw Errors.validation('Item title must be at least 3 characters.');
    }

    if (!dto.foundLocation || dto.foundLocation.trim().length === 0) {
      throw Errors.validation('Found location is required.');
    }

    return await this.prisma.lostFoundItem.create({
      data: {
        itemTitle: dto.itemTitle.trim(),
        foundLocation: dto.foundLocation.trim(),
        status: 'Logged',
        loggedByUserId,
      },
    });
  }

  /**
   * Claim a lost-and-found item
   */
  async claimLostFoundItem(itemId: string, claimantUserId: string) {
    const item = await this.prisma.lostFoundItem.findUnique({
      where: { id: itemId },
    });

    if (!item) {
      throw Errors.notFound(`Lost & found item ${itemId} not found.`);
    }

    return await this.prisma.lostFoundItem.update({
      where: { id: itemId },
      data: { status: 'Claimed' },
    });
  }

  /**
   * List active lost-and-found items
   */
  async listLostFoundItems(status = 'Logged') {
    return await this.prisma.lostFoundItem.findMany({
      where: { status },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  /**
   * List transport routes
   */
  async listTransportRoutes() {
    return await this.prisma.transportInformation.findMany({
      take: 200,
    });
  }

  /**
   * Search library catalog resources
   */
  async searchLibraryResources(query?: string) {
    return await this.prisma.libraryResource.findMany({
      take: 200,
      where: query
        ? {
          OR: [
            { title: { contains: query, mode: 'insensitive' } },
            { author: { contains: query, mode: 'insensitive' } },
          ],
          isActive: true,
        }
        : { isActive: true },
    });
  }
}
