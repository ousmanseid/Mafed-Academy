import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { PrivateStorageAdapter } from '../storage/private-storage.adapter.js';
import { FileValidationService } from '../storage/file-validation.service.js';
import { ClamavScannerService } from '../storage/clamav-scanner.service.js';
import { DocumentReader, UnreadableFileError } from './document-reader.js';
import {
  conclude,
  contentChecks,
  type AuthenticationStatus,
  type CheckSubject,
  type DocumentCheck,
  type ExtractedField,
} from './document-checks.js';

export interface DocumentAuthenticationView {
  status: 'Processing' | AuthenticationStatus;
  method: string;
  summary: string | null;
  checks: DocumentCheck[];
  extracted: ExtractedField[];
  checkedAt: Date | null;
  /** Earlier runs, newest first. */
  history: Array<{ status: string; summary: string | null; trigger: string; checkedAt: Date }>;
}

interface DocumentRow {
  id: string;
  requirementCode: string;
  fileId: string;
  storageKey: string;
  filename: string;
  mimeType: string;
  sha256: string;
  applicationId: string;
  applicantEmail: string | null;
  studentName: string | null;
  personal: Record<string, unknown> | null;
  guardian: Record<string, unknown> | null;
  marks: number[] | null;
}

/** A run left "Processing" this long belongs to a server that stopped. */
const ABANDONED_AFTER_MINUTES = 5;
const ANNOUNCE_EVERY_MS = 30_000;
const SWEEP_DELAYS_MS = [5_000, (ABANDONED_AFTER_MINUTES + 1) * 60_000];

/**
 * Checks every application document by itself: file, readability, type of document, and its content against the
 * application. One document at a time, in the background. A document that passes needs no manual inspection; any other
 * outcome is left to the Admission Officer, who alone approves or rejects the application.
 */
@Injectable()
export class DocumentAuthenticationService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(DocumentAuthenticationService.name);
  private readonly queue: string[] = [];
  private readonly timers: Array<ReturnType<typeof setTimeout>> = [];
  private working = false;
  /** Applications whose documents were checked and whose readers have not been told yet. */
  private readonly checkedApplications = new Set<string>();
  private announcedAt = 0;
  private stopped = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly realtime: RealtimeService,
    private readonly storage: PrivateStorageAdapter,
    private readonly validation: FileValidationService,
    private readonly scanner: ClamavScannerService,
    private readonly reader: DocumentReader,
  ) {}

  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV === 'test') return;
    for (const delay of SWEEP_DELAYS_MS) {
      const timer = setTimeout(() => void this.recover().catch((err) => this.report('Recovery of document checks', err)), delay);
      timer.unref();
      this.timers.push(timer);
    }
  }

  onModuleDestroy(): void {
    this.stopped = true;
    this.timers.forEach(clearTimeout);
  }

  /** Starts the checks of an application's documents that were never checked. Never delays or fails the caller. */
  checkNewDocuments(applicationId: string): void {
    void this.start(applicationId, null, 'Upload', null).catch((err) => this.report(`Checks of application ${applicationId}`, err));
  }

  /** "Check again", asked by an officer. */
  async checkAgain(applicationId: string, documentId: string, userId: string): Promise<void> {
    const [document] = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM application_document WHERE id = ${documentId}::uuid AND application_id = ${applicationId}::uuid`;
    if (!document) throw Errors.notFound('This document was not found.');
    const started = await this.start(applicationId, documentId, 'Officer', userId);
    if (started === 0) throw Errors.conflict('This document is already being checked.', 'DOCUMENT_CHECK_RUNNING');
  }

  /** Status and summary of the newest check of each open application's documents, for the list. */
  async latestStatuses(): Promise<Map<string, DocumentAuthenticationView>> {
    try {
      const rows = await this.prisma.$queryRaw<Array<{ documentId: string; status: string; method: string; summary: string; finishedAt: Date | null }>>`
        SELECT DISTINCT ON (da.application_document_id) da.application_document_id AS "documentId", da.status, da.method, da.summary, da.finished_at AS "finishedAt"
        FROM document_authentication da
        JOIN application_document ad ON ad.id = da.application_document_id
        JOIN application a ON a.id = ad.application_id
        WHERE a.status NOT IN ('Draft', 'Enrolled', 'Rejected', 'Withdrawn')
        ORDER BY da.application_document_id, da.created_at DESC`;
      return new Map(
        rows.map((r) => [
          r.documentId,
          { status: r.status, method: r.method, summary: r.summary, checkedAt: r.finishedAt, checks: [], extracted: [], history: [] } as unknown as DocumentAuthenticationView,
        ]),
      );
    } catch (err) {
      this.report('Reading document checks', err);
      return new Map();
    }
  }

  /** Latest result per document. Without an application: every application still waiting for a decision. */
  async latest(applicationId: string): Promise<Map<string, DocumentAuthenticationView>> {
    try {
      const rows = await this.prisma.$queryRaw<Array<{ documentId: string; runs: any[] }>>`
        SELECT da.application_document_id AS "documentId",
               json_agg(json_build_object(
                 'status', da.status, 'method', da.method, 'summary', da.summary, 'trigger', da.trigger,
                 'checks', da.checks_json, 'extracted', da.extracted_json,
                 'createdAt', da.created_at, 'finishedAt', da.finished_at
               ) ORDER BY da.created_at DESC) AS runs
        FROM document_authentication da
        JOIN application_document ad ON ad.id = da.application_document_id
        WHERE ad.application_id = ${applicationId}::uuid
        GROUP BY da.application_document_id`;
      return new Map(
        rows.map(({ documentId, runs }) => {
          const [now, ...earlier] = runs;
          return [
            documentId,
            {
              status: now.status,
              method: now.method,
              summary: now.summary,
              checks: now.checks ?? [],
              extracted: now.extracted ?? [],
              checkedAt: now.finishedAt,
              history: earlier.map((r) => ({ status: r.status, summary: r.summary, trigger: r.trigger, checkedAt: r.finishedAt ?? r.createdAt })),
            },
          ];
        }),
      );
    } catch (err) {
      // The officer can still open the application and check the documents by hand.
      this.report('Reading document checks', err);
      return new Map();
    }
  }

  private async start(applicationId: string | null, documentId: string | null, trigger: string, userId: string | null): Promise<number> {
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
      INSERT INTO document_authentication (id, application_document_id, document_file_id, trigger, requested_by_user_id)
      SELECT gen_random_uuid(), ad.id, ad.document_file_id, ${trigger}, ${userId}::uuid
      FROM application_document ad
      JOIN application a ON a.id = ad.application_id
      WHERE (${applicationId}::uuid IS NULL OR ad.application_id = ${applicationId}::uuid)
        AND CASE WHEN ${documentId}::uuid IS NOT NULL THEN ad.id = ${documentId}::uuid
            ELSE ad.verification_status = 'Pending'
                 AND a.status NOT IN ('Enrolled', 'Rejected', 'Withdrawn')
                 AND NOT EXISTS (SELECT 1 FROM document_authentication d WHERE d.application_document_id = ad.id) END
      ON CONFLICT (application_document_id) WHERE status = 'Processing' DO NOTHING
      RETURNING id`;
    this.queue.push(...rows.map((r) => r.id));
    void this.work();
    return rows.length;
  }

  /** Documents uploaded before this feature, and runs interrupted by a restart. */
  private async recover(): Promise<void> {
    const abandoned = await this.prisma.$queryRaw<Array<{ id: string }>>`
      UPDATE document_authentication SET created_at = now()
      WHERE status = 'Processing' AND created_at < now() - make_interval(mins => ${ABANDONED_AFTER_MINUTES}::int)
        AND NOT (id = ANY(${this.queue}::uuid[]))
      RETURNING id`;
    this.queue.push(...abandoned.map((r) => r.id));
    await this.start(null, null, 'Recovery', null);
  }

  private async work(): Promise<void> {
    if (this.working) return;
    this.working = true;
    try {
      while (!this.stopped && this.queue.length > 0) {
        const id = this.queue.shift()!;
        await this.run(id).catch((err) => this.report(`Document check ${id}`, err));
        this.announce(this.queue.length === 0);
      }
    } finally {
      this.working = false;
      this.announce(true);
    }
  }

  /**
   * Tells the open dashboards that results are ready. Each announcement makes every admissions, registrar, finance
   * and director screen load its data again, so a long queue is announced together and not document by document.
   */
  private announce(finished: boolean): void {
    if (this.checkedApplications.size === 0) return;
    if (!finished && Date.now() - this.announcedAt < ANNOUNCE_EVERY_MS) return;
    this.announcedAt = Date.now();
    const applications = [...this.checkedApplications];
    this.checkedApplications.clear();
    for (const targetApplicationId of applications) {
      this.realtime.publish({ domain: 'admissions', action: 'DOCUMENT_CHECKED', targetApplicationId });
    }
  }

  private async run(id: string): Promise<void> {
    const [doc] = await this.prisma.$queryRaw<DocumentRow[]>`
      WITH started AS (UPDATE document_authentication SET started_at = now() WHERE id = ${id}::uuid AND status = 'Processing' RETURNING application_document_id)
      SELECT ad.id, ad.doc_requirement_code AS "requirementCode", df.id AS "fileId", df.storage_key AS "storageKey",
             df.original_filename AS filename, df.mime_type AS "mimeType", df.sha256_hex AS sha256,
             a.id AS "applicationId", a.applicant_email AS "applicantEmail", a.student_name AS "studentName",
             a.personal_info_json AS personal, a.parent_contact_json AS guardian,
             (SELECT array_agg(m.marks::double precision) FROM application_subject_mark m WHERE m.application_id = a.id) AS marks
      FROM started s
      JOIN application_document ad ON ad.id = s.application_document_id
      JOIN document_file df ON df.id = ad.document_file_id
      JOIN application a ON a.id = ad.application_id`;
    if (!doc) return;

    let checks: DocumentCheck[] = [];
    let extracted: ExtractedField[] = [];
    let error: string | null = null;
    try {
      ({ checks, extracted, error } = await this.examine(doc));
    } catch (err) {
      error = String((err as Error)?.message ?? err).slice(0, 1000);
      checks.push({ key: 'completed', label: 'Automatic check', outcome: 'review', detail: 'The automatic check could not be completed.' });
      this.logger.error(`Document check ${id} could not be completed: ${error}`);
    }
    const { status, summary } = conclude(checks);
    await this.finish(id, doc, { status, summary, checks, extracted, error });
  }

  private async examine(doc: DocumentRow): Promise<{ checks: DocumentCheck[]; extracted: ExtractedField[]; error: string | null }> {
    const checks: DocumentCheck[] = [];
    const stop = (check: DocumentCheck, error: string | null = null) => ({ checks: [...checks, check], extracted: [], error });

    let bytes: Buffer;
    try {
      bytes = await this.storage.read(doc.storageKey);
    } catch {
      return stop({ key: 'file', label: 'File', outcome: 'review', detail: 'The uploaded file could not be opened on the server.' }, `Stored file ${doc.storageKey} is missing.`);
    }
    try {
      this.validation.validate(bytes, doc.mimeType, doc.filename);
      checks.push({ key: 'file', label: 'File type and size', outcome: 'passed', detail: 'Accepted.' });
    } catch (err) {
      return stop({ key: 'file', label: 'File type and size', outcome: 'failed', detail: 'The file is not a valid PDF, JPEG or PNG within the size limit.' }, (err as Error).message);
    }

    const stored = doc.sha256.trim();
    const intact = stored.length === 0 ? null : createHash('sha256').update(bytes).digest('hex') === stored;
    checks.push({
      key: 'integrity', label: 'Unchanged since upload',
      outcome: intact === null ? 'review' : intact ? 'passed' : 'failed',
      detail: intact === null ? 'No fingerprint was kept when this file was uploaded.' : intact ? 'The file is the one that was uploaded.' : 'The file is different from the one that was uploaded.',
    });

    if (!this.scanner.isEnabled) {
      checks.push({ key: 'malware', label: 'Virus scan', outcome: 'skipped', detail: 'Not performed: no virus scanner is connected.' });
    } else {
      try {
        await this.scanner.scan(bytes);
        checks.push({ key: 'malware', label: 'Virus scan', outcome: 'passed', detail: 'No virus found.' });
      } catch (err) {
        const infected = (err as { subCode?: string }).subCode === 'MALWARE_DETECTED';
        const check: DocumentCheck = { key: 'malware', label: 'Virus scan', outcome: infected ? 'failed' : 'review', detail: infected ? 'A virus was found. Do not open this file.' : 'The virus scanner did not answer.' };
        if (infected) return stop(check, (err as Error).message);
        checks.push(check);
      }
    }

    checks.push(await this.duplicateCheck(doc));

    try {
      const read = await this.reader.read(this.storage.resolveSafePath(doc.storageKey), doc.mimeType);
      const content = contentChecks(read, subjectOf(doc));
      return { checks: [...checks, ...content.checks], extracted: content.extracted, error: null };
    } catch (err) {
      if (!(err instanceof UnreadableFileError)) throw err;
      return stop({ key: 'readability', label: 'Readable', outcome: 'failed', detail: 'The file is damaged or protected and cannot be opened.' }, err.message);
    }
  }

  private async duplicateCheck(doc: DocumentRow): Promise<DocumentCheck> {
    const label = 'Used only once';
    const same = doc.sha256.trim()
      ? await this.prisma.$queryRaw<Array<{ applicationNumber: string; own: boolean; code: string }>>`
          SELECT a.application_number AS "applicationNumber", a.id = ${doc.applicationId}::uuid AS own, ad.doc_requirement_code AS code
          FROM document_file df
          JOIN application_document ad ON ad.document_file_id = df.id
          JOIN application a ON a.id = ad.application_id
          WHERE df.sha256_hex = ${doc.sha256} AND ad.id <> ${doc.id}::uuid
            AND (a.id = ${doc.applicationId}::uuid OR lower(coalesce(a.applicant_email, '')) <> lower(coalesce(${doc.applicantEmail}::text, '')))
          LIMIT 20`
      : [];
    const twice = same.find((s) => s.own && s.code !== doc.requirementCode);
    if (twice) return { key: 'duplicate', label, outcome: 'review', detail: 'The same file was uploaded for two different documents.' };
    // Brothers and sisters share one guardian, so the guardian's ID may appear in several applications.
    const elsewhere = /GUARDIAN/i.test(doc.requirementCode) ? undefined : same.find((s) => !s.own);
    return elsewhere
      ? { key: 'duplicate', label, outcome: 'review', detail: `The same file is in application ${elsewhere.applicationNumber}.` }
      : { key: 'duplicate', label, outcome: 'passed', detail: 'No other application uses this file.' };
  }

  private async finish(
    id: string,
    doc: DocumentRow,
    r: { status: AuthenticationStatus; summary: string; checks: DocumentCheck[]; extracted: ExtractedField[]; error: string | null },
  ): Promise<void> {
    const saved = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.$executeRaw`
        UPDATE document_authentication
        SET status = ${r.status}, summary = ${r.summary}, checks_json = ${JSON.stringify(r.checks)}::jsonb,
            extracted_json = ${JSON.stringify(r.extracted)}::jsonb, error = ${r.error}, finished_at = now()
        WHERE id = ${id}::uuid AND status = 'Processing'`;
      if (updated === 0) return false;
      // Only the automatic result moves here: a document an officer has decided on keeps that decision.
      await tx.$executeRaw`
        UPDATE application_document ad SET verification_status = ${r.status === 'Verified' ? 'Verified' : 'Pending'}
        WHERE ad.id = ${doc.id}::uuid AND ad.verification_status IN ('Pending', 'Verified')
          AND NOT EXISTS (SELECT 1 FROM document_verification v WHERE v.application_document_id = ad.id)`;
      await this.audit.log(
        {
          entityType: 'ApplicationDocument',
          entityId: doc.id,
          action: 'DOCUMENT_CHECKED',
          eventCategory: 'Admissions',
          reason: r.summary,
          // Outcomes only: what was read from the document stays with the document.
          afterState: { result: r.status, method: 'InternalChecks', applicationId: doc.applicationId, checks: Object.fromEntries(r.checks.map((c) => [c.key, c.outcome])) },
        },
        tx,
      );
      return true;
    });
    if (saved) this.checkedApplications.add(doc.applicationId);
  }

  private report(what: string, err: unknown): void {
    this.logger.error(`${what} failed: ${(err as Error)?.message ?? err}`);
  }
}

function subjectOf(doc: DocumentRow): CheckSubject {
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  const g = doc.guardian ?? {};
  return {
    requirementCode: doc.requirementCode,
    studentName: text(doc.studentName) || text(doc.personal?.fullName),
    guardianName: text(g.fullName) || text(g.guardianName) || text(g.parentName) || text(g.name) || [g.firstName, g.middleName, g.lastName].filter(Boolean).join(' '),
    dateOfBirth: text(doc.personal?.dateOfBirth),
    marks: (doc.marks ?? []).filter((m) => m > 0),
  };
}
