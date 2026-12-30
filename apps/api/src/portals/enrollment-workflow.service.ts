import { readableBySql } from '../communications/announcement-audience.js';
import { assertMayEnterGrade, priorYearDecision } from '../examinations/next-grade-guard.js';
import { forwardRef, Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { cardVerifyPath } from '../student-services/digital-student-card.service.js';
import * as crypto from 'node:crypto';
import * as argon2 from 'argon2';
import { Prisma } from '@prisma/client';
import { ATTENDANCE_INSTRUCTOR_JOINS } from '../attendance/attendance-course.sql.js';
import { countByStatus, summarizeAttendance, type AttendanceTotals } from '../attendance/attendance-summary.js';
import {
  ActorCode,
  ENROLLMENT_GRADE_POLICY_MESSAGE,
  Errors,
  ETHIOPIAN_PHONE_FORMAT_MESSAGE,
  ethiopianPhoneVariants,
  isEnrollmentGradeNumber,
  isValidEmailFormat,
  normalizeEthiopianPhone,
} from '@mafed/shared';
import { PrismaService, runWithConcurrency } from '../database/prisma.service.js';
import { assertStudying } from '../student-records/student-record-policy.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { AccountService } from '../auth/account.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { PrivateStorageAdapter } from '../storage/private-storage.adapter.js';
import { FileValidationService } from '../storage/file-validation.service.js';
import { ClamavScannerService } from '../storage/clamav-scanner.service.js';
import { DocumentAuthenticationService, type DocumentAuthenticationView } from '../document-authentication/document-authentication.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { getSyncEpoch } from '../common/sync-epoch.js';
import { AcademicRecordsService, type AcademicRecordContext } from './academic-records.service.js';
import {
  planCurriculumCourses,
  previousAcademicYearLabel,
  registerEnrollmentCourses,
} from '../academics/course-enrollment.js';
import {
  GuardianManagementService,
  type GuardianInputDto,
} from '../parents/guardian-management.service.js';
import type { SmisSession } from '../auth/session.service.js';
import { retryOnUniqueCollision } from '../common/unique-collision-retry.js';
import { nextReceiptNumber, resolveApplicationFee } from '../finance/invoice-builder.js';
import {
  allocateManualPaymentTx,
  applicationFeeFor,
  ensureApplicationInvoiceTx,
  findApplicationInvoice,
  markApplicationPaymentVerifiedTx,
  registrationFeeStatus,
} from '../finance/admission-fee.js';
import { issueRegistrationInvoiceTx, reevaluateReturningCaseTx } from '../finance/payment-outcomes.js';
import {
  billEnrollmentFeesTx,
  ensureReturningInvoiceTx,
  linkAdmissionInvoicesTx,
  linkReturningInvoicesTx,
  returningClearance,
} from '../finance/enrollment-billing.js';
import { recordManualInvoicePaymentTx } from '../finance/manual-payment.js';
import { emitReceiptIssuedTx } from '../finance/receipt-event.js';
import { emitAdmissionNewsTx } from './admission-event.js';
import { afterGuardianLink, emitStudentNewsTx } from '../events/student-news-event.js';
import { filterRecipientsByPreference } from '../notification-preferences/notification-preference.policy.js';
import {
  GUARDIAN_ID_DOCUMENT_CODE,
  parseApplicantContact,
  parseGuardianContact,
  parseLastGradeCompleted,
  parsePreviousSchool,
} from './application-intake.js';

const APPLICATION_NUMBER_LOCK_KEY = 'smis:application-number';

function generateTemporaryPassword(): string {
  const token = crypto.randomBytes(6).toString('base64url');
  return `Mafed#${token}9`;
}

/** Who sees what was read from an applicant's documents. */
const ADMISSION_REVIEWERS = new Set<string>([ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01]);

const ANONYMOUS_UPLOAD_USER_ID = '00000000-0000-0000-0000-000000000000';

/** Rejects a grade that is not an enrollment grade (Mafed Academy enrolls Grades 9–12 only). */
export function assertEnrollmentGrade(grade: { gradeNumber: number; name: string }): void {
  if (!isEnrollmentGradeNumber(grade.gradeNumber)) {
    throw Errors.validation(`${grade.name} is not an enrollment grade. ${ENROLLMENT_GRADE_POLICY_MESSAGE}`);
  }
}

/**
 * Applicant proof for callers who do not own the application through their account
 * (anonymous tracking-page visitors). Application numbers are sequential, so the
 * number alone is not a secret: the email given on the application is also required.
 */
export function applicantEmailMatches(onFile: string | null | undefined, supplied: string | null | undefined): boolean {
  const a = String(onFile ?? '').trim().toLowerCase();
  const b = String(supplied ?? '').trim().toLowerCase();
  return a.length > 0 && a === b;
}


/** What the guardian invited from an application is told about it. */
const GUARDIAN_ADMISSION_NEWS = {
  approved: {
    label: 'approved',
    title: 'Admission Approved',
    lines: (no: string, student: string, grade: string) => [
      `The admission application ${no} for ${student} (${grade}) has been approved by the Admissions Office.`,
      'The Registrar completes the registration next. The student then appears in your Parent Portal.',
    ],
  },
  rejected: {
    label: 'rejected',
    title: 'Admission Decision',
    lines: (no: string, student: string) => [
      `The admission application ${no} for ${student} was not accepted by the Admissions Office.`,
      'The applicant has been emailed the details. The registration fee is non-refundable.',
    ],
  },
  correction: {
    label: 'needs a correction',
    title: 'Correction Needed',
    lines: (no: string, student: string) => [
      `The admission application ${no} for ${student} needs a correction before the Admissions Office can continue.`,
      'The applicant has been emailed what to correct and can resubmit from the application page.',
    ],
  },
  waitlisted: {
    label: 'on the waiting list',
    title: 'Waiting List',
    lines: (no: string, student: string) => [
      `The admission application ${no} for ${student} was placed on the waiting list. This is not an admission.`,
      'The Admissions Office will tell you if this changes.',
    ],
  },
} as const;

@Injectable()
export class EnrollmentWorkflowService {
  private readonly logger = new Logger(EnrollmentWorkflowService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly accountService: AccountService,
    private readonly mailer: IamMailerService,
    @Optional() private readonly storage?: PrivateStorageAdapter,
    @Optional() private readonly fileValidation?: FileValidationService,
    @Optional() private readonly virusScanner?: ClamavScannerService,
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly academicRecords?: AcademicRecordsService,
    @Optional()
    @Inject(forwardRef(() => GuardianManagementService))
    private readonly guardianMgmt?: GuardianManagementService,
    @Optional() private readonly documentChecks?: DocumentAuthenticationService,
  ) { }

  /** Starts a read now so several run together; its error is reported only where it is awaited. */
  private started<T>(read: PromiseLike<T> | T): Promise<T> {
    const running = Promise.resolve(read);
    running.catch(() => undefined);
    return running;
  }

  private createActivationTokenPair(validityHours = 72) {
    if (typeof (this.accountService as any)?.generateSecureToken === 'function') {
      return this.accountService.generateSecureToken(validityHours);
    }
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + validityHours * 60 * 60 * 1000);
    return { rawToken, tokenHash, expiresAt };
  }

  private formatPersonName(
    person: { firstName?: string; middleName?: string; lastName?: string } | null | undefined,
  ): string {
    if (!person) return '';
    return [person.firstName, person.middleName, person.lastName].filter(Boolean).join(' ').trim();
  }

  /** The academic year a registration / application belongs to: the requested one, else the current one. */
  private async resolveAcademicYear(preferredYearId?: string) {
    let year = preferredYearId
      ? await this.prisma.academicYear.findUnique({ where: { id: preferredYearId } })
      : null;
    if (!year) {
      year = await this.prisma.academicYear.findFirst({ where: { isCurrent: true } });
    }
    if (!year) {
      year = await this.prisma.academicYear.findFirst({ orderBy: { startDate: 'desc' } });
    }
    if (!year) {
      const yr = new Date().getFullYear();
      year = await this.prisma.academicYear.create({
        data: {
          code: `${yr}-${yr + 1}`,
          name: `${yr}/${yr + 1}`,
          startDate: new Date(yr, 8, 1),
          endDate: new Date(yr + 1, 6, 30),
          isCurrent: true,
          status: 'Active',
        },
      });
    }

    return year;
  }

  /**
   * Year and admission campaign for a new public application. The campaign must be open now: Active and inside
   * its opening window, the same rule as the public admission status (GET /admissions/status). Intake is driven
   * only by the Admissions Office's campaign, never by academic terms, so a mid-year intake (campaign opened while
   * the year's terms are running) is accepted and the applicant is later registered into the current year.
   *
   * Registration paths use resolveAcademicYear only: registering paid applicants after admissions closed must not
   * re-open admissions (it previously created a new Active campaign as a side effect).
   */
  private async ensureActiveCampaignAndYear(preferredYearId?: string) {
    const now = new Date();
    const openCampaign = this.started(
      this.prisma.admissionCampaign.findFirst({
        where: { status: 'Active', opensAt: { lte: now }, closesAt: { gte: now } },
        orderBy: { createdAt: 'desc' },
      }),
    );
    const year = await this.resolveAcademicYear(preferredYearId);
    let campaign = await openCampaign;
    if (!campaign) {
      const campaignsEver = await this.prisma.admissionCampaign.count();
      if (campaignsEver > 0) {
        throw Errors.illegalState(
          'Admissions are currently closed. Applications are accepted only while the Admissions Office has an admission campaign open.',
          'ADMISSIONS_CLOSED',
        );
      }
      // First run of a fresh installation (no campaign was ever created): open the year's institutional campaign.
      campaign = await this.prisma.admissionCampaign.create({
        data: {
          name: `${year.code} Institutional Admissions`,
          academicYearId: year.id,
          opensAt: year.startDate,
          closesAt: year.endDate,
          status: 'Active',
        },
      });
    }

    return { year, campaign };
  }

  private async resolveGradeByLevel(gradeLevel: string, explicitGradeId?: string) {
    if (explicitGradeId) {
      const byId = await this.prisma.grade.findUnique({ where: { id: explicitGradeId } });
      if (byId) {
        assertEnrollmentGrade(byId);
        return byId;
      }
    }
    const numMatch = String(gradeLevel).match(/\d+/);
    const gradeNumber = numMatch ? Number(numMatch[0]) : 9;
    // High school only: Grades 9–12 are the only grades a student applies to or is enrolled in.
    if (!isEnrollmentGradeNumber(gradeNumber)) {
      throw Errors.validation(`'${gradeLevel}' is not an enrollment grade. ${ENROLLMENT_GRADE_POLICY_MESSAGE}`);
    }
    let grade = await this.prisma.grade.findFirst({ where: { gradeNumber, isActive: true } });
    if (!grade) grade = await this.prisma.grade.findFirst({ where: { gradeNumber } });
    if (!grade) {
      grade = await this.prisma.grade.create({
        data: {
          gradeNumber,
          name: `Grade ${gradeNumber}`,
          requiresStream: gradeNumber >= 11,
          isActive: true,
        },
      });
    }
    return grade;
  }

  private async resolveStreamByName(streamName?: string | null, explicitStreamId?: string | null) {
    if (explicitStreamId) {
      const byId = await this.prisma.stream.findUnique({ where: { id: explicitStreamId } });
      if (byId) return byId;
    }
    if (!streamName) return null;
    const upper = streamName.toUpperCase();
    const code = upper.includes('SOCIAL')
      ? 'SOCIAL_SCIENCE'
      : upper.includes('NATURAL')
        ? 'NATURAL_SCIENCE'
        : null;
    if (!code) return null;
    return await this.prisma.stream.findUnique({ where: { code } });
  }

  /**
   * Application fee from the Application fee item of the approved tariff in force for the admission year
   * (grade-specific first). null when no approved tariff has one: there is no built-in default amount.
   */
  private async resolveApplicationFeeEtb(gradeId: string | null | undefined, academicYearId: string | null): Promise<number | null> {
    const fee = await resolveApplicationFee(this.prisma, { academicYearId, gradeId: gradeId ?? null });
    return fee ? fee.amountEtb : null;
  }

  private async generateApplicationNumber(
    db: Pick<Prisma.TransactionClient, 'application'> = this.prisma,
  ): Promise<string> {
    const yr = new Date().getFullYear();
    const count = await db.application.count();
    let seq = count + 1;
    let code = `APP-${yr}-${String(seq).padStart(4, '0')}`;
    while (await db.application.findUnique({ where: { applicationNumber: code } })) {
      seq += 1;
      code = `APP-${yr}-${String(seq).padStart(4, '0')}`;
    }
    return code;
  }

  private async generateStudentCode(): Promise<string> {
    const yr = new Date().getFullYear();
    const count = await this.prisma.student.count();
    let seq = count + 1;
    let code = `MAFED/${yr}/${String(seq).padStart(4, '0')}`;
    while (await this.prisma.student.findUnique({ where: { studentCode: code } })) {
      seq += 1;
      code = `MAFED/${yr}/${String(seq).padStart(4, '0')}`;
    }
    return code;
  }

  private async ensureUniqueUsername(baseName: string): Promise<string> {
    const normalized =
      baseName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '.')
        .replace(/^\.+|\.+$/g, '')
        .slice(0, 24) || 'student';
    let candidate = normalized;
    let counter = 1;
    while (await this.prisma.userAccount.findUnique({ where: { username: candidate } })) {
      counter += 1;
      candidate = `${normalized}.${counter}`;
    }
    return candidate;
  }

  private mayAttachExistingFile(
    file: {
      uploadedByUserId: string;
      createdAt: Date;
      _count?: { applicationDocuments?: number; transferRecords?: number };
    },
    uploaderUserId: string,
  ): boolean {
    if (uploaderUserId && uploaderUserId !== ANONYMOUS_UPLOAD_USER_ID && file.uploadedByUserId === uploaderUserId) {
      return true;
    }
    const unattached = (file._count?.applicationDocuments ?? 0) === 0 && (file._count?.transferRecords ?? 0) === 0;
    const fresh = Date.now() - new Date(file.createdAt).getTime() <= 24 * 60 * 60 * 1000;
    return file.uploadedByUserId === ANONYMOUS_UPLOAD_USER_ID && unattached && fresh;
  }

  /** Stores several uploads, four at a time, in their order. The first failing document (in order) is reported. */
  private async persistIncomingFiles(docs: any[], uploaderUserId: string) {
    const saved: Array<{ documentFileId: string; docRequirementCode: string; fileName: string }> = [];
    for (let i = 0; i < docs.length; i += 4) {
      const group = docs.slice(i, i + 4).map((d) => this.started(this.persistIncomingFile(d, uploaderUserId)));
      for (const file of await Promise.allSettled(group)) {
        if (file.status === 'rejected') throw file.reason;
        saved.push(file.value);
      }
    }
    return saved;
  }

  private async persistIncomingFile(
    doc: {
      documentFileId?: string;
      fileDataUrl?: string;
      base64Content?: string;
      mimeType?: string;
      fileName?: string;
      originalName?: string;
      docRequirementCode?: string;
      type?: string;
    },
    uploaderUserId: string,
  ): Promise<{ documentFileId: string; docRequirementCode: string; fileName: string }> {
    const reqCode = String(doc.docRequirementCode || doc.type || 'MinistryExamResult').slice(0, 60);

    if (doc.documentFileId) {
      const existing = await this.prisma.documentFile.findUnique({
        where: { id: doc.documentFileId },
        include: { _count: { select: { applicationDocuments: true, transferRecords: true } } },
      });
      // A caller may attach only a file they uploaded themselves, or a fresh anonymous wizard upload
      // that is not yet attached anywhere. Anything else answers like a missing file, so another
      // person's document can never be pulled into (and then read through) this application.
      if (!existing || !this.mayAttachExistingFile(existing as any, uploaderUserId)) {
        throw Errors.notFound(`Uploaded file ${doc.documentFileId} was not found.`);
      }
      return {
        documentFileId: existing.id,
        docRequirementCode: reqCode,
        fileName: existing.originalFilename,
      };
    }

    let declaredMime = (doc.mimeType || 'application/pdf').toLowerCase().trim();
    let base64Raw = (doc.base64Content || '').trim();
    if (doc.fileDataUrl) {
      const m = /^data:([^;,]+);base64,(.+)$/i.exec(doc.fileDataUrl.trim());
      if (!m || !m[1] || !m[2]) {
        throw Errors.fileValidation('Invalid base64 file format for uploaded document.');
      }
      declaredMime = m[1].toLowerCase();
      base64Raw = m[2];
    }

    const fileName = String(doc.originalName || doc.fileName || 'supporting-document.pdf').slice(0, 255);

    if (!base64Raw) {
      throw Errors.fileValidation(`The file "${fileName}" is empty. Please upload it again.`, 'EMPTY_FILE');
    }

    const buffer = Buffer.from(base64Raw, 'base64');
    if (this.fileValidation) {
      this.fileValidation.validate(buffer, declaredMime, fileName);
    }
    if (this.virusScanner) {
      await this.virusScanner.scan(buffer);
    }
    if (!this.storage) {
      throw Errors.internal('Private file storage adapter is not configured.');
    }

    const stored = await this.storage.save(buffer, fileName);
    const saved = await this.prisma.documentFile.create({
      data: {
        storageKey: stored.storageKey,
        originalFilename: fileName,
        mimeType: declaredMime,
        byteSize: BigInt(stored.sizeBytes),
        sha256Hex: stored.sha256Checksum ?? '',
        scanStatus: 'Clean',
        uploadedByUserId: uploaderUserId,
      },
    });

    return { documentFileId: saved.id, docRequirementCode: reqCode, fileName };
  }

  private registrarCatalogCache: {
    years: any[];
    terms: any[];
    grades: any[];
    sections: any[];
    streams: any[];
    departments: any[];
    subjects: any[];
    curricula: any[];
    sectionCounts: Array<{ sectionId: string; count: number }>;
    epoch: string;
    expiresAt: number;
  } | null = null;

  private async loadRegistrarCatalogBundleRaw() {
    const epoch = getSyncEpoch('academics', 'registrar', 'students');
    if (this.registrarCatalogCache && this.registrarCatalogCache.epoch === epoch && Date.now() < this.registrarCatalogCache.expiresAt) {
      return this.registrarCatalogCache;
    }
    const [row] = await this.prisma.$queryRaw<Array<Record<string, any>>>`
      SELECT
        COALESCE((SELECT json_agg(row_to_json(y)) FROM (SELECT id, code, name, start_date AS "startDate", end_date AS "endDate", is_current AS "isCurrent", status FROM academic_year ORDER BY is_current DESC, start_date DESC) y), '[]'::json) AS years,
        COALESCE((SELECT json_agg(row_to_json(t)) FROM (SELECT id, academic_year_id AS "academicYearId", name, sequence_no AS "sequenceNo", start_date AS "startDate", end_date AS "endDate" FROM term ORDER BY sequence_no ASC) t), '[]'::json) AS terms,
        COALESCE((SELECT json_agg(row_to_json(g)) FROM (SELECT id, grade_number AS "gradeNumber", name, requires_stream AS "requiresStream", is_active AS "isActive" FROM grade ORDER BY grade_number ASC) g), '[]'::json) AS grades,
        COALESCE((SELECT json_agg(row_to_json(sec)) FROM (SELECT id, academic_year_id AS "academicYearId", grade_id AS "gradeId", stream_id AS "streamId", name, capacity, classroom_id AS "classroomId", is_active AS "isActive" FROM section WHERE is_active = TRUE ORDER BY name ASC) sec), '[]'::json) AS sections,
        COALESCE((SELECT json_agg(row_to_json(st)) FROM (SELECT id, code, name FROM stream ORDER BY name ASC) st), '[]'::json) AS streams,
        COALESCE((SELECT json_agg(row_to_json(d)) FROM (SELECT id, name, code FROM department ORDER BY name ASC) d), '[]'::json) AS departments,
        COALESCE((SELECT json_agg(row_to_json(sub)) FROM (SELECT s.id, s.department_id AS "departmentId", s.code, s.name, s.is_active AS "isActive", COALESCE((SELECT array_agg(sg.grade_id) FROM subject_grade sg WHERE sg.subject_id = s.id), '{}') AS "gradeIds" FROM subject s WHERE s.is_active = TRUE ORDER BY s.name ASC) sub), '[]'::json) AS subjects,
        COALESCE((SELECT json_agg(row_to_json(c)) FROM (SELECT id, academic_year_id AS "academicYearId", grade_id AS "gradeId", stream_id AS "streamId", subject_id AS "subjectId", semester, weekly_periods AS "weeklyPeriods", passing_mark AS "passingMark", max_marks AS "maxMarks" FROM curriculum WHERE is_active) c), '[]'::json) AS curricula,
        COALESCE((SELECT json_agg(row_to_json(sc)) FROM (SELECT section_id AS "sectionId", COUNT(*)::int AS count FROM student_enrollment WHERE status = 'Active' AND section_id IS NOT NULL GROUP BY section_id) sc), '[]'::json) AS "sectionCounts"
    `;
    const bundle = {
      years: Array.isArray(row?.years) ? row.years : [],
      terms: Array.isArray(row?.terms) ? row.terms : [],
      grades: Array.isArray(row?.grades) ? row.grades : [],
      sections: Array.isArray(row?.sections) ? row.sections : [],
      streams: Array.isArray(row?.streams) ? row.streams : [],
      departments: Array.isArray(row?.departments) ? row.departments : [],
      subjects: Array.isArray(row?.subjects) ? row.subjects : [],
      curricula: Array.isArray(row?.curricula) ? row.curricula : [],
      sectionCounts: Array.isArray(row?.sectionCounts) ? row.sectionCounts : [],
      epoch,
      expiresAt: Date.now() + 15_000,
    };
    this.registrarCatalogCache = bundle;
    return bundle;
  }

  /**
   * Single-roundtrip PostgreSQL query returning hydrated Application rows with campaign,
   * documents (+ document_file), subject_marks, transfer_records, status_history and payments
   * (+ receipt) in 1 WAN RTT instead of ~16 nested Prisma queries.
   */
  private async fetchHydratedApplicationsSql(options?: {
    statusIn?: string[];
    pathway?: string;
    searchQuery?: string;
    applicantUserId?: string;
    orderByUpdated?: boolean;
    limit?: number;
    /** For the staff list: without payments, and of the history only the approval that sent the application on. */
    forList?: boolean;
  }): Promise<any[] | null> {
    if (typeof (this.prisma as any).$queryRaw !== 'function') {
      return null;
    }

    const clauses: Prisma.Sql[] = [];
    if (options?.applicantUserId) {
      clauses.push(Prisma.sql`a.applicant_user_id = ${options.applicantUserId}::uuid`);
    } else {
      // Saved applications whose registration fee is not paid yet are the applicant's alone: staff queues,
      // counts and reports start at submission.
      clauses.push(Prisma.sql`a.status <> 'Draft'`);
    }
    if (options?.statusIn && options.statusIn.length > 0) {
      clauses.push(Prisma.sql`a.status = ANY(${options.statusIn}::text[])`);
    }
    if (options?.pathway && options.pathway !== 'ALL') {
      clauses.push(Prisma.sql`a.pathway = ${options.pathway}`);
    }
    const cleanQ = options?.searchQuery?.trim();
    if (cleanQ) {
      const pattern = `%${cleanQ}%`;
      clauses.push(
        Prisma.sql`(a.application_number ILIKE ${pattern} OR a.student_name ILIKE ${pattern} OR a.applicant_email ILIKE ${pattern} OR a.applicant_phone ILIKE ${pattern})`,
      );
    }

    const whereSql =
      clauses.length > 0 ? Prisma.sql`WHERE ${Prisma.join(clauses, ' AND ')}` : Prisma.empty;
    const orderSql = options?.orderByUpdated
      ? Prisma.sql`ORDER BY a.updated_at DESC`
      : Prisma.sql`ORDER BY a.created_at DESC`;
    const limitVal = options?.limit ?? 500;

    return this.prisma.$queryRaw<Array<Record<string, any>>>`
      SELECT
        a.id,
        a.application_number AS "applicationNumber",
        a.campaign_id AS "campaignId",
        a.applicant_person_id AS "applicantPersonId",
        a.submitted_by_user_id AS "submittedByUserId",
        a.pathway,
        a.target_grade_id AS "targetGradeId",
        a.target_stream_id AS "targetStreamId",
        a.status,
        a.student_name AS "studentName",
        a.applicant_email AS "applicantEmail",
        a.applicant_phone AS "applicantPhone",
        a.admission_cycle AS "admissionCycle",
        a.grade_level AS "gradeLevel",
        a.stream_name AS "streamName",
        a.personal_info_json AS "personalInfoJson",
        a.parent_contact_json AS "parentContactJson",
        a.payment_info_json AS "paymentInfoJson",
        a.previous_school AS "previousSchool",
        a.previous_school_reference_id AS "previousSchoolReferenceId",
        a.previous_school_unlisted AS "previousSchoolUnlisted",
        a.academic_average AS "academicAverage",
        a.admission_notes AS "admissionNotes",
        a.rejection_reason AS "rejectionReason",
        a.correction_reason AS "correctionReason",
        a.finance_status AS "financeStatus",
        a.finance_verified_by AS "financeVerifiedBy",
        a.finance_verified_at AS "financeVerifiedAt",
        a.finance_notes AS "financeNotes",
        a.applicant_user_id AS "applicantUserId",
        a.registrar_status AS "registrarStatus",
        a.enrolled_student_id AS "enrolledStudentId",
        a.submitted_at AS "submittedAt",
        a.created_at AS "createdAt",
        a.updated_at AS "updatedAt",
        json_build_object('id', c.id, 'name', c.name) AS "campaign",
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', ad.id,
                'documentFileId', ad.document_file_id,
                'docRequirementCode', ad.doc_requirement_code,
                'verificationStatus', ad.verification_status,
                'createdAt', ad.created_at,
                'documentFile', json_build_object(
                  'id', df.id,
                  'originalFilename', df.original_filename,
                  'mimeType', df.mime_type,
                  'byteSize', df.byte_size::double precision
                )
              )
              ORDER BY ad.created_at ASC
            )
            FROM application_document ad
            JOIN document_file df ON df.id = ad.document_file_id
            WHERE ad.application_id = a.id
          ),
          '[]'::json
        ) AS "applicationDocuments",
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', sm.id,
                'subjectName', sm.subject_name,
                'marks', sm.marks::double precision,
                'maxMarks', sm.max_marks::double precision,
                'semester', sm.semester
              )
              ORDER BY sm.created_at ASC
            )
            FROM application_subject_mark sm
            WHERE sm.application_id = a.id
          ),
          '[]'::json
        ) AS "subjectMarks",
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', tr.id,
                'previousSchoolName', tr.previous_school_name,
                'lastGradeCompleted', tr.last_grade_completed,
                'transcriptFileId', tr.transcript_file_id,
                'verificationStatus', tr.verification_status,
                'verifiedByUserId', tr.verified_by_user_id
              )
              ORDER BY tr.created_at ASC
            )
            FROM transfer_record tr
            WHERE tr.application_id = a.id
          ),
          '[]'::json
        ) AS "transferRecords",
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', dec.id,
                'outcome', dec.outcome,
                'reason', dec.reason,
                'decidedByUserId', dec.decided_by_user_id,
                'decidedByName', COALESCE(NULLIF(TRIM(CONCAT(dp.first_name, ' ', dp.last_name)), ''), dua.username),
                'decidedAt', dec.decided_at
              )
              ORDER BY dec.decided_at DESC
            )
            FROM admission_decision dec
            LEFT JOIN user_account dua ON dua.id = dec.decided_by_user_id
            LEFT JOIN person dp ON dp.id = dua.person_id
            WHERE dec.application_id = a.id
          ),
          '[]'::json
        ) AS "admissionDecisions",
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', sh.id,
                'fromStatus', sh.from_status,
                'toStatus', sh.to_status,
                'reason', sh.reason,
                'actorUserId', sh.actor_user_id,
                'actorName', COALESCE(NULLIF(TRIM(CONCAT(sp.first_name, ' ', sp.last_name)), ''), sua.username),
                'createdAt', sh.created_at
              )
              ORDER BY sh.created_at ASC
            )
            FROM ${options?.forList
        ? Prisma.sql`(SELECT * FROM application_status_history WHERE application_id = a.id AND to_status = 'ApprovedByAdmissions' ORDER BY created_at DESC LIMIT 1)`
        : Prisma.sql`application_status_history`} sh
            LEFT JOIN user_account sua ON sua.id = sh.actor_user_id
            LEFT JOIN person sp ON sp.id = sua.person_id
            WHERE sh.application_id = a.id
          ),
          '[]'::json
        ) AS "statusHistory",
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', p.id,
                'provider', p.provider,
                'providerReference', p.provider_reference,
                'amount', p.amount::double precision,
                'status', p.status,
                'evidenceFileId', p.evidence_file_id,
                'notes', p.notes,
                'rejectedReason', p.rejected_reason,
                'createdAt', p.created_at,
                'verifiedAt', p.verified_at,
                'receipt', CASE
                  WHEN rc.id IS NOT NULL THEN json_build_object('receiptNumber', rc.receipt_number)
                  ELSE NULL
                END
              )
              ORDER BY p.created_at DESC
            )
            FROM payment p
            LEFT JOIN receipt rc ON rc.payment_id = p.id
            WHERE p.application_id = a.id ${options?.forList ? Prisma.sql`AND FALSE` : Prisma.empty}
          ),
          '[]'::json
        ) AS "paymentRows"
      FROM application a
      LEFT JOIN admission_campaign c ON c.id = a.campaign_id
      ${whereSql}
      ${orderSql}
      LIMIT ${limitVal}
    `;
  }

  private async resolveActorNamesMap(
    rows: Array<{ admissionDecisions?: any[]; statusHistory?: any[]; transferRecords?: any[] }>,
  ): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    const ids = new Set<string>();
    for (const row of rows) {
      for (const h of row.statusHistory || []) {
        if (h?.actorUserId && !h?.actorName) ids.add(String(h.actorUserId));
      }
      for (const d of row.admissionDecisions || []) {
        if (d?.decidedByUserId && !d?.decidedByName) ids.add(String(d.decidedByUserId));
      }
      for (const tr of row.transferRecords || []) {
        if (tr?.verifiedByUserId && !tr?.verifiedByName) ids.add(String(tr.verifiedByUserId));
      }
    }
    if (ids.size === 0 || typeof this.prisma?.userAccount?.findMany !== 'function') {
      return map;
    }
    const users = await this.prisma.userAccount.findMany({
      where: { id: { in: [...ids] } },
      select: {
        id: true,
        username: true,
        person: { select: { firstName: true, lastName: true } },
      },
    });
    for (const u of users) {
      const fullName = [u.person?.firstName, u.person?.lastName].filter(Boolean).join(' ').trim();
      map.set(u.id, fullName || u.username);
    }
    return map;
  }

  private mapApplicationRow(
    row: any,
    paymentRows?: any[],
    actorNames?: Map<string, string>,
    documentChecks?: Map<string, DocumentAuthenticationView>,
  ) {
    const personal = (row.personalInfoJson as Record<string, any> | null) || {};
    const parent = (row.parentContactJson as Record<string, any> | null) || {};
    const payment = (row.paymentInfoJson as Record<string, any> | null) || {};
    // Recorded from the approved tariff at submission (or the application invoice). 0 = not set yet.
    const requiredFeeEtb = Number(payment.requiredAmountEtb ?? payment.amountEtb ?? 0) || 0;
    const paymentVerified =
      row.financeStatus === 'Verified' || row.status === 'PaymentVerified' || row.status === 'Enrolled';

    const statusHistory = (row.statusHistory || []).map((h: any) => ({
      id: h.id,
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      reason: h.reason,
      actorUserId: h.actorUserId || null,
      actorName: h.actorName || (h.actorUserId ? actorNames?.get(h.actorUserId) || null : null),
      createdAt: h.createdAt,
    }));

    const decisions = (row.admissionDecisions || []).map((d: any) => ({
      id: d.id,
      outcome: d.outcome,
      reason: d.reason || null,
      decidedByUserId: d.decidedByUserId || null,
      decidedByName:
        d.decidedByName || (d.decidedByUserId ? actorNames?.get(d.decidedByUserId) || null : null),
      decidedAt: d.decidedAt,
    }));

    const transferHistory = [...statusHistory]
      .reverse()
      .find((h: any) => h.toStatus === 'ApprovedByAdmissions');
    const acceptedDecision = decisions.find((d: any) => d.outcome === 'Accepted');
    const transferredByUserId =
      transferHistory?.actorUserId || acceptedDecision?.decidedByUserId || null;
    const transferredByName =
      transferHistory?.actorName ||
      acceptedDecision?.decidedByName ||
      (transferredByUserId ? actorNames?.get(transferredByUserId) || null : null);
    const transferredAt = transferHistory?.createdAt || acceptedDecision?.decidedAt || null;

    const documents = (row.applicationDocuments || []).map((d: any) => ({
      id: d.id,
      documentFileId: d.documentFileId,
      docRequirementCode: d.docRequirementCode,
      documentType: d.docRequirementCode,
      fileName: d.documentFile?.originalFilename || 'Document',
      mimeType: d.documentFile?.mimeType || 'application/pdf',
      byteSize: d.documentFile?.byteSize ? Number(d.documentFile.byteSize) : 0,
      verificationStatus: d.verificationStatus,
      viewUrl: `/api/v1/files/${d.documentFileId}/view`,
      downloadUrl: `/api/v1/files/${d.documentFileId}/download`,
      createdAt: d.createdAt,
      check: documentChecks?.get(d.id) ?? null,
    }));

    return {
      id: row.id,
      applicationNumber: row.applicationNumber,
      studentName: row.studentName || personal.fullName || '',
      applicantFullName: row.studentName || personal.fullName || '',
      email: row.applicantEmail || personal.email || '',
      phone: row.applicantPhone || personal.phone || '',
      gender: personal.gender || '',
      dateOfBirth: personal.dateOfBirth || '',
      address: personal.address || '',
      admissionCycle: row.admissionCycle || row.campaign?.name || '',
      pathway: row.pathway,
      gradeLevel: row.gradeLevel || `Grade ${row.personalInfoJson?.gradeNumber ?? ''}`,
      targetGrade: row.gradeLevel || '',
      targetGradeId: row.targetGradeId,
      streamName: row.streamName || '',
      targetStreamId: row.targetStreamId,
      previousSchool: row.previousSchool || '',
      lastGradeCompleted: personal.lastGradeCompleted || row.transferRecords?.[0]?.lastGradeCompleted || null,
      academicAverage: row.academicAverage ? Number(row.academicAverage) : null,
      status: row.status,
      financeStatus: row.financeStatus || 'Pending',
      financeNotes: row.financeNotes || null,
      financeVerifiedBy: row.financeVerifiedBy || null,
      financeVerifiedAt: row.financeVerifiedAt || null,
      registrarStatus: row.registrarStatus || 'NotReady',
      admissionNotes: row.admissionNotes || null,
      rejectionReason: row.rejectionReason || null,
      correctionReason: row.correctionReason || null,
      enrolledStudentId: row.enrolledStudentId || null,
      applicantUserId: row.applicantUserId || null,
      submittedAt: row.submittedAt || row.createdAt,
      updatedAt: row.updatedAt,
      transferredAt,
      transferredByUserId,
      transferredByName,
      personalInfo: personal,
      // Stored keys are name/email/phone; the guardian* aliases are what the Registrar forms read.
      parentContact: {
        ...parent,
        guardianFullName: parent.guardianFullName || parent.name || '',
        guardianEmail: parent.guardianEmail || parent.email || '',
        guardianPhone: parent.guardianPhone || parent.phone || '',
        guardianRelationship: parent.guardianRelationship || parent.relationship || '',
        guardianIdDocumentFileId: parent.idDocumentFileId || null,
      },
      previousSchoolReferenceId: row.previousSchoolReferenceId ?? row.previous_school_reference_id ?? null,
      previousSchoolUnlisted: Boolean(row.previousSchoolUnlisted ?? row.previous_school_unlisted ?? false),
      paymentInfo: {
        ...payment,
        requiredAmountEtb: requiredFeeEtb,
      },
      paymentRequiredEtb: requiredFeeEtb,
      paymentVerified,
      payments: (paymentRows || []).map((p) => ({
        id: p.id,
        provider: p.provider,
        providerReference: p.providerReference,
        amount: Number(p.amount),
        status: p.status,
        evidenceFileId: p.evidenceFileId || null,
        notes: p.notes || null,
        rejectedReason: p.rejectedReason || null,
        receiptNumber: p.receipt?.receiptNumber || null,
        createdAt: p.createdAt,
        verifiedAt: p.verifiedAt || null,
      })),
      transferRecord: row.transferRecords?.[0]
        ? {
          id: row.transferRecords[0].id,
          previousSchoolName: row.transferRecords[0].previousSchoolName,
          lastGradeCompleted: row.transferRecords[0].lastGradeCompleted,
          transcriptFileId: row.transferRecords[0].transcriptFileId,
          verificationStatus: row.transferRecords[0].verificationStatus,
          verifiedByUserId: row.transferRecords[0].verifiedByUserId || null,
          verifiedByName:
            row.transferRecords[0].verifiedByName ||
            (row.transferRecords[0].verifiedByUserId
              ? actorNames?.get(row.transferRecords[0].verifiedByUserId) || null
              : null),
        }
        : null,
      subjectMarks: (row.subjectMarks || []).map((m: any) => ({
        id: m.id,
        subjectName: m.subjectName,
        marks: Number(m.marks),
        maxMarks: Number(m.maxMarks),
        semester: m.semester,
      })),
      documents,
      statusHistory,
    };
  }

  /**
   * Public application submission supporting New Students and Transfer Students (Grade 10+)
   * - Accepts real PDF/JPG/PNG documents without manual mark entry or passport photo requirement
   * - Persists application fee Payment strictly as Pending/Initiated (never auto-approved)
   * - Creates no applicant account or credentials during public submission
   * - Account activation is performed only after official Registrar enrollment
   */
  /**
   * The student's email becomes the student account's email at registration, so it must not already belong to
   * another account (an enrolled student, a guardian or a staff member): one person, one account. The caller's
   * own applicant account, and applicant-only (ACT-13) accounts, may reuse it.
   */
  private async assertApplicantEmailAvailable(email: string, callerUserId?: string) {
    const [accounts, studentPerson] = await Promise.all([
      this.prisma.userAccount.findMany({
        where: { email: { equals: email, mode: 'insensitive' } },
        select: { id: true, userRoles: { where: { revokedAt: null }, select: { role: { select: { code: true } } } } },
        take: 5,
      }),
      this.prisma.person.findFirst({
        where: { primaryEmail: { equals: email, mode: 'insensitive' }, student: { isNot: null } },
        select: { id: true },
      }),
    ]);
    if (studentPerson) {
      throw Errors.conflict(
        `The email '${email}' already belongs to an enrolled student. A returning student re-registers through the Registrar; a new student needs their own email address.`,
        'APPLICANT_EMAIL_IN_USE',
      );
    }
    const blocking = accounts.find(
      (a) =>
        a.id !== callerUserId &&
        a.userRoles.some((r) => r.role.code !== ActorCode.ACT_13),
    );
    if (blocking) {
      const isStudent = blocking.userRoles.some((r) => r.role.code === ActorCode.ACT_11);
      throw Errors.conflict(
        isStudent
          ? `The email '${email}' already belongs to a student account. A returning student re-registers through the Registrar.`
          : `The email '${email}' already belongs to another Mafed Academy account (for example a parent or staff member). Enter the student's own email address.`,
        'APPLICANT_EMAIL_IN_USE',
      );
    }
  }

  async submitApplication(
    body: Record<string, any>,
    caller: { userId?: string; ipAddress?: string; userAgent?: string },
  ) {
    const studentName = String(
      body.studentName || body.studentFullName || body.applicantFullName || body.fullName || '',
    ).trim();
    const gradeLevel = String(body.gradeLevel || body.targetGrade || 'Grade 9').trim();
    const pathwayRaw = String(body.pathway || 'New').trim().toUpperCase();
    const pathway = pathwayRaw === 'TRANSFER' ? 'Transfer' : 'New';
    const residentialAddress = String(body.residentialAddress || body.address || '').trim();

    if (studentName.length < 3) {
      throw Errors.validation('Full student name (at least 3 characters) is required.');
    }
    // The student's own email and phone are required (the student account is created with them at
    // registration); the guardian's contact is separate and never substitutes for the student's.
    const { email: applicantEmail, phone: applicantPhone } = parseApplicantContact(body);
    const guardianContact = parseGuardianContact(body, applicantEmail);
    await this.assertApplicantEmailAvailable(applicantEmail, caller.userId);

    const rawMarks = Array.isArray(body.subjectMarks) ? body.subjectMarks : [];
    const validMarks = rawMarks
      .filter((m: any) => m?.subjectName && m?.marks !== undefined && m?.marks !== '')
      .map((m: any) => ({
        subjectName: String(m.subjectName).trim(),
        marks: Number(m.marks),
        maxMarks: Number(m.maxMarks || 100),
        semester: String(m.semester || 'Annual'),
      }));

    const targetGradeNumberMatch = gradeLevel.match(/\d+/);
    const targetGradeNumber = targetGradeNumberMatch ? Number(targetGradeNumberMatch[0]) : 9;
    if (targetGradeNumber === 9 && validMarks.length > 0) {
      throw Errors.validation(
        'Grade 9 entrants must not submit previous subject marks or transcripts; only the Grade 8 Ministry examination result is required.',
      );
    }
    // Grade 10+ entrants' previous-grade report cards are verified and recorded by the Registrar at
    // registration (POST /registrar/students/:id/previous-records), from the documents the applicant
    // presents. The public form does not collect them, so they are not required here; any marks the
    // applicant does declare are kept with the application.

    if (!isEnrollmentGradeNumber(targetGradeNumber)) {
      throw Errors.validation(`'${gradeLevel}' is not an admission grade. ${ENROLLMENT_GRADE_POLICY_MESSAGE}`);
    }
    const lastGradeCompleted = parseLastGradeCompleted(body.lastGradeCompleted, targetGradeNumber);
    const previousSchoolInput = parsePreviousSchool(body, targetGradeNumber);
    let previousSchool = previousSchoolInput.name;
    let previousSchoolReferenceId: string | null = null;
    if (previousSchoolInput.referenceId) {
      const ref = await this.prisma.schoolReference.findUnique({ where: { id: previousSchoolInput.referenceId } });
      if (!ref || !ref.isActive) {
        throw Errors.validation('The selected previous school is not on the school list. Choose it again or use "My school is not listed".');
      }
      if (ref.level !== previousSchoolInput.expectedLevel) {
        throw Errors.validation(
          targetGradeNumber === 9
            ? 'Grade 9 applicants choose the primary (junior) school where they completed Grade 8.'
            : `Grade ${targetGradeNumber} applicants choose the high school where they completed Grade ${lastGradeCompleted}.`,
        );
      }
      previousSchool = ref.name;
      previousSchoolReferenceId = ref.id;
    }

    if (pathway === 'Transfer' && !previousSchool) {
      throw Errors.validation('Transfer applicants (Grade 10+) must provide their previous school name.');
    }

    const streamInput =
      body.streamName ||
      body.stream ||
      (body.streamPreference && body.streamPreference !== 'GENERAL' ? body.streamPreference : undefined);

    const gradeRead = this.started(this.resolveGradeByLevel(gradeLevel, body.targetGradeId || body.gradeId));
    const streamRead = this.started(this.resolveStreamByName(streamInput, body.targetStreamId || body.streamId));
    const { year, campaign } = await this.ensureActiveCampaignAndYear(body.academicYearId);
    const grade = await gradeRead;
    const stream = await streamRead;
    const admissionCycle = String(body.admissionCycle || body.academicYear || year.code);
    // Assigned inside the insert transaction below, under a lock (see insertApplication).
    let applicationNumber = '';
    // No fee when the campaign waives it (TBD-03); otherwise the approved tariff's Application fee, or 0
    // (not set yet: Finance sets the tariff and the amount is fixed when the applicant pays).
    const feeRequired = campaign.applicationFeeRequired !== false;
    const requiredFeeEtb = feeRequired ? ((await this.resolveApplicationFeeEtb(grade.id, year.id)) ?? 0) : 0;
    // The registration fee is paid before submission, so an application cannot even be saved while Finance has
    // not published (and the Director approved) a Registration fee for this admission year.
    if (feeRequired && !(requiredFeeEtb > 0)) {
      throw Errors.illegalState(
        'Applications cannot be accepted yet: the registration fee for this admission year has not been published. Please try again later or contact the school.',
        'REGISTRATION_FEE_NOT_CONFIGURED',
      );
    }

    const incomingDocs: any[] = [];
    if (Array.isArray(body.documents) && body.documents.length > 0) {
      // Payment slips are not application documents: applicants pay online with Chapa.
      incomingDocs.push(
        ...body.documents.filter(
          (d: any) => !/^(PAYMENT_SLIP|BANK_DEPOSIT_SLIP)$/i.test(String(d?.docRequirementCode || d?.documentType || '')),
        ),
      );
    } else if (body.fileDataUrl || body.documentFileId || body.documentName) {
      incomingDocs.push({
        documentFileId: body.documentFileId,
        fileDataUrl: body.fileDataUrl,
        base64Content: body.base64Content,
        mimeType: body.documentMimeType,
        fileName: body.documentName || 'Ministry_Exam_Result.pdf',
        docRequirementCode:
          pathway === 'Transfer' ? 'PREVIOUS_SCHOOL_TRANSCRIPT' : 'GRADE_8_MINISTRY_RESULT',
      });
    }

    // The guardian ID document travels with the application documents (stored in private document storage).
    const isGuardianIdDoc = (d: any) =>
      String(d?.docRequirementCode || d?.documentType || '').toUpperCase() === GUARDIAN_ID_DOCUMENT_CODE;
    if (guardianContact?.idDocument && !incomingDocs.some(isGuardianIdDoc)) {
      incomingDocs.push(guardianContact.idDocument);
    }
    const academicDocs = incomingDocs.filter((d) => !isGuardianIdDoc(d));
    if (academicDocs.length === 0) {
      throw Errors.validation(
        pathway === 'Transfer'
          ? 'Please upload your previous school transcript / transfer clearance document.'
          : 'Please upload your Grade 8 Ministry examination result document.',
      );
    }
    // Grade 9 entrants qualify with the Grade 8 Ministry examination result.
    if (
      targetGradeNumber === 9 &&
      !academicDocs.some((d) =>
        /GRADE_8|MINISTRY|ACADEMIC_TRANSCRIPT/i.test(String(d?.docRequirementCode || d?.documentType || d?.type || 'MinistryExamResult')),
      )
    ) {
      throw Errors.validation('Grade 9 applicants must upload the Grade 8 Ministry examination result.');
    }

    const uploaderId = caller.userId || ANONYMOUS_UPLOAD_USER_ID;
    const savedDocs: Array<{ documentFileId: string; docRequirementCode: string; fileName: string }> = [];
    savedDocs.push(...(await this.persistIncomingFiles(incomingDocs, uploaderId)));
    const guardianIdDocumentFileId =
      savedDocs.find((d) => d.docRequirementCode.toUpperCase() === GUARDIAN_ID_DOCUMENT_CODE)?.documentFileId ?? null;

    // Applicants pay the application fee online with Chapa after submitting (verified with Chapa by the server).
    // Typed payment references and uploaded bank slips are no longer accepted from applicants: anything sent in
    // body.payment / paymentReference / bankSlipFile is ignored and no manual "Pending" payment row is created.
    const ignoredManualPayment = Boolean(
      body.paymentReference ||
      body.bankSlipFile ||
      body.payment?.reference ||
      body.payment?.transactionRef ||
      body.payment?.providerReference ||
      body.payment?.evidenceFileId ||
      body.payment?.evidenceDataUrl,
    );
    if (ignoredManualPayment) {
      this.logger.warn('Application submitted with a manual payment reference or slip; ignored (applicants pay online with Chapa).');
    }

    const parts = studentName.split(/\s+/);
    const firstName = parts[0] || studentName;
    const middleName = parts.length >= 3 ? parts[1]! : '';
    const lastName = parts.length >= 3 ? parts.slice(2).join(' ') : parts[1] || 'Applicant';

    const paymentMethod = 'online';
    const initialPaymentStatus = 'AwaitingOnlinePayment';

    const insertApplication = () => this.prisma.$transaction(async (tx) => {
      // BR-001 numbers are sequential (count + 1). Computed outside a lock, simultaneous submissions got
      // the same number and all but one failed with 409 (stress test: 15 of 20 in a burst). The
      // transaction-scoped advisory lock serialises only number assignment + insert, and is released
      // on commit/rollback.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${APPLICATION_NUMBER_LOCK_KEY}, 0))`;
      // One application in progress per email: a second "save" (double click, retry, a new tab) never creates a
      // second application or a second fee. The applicant continues the saved one instead.
      const openDraft = await tx.application.findFirst({
        where: { status: 'Draft', applicantEmail: { equals: applicantEmail, mode: 'insensitive' } },
        select: { applicationNumber: true },
      });
      if (openDraft) {
        throw Errors.conflict(
          `An application with this email is already saved and waiting for the registration fee: ${openDraft.applicationNumber}. Continue that application (pay the registration fee and submit it) instead of starting a new one.`,
          'APPLICATION_DRAFT_EXISTS',
        );
      }
      applicationNumber = await this.generateApplicationNumber(tx);
      const person = await tx.person.create({
        data: {
          firstName,
          middleName,
          lastName,
          gender: String(body.gender || 'Female'),
          dateOfBirth: body.dateOfBirth ? new Date(body.dateOfBirth) : null,
          primaryPhone: applicantPhone || '',
          primaryEmail: applicantEmail,
          addressJson: residentialAddress ? { street: residentialAddress } : Prisma.JsonNull,
        },
      });

      const applicantAccountId = caller.userId || null;

      if (applicantAccountId) {
        await tx.documentFile.updateMany({
          where: { id: { in: savedDocs.map((s) => s.documentFileId) } },
          data: { uploadedByUserId: applicantAccountId },
        });
      }

      const app = await tx.application.create({
        data: {
          applicationNumber,
          campaignId: campaign.id,
          applicantPersonId: person.id,
          applicantUserId: applicantAccountId,
          submittedByUserId: applicantAccountId || person.id,
          pathway,
          targetGradeId: grade.id,
          targetStreamId: stream?.id ?? null,
          // Saved, not submitted: the applicant pays the registration fee first (verified by the server with
          // Chapa), then submits (finalizeApplicationSubmission). Admissions and Finance queues do not show drafts.
          status: feeRequired ? 'Draft' : 'Submitted',
          studentName,
          applicantEmail,
          applicantPhone: applicantPhone || null,
          admissionCycle,
          gradeLevel: grade.name,
          streamName: stream?.name || (streamInput ? String(streamInput) : null),
          personalInfoJson: {
            fullName: studentName,
            email: applicantEmail,
            phone: applicantPhone,
            gender: body.gender || '',
            dateOfBirth: body.dateOfBirth || '',
            address: residentialAddress,
            nationality: body.nationality || 'Ethiopian',
            lastGradeCompleted: `Grade ${lastGradeCompleted}`,
          },
          // Validated guardian contact (normalized phone, lowercase email) and the uploaded ID document; the
          // Registrar provisions / links the guardian's own account from it at registration.
          parentContactJson: guardianContact
            ? {
              name: guardianContact.fullName,
              phone: guardianContact.phone,
              email: guardianContact.email,
              relationship: guardianContact.relationship,
              idDocumentFileId: guardianIdDocumentFileId,
              emergencyContactName: String(body.emergencyContactName || '').trim() || null,
              emergencyContactPhone: normalizeEthiopianPhone(body.emergencyContactPhone) ?? null,
            }
            : body.parentContact || Prisma.JsonNull,
          paymentInfoJson: {
            method: paymentMethod,
            requiredAmountEtb: requiredFeeEtb,
            amountEtb: requiredFeeEtb,
            status: initialPaymentStatus,
          },
          previousSchool: previousSchool || null,
          previousSchoolReferenceId,
          previousSchoolUnlisted: !previousSchoolReferenceId && previousSchoolInput.unlisted,
          academicAverage: null,
          financeStatus: feeRequired ? 'Pending' : 'NotRequired',
          registrarStatus: 'NotReady',
          submittedAt: feeRequired ? null : new Date(),
        },
      });

      if (savedDocs.length > 0) {
        await tx.applicationDocument.createMany({
          data: savedDocs.map((sd) => ({
            applicationId: app.id,
            docRequirementCode: sd.docRequirementCode,
            documentFileId: sd.documentFileId,
            verificationStatus: 'Pending',
          })),
        });
      }

      const firstDoc = savedDocs.find((d) => d.docRequirementCode.toUpperCase() !== GUARDIAN_ID_DOCUMENT_CODE);
      if (pathway === 'Transfer' && firstDoc) {
        await tx.transferRecord.create({
          data: {
            applicationId: app.id,
            previousSchoolName: (previousSchool || 'Previous School').slice(0, 200),
            lastGradeCompleted,
            transcriptFileId: firstDoc.documentFileId,
            verificationStatus: 'Pending',
          },
        });
      }

      if (validMarks.length > 0) {
        await tx.applicationSubjectMark.createMany({
          data: validMarks.map((m) => ({
            applicationId: app.id,
            subjectName: m.subjectName.slice(0, 120),
            marks: new Prisma.Decimal(m.marks.toFixed(2)),
            maxMarks: new Prisma.Decimal(m.maxMarks.toFixed(2)),
            semester: m.semester.slice(0, 20),
          })),
        });
      }

      await tx.applicationStatusHistory.create({
        data: {
          applicationId: app.id,
          fromStatus: null,
          toStatus: app.status,
          actorUserId: applicantAccountId,
          reason:
            app.status === 'Draft'
              ? `${pathway === 'Transfer' ? 'Transfer' : 'New'} admission application saved (${savedDocs.length} document(s) attached). Waiting for the non-refundable registration fee before it can be submitted.`
              : `${pathway === 'Transfer' ? 'Transfer' : 'New'} admission application submitted (${savedDocs.length} document(s) attached).`,
        },
      });

      await this.audit.log(
        {
          entityType: 'Application',
          entityId: app.id,
          action: 'CREATE',
          actorUserId: applicantAccountId || undefined,
          actorCode: ActorCode.ACT_13,
          ipAddress: caller.ipAddress,
          userAgent: caller.userAgent,
          afterState: {
            applicationNumber,
            studentName,
            gradeLevel: grade.name,
            pathway,
            documentsCount: savedDocs.length,
            paymentStatus: initialPaymentStatus,
          },
        },
        tx,
      );

      return await tx.application.findUniqueOrThrow({
        where: { id: app.id },
        include: {
          campaign: true,
          subjectMarks: true,
          applicationDocuments: { include: { documentFile: true } },
          transferRecords: true,
          statusHistory: { orderBy: { createdAt: 'asc' } },
        },
      });
    });
    // Safety net: other code paths (AdmissionApplicationService) assign numbers without this lock; the
    // transaction rolls back completely and re-assigns the number when retried.
    const created = await retryOnUniqueCollision(insertApplication, {
      fields: ['applicationNumber'],
      regenerate: async () => undefined,
    });

    this.documentChecks?.checkNewDocuments(created.id);

    if (created.status === 'Draft') {
      // Nothing is announced yet: Admissions and Finance hear of the application once it is submitted.
      return {
        success: true,
        applicationNumber,
        portalUsername: null,
        status: created.status,
        requiresPayment: true,
        emailSent: false,
        emailQueued: false,
        emailError: null,
        data: this.mapApplicationRow(created),
      };
    }
    this.announceSubmittedApplication(created.id, { applicantEmail, studentName, applicationNumber, gradeLevel: grade.name, admissionCycle });
    void this.inviteApplicationGuardian(created.id, created.parentContactJson);
    return {
      success: true,
      applicationNumber,
      portalUsername: null,
      status: created.status,
      requiresPayment: false,
      emailSent: false,
      emailQueued: true,
      emailError: null,
      data: this.mapApplicationRow(created),
    };
  }

  /** Confirmation email and realtime events of a submitted application (never for a draft). */
  private announceSubmittedApplication(
    applicationId: string,
    a: { applicantEmail: string; studentName: string; applicationNumber: string; gradeLevel: string; admissionCycle: string },
  ) {
    const { applicantEmail, studentName, applicationNumber, admissionCycle } = a;
    // The confirmation email no longer holds the applicant's request open (SMTP round trips took
    // seconds and an SMTP outage made submission look slow or failed). It is delivered in the
    // background with retries; the mailer's dedupe key prevents a second copy and every attempt is
    // recorded in the email delivery audit, where failed sends stay retryable by staff.
    this.dispatchApplicationConfirmation({
      toEmail: applicantEmail,
      studentName,
      applicationNumber,
      gradeLevel: a.gradeLevel,
      admissionCycle,
    });
    this.realtime?.publish({
      domain: 'admissions',
      action: 'APPLICATION_SUBMITTED',
      targetApplicationId: applicationId,
      actorCode: ActorCode.ACT_13,
    });
  }

  /**
   * Final submission of a saved application (C-21 gate 1): only once the non-refundable registration fee is paid
   * and verified by the school's server with Chapa (financeStatus Verified, set only by server verification), or
   * when the admission campaign charges no fee. Idempotent: submitting an application that is already submitted
   * returns it unchanged, so a double click or a retry never submits twice. The caller proves ownership with the
   * application's email (or is its signed-in applicant); anything else is "not found".
   */
  async finalizeApplicationSubmission(
    applicationNumber: string,
    caller: { email?: string | null; userId?: string; ipAddress?: string; userAgent?: string },
  ) {
    const app = await this.prisma.application.findUnique({
      where: { applicationNumber: String(applicationNumber || '').trim().toUpperCase() },
      select: {
        id: true,
        applicationNumber: true,
        status: true,
        financeStatus: true,
        applicantEmail: true,
        applicantUserId: true,
        studentName: true,
        gradeLevel: true,
        admissionCycle: true,
        parentContactJson: true,
        campaign: { select: { applicationFeeRequired: true } },
      },
    });
    const email = String(caller.email || '').trim().toLowerCase();
    const owns =
      !!app &&
      ((!!caller.userId && app.applicantUserId === caller.userId) ||
        (!!email && String(app.applicantEmail || '').trim().toLowerCase() === email));
    if (!app || !owns) throw Errors.notFound('No application with this number and email.');
    if (app.status !== 'Draft') {
      return { success: true, applicationNumber: app.applicationNumber, status: app.status, alreadySubmitted: true };
    }
    const feeRequired = app.campaign?.applicationFeeRequired !== false;
    let healFinanceStatus = false;
    if (feeRequired) {
      // The fee is paid only when the server verified it: a settled payment (Verified/Allocated/Receipted)
      // on the application. If an earlier Chapa settlement committed the payment/receipt but lagged before
      // updating application.financeStatus, self-heal financeStatus atomically in the submit transaction below.
      const appInvoiceRead =
        app.financeStatus !== 'Verified' && typeof (this.prisma as any).invoice?.findFirst === 'function'
          ? this.started(
            this.prisma.invoice.findFirst({
              where: { applicationId: app.id, status: { not: 'Cancelled' } },
              select: { status: true },
            }),
          )
          : null;
      const settled = await this.prisma.payment.count({
        where: { applicationId: app.id, status: { in: ['Verified', 'Allocated', 'Receipted'] } },
      });
      if (settled === 0) {
        throw Errors.illegalState(
          'The registration fee has not been paid yet. Pay it online with Chapa; the application can be submitted once the payment is verified.',
          'REGISTRATION_FEE_NOT_PAID',
        );
      }
      if (app.financeStatus !== 'Verified') {
        const appInvoice = await appInvoiceRead;
        if (appInvoice && appInvoice.status !== 'Paid') {
          throw Errors.illegalState(
            'The registration fee payment is still being finalized. Wait a few seconds and try submitting again — you do not need to pay twice.',
            'REGISTRATION_FEE_NOT_PAID',
          );
        }
        healFinanceStatus = true;
      }
    }
    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const moved = await tx.application.updateMany({
        where: { id: app.id, status: 'Draft' },
        data: {
          status: 'Submitted',
          submittedAt: now,
          ...(healFinanceStatus ? { financeStatus: 'Verified', financeVerifiedAt: now } : {}),
        },
      });
      if (moved.count !== 1) return false;
      await tx.applicationStatusHistory.create({
        data: {
          applicationId: app.id,
          fromStatus: 'Draft',
          toStatus: 'Submitted',
          actorUserId: caller.userId ?? null,
          reason: feeRequired
            ? 'Application submitted by the applicant after the registration fee was paid and verified.'
            : 'Application submitted by the applicant (this admission campaign charges no registration fee).',
        },
      });
      await emitAdmissionNewsTx(tx, app.id, 'Submitted');
      await this.audit.log(
        {
          entityType: 'Application',
          entityId: app.id,
          action: 'APPLICATION_SUBMITTED',
          actorUserId: caller.userId,
          actorCode: ActorCode.ACT_13,
          ipAddress: caller.ipAddress,
          userAgent: caller.userAgent,
          afterState: { applicationNumber: app.applicationNumber, status: 'Submitted', registrationFeeVerified: feeRequired },
        },
        tx,
      );
      return true;
    });
    // Independent of each other; neither ever fails the submission.
    const [guardianInvitation, after] = await Promise.all([
      result ? this.inviteApplicationGuardian(app.id, app.parentContactJson) : null,
      this.prisma.application.findUnique({ where: { id: app.id }, select: { status: true } }),
      result ? this.notifyAdmissionOfficers(app.applicationNumber, app.studentName ?? '', app.gradeLevel ?? '') : undefined,
    ]);
    if (result) {
      this.announceSubmittedApplication(app.id, {
        applicantEmail: app.applicantEmail ?? '',
        studentName: app.studentName ?? '',
        applicationNumber: app.applicationNumber,
        gradeLevel: app.gradeLevel ?? '',
        admissionCycle: app.admissionCycle ?? '',
      });
    }
    return {
      success: true,
      applicationNumber: app.applicationNumber,
      status: after?.status ?? 'Submitted',
      alreadySubmitted: !result,
      guardianInvitation,
    };
  }

  /**
   * Gives the guardian named on a submitted application their own account and emails the activation
   * invitation (GuardianManagementService.inviteGuardianForApplication). Never fails the submission: a problem
   * is logged and audited, and the invitation can be resent.
   */
  private async inviteApplicationGuardian(applicationId: string, parentContactJson: unknown, resend = false) {
    const guardian = this.guardianFromApplication(parentContactJson);
    if (!guardian || !this.guardianMgmt) return null;
    try {
      const out = await this.guardianMgmt.inviteGuardianForApplication({ applicationId, guardian, resend });
      return { invited: true, accountStatus: out.accountStatus, emailSent: out.emailSent, emailStatus: out.emailStatus, reusedExistingGuardian: out.reusedExistingGuardian };
    } catch (err: any) {
      this.logger.warn(`Guardian invitation for application ${applicationId} failed: ${err?.message ?? err}`);
      await this.audit
        .log({
          entityType: 'Application',
          entityId: applicationId,
          eventCategory: 'Auth',
          action: 'GUARDIAN_INVITATION_FAILED',
          actorCode: 'ACT-13',
          afterState: { error: String(err?.message ?? err).slice(0, 300) },
        })
        .catch(() => undefined);
      return { invited: false, emailSent: false, emailStatus: 'FAILED', error: String(err?.message ?? 'The guardian could not be invited.') };
    }
  }

  /** The applicant and the guardian learn what to correct. The SMS comes from the event saved with the decision. */
  private tellCorrectionNeeded(
    app: Parameters<EnrollmentWorkflowService['notifyApplicationGuardian']>[0] & { applicantEmail?: string | null },
    reason: string,
  ): void {
    if (app.applicantEmail) {
      void this.mailer
        .sendStatusUpdateEmail({
          toEmail: app.applicantEmail,
          studentName: app.studentName || 'Applicant',
          applicationNumber: app.applicationNumber,
          status: 'Correction Requested',
          notes: reason,
        })
        .catch(() => undefined);
    }
    void this.notifyApplicationGuardian(app, 'correction');
  }

  /** Admission decision to the guardian invited from the application: in-app note and a branded email. */
  private async notifyApplicationGuardian(
    app: { guardianId?: string | null; applicationNumber: string; studentName?: string | null; gradeLevel?: string | null },
    decision: keyof typeof GUARDIAN_ADMISSION_NEWS,
  ) {
    try {
      if (!app.guardianId) return;
      const g = await this.prisma.guardian.findUnique({
        where: { id: app.guardianId },
        select: { person: { select: { firstName: true, lastName: true, userAccount: { select: { id: true, email: true, status: true } } } } },
      });
      const acct = g?.person?.userAccount;
      if (!acct) return;
      const student = app.studentName || 'your child';
      const news = GUARDIAN_ADMISSION_NEWS[decision];
      const lines = news.lines(app.applicationNumber, student, app.gradeLevel ?? 'admission');
      await this.prisma.notification.create({
        data: {
          recipientUserId: acct.id,
          category: 'Announcement',
          title: `Application ${app.applicationNumber} ${news.label}`,
          body: lines.join(' '),
        },
      });
      this.realtime?.pushNotifications([acct.id]);
      if (acct.email && ['Active', 'PendingActivation', 'Invited'].includes(acct.status)) {
        const pendingNote =
          acct.status === 'Active'
            ? []
            : ['Please complete your account activation using your earlier invitation link before signing in to the Parent Portal.'];
        await this.mailer.sendGuardianNotice({
          toEmail: acct.email,
          fullName: [g?.person?.firstName, g?.person?.lastName].filter(Boolean).join(' ') || 'Parent / Guardian',
          subject: `Admission application ${app.applicationNumber} ${news.label}`,
          title: news.title,
          paragraphs: [...lines, ...pendingNote],
          actionLabel: acct.status === 'Active' ? 'Open the Parent Portal' : 'Sign In / Activate Account',
          actionPath: '/login',
          templateType: 'GUARDIAN_ADMISSION_DECISION',
          dedupeKey: `grd_decision_${app.applicationNumber}_${decision}`,
        });
      }
    } catch (err: any) {
      this.logger.warn(`Guardian decision notice for ${app.applicationNumber} failed: ${err?.message ?? err}`);
    }
  }

  /**
   * The applicant (application number + email) asks for the guardian's invitation again, e.g. the email did not
   * arrive or the link expired. Goes only to the guardian email stored on the application; at most once every
   * 10 minutes; a guardian whose account is already active is told to sign in instead.
   */
  async resendApplicationGuardianInvitation(applicationNumber: string, caller: { email?: string | null; userId?: string }) {
    const app = await this.prisma.application.findUnique({
      where: { applicationNumber: String(applicationNumber || '').trim().toUpperCase() },
      select: { id: true, applicationNumber: true, status: true, applicantEmail: true, applicantUserId: true, parentContactJson: true, guardianId: true },
    });
    const email = String(caller.email || '').trim().toLowerCase();
    const owns =
      !!app &&
      ((!!caller.userId && app.applicantUserId === caller.userId) ||
        (!!email && String(app.applicantEmail || '').trim().toLowerCase() === email));
    if (!app || !owns) throw Errors.notFound('No application with this number and email.');
    if (app.status === 'Draft' || app.status === 'Withdrawn') {
      throw Errors.illegalState('Submit the application first; the guardian is invited when it is submitted.', 'APPLICATION_NOT_SUBMITTED');
    }
    if (!this.guardianFromApplication(app.parentContactJson)) {
      throw Errors.validation('This application has no guardian details.', undefined, 'NO_GUARDIAN_ON_APPLICATION');
    }
    if (app.guardianId) {
      const g = await this.prisma.guardian.findUnique({
        where: { id: app.guardianId },
        select: { person: { select: { userAccount: { select: { id: true, status: true } } } } },
      });
      const acct = g?.person?.userAccount;
      if (acct?.status === 'Active') {
        return { success: true, applicationNumber: app.applicationNumber, emailSent: false, emailStatus: 'ALREADY_ACTIVE', message: 'The guardian account is already active. The guardian can sign in, or use "Forgot password".' };
      }
      if (acct) {
        const recent = await this.prisma.activationToken.findFirst({
          where: { userId: acct.id, purpose: 'Activation', consumedAt: null, createdAt: { gt: new Date(Date.now() - 10 * 60 * 1000) } },
          select: { id: true },
        });
        if (recent) {
          throw Errors.conflict('An invitation was sent less than 10 minutes ago. Ask the guardian to check their inbox and spam folder.', 'INVITATION_RECENTLY_SENT');
        }
      }
    }
    const out = await this.inviteApplicationGuardian(app.id, app.parentContactJson, true);
    if (!out || out.invited === false) {
      throw Errors.illegalState((out as any)?.error || 'The guardian invitation could not be sent.', 'GUARDIAN_INVITATION_FAILED');
    }
    return { success: true, applicationNumber: app.applicationNumber, emailSent: out.emailSent, emailStatus: out.emailStatus };
  }

  /** In-app notification to every active Admission Officer: a new paid application waits for review. */
  private async notifyAdmissionOfficers(applicationNumber: string, studentName: string, gradeLevel: string) {
    try {
      const officers = await this.prisma.userRole.findMany({
        where: { revokedAt: null, role: { code: ActorCode.ACT_05 }, user: { status: 'Active' } },
        select: { userId: true },
        take: 200,
      });
      const recipients = await filterRecipientsByPreference(this.prisma, [...new Set(officers.map((o) => o.userId))], 'Announcement');
      if (recipients.length === 0) return;
      await this.prisma.notification.createMany({
        data: recipients.map((recipientUserId) => ({
          recipientUserId,
          category: 'Announcement',
          title: `New admission application ${applicationNumber}`,
          body: `${studentName || 'An applicant'} submitted an application for ${gradeLevel || 'admission'} after paying the registration fee. It is ready for review.`,
        })),
      });
      this.realtime?.pushNotifications(recipients);
    } catch (err) {
      // The application is submitted either way; the officer queue shows it.
      this.logger.warn(`Admission officer notification for ${applicationNumber} failed: ${(err as Error).message}`);
    }
  }

  /**
   * Discards a saved application whose registration fee was never paid, so the applicant can start over. Refused
   * once a payment is verified or a Chapa checkout is still open (its money must land on this application).
   */
  async discardDraftApplication(applicationNumber: string, caller: { email?: string | null; userId?: string; ipAddress?: string }) {
    const app = await this.prisma.application.findUnique({
      where: { applicationNumber: String(applicationNumber || '').trim().toUpperCase() },
      select: { id: true, applicationNumber: true, status: true, financeStatus: true, applicantEmail: true, applicantUserId: true },
    });
    const email = String(caller.email || '').trim().toLowerCase();
    const owns =
      !!app &&
      ((!!caller.userId && app.applicantUserId === caller.userId) ||
        (!!email && String(app.applicantEmail || '').trim().toLowerCase() === email));
    if (!app || !owns) throw Errors.notFound('No application with this number and email.');
    if (app.status !== 'Draft') throw Errors.illegalState('Only an application that was not submitted can be discarded.', 'NOT_A_DRAFT');
    const payments = await this.prisma.payment.findMany({
      where: { applicationId: app.id, status: { notIn: ['Failed', 'Cancelled', 'Rejected', 'Expired'] } },
      select: { status: true },
      take: 20,
    });
    if (app.financeStatus === 'Verified' || payments.length > 0) {
      throw Errors.illegalState(
        'The registration fee of this application is paid or a payment is still in progress, so it cannot be discarded. Submit it instead.',
        'DRAFT_HAS_PAYMENT',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.application.updateMany({ where: { id: app.id, status: 'Draft' }, data: { status: 'Withdrawn' } });
      if (moved.count !== 1) return;
      await tx.invoice.updateMany({ where: { applicationId: app.id, status: { not: 'Paid' } }, data: { status: 'Cancelled' } });
      await tx.applicationStatusHistory.create({
        data: {
          applicationId: app.id,
          fromStatus: 'Draft',
          toStatus: 'Withdrawn',
          actorUserId: caller.userId ?? null,
          reason: 'Unpaid saved application discarded by the applicant.',
        },
      });
      await this.audit.log(
        {
          entityType: 'Application',
          entityId: app.id,
          action: 'APPLICATION_DRAFT_DISCARDED',
          actorUserId: caller.userId,
          actorCode: ActorCode.ACT_13,
          ipAddress: caller.ipAddress,
          afterState: { applicationNumber: app.applicationNumber },
        },
        tx,
      );
    });
    return { success: true, applicationNumber: app.applicationNumber, status: 'Withdrawn' };
  }

  /**
   * Sends the application confirmation without holding up the applicant. A temporary mail-server failure is
   * retried by the shared email retry (IamMailerService.retryFailedEmails); permanent failures are visible in
   * the administrator's email log instead of being retried blindly here.
   */
  private dispatchApplicationConfirmation(
    params: Parameters<IamMailerService['sendApplicationConfirmation']>[0],
  ): void {
    void this.mailer
      .sendApplicationConfirmation(params)
      .then((result) => {
        if (!result.sent) {
          this.logger.warn(
            `Application confirmation ${params.applicationNumber} not accepted (${result.status}${result.willRetry ? ', will retry' : ''}): ${result.error ?? ''}`,
          );
        }
      })
      .catch((err) => this.logger.warn(`Application confirmation ${params.applicationNumber} threw: ${(err as Error)?.message ?? err}`));
  }

  /** What an application owes now: its live invoice, else the fee of the approved tariff in force. */
  private async applicationAmountOwed(
    app: Parameters<typeof applicationFeeFor>[1] & { id: string; campaign?: { academicYearId: string | null } | null },
  ): Promise<number | undefined> {
    const feeRead = this.started(
      app.campaign && app.campaignId
        ? resolveApplicationFee(this.prisma, {
          academicYearId: app.campaign.academicYearId ?? null,
          gradeId: app.targetGradeId,
          asOf: app.submittedAt ?? app.createdAt,
        })
        : applicationFeeFor(this.prisma, app),
    );
    const invoice = await findApplicationInvoice(this.prisma, app.id);
    return invoice ? Number(invoice.totalAmountEtb) : (await feeRead)?.amountEtb;
  }

  async trackByApplicationNumber(searchCode: string, session?: SmisSession, verificationEmail?: string) {
    const clean = (searchCode || '').trim();
    if (!clean) {
      throw Errors.validation('Application reference number is required.');
    }

    const found = await this.prisma.application.findFirst({
      where: {
        OR: [
          { applicationNumber: { equals: clean, mode: 'insensitive' } },
          ...(clean.length === 36 ? [{ id: clean }] : []),
        ],
      },
      orderBy: { createdAt: 'desc' },
      include: {
        campaign: true,
        subjectMarks: true,
        applicationDocuments: { include: { documentFile: true } },
        transferRecords: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });

    if (!found) {
      throw Errors.notFound(`No application record matching '${clean}' was found.`);
    }

    const paymentsRead = this.started(
      this.prisma.payment.findMany({
        where: { applicationId: found.id },
        include: { receipt: true },
        orderBy: { createdAt: 'desc' },
      }),
    );
    // Only needed while the fee is unpaid; read with the payments instead of after them.
    const owedRead = found.financeStatus === 'Verified' ? null : this.started(this.applicationAmountOwed(found));
    const payments = await paymentsRead;

    const isOwner = Boolean(session && found.applicantUserId && session.userId === found.applicantUserId);
    const isStaff = Boolean(
      session &&
      [
        ActorCode.ACT_01,
        ActorCode.ACT_02,
        ActorCode.ACT_03,
        ActorCode.ACT_04,
        ActorCode.ACT_05,
        ActorCode.ACT_07,
      ].includes(session.actorCode as ActorCode),
    );

    // Without account ownership or staff access, the applicant's email is required; a wrong or
    // missing email answers exactly like an unknown number (no existence oracle).
    const proven = isOwner || isStaff || applicantEmailMatches(found.applicantEmail, verificationEmail);
    if (!proven) {
      throw Errors.notFound(`No application record matching '${clean}' was found.`);
    }

    const mapped = this.mapApplicationRow(found, payments);
    // The amount saved on the application dates from when it was saved; until it is paid, show what is owed now:
    // its invoice, or (not billed yet) the fee of the approved tariff in force. Same source as the payment page.
    if (!mapped.paymentVerified) {
      const owed = await (owedRead ?? this.applicationAmountOwed(found));
      if (owed != null && owed > 0) mapped.paymentRequiredEtb = owed;
    }
    if (!isOwner && !isStaff) {
      return {
        success: true,
        data: {
          id: mapped.id,
          applicationNumber: mapped.applicationNumber,
          studentName: mapped.studentName,
          gradeLevel: mapped.gradeLevel,
          pathway: mapped.pathway,
          admissionCycle: mapped.admissionCycle,
          status: mapped.status,
          financeStatus: mapped.financeStatus,
          registrarStatus: mapped.registrarStatus,
          correctionReason: mapped.correctionReason,
          rejectionReason: mapped.rejectionReason,
          admissionNotes: mapped.admissionNotes,
          submittedAt: mapped.submittedAt,
          updatedAt: mapped.updatedAt,
          paymentRequiredEtb: mapped.paymentRequiredEtb,
          paymentVerified: mapped.paymentVerified,
          statusHistory: mapped.statusHistory,
          documentsCount: mapped.documents.length,
        },
      };
    }

    return {
      success: true,
      data: mapped,
    };
  }

  async listApplications(
    filters?: { status?: string; search?: string; pathway?: string },
    session?: SmisSession,
  ) {
    const checksRead = ADMISSION_REVIEWERS.has(session?.actorCode ?? '') ? this.documentChecks?.latestStatuses() : undefined;
    const isApplicant = session?.actorCode === ActorCode.ACT_13;
    const rawRows = await this.fetchHydratedApplicationsSql({
      applicantUserId: isApplicant ? session.userId : undefined,
      forList: !isApplicant,
      statusIn: filters?.status && filters.status !== 'ALL' ? [filters.status] : undefined,
      pathway: filters?.pathway,
      searchQuery: filters?.search,
      limit: 250,
    });
    if (rawRows) {
      // The list shows the result only; what was read from a document is on the application's own page.
      const checks = await checksRead;
      return {
        success: true,
        // Most of the list's size was each application's history, payments and raw form, which only the
        // application's own page (getApplicationDetail) shows.
        data: rawRows.map((r) => {
          const row = this.mapApplicationRow(r, r.paymentRows || [], undefined, checks);
          if (isApplicant) return row;
          const { payments: _payments, paymentInfo: _paymentInfo, personalInfo: _personalInfo, parentContact, documents, ...listed } = row;
          return {
            ...listed,
            parentContact: {
              guardianFullName: parentContact.guardianFullName,
              guardianEmail: parentContact.guardianEmail,
              guardianPhone: parentContact.guardianPhone,
              guardianRelationship: parentContact.guardianRelationship,
            },
            // The web app builds the view and download addresses from documentFileId.
            documents: documents.map(({ documentType: _type, viewUrl: _view, downloadUrl: _download, createdAt: _at, ...doc }: any) => doc),
            statusHistory: [],
          };
        }),
      };
    }

    const where: Prisma.ApplicationWhereInput = {};
    if (session?.actorCode === ActorCode.ACT_13) {
      where.applicantUserId = session.userId;
    } else {
      where.NOT = { status: 'Draft' };
    }
    if (filters?.status && filters.status !== 'ALL') {
      where.status = filters.status;
    }
    if (filters?.pathway && filters.pathway !== 'ALL') {
      where.pathway = filters.pathway;
    }
    if (filters?.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { applicationNumber: { contains: q, mode: 'insensitive' } },
        { studentName: { contains: q, mode: 'insensitive' } },
        { applicantEmail: { contains: q, mode: 'insensitive' } },
      ];
    }

    const rows = await this.prisma.application.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 250,
      include: {
        campaign: true,
        subjectMarks: true,
        applicationDocuments: { include: { documentFile: true } },
        transferRecords: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });

    const appIds = rows.map((r) => r.id);
    const payments = appIds.length
      ? await this.prisma.payment.findMany({
        where: { applicationId: { in: appIds } },
        include: { receipt: true },
        orderBy: { createdAt: 'desc' },
      })
      : [];
    const paymentByApp = new Map<string, any[]>();
    for (const p of payments) {
      if (!p.applicationId) continue;
      const arr = paymentByApp.get(p.applicationId) || [];
      arr.push(p);
      paymentByApp.set(p.applicationId, arr);
    }

    return {
      success: true,
      data: rows.map((r) => this.mapApplicationRow(r, paymentByApp.get(r.id) || [])),
    };
  }

  async getApplicationDetail(idOrCode: string, session?: SmisSession) {
    const clean = (idOrCode || '').trim();
    if (!clean) throw Errors.validation('Application ID or applicationNumber is required.');

    const app = await this.prisma.application.findFirst({
      where: {
        OR: [
          { applicationNumber: { equals: clean, mode: 'insensitive' } },
          ...(clean.length === 36 ? [{ id: clean }] : []),
        ],
      },
      include: {
        campaign: true,
        subjectMarks: true,
        applicationDocuments: {
          include: {
            documentFile: true,
            documentVerifications: { orderBy: { createdAt: 'desc' } },
          },
        },
        transferRecords: true,
        admissionDecisions: { orderBy: { decidedAt: 'desc' } },
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });

    if (!app) {
      throw Errors.notFound(`Application '${clean}' not found.`);
    }

    if (session?.actorCode === ActorCode.ACT_13 && app.applicantUserId !== session.userId) {
      throw Errors.forbidden('Applicants can only open their own application dossier.');
    }

    const reviewsDocuments = ADMISSION_REVIEWERS.has(session?.actorCode ?? '');
    const [payments, actorNames, documentChecks] = await Promise.all([
      this.prisma.payment.findMany({
        where: { applicationId: app.id },
        include: { receipt: true, paymentEvents: { orderBy: { createdAt: 'desc' } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.resolveActorNamesMap([app]),
      reviewsDocuments ? this.documentChecks?.latest(app.id) : undefined,
    ]);
    const mapped = this.mapApplicationRow(app, payments, actorNames, documentChecks);
    if (!mapped.paymentVerified && mapped.paymentRequiredEtb <= 0 && (app.campaign as any)?.applicationFeeRequired !== false) {
      const owed = await this.applicationAmountOwed(app);
      if (owed != null && owed > 0) mapped.paymentRequiredEtb = owed;
    }

    return {
      success: true,
      data: mapped,
    };
  }

  async updateApplicationWorkflow(
    idOrCode: string,
    body: {
      action: string;
      notes?: string;
      correctionNotes?: string;
      reason?: string;
      documentId?: string;
      approved?: boolean;
      isApproved?: boolean;
      updatedData?: Record<string, any>;
      /** Applicant email; required for RESUBMIT by a caller who does not own the application. */
      verificationEmail?: string;
    },
    caller: { userId?: string; actorCode?: string; ipAddress?: string; email?: string },
  ) {
    const app = await this.prisma.application.findFirst({
      where: {
        OR: [
          { applicationNumber: { equals: idOrCode, mode: 'insensitive' } },
          ...(idOrCode.length === 36 ? [{ id: idOrCode }] : []),
        ],
      },
      include: {
        campaign: true,
        subjectMarks: true,
        applicationDocuments: { include: { documentFile: true } },
        transferRecords: true,
      },
    });
    if (!app) throw Errors.notFound('Application not found.');

    const action = (body.action || '').toUpperCase();
    if (app.status === 'Draft') {
      throw Errors.illegalState(
        'This application has not been submitted: the applicant has not paid the registration fee and submitted it yet.',
        'APPLICATION_NOT_SUBMITTED',
      );
    }
    if (
      ['PaymentVerified', 'RegistrationProcessing', 'Enrolled'].includes(app.status) &&
      action !== 'ADD_REMARK'
    ) {
      throw Errors.illegalState(
        'Admission workflow decisions cannot be changed after Finance payment verification.',
        'ADMISSION_WORKFLOW_ALREADY_ADVANCED',
      );
    }

    if (action === 'RESUBMIT') {
      const ownsByAccount = Boolean(
        caller.userId && caller.actorCode === ActorCode.ACT_13 && app.applicantUserId && app.applicantUserId === caller.userId,
      );
      const ownsByEmail =
        applicantEmailMatches(app.applicantEmail, body.verificationEmail) ||
        (caller.actorCode === ActorCode.ACT_13 && !app.applicantUserId && applicantEmailMatches(app.applicantEmail, caller.email));
      if (!ownsByAccount && !ownsByEmail) {
        throw Errors.forbidden(
          'You are only allowed to resubmit corrections for your own application. Provide the email address used on the application.',
          'APPLICANT_OWNERSHIP_REQUIRED',
        );
      }
      if (app.status !== 'NeedsCorrection') {
        throw Errors.illegalState(
          'Documents and details can only be updated when the Admission Office requests corrections.',
          'CORRECTION_NOT_REQUESTED',
        );
      }

      const upd = body.updatedData || {};
      const nextName = String(upd.studentName || app.studentName || '').trim();
      const nextEmail = String(upd.email || app.applicantEmail || '').trim().toLowerCase();
      const nextPhone = String(upd.phone || app.applicantPhone || '').trim();
      const nextPrevSchool = upd.previousSchool !== undefined ? String(upd.previousSchool).trim() : app.previousSchool;
      const newDocs: any[] = Array.isArray(upd.documents) ? upd.documents : [];
      const savedDocs: Array<{ documentFileId: string; docRequirementCode: string; fileName: string }> = [];
      savedDocs.push(
        ...(await this.persistIncomingFiles(newDocs, caller.userId || app.applicantUserId || ANONYMOUS_UPLOAD_USER_ID)),
      );

      const updated = await this.prisma.$transaction(async (tx) => {
        if (savedDocs.length > 0) {
          await tx.applicationDocument.createMany({
            data: savedDocs.map((sd) => ({
              applicationId: app.id,
              docRequirementCode: sd.docRequirementCode,
              documentFileId: sd.documentFileId,
              verificationStatus: 'Pending',
            })),
          });
        }

        const existingPersonal = (app.personalInfoJson as Record<string, any> | null) || {};
        const nextApp = await tx.application.update({
          where: { id: app.id },
          data: {
            studentName: nextName,
            applicantEmail: nextEmail,
            applicantPhone: nextPhone,
            previousSchool: nextPrevSchool,
            status: 'Submitted',
            correctionReason: null,
            personalInfoJson: {
              ...existingPersonal,
              fullName: nextName,
              email: nextEmail,
              phone: nextPhone,
              address: upd.address ?? existingPersonal.address,
            },
          },
          include: {
            campaign: true,
            subjectMarks: true,
            applicationDocuments: { include: { documentFile: true } },
            transferRecords: true,
            statusHistory: { orderBy: { createdAt: 'asc' } },
          },
        });

        await tx.applicationStatusHistory.create({
          data: {
            applicationId: app.id,
            fromStatus: app.status,
            toStatus: 'Submitted',
            actorUserId: caller.userId || app.applicantUserId || null,
            reason: body.notes || 'Applicant uploaded corrected documents and details for re-verification.',
          },
        });

        await this.audit.log(
          {
            entityType: 'Application',
            entityId: app.id,
            action: 'RESUBMIT',
            actorUserId: caller.userId || app.applicantUserId || undefined,
            actorCode: caller.actorCode || ActorCode.ACT_13,
            ipAddress: caller.ipAddress,
            afterState: { status: 'Submitted', newDocumentsCount: savedDocs.length },
          },
          tx,
        );
        return nextApp;
      });

      this.documentChecks?.checkNewDocuments(app.id);
      this.realtime?.publish({ domain: 'admissions', action: 'APPLICATION_RESUBMITTED', targetApplicationId: app.id });
      return { success: true, data: this.mapApplicationRow(updated) };
    }

    if (!caller.userId) {
      throw Errors.unauthorized('Admission staff authentication is required for this decision.');
    }

    if (action === 'VERIFY_DOCUMENTS' || action === 'VERIFY_MARKS' || action === 'START_REVIEW') {
      if (['Rejected', 'Withdrawn'].includes(app.status)) {
        throw Errors.illegalState(
          `Cannot verify documents for an application in status '${app.status}'.`,
          'INVALID_APPLICATION_TRANSITION',
        );
      }
      const targetDocIds = body.documentId ? [body.documentId] : app.applicationDocuments.map((d) => d.id);
      const verifiedDocIds = new Set<string>([
        ...(app.applicationDocuments || [])
          .filter((d) => d.verificationStatus === 'Verified')
          .map((d) => d.id),
        ...targetDocIds,
      ]);
      const allDocsNowVerified =
        (app.applicationDocuments || []).length > 0 &&
        (app.applicationDocuments || []).every((d) => verifiedDocIds.has(d.id));
      const pendingTransferIds = (app.transferRecords || [])
        .filter((tr) => tr.verificationStatus === 'Pending')
        .map((tr) => tr.id);
      const shouldVerifyTransfer =
        app.pathway === 'Transfer' &&
        pendingTransferIds.length > 0 &&
        (allDocsNowVerified || !body.documentId);

      const updated = await this.prisma.$transaction(async (tx) => {
        if (targetDocIds.length > 0) {
          await tx.applicationDocument.updateMany({
            where: { id: { in: targetDocIds }, applicationId: app.id },
            data: { verificationStatus: 'Verified' },
          });
          await tx.documentVerification.createMany({
            data: targetDocIds.map((did) => ({
              applicationDocumentId: did,
              reviewerUserId: caller.userId!,
              decision: 'Verified',
              notes: body.notes || 'Verified against original supporting document.',
            })),
          });
        }

        if (shouldVerifyTransfer) {
          await tx.transferRecord.updateMany({
            where: { id: { in: pendingTransferIds }, verificationStatus: 'Pending' },
            data: { verificationStatus: 'Verified', verifiedByUserId: caller.userId! },
          });
          for (const trId of pendingTransferIds) {
            await this.audit.log(
              {
                entityType: 'TransferRecord',
                entityId: trId,
                action: 'TRANSFER_CLEARANCE_VERIFIED',
                actorUserId: caller.userId,
                actorCode: caller.actorCode || ActorCode.ACT_05,
                ipAddress: caller.ipAddress,
                afterState: { verificationStatus: 'Verified', applicationId: app.id },
              },
              tx,
            );
          }
        }

        const nextStatus = ['ApprovedByAdmissions', 'FinancePending', 'PaymentVerified', 'Enrolled'].includes(app.status)
          ? app.status
          : 'UnderReview';

        const nextApp = await tx.application.update({
          where: { id: app.id },
          data: {
            status: nextStatus,
            admissionNotes: body.notes ? String(body.notes) : app.admissionNotes,
          },
          include: {
            campaign: true,
            subjectMarks: true,
            applicationDocuments: { include: { documentFile: true } },
            transferRecords: true,
            admissionDecisions: { orderBy: { decidedAt: 'desc' } },
            statusHistory: { orderBy: { createdAt: 'asc' } },
          },
        });

        await tx.applicationStatusHistory.create({
          data: {
            applicationId: app.id,
            fromStatus: app.status,
            toStatus: nextStatus,
            actorUserId: caller.userId!,
            reason:
              body.notes ||
              (shouldVerifyTransfer
                ? 'Documents and transfer clearance verified by Admission Officer.'
                : 'Documents examined and verified by Admission Officer.'),
          },
        });

        await this.audit.log(
          {
            entityType: 'Application',
            entityId: app.id,
            action: 'VERIFY_DOCUMENTS',
            actorUserId: caller.userId,
            actorCode: caller.actorCode || ActorCode.ACT_05,
            ipAddress: caller.ipAddress,
            afterState: {
              verifiedDocIds: targetDocIds,
              transferClearanceVerified: shouldVerifyTransfer,
              status: nextStatus,
            },
          },
          tx,
        );
        return nextApp;
      });

      this.realtime?.publish({ domain: 'admissions', action: 'DOCUMENTS_VERIFIED', targetApplicationId: app.id });
      const actorNames = await this.resolveActorNamesMap([updated]);
      return { success: true, data: this.mapApplicationRow(updated, undefined, actorNames) };
    }

    if (action === 'VERIFY_TRANSFER_CLEARANCE') {
      if (app.pathway !== 'Transfer' || (app.transferRecords || []).length === 0) {
        throw Errors.validation('This application does not have a transfer clearance record.');
      }
      if (['Rejected', 'Withdrawn'].includes(app.status)) {
        throw Errors.illegalState(
          `Cannot update transfer clearance for an application in status '${app.status}'.`,
          'INVALID_APPLICATION_TRANSITION',
        );
      }
      const isApproved = body.approved ?? body.isApproved ?? true;
      const reason = String(body.reason || body.notes || '').trim();
      if (!isApproved && reason.length < 5) {
        throw Errors.validation('Rejection reason (at least 5 characters) is mandatory when rejecting transfer clearance.');
      }

      const targetStatus = isApproved ? 'Verified' : 'Rejected';
      const nextAppStatus = isApproved
        ? ['ApprovedByAdmissions', 'FinancePending', 'PaymentVerified', 'Enrolled'].includes(app.status)
          ? app.status
          : 'UnderReview'
        : 'NeedsCorrection';

      const updated = await this.prisma.$transaction(async (tx) => {
        await tx.transferRecord.updateMany({
          where: { applicationId: app.id },
          data: {
            verificationStatus: targetStatus,
            verifiedByUserId: caller.userId!,
          },
        });
        const nextApp = await tx.application.update({
          where: { id: app.id },
          data: {
            status: nextAppStatus,
            correctionReason: isApproved ? app.correctionReason : reason,
            admissionNotes: body.notes ? String(body.notes) : app.admissionNotes,
          },
          include: {
            campaign: true,
            subjectMarks: true,
            applicationDocuments: { include: { documentFile: true } },
            transferRecords: true,
            admissionDecisions: { orderBy: { decidedAt: 'desc' } },
            statusHistory: { orderBy: { createdAt: 'asc' } },
          },
        });
        await tx.applicationStatusHistory.create({
          data: {
            applicationId: app.id,
            fromStatus: app.status,
            toStatus: nextAppStatus,
            actorUserId: caller.userId!,
            reason:
              reason ||
              (isApproved
                ? 'Prior school transfer clearance and transcripts verified.'
                : 'Transfer clearance rejected.'),
          },
        });
        if (!isApproved) await emitAdmissionNewsTx(tx, app.id, 'NeedsCorrection');
        await this.audit.log(
          {
            entityType: 'Application',
            entityId: app.id,
            action: isApproved ? 'TRANSFER_CLEARANCE_VERIFIED' : 'TRANSFER_CLEARANCE_REJECTED',
            actorUserId: caller.userId,
            actorCode: caller.actorCode || ActorCode.ACT_05,
            ipAddress: caller.ipAddress,
            afterState: { verificationStatus: targetStatus, status: nextAppStatus },
          },
          tx,
        );
        return nextApp;
      });

      if (!isApproved) this.tellCorrectionNeeded(updated, `Transfer clearance: ${reason}`);
      this.realtime?.publish({ domain: 'admissions', action: 'DOCUMENTS_VERIFIED', targetApplicationId: app.id });
      const actorNames = await this.resolveActorNamesMap([updated]);
      return { success: true, data: this.mapApplicationRow(updated, undefined, actorNames) };
    }

    if (action === 'ADD_REMARK') {
      const remark = String(body.notes || '').trim();
      if (!remark) throw Errors.validation('Internal remark text cannot be empty.');
      const timestamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const mergedNote = app.admissionNotes
        ? `${app.admissionNotes}\n[${timestamp}] ${remark}`
        : `[${timestamp}] ${remark}`;

      const updated = await this.prisma.$transaction(async (tx) => {
        const nextApp = await tx.application.update({
          where: { id: app.id },
          data: { admissionNotes: mergedNote },
          include: {
            campaign: true,
            subjectMarks: true,
            applicationDocuments: { include: { documentFile: true } },
            transferRecords: true,
            statusHistory: { orderBy: { createdAt: 'asc' } },
          },
        });

        await tx.applicationStatusHistory.create({
          data: {
            applicationId: app.id,
            fromStatus: app.status,
            toStatus: app.status,
            actorUserId: caller.userId!,
            reason: `Internal Remark: ${remark}`,
          },
        });
        return nextApp;
      });

      this.realtime?.publish({ domain: 'admissions', action: 'REMARK_ADDED', targetApplicationId: app.id });
      return { success: true, data: this.mapApplicationRow(updated) };
    }

    if (action === 'APPROVE') {
      if (['ApprovedByAdmissions', 'FinancePending'].includes(app.status)) {
        throw Errors.conflict(
          'This application has already been approved and transferred to Finance.',
          'ALREADY_TRANSFERRED_TO_FINANCE',
        );
      }
      if (!['Submitted', 'UnderReview', 'WaitingList'].includes(app.status)) {
        throw Errors.illegalState(
          `Cannot approve application in status '${app.status}'. Only Submitted, UnderReview, or WaitingList applications may be approved and sent to Finance.`,
          'INVALID_APPLICATION_TRANSITION',
        );
      }

      const personal = (app.personalInfoJson as Record<string, any> | null) || {};
      const hasName = Boolean(String(app.studentName || personal.fullName || '').trim());
      const hasEmail = Boolean(String(app.applicantEmail || personal.email || '').trim());
      const hasGrade = Boolean(String(app.gradeLevel || '').trim() || app.targetGradeId);
      const needsStream = /grade\s*(11|12)\b/i.test(String(app.gradeLevel || ''));
      const hasStream = !needsStream || Boolean(app.targetStreamId || String(app.streamName || '').trim());
      const hasTransferOrigin =
        app.pathway !== 'Transfer' ||
        Boolean(String(app.previousSchool || '').trim()) ||
        (app.transferRecords || []).length > 0;

      if (!hasName || !hasEmail || !hasGrade || !hasStream || !hasTransferOrigin) {
        throw Errors.illegalState(
          'This application is incomplete and cannot be sent to Finance. Ensure student details, contact email, target grade/stream, and prior school details are present.',
          'INCOMPLETE_APPLICATION',
        );
      }

      const docs = app.applicationDocuments || [];
      if (docs.length === 0) {
        throw Errors.illegalState(
          'Required supporting documents must be uploaded and verified before sending this application to Finance.',
          'DOCUMENTS_REQUIRED',
        );
      }
      const unverifiedDocs = docs.filter((d) => d.verificationStatus !== 'Verified');
      if (unverifiedDocs.length > 0) {
        throw Errors.illegalState(
          `All application documents must be verified before sending to Finance (${unverifiedDocs.length} remaining: ${unverifiedDocs.map((d) => d.docRequirementCode).join(', ')}).`,
          'DOCUMENTS_NOT_VERIFIED',
        );
      }

      const transferRecords = app.transferRecords || [];
      let promotePendingTransferIds: string[] = [];
      if (app.pathway === 'Transfer' && transferRecords.length > 0) {
        if (transferRecords.some((tr) => tr.verificationStatus === 'Rejected')) {
          throw Errors.illegalState(
            'Transfer clearance was rejected and must be verified before approving this transfer application (BR-010).',
            'TRANSFER_CLEARANCE_REQUIRED',
          );
        }
        const pendingTransfers = transferRecords.filter((tr) => tr.verificationStatus !== 'Verified');
        if (pendingTransfers.length > 0) {
          const allTranscriptsVerified = pendingTransfers.every((tr) =>
            docs.some((d) => d.documentFileId === tr.transcriptFileId && d.verificationStatus === 'Verified'),
          );
          if (!allTranscriptsVerified) {
            throw Errors.illegalState(
              'Transfer clearance and official transcript must be verified before approving this transfer application (BR-010).',
              'TRANSFER_CLEARANCE_REQUIRED',
            );
          }
          promotePendingTransferIds = pendingTransfers.map((tr) => tr.id);
        }
      }

      // C-21 gate 1: the applicant may have paid the application fee before the decision (verified with Chapa or
      // by Finance). Approval then forwards the application directly; the fee is never charged twice.
      const feePaidBeforeDecision = app.financeStatus === 'Verified';
      const transferAt = new Date();
      const updated = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.application.updateMany({
          where: {
            id: app.id,
            status: { in: ['Submitted', 'UnderReview', 'WaitingList'] },
          },
          data: {
            status: 'ApprovedByAdmissions',
            financeStatus: feePaidBeforeDecision ? 'Verified' : 'Pending',
            admissionNotes: body.notes || app.admissionNotes || null,
            rejectionReason: null,
            correctionReason: null,
          },
        });
        if (claimed.count === 0) {
          throw Errors.conflict(
            'This application has already been approved and transferred to Finance.',
            'ALREADY_TRANSFERRED_TO_FINANCE',
          );
        }

        if (promotePendingTransferIds.length > 0) {
          await tx.transferRecord.updateMany({
            where: { id: { in: promotePendingTransferIds }, verificationStatus: 'Pending' },
            data: { verificationStatus: 'Verified', verifiedByUserId: caller.userId! },
          });
          for (const trId of promotePendingTransferIds) {
            await this.audit.log(
              {
                entityType: 'TransferRecord',
                entityId: trId,
                action: 'TRANSFER_CLEARANCE_VERIFIED',
                actorUserId: caller.userId,
                actorCode: caller.actorCode || ActorCode.ACT_05,
                ipAddress: caller.ipAddress,
                afterState: { verificationStatus: 'Verified', applicationId: app.id },
              },
              tx,
            );
          }
        }

        await tx.admissionDecision.create({
          data: {
            applicationId: app.id,
            decidedByUserId: caller.userId!,
            outcome: 'Accepted',
            reason: body.notes || 'Approved by Admission Officer and forwarded to Finance.',
            decidedAt: transferAt,
          },
        });

        await tx.applicationStatusHistory.create({
          data: {
            applicationId: app.id,
            fromStatus: app.status,
            toStatus: 'ApprovedByAdmissions',
            actorUserId: caller.userId!,
            reason: body.notes || 'Approved by Admission Office and routed to Finance.',
            createdAt: transferAt,
          },
        });
        await emitAdmissionNewsTx(tx, app.id, 'Approved');

        await this.audit.log(
          {
            entityType: 'Application',
            entityId: app.id,
            action: 'ADMISSION_APPROVED',
            actorUserId: caller.userId,
            actorCode: caller.actorCode || ActorCode.ACT_05,
            ipAddress: caller.ipAddress,
            beforeState: { status: app.status },
            afterState: {
              status: 'ApprovedByAdmissions',
              financeStatus: feePaidBeforeDecision ? 'Verified' : 'Pending',
              forwardedToFinance: true,
              transferredByUserId: caller.userId,
              transferredAt: transferAt.toISOString(),
            },
          },
          tx,
        );

        const includeRelations = {
          campaign: true,
          subjectMarks: true,
          applicationDocuments: { include: { documentFile: true } },
          transferRecords: true,
          admissionDecisions: { orderBy: { decidedAt: 'desc' as const } },
          statusHistory: { orderBy: { createdAt: 'asc' as const } },
        };

        const nextApp = await tx.application.findUnique({
          where: { id: app.id },
          include: includeRelations,
        });

        if (feePaidBeforeDecision) {
          const forwarded = await tx.application.update({
            where: { id: app.id },
            data: { status: 'PaymentVerified', registrarStatus: 'ReadyForEnrollment' },
            include: includeRelations,
          });
          await tx.applicationStatusHistory.create({
            data: {
              applicationId: app.id,
              fromStatus: 'ApprovedByAdmissions',
              toStatus: 'PaymentVerified',
              actorUserId: caller.userId!,
              reason: 'The application fee was paid and verified before the decision; forwarded to the Registrar.',
            },
          });
          await issueRegistrationInvoiceTx(tx, app.id);
          return forwarded;
        }
        // REQ-ADM-04 / C-17: when the campaign charges no application fee there is nothing for Finance to verify
        // at this stage; the application goes on to registration and its registration fees are invoiced.
        if (nextApp?.campaign?.applicationFeeRequired === false) {
          const waived = await tx.application.update({
            where: { id: app.id },
            data: { status: 'PaymentVerified', financeStatus: 'NotRequired', registrarStatus: 'ReadyForEnrollment' },
            include: includeRelations,
          });
          await tx.applicationStatusHistory.create({
            data: {
              applicationId: app.id,
              fromStatus: 'ApprovedByAdmissions',
              toStatus: 'PaymentVerified',
              actorUserId: caller.userId!,
              reason: 'This admission campaign charges no application fee; forwarded to the Registrar.',
            },
          });
          await issueRegistrationInvoiceTx(tx, app.id);
          return waived;
        }
        return nextApp!;
      });

      if (updated.applicantEmail) {
        void this.mailer
          .sendStatusUpdateEmail({
            toEmail: updated.applicantEmail,
            studentName: updated.studentName || 'Applicant',
            applicationNumber: updated.applicationNumber,
            status: feePaidBeforeDecision
              ? 'Approved by Admissions — Application fee already paid; registration fees are next'
              : 'Approved by Admissions — Waiting for Finance Verification',
            notes: body.notes,
          })
          .catch(() => undefined);
      }

      this.realtime?.publish({ domain: 'admissions', action: 'APPLICATION_APPROVED', targetApplicationId: app.id });
      this.realtime?.publish({ domain: 'finance', action: 'APPLICATION_FORWARDED_TO_FINANCE', targetApplicationId: app.id });
      if (updated.status === 'PaymentVerified') {
        this.realtime?.publish({ domain: 'registrar', action: 'PAYMENT_VERIFIED', targetApplicationId: app.id });
      }
      void this.notifyApplicationGuardian(updated, 'approved');
      const [payments, actorNames] = await Promise.all([
        typeof this.prisma?.payment?.findMany === 'function'
          ? this.prisma.payment.findMany({
            where: { applicationId: app.id },
            include: { receipt: true },
            orderBy: { createdAt: 'desc' },
          })
          : Promise.resolve([]),
        this.resolveActorNamesMap([updated]),
      ]);
      return { success: true, data: this.mapApplicationRow(updated, payments, actorNames) };
    }

    if (action === 'REQUEST_CORRECTION') {
      const correctionReason = String(body.correctionNotes || body.reason || '').trim();
      if (correctionReason.length < 5) {
        throw Errors.validation('Detailed correction instructions (at least 5 characters) are required.');
      }

      const updated = await this.prisma.$transaction(async (tx) => {
        const nextApp = await tx.application.update({
          where: { id: app.id },
          data: {
            status: 'NeedsCorrection',
            correctionReason,
            admissionNotes: body.notes || app.admissionNotes || null,
          },
          include: {
            campaign: true,
            subjectMarks: true,
            applicationDocuments: { include: { documentFile: true } },
            transferRecords: true,
            statusHistory: { orderBy: { createdAt: 'asc' } },
          },
        });

        await tx.applicationStatusHistory.create({
          data: {
            applicationId: app.id,
            fromStatus: app.status,
            toStatus: 'NeedsCorrection',
            actorUserId: caller.userId!,
            reason: correctionReason,
          },
        });
        await emitAdmissionNewsTx(tx, app.id, 'NeedsCorrection');

        await this.audit.log(
          {
            entityType: 'Application',
            entityId: app.id,
            action: 'ADMISSION_CORRECTION_REQUESTED',
            actorUserId: caller.userId,
            actorCode: caller.actorCode || ActorCode.ACT_05,
            ipAddress: caller.ipAddress,
            afterState: { status: 'NeedsCorrection', correctionReason },
          },
          tx,
        );
        return nextApp;
      });

      this.tellCorrectionNeeded(updated, correctionReason);
      this.realtime?.publish({ domain: 'admissions', action: 'CORRECTION_REQUESTED', targetApplicationId: app.id });
      return { success: true, data: this.mapApplicationRow(updated) };
    }

    if (action === 'WAITLIST') {
      const updated = await this.prisma.$transaction(async (tx) => {
        await tx.admissionDecision.create({
          data: {
            applicationId: app.id,
            decidedByUserId: caller.userId!,
            outcome: 'WaitingList',
            reason: body.notes || 'Placed on admission waitlist.',
          },
        });
        const nextApp = await tx.application.update({
          where: { id: app.id },
          data: { status: 'WaitingList', admissionNotes: body.notes || app.admissionNotes },
          include: {
            campaign: true,
            subjectMarks: true,
            applicationDocuments: { include: { documentFile: true } },
            transferRecords: true,
            statusHistory: { orderBy: { createdAt: 'asc' } },
          },
        });
        await tx.applicationStatusHistory.create({
          data: {
            applicationId: app.id,
            fromStatus: app.status,
            toStatus: 'WaitingList',
            actorUserId: caller.userId!,
            reason: body.notes || 'Placed on Waiting List.',
          },
        });
        await emitAdmissionNewsTx(tx, app.id, 'WaitingList');
        return nextApp;
      });

      if (updated.applicantEmail) {
        void this.mailer
          .sendStatusUpdateEmail({
            toEmail: updated.applicantEmail,
            studentName: updated.studentName || 'Applicant',
            applicationNumber: updated.applicationNumber,
            status: 'Waitlisted',
            notes: body.notes || 'Placed on admission waitlist.',
          })
          .catch(() => undefined);
      }

      this.realtime?.publish({ domain: 'admissions', action: 'APPLICATION_WAITLISTED', targetApplicationId: app.id });
      void this.notifyApplicationGuardian(updated, 'waitlisted');
      return { success: true, data: this.mapApplicationRow(updated) };
    }

    if (action === 'REJECT') {
      const rejectionReason = String(body.reason || '').trim();
      if (rejectionReason.length < 5) {
        throw Errors.validation('Mandatory Rule UAT-01: Rejection reason must be provided.');
      }

      const updated = await this.prisma.$transaction(async (tx) => {
        await tx.admissionDecision.create({
          data: {
            applicationId: app.id,
            decidedByUserId: caller.userId!,
            outcome: 'Rejected',
            reason: rejectionReason,
          },
        });
        const nextApp = await tx.application.update({
          where: { id: app.id },
          data: {
            status: 'Rejected',
            rejectionReason,
            admissionNotes: body.notes || app.admissionNotes || null,
          },
          include: {
            campaign: true,
            subjectMarks: true,
            applicationDocuments: { include: { documentFile: true } },
            transferRecords: true,
            statusHistory: { orderBy: { createdAt: 'asc' } },
          },
        });
        await tx.applicationStatusHistory.create({
          data: {
            applicationId: app.id,
            fromStatus: app.status,
            toStatus: 'Rejected',
            actorUserId: caller.userId!,
            reason: rejectionReason,
          },
        });
        await emitAdmissionNewsTx(tx, app.id, 'Rejected');
        await this.audit.log(
          {
            entityType: 'Application',
            entityId: app.id,
            action: 'ADMISSION_REJECTED',
            actorUserId: caller.userId,
            actorCode: caller.actorCode || ActorCode.ACT_05,
            ipAddress: caller.ipAddress,
            afterState: { status: 'Rejected', rejectionReason },
          },
          tx,
        );
        return nextApp;
      });

      if (updated.applicantEmail) {
        void this.mailer
          .sendStatusUpdateEmail({
            toEmail: updated.applicantEmail,
            studentName: updated.studentName || 'Applicant',
            applicationNumber: updated.applicationNumber,
            status: 'Rejected',
            notes: rejectionReason,
          })
          .catch(() => undefined);
      }

      this.realtime?.publish({ domain: 'admissions', action: 'APPLICATION_REJECTED', targetApplicationId: app.id });
      void this.notifyApplicationGuardian(updated, 'rejected');
      return { success: true, data: this.mapApplicationRow(updated) };
    }

    throw Errors.validation(`Unsupported admission action '${body.action}'.`);
  }

  async listFinanceApplications() {
    const financeStatuses = [
      'ApprovedByAdmissions',
      'FinancePending',
      'FinanceRejected',
      'PaymentVerified',
      'Enrolled',
    ];
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const [rawApps, rawPayments] = await Promise.all([
        this.fetchHydratedApplicationsSql({
          statusIn: financeStatuses,
          orderByUpdated: true,
          limit: 500,
        }),
        this.prisma.$queryRaw<Array<Record<string, any>>>`
          SELECT p.id, p.application_id AS "applicationId", p.student_id AS "studentId",
                 p.provider, p.provider_reference AS "providerReference", p.payment_method AS "paymentMethod",
                 p.amount::double precision AS amount, p.status,
                 p.evidence_file_id AS "evidenceFileId", p.notes,
                 p.rejected_reason AS "rejectedReason",
                 rc.receipt_number AS "receiptNumber", rc.issued_to_name AS "issuedToName",
                 p.verified_at AS "verifiedAt", p.created_at AS "createdAt"
            FROM payment p
            LEFT JOIN receipt rc ON rc.payment_id = p.id
           ORDER BY p.created_at DESC
           LIMIT 150`,
      ]);
      if (rawApps) {
        const mappedApps = rawApps.map((a) => this.mapApplicationRow(a, a.paymentRows || []));
        const missingIds = mappedApps
          .map((m, idx) => (!m.paymentVerified && m.paymentRequiredEtb <= 0 ? rawApps[idx]!.id : null))
          .filter((id): id is string => Boolean(id));
        // Batch all missing application-fee invoices in ONE query instead of up to 500 sequential round-trips.
        const invoiceByAppId = new Map<string, number>();
        if (missingIds.length > 0 && typeof (this.prisma as any).invoice?.findMany === 'function') {
          const invRows = await this.prisma.invoice.findMany({
            where: {
              applicationId: { in: missingIds },
              status: { not: 'Cancelled' },
              invoiceItems: {
                some: {
                  feeItem: {
                    OR: [
                      { category: { equals: 'Application', mode: 'insensitive' } },
                      { category: { equals: 'Registration', mode: 'insensitive' } },
                    ],
                  },
                },
              },
            },
            select: { applicationId: true, totalAmountEtb: true, issuedAt: true },
            orderBy: { issuedAt: 'asc' },
            take: missingIds.length * 2,
          });
          for (const inv of invRows) {
            if (inv.applicationId && !invoiceByAppId.has(inv.applicationId)) {
              invoiceByAppId.set(inv.applicationId, Number(inv.totalAmountEtb));
            }
          }
        }
        const resolvedFeeByPair = new Map<string, number>();
        for (let i = 0; i < mappedApps.length; i += 1) {
          const m = mappedApps[i]!;
          const raw = rawApps[i]!;
          if (!m.paymentVerified && m.paymentRequiredEtb <= 0) {
            const invoiceTotal = invoiceByAppId.get(raw.id);
            if (invoiceTotal != null && invoiceTotal > 0) {
              m.paymentRequiredEtb = invoiceTotal;
              m.paymentInfo = { ...m.paymentInfo, requiredAmountEtb: m.paymentRequiredEtb };
            } else {
              const key = `${raw.targetGradeId || ''}:${raw.campaignId || ''}`;
              let owed = resolvedFeeByPair.get(key);
              if (owed == null) {
                const fee = await applicationFeeFor(this.prisma, {
                  campaignId: raw.campaignId,
                  targetGradeId: raw.targetGradeId,
                  submittedAt: raw.submittedAt ?? null,
                  createdAt: raw.createdAt ?? new Date(),
                });
                owed = fee?.amountEtb ?? 0;
                resolvedFeeByPair.set(key, owed);
              }
              if (owed > 0) {
                m.paymentRequiredEtb = owed;
                m.paymentInfo = { ...m.paymentInfo, requiredAmountEtb: owed };
              }
            }
          }
        }
        return {
          success: true,
          data: mappedApps,
          payments: rawPayments.map((p) => ({
            id: p.id,
            applicationId: p.applicationId,
            studentId: p.studentId,
            provider: p.provider,
            providerReference: p.providerReference,
            paymentMethod: p.paymentMethod ?? null,
            amount: Number(p.amount),
            status: p.status,
            evidenceFileId: p.evidenceFileId,
            notes: p.notes,
            rejectedReason: p.rejectedReason,
            receiptNumber: p.receiptNumber ?? null,
            issuedToName: p.issuedToName ?? null,
            verifiedAt: p.verifiedAt,
            createdAt: p.createdAt,
          })),
        };
      }
    }

    const [applications, payments] = await Promise.all([
      this.prisma.application.findMany({
        where: {
          status: { in: ['ApprovedByAdmissions', 'FinancePending', 'FinanceRejected', 'PaymentVerified', 'Enrolled'] },
        },
        orderBy: { updatedAt: 'desc' },
        include: {
          campaign: true,
          subjectMarks: true,
          applicationDocuments: { include: { documentFile: true } },
          transferRecords: true,
          admissionDecisions: { orderBy: { decidedAt: 'desc' } },
          statusHistory: { orderBy: { createdAt: 'asc' } },
        },
      }),
      this.prisma.payment.findMany({
        orderBy: { createdAt: 'desc' },
        take: 150,
        include: { receipt: true },
      }),
    ]);

    const payByApp = new Map<string, any[]>();
    for (const p of payments) {
      if (!p.applicationId) continue;
      const arr = payByApp.get(p.applicationId) || [];
      arr.push(p);
      payByApp.set(p.applicationId, arr);
    }

    const actorNames = await this.resolveActorNamesMap(applications);
    const mappedApps = applications.map((a) => this.mapApplicationRow(a, payByApp.get(a.id) || [], actorNames));
    for (let i = 0; i < mappedApps.length; i += 1) {
      const m = mappedApps[i]!;
      const raw = applications[i]!;
      if (!m.paymentVerified && m.paymentRequiredEtb <= 0 && (raw.campaign as any)?.applicationFeeRequired !== false) {
        const invoice = await findApplicationInvoice(this.prisma, raw.id);
        const fee = invoice ? null : await applicationFeeFor(this.prisma, raw);
        const owed = invoice ? Number(invoice.totalAmountEtb) : fee?.amountEtb;
        if (owed != null && owed > 0) {
          m.paymentRequiredEtb = owed;
          m.paymentInfo = { ...m.paymentInfo, requiredAmountEtb: owed };
        }
      }
    }

    return {
      success: true,
      data: mappedApps,
      payments: payments.map((p) => ({
        id: p.id,
        applicationId: p.applicationId,
        studentId: p.studentId,
        provider: p.provider,
        providerReference: p.providerReference,
        paymentMethod: p.paymentMethod ?? null,
        amount: Number(p.amount),
        status: p.status,
        evidenceFileId: p.evidenceFileId,
        notes: p.notes,
        rejectedReason: p.rejectedReason,
        receiptNumber: p.receipt?.receiptNumber ?? null,
        issuedToName: p.receipt?.issuedToName ?? null,
        verifiedAt: p.verifiedAt,
        createdAt: p.createdAt,
      })),
    };
  }

  async verifyAdmissionPayment(
    body: {
      applicationNumber?: string;
      applicationId?: string;
      action?: 'VERIFY' | 'REJECT' | string;
      provider?: string;
      providerReference?: string;
      amount?: number;
      notes?: string;
      rejectionReason?: string;
    },
    caller: { userId: string; actorCode: string; ipAddress?: string },
  ) {
    const key = body.applicationNumber || body.applicationId;
    if (!key) throw Errors.validation('applicationNumber or applicationId is required.');

    const app = await this.prisma.application.findFirst({
      where: {
        OR: [
          { applicationNumber: { equals: key, mode: 'insensitive' } },
          ...(key.length === 36 ? [{ id: key }] : []),
        ],
      },
    });
    if (!app) throw Errors.notFound('Application not found.');
    if (!['ApprovedByAdmissions', 'FinancePending', 'FinanceRejected'].includes(app.status)) {
      throw Errors.illegalState(
        `Application must be approved by Admissions before Finance verification (current: '${app.status}').`,
      );
    }

    const decision = String(body.action || 'VERIFY').toUpperCase();
    const paymentInfo = (app.paymentInfoJson as Record<string, any> | null) || {};
    const provider = String(body.provider || paymentInfo.method || 'telebirr').toLowerCase();
    if (provider === 'chapa') {
      throw Errors.validation('Chapa payments are verified with Chapa automatically; Finance verifies bank and mobile-money references here.');
    }
    const appInvoiceRead = this.started(findApplicationInvoice(this.prisma, app.id));
    // An online (Chapa) payment in progress or already received: a manual decision now could double-charge
    // or contradict it. Finance can re-check it with "Reconcile with Chapa".
    const chapaPayments = await this.prisma.payment.findMany({
      where: { applicationId: app.id, provider: 'chapa', status: { in: ['Initiated', 'Pending', 'Verified', 'Allocated', 'Receipted'] } },
      select: { providerReference: true, status: true },
      take: 5,
    });
    const paidOnline = chapaPayments.find((p) => ['Verified', 'Allocated', 'Receipted'].includes(p.status));
    if (paidOnline) {
      throw Errors.conflict(
        `This application fee was already paid online (Chapa ${paidOnline.providerReference}) and verified with Chapa.`,
        'ALREADY_PAID_ONLINE',
      );
    }
    if (chapaPayments.length > 0) {
      throw Errors.conflict(
        `This applicant has an online (Chapa) payment ${chapaPayments[0]!.providerReference} in status ${chapaPayments[0]!.status}. Reconcile it with Chapa before verifying a manual payment.`,
        'CHECKOUT_IN_PROGRESS',
      );
    }
    // The amount owed: the application invoice when there is one, else the approved tariff's fee.
    const appInvoice = await appInvoiceRead;
    const tariffFee = appInvoice ? null : await applicationFeeFor(this.prisma, app);
    const requiredFee = appInvoice
      ? Number(appInvoice.totalAmountEtb)
      : (tariffFee?.amountEtb ?? (Number(paymentInfo.requiredAmountEtb) || 0));
    const amountEtb = Number(body.amount ?? paymentInfo.amountEtb ?? requiredFee);
    const financeNotes = String(body.notes || body.rejectionReason || '').trim() || null;

    if (decision === 'REJECT') {
      const reason = String(body.rejectionReason || body.notes || '').trim();
      if (reason.length < 5) {
        throw Errors.validation('A detailed rejection reason (at least 5 characters) is required when rejecting payment.');
      }

      const existingPayment = await this.prisma.payment.findFirst({
        where: { applicationId: app.id, provider: { not: 'chapa' } },
        orderBy: { createdAt: 'desc' },
      });

      const result = await this.prisma.$transaction(async (tx) => {
        const payment = existingPayment
          ? await tx.payment.update({
            where: { id: existingPayment.id },
            data: {
              status: 'Failed',
              verifiedByUserId: caller.userId,
              verifiedAt: new Date(),
              rejectedReason: reason,
              notes: financeNotes,
            },
          })
          : await tx.payment.create({
            data: {
              applicationId: app.id,
              provider,
              providerReference: String(
                body.providerReference || paymentInfo.reference || `FIN-REJ-${app.applicationNumber}-${Date.now()}`,
              ),
              amount: new Prisma.Decimal(amountEtb.toFixed(2)),
              currency: 'ETB',
              status: 'Failed',
              verifiedByUserId: caller.userId,
              verifiedAt: new Date(),
              rejectedReason: reason,
              notes: financeNotes,
            },
          });

        await tx.paymentEvent.create({
          data: {
            paymentId: payment.id,
            fromStatus: existingPayment?.status || 'Pending',
            toStatus: 'Failed',
            actorUserId: caller.userId,
            metadataJson: { reason, applicationNumber: app.applicationNumber },
          },
        });

        const updatedApp = await tx.application.update({
          where: { id: app.id },
          data: {
            status: 'FinanceRejected',
            financeStatus: 'Rejected',
            financeNotes: reason,
            financeVerifiedBy: caller.userId,
            financeVerifiedAt: new Date(),
            registrarStatus: 'NotReady',
            paymentInfoJson: {
              ...paymentInfo,
              status: 'Failed',
              rejectedReason: reason,
            },
          },
          include: {
            campaign: true,
            subjectMarks: true,
            applicationDocuments: { include: { documentFile: true } },
            transferRecords: true,
            statusHistory: { orderBy: { createdAt: 'asc' } },
          },
        });

        await tx.applicationStatusHistory.create({
          data: {
            applicationId: app.id,
            fromStatus: app.status,
            toStatus: 'FinanceRejected',
            actorUserId: caller.userId,
            reason: `Payment rejected by Finance: ${reason}`,
          },
        });

        await this.audit.log(
          {
            entityType: 'Payment',
            entityId: payment.id,
            action: 'ADMISSION_PAYMENT_REJECTED',
            actorUserId: caller.userId,
            actorCode: caller.actorCode,
            ipAddress: caller.ipAddress,
            afterState: { applicationNumber: app.applicationNumber, reason },
          },
          tx,
        );

        return { payment, updatedApp };
      });

      if (result.updatedApp.applicantEmail) {
        void this.mailer
          .sendStatusUpdateEmail({
            toEmail: result.updatedApp.applicantEmail,
            studentName: result.updatedApp.studentName || 'Applicant',
            applicationNumber: result.updatedApp.applicationNumber,
            status: 'Payment Rejected — Finance Clarification Required',
            notes: reason,
          })
          .catch(() => undefined);
      }

      this.realtime?.publish({ domain: 'finance', action: 'PAYMENT_REJECTED', targetApplicationId: app.id });
      this.realtime?.publish({ domain: 'admissions', action: 'PAYMENT_REJECTED', targetApplicationId: app.id });

      return {
        success: true,
        rejected: true,
        payment: result.payment,
        application: this.mapApplicationRow(result.updatedApp),
      };
    }

    if (!(requiredFee > 0)) {
      throw Errors.illegalState(
        'The application fee is not set: no approved tariff for this admission year has an Application fee. Add it to the tariff and have the School Director approve it first.',
        'APPLICATION_FEE_NOT_CONFIGURED',
      );
    }
    if (!Number.isFinite(amountEtb) || amountEtb < requiredFee) {
      throw Errors.validation(
        `Verified payment amount (${amountEtb} ETB) cannot be less than required registration fee (${requiredFee} ETB).`,
      );
    }

    const providerReference = String(
      body.providerReference || paymentInfo.reference || `FIN-${app.applicationNumber}-${Date.now()}`,
    ).trim();

    const duplicateRef = await this.prisma.payment.findFirst({
      where: {
        provider,
        providerReference,
        applicationId: { not: app.id },
      },
    });
    if (duplicateRef) {
      throw Errors.conflict(`Payment transaction reference '${providerReference}' has already been used for another record.`);
    }

    const result = await this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`SELECT id FROM application WHERE id = ${app.id}::uuid FOR UPDATE`;
      }
      const lockedApp = await tx.application.findUnique({
        where: { id: app.id },
        select: { status: true, financeStatus: true },
      });
      if (
        lockedApp &&
        !['ApprovedByAdmissions', 'FinancePending', 'FinanceRejected'].includes(lockedApp.status)
      ) {
        throw Errors.illegalState(
          `Application payment cannot be verified in status '${lockedApp.status}'.`,
          'INVALID_APPLICATION_TRANSITION',
        );
      }
      const alreadySettled = await tx.payment.findFirst({
        where: {
          applicationId: app.id,
          status: { in: ['Verified', 'Allocated', 'Receipted'] },
        },
        select: { id: true, provider: true, providerReference: true },
      });
      if (alreadySettled) {
        throw Errors.conflict(
          `This application fee was already verified (${alreadySettled.provider} ${alreadySettled.providerReference}).`,
          'ALREADY_PAID',
        );
      }
      const duplicateRefInTx = await tx.payment.findFirst({
        where: {
          provider,
          providerReference,
          applicationId: { not: app.id },
        },
        select: { id: true },
      });
      if (duplicateRefInTx) {
        throw Errors.conflict(`Payment transaction reference '${providerReference}' has already been used for another record.`);
      }
      const pendingPaymentInTx = await tx.payment.findFirst({
        where: {
          applicationId: app.id,
          provider: { not: 'chapa' },
          status: { in: ['Initiated', 'Pending'] },
        },
        orderBy: { createdAt: 'desc' },
      });
      // Sequential receipt number under a lock (a count + 1 outside the transaction could repeat).
      const receiptNumber = await nextReceiptNumber(tx);
      const payment = pendingPaymentInTx
        ? await tx.payment.update({
          where: { id: pendingPaymentInTx.id },
          data: {
            provider,
            providerReference,
            amount: new Prisma.Decimal(amountEtb.toFixed(2)),
            status: 'Receipted',
            verifiedByUserId: caller.userId,
            verifiedAt: new Date(),
            notes: financeNotes || 'Payment verified by Finance Officer.',
            rejectedReason: null,
          },
        })
        : await tx.payment.create({
          data: {
            applicationId: app.id,
            provider,
            providerReference,
            amount: new Prisma.Decimal(amountEtb.toFixed(2)),
            currency: 'ETB',
            status: 'Receipted',
            verifiedByUserId: caller.userId,
            verifiedAt: new Date(),
            notes: financeNotes || 'Payment verified by Finance Officer.',
          },
        });

      await tx.paymentEvent.create({
        data: {
          paymentId: payment.id,
          fromStatus: pendingPaymentInTx?.status || 'Pending',
          toStatus: 'Receipted',
          actorUserId: caller.userId,
          metadataJson: { receiptNumber, applicationNumber: app.applicationNumber, notes: financeNotes },
        },
      });

      const issuedTo = app.studentName || 'Applicant';
      const receipt = await tx.receipt.create({
        data: {
          receiptNumber,
          paymentId: payment.id,
          issuedToName: issuedTo.slice(0, 160),
          amountEtb: new Prisma.Decimal(amountEtb.toFixed(2)),
          coveredPeriodsJson: ['AdmissionRegistrationFee'],
        },
      });
      // The applicant's emails are sent below, so this event is for the SMS only.
      await emitReceiptIssuedTx(tx, {
        paymentId: payment.id,
        receiptId: receipt.id,
        receiptNumber,
        amountEtb,
        coveredObligationIds: [],
        issuedAt: receipt.issuedAt,
        smsOnly: true,
      });

      // The application invoice (from the approved tariff) records the money too, so Finance's ledger,
      // the dashboard and the application agree. Applications whose fee is not in a tariff keep the receipt only.
      const invoice = tariffFee || appInvoice ? await ensureApplicationInvoiceTx(tx, app) : null;
      if (invoice) await allocateManualPaymentTx(tx, invoice.id, payment.id, Math.min(amountEtb, Number(invoice.totalAmountEtb)), caller.userId);

      const marked = await markApplicationPaymentVerifiedTx(tx, this.audit, {
        applicationId: app.id,
        paymentId: payment.id,
        receiptNumber: receipt.receiptNumber,
        amountEtb,
        provider,
        providerReference,
        actorUserId: caller.userId,
        actorCode: caller.actorCode,
        ipAddress: caller.ipAddress,
        notes: financeNotes,
        verifiedBy: 'Finance',
      });
      if (!marked) throw Errors.conflict('This application was verified by someone else. Refresh and try again.');
      // Gate 2: the registration fees (Registration and Enrollment items of the approved tariff) are invoiced now.
      await issueRegistrationInvoiceTx(tx, app.id);
      const updatedApp = await tx.application.findUniqueOrThrow({
        where: { id: app.id },
        include: {
          campaign: true,
          subjectMarks: true,
          applicationDocuments: { include: { documentFile: true } },
          transferRecords: true,
          statusHistory: { orderBy: { createdAt: 'asc' } },
        },
      });

      return { payment, receipt, updatedApp };
    });

    if (result.updatedApp.applicantEmail) {
      const applicantEmail = result.updatedApp.applicantEmail;
      const applicantName = result.updatedApp.studentName || 'Applicant';
      void this.mailer
        .sendStatusUpdateEmail({
          toEmail: applicantEmail,
          studentName: applicantName,
          applicationNumber: result.updatedApp.applicationNumber,
          status: 'Payment Verified — Sent to Registrar',
          notes: `Receipt ${result.receipt.receiptNumber} issued for ETB ${amountEtb.toFixed(2)}.`,
        })
        .catch(() => undefined);
      void this.mailer
        .sendOfficialReceiptEmail({
          toEmail: applicantEmail,
          recipientName: applicantName,
          receiptNumber: result.receipt.receiptNumber,
          amountEtb,
          studentName: applicantName,
          purpose: `Admission Registration Fee (${result.updatedApp.applicationNumber})`,
        })
        .catch(() => undefined);
    }

    this.realtime?.publish({ domain: 'finance', action: 'PAYMENT_VERIFIED', targetApplicationId: app.id });
    this.realtime?.publish({ domain: 'registrar', action: 'READY_FOR_ENROLLMENT', targetApplicationId: app.id });
    this.realtime?.publish({ domain: 'admissions', action: 'PAYMENT_VERIFIED', targetApplicationId: app.id });

    return {
      success: true,
      payment: result.payment,
      receipt: result.receipt,
      application: this.mapApplicationRow(result.updatedApp),
    };
  }

  /**
   * Lists Registrar queue + live academic years, grades, sections (with occupancy), streams, subjects, curriculum & students
   */
  private validateGuardianModePayload(
    modeRaw: string | undefined,
    guardianPayload: any,
    studentEmail?: string,
  ): 'Self' | 'Guardian' {
    const mode: 'Self' | 'Guardian' =
      String(modeRaw || 'Self').trim().toLowerCase() === 'guardian' ? 'Guardian' : 'Self';
    if (mode === 'Guardian' && (!guardianPayload || !guardianPayload.fullName || !guardianPayload.email || !guardianPayload.phone)) {
      throw Errors.validation(
        'Guardian full name, email address, phone number, and relationship are required when Guardian mode is selected.',
      );
    }
    // A guardian given in either mode gets their own account, so the contact must be valid in either mode.
    if (guardianPayload && (guardianPayload.guardianId || guardianPayload.email || guardianPayload.phone)) {
      const gEmail = String(guardianPayload.email || '').trim().toLowerCase();
      if (!guardianPayload.guardianId && !isValidEmailFormat(gEmail)) {
        throw Errors.validation('Please provide a valid guardian email address.');
      }
      if (studentEmail && gEmail && gEmail === studentEmail.trim().toLowerCase()) {
        throw Errors.validation(
          'Guardian email must differ from student email so the guardian receives an independent account.',
        );
      }
      if (!guardianPayload.guardianId && !normalizeEthiopianPhone(guardianPayload.phone)) {
        throw Errors.validation(`Guardian phone: ${ETHIOPIAN_PHONE_FORMAT_MESSAGE}`);
      }
    }
    return mode;
  }

  /**
   * Guardian captured on the public application (validated at submission): name, contact and the uploaded ID
   * document. Used when the Registrar does not enter / pick a guardian at registration, so the guardian named on
   * the application always gets their own linked account. Reads the legacy key spellings too.
   */
  guardianFromApplication(parentContactJson: unknown): GuardianInputDto | null {
    const pc = (parentContactJson && typeof parentContactJson === 'object' ? parentContactJson : {}) as Record<string, any>;
    const fullName = String(pc.name || pc.guardianFullName || pc.fullName || '').trim();
    const email = String(pc.email || pc.guardianEmail || '').trim().toLowerCase();
    const phone = normalizeEthiopianPhone(pc.phone || pc.guardianPhone);
    if (!fullName || !isValidEmailFormat(email) || !phone) return null;
    return {
      fullName,
      email,
      phone,
      relationshipType: String(pc.relationship || pc.guardianRelationship || 'LegalGuardian'),
      legalDocumentFileId: pc.idDocumentFileId || pc.guardianIdDocumentFileId || undefined,
      isPrimary: true,
    };
  }

  /**
   * Creates or links the guardian's own account for a newly registered student (both modes: in Self mode the
   * student still manages their own account; in Guardian mode the guardian manages it). Runs after the
   * registration transaction committed, so a guardian problem (e.g. the email belongs to a student) is reported
   * in the result for the Registrar to fix on the Guardians page instead of failing a completed registration.
   */
  private async handleGuardianProvisioning(
    studentId: string,
    studentCode: string,
    mode: 'Self' | 'Guardian',
    guardianPayload: any,
    caller: { userId: string; actorCode: string },
  ) {
    if (!guardianPayload || !this.guardianMgmt) {
      return null;
    }
    try {
      return await this.guardianMgmt.provisionOrLinkGuardianForStudent(
        {
          guardianId: guardianPayload.guardianId,
          studentId,
          studentCode,
          fullName: guardianPayload.fullName,
          email: guardianPayload.email,
          phone: guardianPayload.phone,
          relationshipType: guardianPayload.relationshipType || 'LegalGuardian',
          nationalId: guardianPayload.nationalId,
          address: guardianPayload.address,
          occupation: guardianPayload.occupation,
          preferredChannel: guardianPayload.preferredChannel,
          legalDocumentFileId: guardianPayload.legalDocumentFileId,
          isPrimary: guardianPayload.isPrimary ?? true,
          remarks: guardianPayload.remarks,
          verifyImmediately: Boolean(guardianPayload.verifyImmediately),
          guardianManagesStudentAccount: mode === 'Guardian',
        },
        caller,
      );
    } catch (err: any) {
      this.logger.warn(`Guardian provisioning for ${studentCode} failed: ${err?.message ?? err}`);
      return {
        success: false,
        emailSent: false,
        emailStatus: 'NOT_ATTEMPTED',
        emailError: null,
        error: String(err?.message || 'Guardian account could not be created or linked.'),
      };
    }
  }

  async listRegistrarQueue(filters?: {
    q?: string;
    academicYearId?: string;
    gradeId?: string;
    sectionId?: string;
    semester?: string;
    registrationStatus?: string;
    pathway?: string;
    accountManagementMode?: string;
    /** One page of the roster (with result status), or only the lookup lists. Without it: the whole queue. */
    view?: 'roster' | 'catalog' | 'desk';
    outcome?: string;
    page?: number;
    pageSize?: number;
  }) {
    const view = filters?.view;
    const hasRaw = typeof (this.prisma as any).$queryRaw === 'function';
    if (hasRaw) {
      const cleanQ = String(filters?.q || '').trim().toLowerCase();
      const studentClauses: Prisma.Sql[] = [];
      if (cleanQ) {
        const pattern = `%${cleanQ}%`;
        studentClauses.push(
          Prisma.sql`(
            s.student_code ILIKE ${pattern}
            OR CONCAT_WS(' ', p.first_name, p.middle_name, p.last_name) ILIKE ${pattern}
            OR COALESCE(ua.email, p.primary_email, '') ILIKE ${pattern}
            OR COALESCE(p.primary_phone, '') ILIKE ${pattern}
            OR COALESCE(ua.username, '') ILIKE ${pattern}
            OR EXISTS (
              SELECT 1 FROM student_enrollment sef
              JOIN section secf ON secf.id = sef.section_id
              WHERE sef.student_id = s.id AND secf.name ILIKE ${pattern}
            )
          )`,
        );
      }
      // The roster shows one enrollment per student, so year, grade and section must hold for that same enrollment.
      const enrollmentClauses: Prisma.Sql[] = [];
      const chosen = (v?: string) => (v && v !== 'ALL' ? v : null);
      if (chosen(filters?.academicYearId)) enrollmentClauses.push(Prisma.sql`AND re.academic_year_id = ${filters!.academicYearId}::uuid`);
      if (chosen(filters?.gradeId)) enrollmentClauses.push(Prisma.sql`AND re.grade_id = ${filters!.gradeId}::uuid`);
      if (chosen(filters?.sectionId)) enrollmentClauses.push(Prisma.sql`AND re.section_id = ${filters!.sectionId}::uuid`);
      // Graduated, transferred and withdrawn students are not in the current lists (see Former Students). A search,
      // a status or result filter, or a past year still finds them.
      if (view === 'roster' && !cleanQ && !chosen(filters?.registrationStatus) && !chosen(filters?.outcome)) {
        const past = chosen(filters?.academicYearId)
          ? Prisma.sql` OR EXISTS (SELECT 1 FROM academic_year fy WHERE fy.id = ${filters!.academicYearId}::uuid AND NOT fy.is_current)`
          : Prisma.empty;
        studentClauses.push(Prisma.sql`(s.current_lifecycle_status NOT IN ('Graduated', 'Transferred_Out', 'Withdrawn')${past})`);
      }
      if (!view) {
        if (filters?.academicYearId && filters.academicYearId !== 'ALL') {
          studentClauses.push(
            Prisma.sql`EXISTS (SELECT 1 FROM student_enrollment sey WHERE sey.student_id = s.id AND sey.academic_year_id = ${filters.academicYearId}::uuid)`,
          );
        }
        if (filters?.gradeId && filters.gradeId !== 'ALL') {
          studentClauses.push(
            Prisma.sql`EXISTS (SELECT 1 FROM student_enrollment seg WHERE seg.student_id = s.id AND seg.grade_id = ${filters.gradeId}::uuid)`,
          );
        }
        if (filters?.sectionId && filters.sectionId !== 'ALL') {
          studentClauses.push(
            Prisma.sql`EXISTS (SELECT 1 FROM student_enrollment ses WHERE ses.student_id = s.id AND ses.section_id = ${filters.sectionId}::uuid)`,
          );
        }
      }
      if (filters?.semester && filters.semester !== 'ALL') {
        studentClauses.push(
          Prisma.sql`EXISTS (SELECT 1 FROM course_registration crf WHERE crf.student_id = s.id AND crf.semester = ${filters.semester})`,
        );
      }
      if (filters?.registrationStatus && filters.registrationStatus !== 'ALL') {
        const rsLower = filters.registrationStatus.toLowerCase();
        studentClauses.push(
          Prisma.sql`(
            LOWER(s.current_lifecycle_status) = ${rsLower}
            OR EXISTS (SELECT 1 FROM student_enrollment ser WHERE ser.student_id = s.id AND LOWER(ser.status) = ${rsLower})
          )`,
        );
      }
      if (filters?.pathway && filters.pathway !== 'ALL') {
        const pwLower = filters.pathway.toLowerCase();
        studentClauses.push(
          Prisma.sql`EXISTS (SELECT 1 FROM student_enrollment sep WHERE sep.student_id = s.id AND LOWER(sep.pathway) = ${pwLower})`,
        );
      }
      if (filters?.accountManagementMode && filters.accountManagementMode !== 'ALL') {
        const modeLower = filters.accountManagementMode.toLowerCase();
        studentClauses.push(Prisma.sql`LOWER(COALESCE(s.account_management_mode, 'Self')) = ${modeLower}`);
      }
      const studentWhereSql =
        studentClauses.length > 0 ? Prisma.sql`WHERE ${Prisma.join(studentClauses, ' AND ')}` : Prisma.empty;

      // One roster page: the student, the enrollment shown for them and its pass/fail decision.
      const pageSize = Math.min(Math.max(filters?.pageSize ?? 25, 5), 300);
      const page = Math.max(filters?.page ?? 1, 1);
      const outcome = chosen(filters?.outcome);
      const rosterFrom = Prisma.sql`
        FROM student s
        JOIN person p ON p.id = s.person_id
        LEFT JOIN user_account ua ON ua.person_id = p.id
        ${enrollmentClauses.length > 0 ? Prisma.sql`JOIN` : Prisma.sql`LEFT JOIN`} LATERAL (
          SELECT re.id FROM student_enrollment re
          WHERE re.student_id = s.id ${enrollmentClauses.length > 0 ? Prisma.join(enrollmentClauses, ' ') : Prisma.empty}
          ORDER BY re.enrolled_at DESC LIMIT 1
        ) shown ON TRUE
        LEFT JOIN annual_academic_decision ad ON ad.student_enrollment_id = shown.id
        ${studentWhereSql}
        ${outcome ? (studentClauses.length > 0 ? Prisma.sql`AND` : Prisma.sql`WHERE`) : Prisma.empty}
        ${outcome ? Prisma.sql`COALESCE(ad.decision_outcome, 'Pending') = ${outcome}` : Prisma.empty}`;
      const rosterOrder = Prisma.sql`ORDER BY p.first_name, p.middle_name, p.last_name, s.id LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
      const listWhereSql = view === 'roster' ? Prisma.sql`WHERE s.id IN (SELECT s.id ${rosterFrom} ${rosterOrder})` : studentWhereSql;

      const [readyAppsRaw, rosterRows, rosterCount, enrolledStudentsRaw, catalog, deskCounts] = await Promise.all([
        view && view !== 'desk'
          ? []
          : this.fetchHydratedApplicationsSql({
              statusIn: ['PaymentVerified', 'Enrolled'],
              orderByUpdated: true,
              limit: 250,
            }),
        view === 'roster'
          ? this.prisma.$queryRaw<Array<{ id: string; enrollment_id: string | null; outcome: string; progression: string | null; average: string | null }>>`
              SELECT s.id::text, shown.id::text AS enrollment_id, COALESCE(ad.decision_outcome, 'Pending') AS outcome,
                     ad.progression_status AS progression, ad.overall_annual_average::text AS average ${rosterFrom} ${rosterOrder}`
          : [],
        view === 'roster' ? this.prisma.$queryRaw<Array<{ total: number }>>`SELECT COUNT(*)::int AS total ${rosterFrom}` : [],
        view === 'catalog' || view === 'desk' ? [] :
        this.prisma.$queryRaw<Array<Record<string, any>>>`
          SELECT
            s.id,
            s.student_code AS "studentCode",
            s.account_management_mode AS "accountManagementMode",
            s.current_lifecycle_status AS "currentLifecycleStatus",
            s.withdrawal_date AS "withdrawalDate",
            s.withdrawal_reason AS "withdrawalReason",
            json_build_object(
              'firstName', p.first_name,
              'middleName', p.middle_name,
              'lastName', p.last_name,
              'primaryEmail', p.primary_email,
              'primaryPhone', p.primary_phone,
              'gender', p.gender,
              'dateOfBirth', p.date_of_birth,
              'addressJson', p.address_json,
              'userAccount', CASE
                WHEN ua.id IS NOT NULL THEN json_build_object(
                  'id', ua.id,
                  'username', ua.username,
                  'email', ua.email,
                  'status', ua.status,
                  'mustChangePassword', ua.must_change_password,
                  'activatedAt', ua.activated_at
                )
                ELSE NULL
              END
            ) AS person,
            COALESCE(
              (
                SELECT json_agg(
                  json_build_object(
                    'id', se.id,
                    'academicYearId', se.academic_year_id,
                    'gradeId', se.grade_id,
                    'sectionId', se.section_id,
                    'streamId', se.stream_id,
                    'pathway', se.pathway,
                    'status', se.status,
                    'enrolledAt', se.enrolled_at
                  )
                  ORDER BY se.enrolled_at DESC
                )
                FROM student_enrollment se
                WHERE se.student_id = s.id
              ),
              '[]'::json
            ) AS enrollments,
            COALESCE(
              (
                SELECT json_agg(
                  json_build_object('detailsJson', ra."detailsJson")
                  ORDER BY ra.registered_at DESC
                )
                FROM (
                  SELECT "detailsJson", registered_at
                    FROM registration_audit
                   WHERE student_id = s.id
                   ORDER BY registered_at DESC
                   LIMIT 3
                ) ra
              ),
              '[]'::json
            ) AS "registrationAudits",
            COALESCE(
              (
                SELECT json_agg(
                  json_build_object(
                    'id', psl.id,
                    'guardianId', psl.guardian_id,
                    'relationshipType', psl.relationship_type,
                    'verificationStatus', psl.verification_status,
                    'isPrimary', psl.is_primary,
                    'academicAccess', psl.academic_access,
                    'financialAccess', psl.financial_access,
                    'notificationAccess', psl.notification_access,
                    'guardian', json_build_object(
                      'person', json_build_object(
                        'firstName', gp.first_name,
                        'middleName', gp.middle_name,
                        'lastName', gp.last_name,
                        'primaryEmail', gp.primary_email,
                        'primaryPhone', gp.primary_phone,
                        'userAccount', CASE
                          WHEN gua.id IS NOT NULL THEN json_build_object(
                            'username', gua.username,
                            'email', gua.email,
                            'status', gua.status
                          )
                          ELSE NULL
                        END
                      )
                    )
                  )
                  ORDER BY psl.is_primary DESC, psl.created_at ASC
                )
                FROM parent_student_link psl
                JOIN guardian g ON g.id = psl.guardian_id
                JOIN person gp ON gp.id = g.person_id
                LEFT JOIN user_account gua ON gua.person_id = gp.id
                WHERE psl.student_id = s.id AND psl.is_active = TRUE
              ),
              '[]'::json
            ) AS "parentStudentLinks",
            (
              SELECT COUNT(*)::int
                FROM student_academic_record sar
               WHERE sar.student_id = s.id
            ) AS "_recordsCount",
            (
              SELECT json_build_object(
                'id', d.id,
                'cardSerial', d.card_serial,
                'status', d.status,
                'issuedAt', d.issued_at
              )
              FROM digital_id_card d
              JOIN student_enrollment se ON se.id = d.student_enrollment_id
              WHERE se.student_id = s.id
              ORDER BY (CASE WHEN d.status = 'Active' THEN 0 ELSE 1 END), d.issued_at DESC
              LIMIT 1
            ) AS "_activeIdCard",
            COALESCE(
              (
                SELECT json_agg(DISTINCT cr.semester)
                  FROM course_registration cr
                 WHERE cr.student_id = s.id
              ),
              '[]'::json
            ) AS "_semesters"
          FROM student s
          JOIN person p ON p.id = s.person_id
          LEFT JOIN user_account ua ON ua.person_id = p.id
          ${listWhereSql}
          ORDER BY s.created_at DESC
          LIMIT 300`,
        this.loadRegistrarCatalogBundleRaw(),
        view === 'desk'
          ? this.prisma.$queryRaw<Array<{ total: number; active: number; withoutSection: number }>>`
              SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE current_lifecycle_status = 'Active')::int AS active,
                     (SELECT COUNT(*)::int FROM student_enrollment e JOIN academic_year y ON y.id = e.academic_year_id AND y.is_current
                       WHERE e.section_id IS NULL AND e.status IN ('Active', 'Repeating')) AS "withoutSection"
                FROM student`
          : [],
      ]);

      const { years, terms, grades, sections: sectionsRaw, streams, departments, subjects: subjectsRaw, curricula: curriculaRaw, sectionCounts } = catalog;

      const currentYear = years.find((y) => y.isCurrent) ?? years[0] ?? (await this.resolveAcademicYear());
      const yearById = new Map(years.map((y) => [y.id, y]));
      const gradeById = new Map(grades.map((g) => [g.id, g]));
      const streamById = new Map(streams.map((st) => [st.id, st]));
      const deptById = new Map(departments.map((d) => [d.id, d]));

      const termsByYearId = new Map<string, any[]>();
      for (const t of terms) {
        const arr = termsByYearId.get(t.academicYearId) ?? [];
        arr.push(t);
        termsByYearId.set(t.academicYearId, arr);
      }
      const hydratedYears = years.map((y) => ({ ...y, terms: termsByYearId.get(y.id) ?? [] }));
      const hydratedYear = hydratedYears.find((y) => y.id === currentYear.id) ?? currentYear;

      const hydratedSections = sectionsRaw
        .map((sec) => ({
          ...sec,
          academicYear: yearById.get(sec.academicYearId)
            ? {
              id: yearById.get(sec.academicYearId)!.id,
              code: yearById.get(sec.academicYearId)!.code,
              name: yearById.get(sec.academicYearId)!.name,
            }
            : null,
          grade: gradeById.get(sec.gradeId)
            ? {
              id: gradeById.get(sec.gradeId)!.id,
              gradeNumber: gradeById.get(sec.gradeId)!.gradeNumber,
              name: gradeById.get(sec.gradeId)!.name,
            }
            : null,
          stream: sec.streamId && streamById.get(sec.streamId)
            ? {
              id: streamById.get(sec.streamId)!.id,
              code: streamById.get(sec.streamId)!.code,
              name: streamById.get(sec.streamId)!.name,
            }
            : null,
        }))
        .sort((a, b) => (a.grade?.gradeNumber ?? 0) - (b.grade?.gradeNumber ?? 0) || a.name.localeCompare(b.name));

      const hydratedSubjects = subjectsRaw.map((sub) => ({
        ...sub,
        department: sub.departmentId ? deptById.get(sub.departmentId) ?? null : null,
      }));
      const subjectById = new Map(hydratedSubjects.map((sub) => [sub.id, sub]));

      const hydratedCurricula = curriculaRaw
        .filter((c) => c.academicYearId === currentYear.id)
        .map((c) => ({
          ...c,
          subject: subjectById.get(c.subjectId) ?? null,
          grade: gradeById.get(c.gradeId) ?? null,
          stream: c.streamId ? streamById.get(c.streamId) ?? null : null,
        }));

      const sectionById = new Map(hydratedSections.map((s) => [s.id, s]));
      const secCountMap = new Map(sectionCounts.map((c: any) => [c.sectionId as string, Number(c.count ?? c._count?._all ?? 0)]));

      const mappedStudents = enrolledStudentsRaw
        .map((s) => {
          const latestAudit = s.registrationAudits?.[0]?.detailsJson as Record<string, any> | null;
          const latestEnr = s.enrollments?.[0] ?? null;
          const addressStreet = (s.person?.addressJson as Record<string, any> | null)?.street || '';
          const dob = s.person?.dateOfBirth ? new Date(s.person.dateOfBirth).toISOString().slice(0, 10) : '';
          const latestCard = s._activeIdCard || null;

          return {
            id: s.id,
            studentCode: s.studentCode,
            accountManagementMode: s.accountManagementMode || 'Self',
            fullName: this.formatPersonName(s.person),
            firstName: s.person?.firstName || '',
            middleName: s.person?.middleName || '',
            lastName: s.person?.lastName || '',
            email: s.person?.userAccount?.email || s.person?.primaryEmail || '',
            phone: s.person?.primaryPhone || '',
            gender: s.person?.gender || '',
            dateOfBirth: dob,
            address: addressStreet,
            username: s.person?.userAccount?.username || '',
            accountStatus: s.person?.userAccount?.status || 'Unknown',
            mustChangePassword: Boolean(s.person?.userAccount?.mustChangePassword),
            registrationStatus: latestAudit?.registrationStatus || 'Registration Completed',
            accountProvisioningStatus: latestAudit?.accountProvisioningStatus || 'Student Account Created',
            credentialsDeliveryStatus:
              latestAudit?.credentialsDeliveryStatus ||
              (latestAudit?.emailSent === true ? 'Credentials Sent' : 'Delivery Status Unknown'),
            studentActivationStatus: s.person?.userAccount?.mustChangePassword
              ? 'Awaiting First Login'
              : 'Student Activated',
            lifecycleStatus: s.currentLifecycleStatus,
            withdrawalDate: s.withdrawalDate,
            withdrawalReason: s.withdrawalReason,
            emailSent: latestAudit?.emailSent ?? null,
            emailError: latestAudit?.emailError ?? null,
            academicRecordsCount: Number(s._recordsCount ?? 0),
            semesters: Array.isArray(s._semesters) ? s._semesters : [],
            activeIdCard: latestCard
              ? {
                id: latestCard.id,
                cardSerial: latestCard.cardSerial,
                status: latestCard.status,
                issuedAt: latestCard.issuedAt,
              }
              : null,
            guardians: (s.parentStudentLinks || []).map((l: any) => ({
              linkId: l.id,
              guardianId: l.guardianId,
              fullName: this.formatPersonName(l.guardian.person),
              email: l.guardian.person.userAccount?.email || l.guardian.person.primaryEmail || '',
              phone: l.guardian.person.primaryPhone || '',
              relationshipType: l.relationshipType,
              verificationStatus: l.verificationStatus,
              isPrimary: l.isPrimary,
              academicAccess: l.academicAccess,
              financialAccess: l.financialAccess,
              notificationAccess: l.notificationAccess,
            })),
            enrollments: (s.enrollments || []).map((enr: any) => ({
              id: enr.id,
              academicYearId: enr.academicYearId,
              academicYear: yearById.get(enr.academicYearId)?.code || '',
              academicYearName: yearById.get(enr.academicYearId)?.name || '',
              gradeId: enr.gradeId,
              gradeName: gradeById.get(enr.gradeId)?.name || '',
              sectionId: enr.sectionId,
              sectionName: enr.sectionId ? sectionById.get(enr.sectionId)?.name || null : null,
              streamId: enr.streamId,
              streamName: enr.streamId ? streamById.get(enr.streamId)?.name || null : null,
              pathway: enr.pathway,
              status: enr.status,
              enrolledAt: enr.enrolledAt,
            })),
            latestEnrollment: latestEnr
              ? {
                id: latestEnr.id,
                academicYearId: latestEnr.academicYearId,
                academicYear: yearById.get(latestEnr.academicYearId)?.code || '',
                academicYearName: yearById.get(latestEnr.academicYearId)?.name || '',
                gradeId: latestEnr.gradeId,
                gradeName: gradeById.get(latestEnr.gradeId)?.name || '',
                sectionId: latestEnr.sectionId,
                sectionName: latestEnr.sectionId ? sectionById.get(latestEnr.sectionId)?.name || null : null,
                streamId: latestEnr.streamId,
                streamName: latestEnr.streamId ? streamById.get(latestEnr.streamId)?.name || null : null,
                pathway: latestEnr.pathway,
                status: latestEnr.status,
              }
              : null,
          };
        })
        .filter((st) => {
          if (view) return true; // the page was chosen by the database
          if (cleanQ) {
            const matchesText =
              st.fullName.toLowerCase().includes(cleanQ) ||
              st.studentCode.toLowerCase().includes(cleanQ) ||
              st.email.toLowerCase().includes(cleanQ) ||
              st.phone.toLowerCase().includes(cleanQ) ||
              st.username.toLowerCase().includes(cleanQ) ||
              (st.latestEnrollment?.sectionName || '').toLowerCase().includes(cleanQ);
            if (!matchesText) return false;
          }
          if (filters?.academicYearId && filters.academicYearId !== 'ALL') {
            if (!st.enrollments.some((e: any) => e.academicYearId === filters.academicYearId)) return false;
          }
          if (filters?.gradeId && filters.gradeId !== 'ALL') {
            if (!st.enrollments.some((e: any) => e.gradeId === filters.gradeId)) return false;
          }
          if (filters?.sectionId && filters.sectionId !== 'ALL') {
            if (!st.enrollments.some((e: any) => e.sectionId === filters.sectionId)) return false;
          }
          if (filters?.semester && filters.semester !== 'ALL') {
            if (!st.semesters.includes(filters.semester)) return false;
          }
          if (filters?.registrationStatus && filters.registrationStatus !== 'ALL') {
            const sMatch =
              st.lifecycleStatus.toLowerCase() === filters.registrationStatus.toLowerCase() ||
              st.enrollments.some(
                (e: any) => e.status.toLowerCase() === filters.registrationStatus!.toLowerCase(),
              );
            if (!sMatch) return false;
          }
          if (filters?.pathway && filters.pathway !== 'ALL') {
            if (
              !st.enrollments.some(
                (e: any) => e.pathway.toLowerCase() === filters.pathway!.toLowerCase(),
              )
            ) {
              return false;
            }
          }
          if (filters?.accountManagementMode && filters.accountManagementMode !== 'ALL') {
            if (
              st.accountManagementMode.toLowerCase() !==
              filters.accountManagementMode.toLowerCase()
            ) {
              return false;
            }
          }
          return true;
        });

      if (view === 'roster') {
        const byId = new Map(mappedStudents.map((st) => [st.id, st]));
        const students = rosterRows.flatMap((r) => {
          const st = byId.get(r.id);
          if (!st) return [];
          return [{
            ...st,
            rosterEnrollment: st.enrollments.find((e: any) => e.id === r.enrollment_id) ?? null,
            resultOutcome: r.outcome,
            progressionStatus: r.progression,
            annualAverage: r.average === null ? null : Number(r.average),
          }];
        });
        return {
          success: true,
          students,
          total: rosterCount[0]?.total ?? 0,
          page,
          pageSize,
          academicYears: years,
          grades,
          sections: hydratedSections.map((sec) => ({ id: sec.id, name: sec.name, academicYearId: sec.academicYearId, gradeId: sec.gradeId, grade: sec.grade })),
        };
      }
      const regFees = view && view !== 'desk' ? new Map() : await this.registrationFeesFor((readyAppsRaw || []).map((a: any) => a.id));
      return {
        success: true,
        currentAcademicYear: hydratedYear,
        academicYears: hydratedYears,
        grades,
        sections: hydratedSections.map((sec) => ({
          ...sec,
          occupied: secCountMap.get(sec.id) ?? 0,
        })),
        streams,
        subjects: hydratedSubjects,
        curricula: hydratedCurricula,
        readyApplications: (readyAppsRaw || []).map((a) => ({ ...this.mapApplicationRow(a), registrationFees: regFees.get(a.id) ?? null })),
        students: mappedStudents,
        ...(view === 'desk' ? { studentCounts: deskCounts[0] ?? { total: 0, active: 0, withoutSection: 0 } } : {}),
      };
    }

    const year = await this.resolveAcademicYear();
    const [readyApps, enrolledStudents, years, grades, sections, streams, subjects, curricula, sectionCounts, activeCards, recordCounts, courseRegs] =
      await runWithConcurrency([
        () => this.prisma.application.findMany({
          where: { status: { in: ['PaymentVerified', 'Enrolled'] } },
          orderBy: { updatedAt: 'desc' },
          include: {
            campaign: true,
            subjectMarks: true,
            applicationDocuments: { include: { documentFile: true } },
            transferRecords: true,
            statusHistory: { orderBy: { createdAt: 'asc' } },
          },
        }),
        () => this.prisma.student.findMany({
          orderBy: { createdAt: 'desc' },
          take: 500,
          include: {
            person: {
              include: {
                userAccount: {
                  select: {
                    id: true,
                    username: true,
                    email: true,
                    status: true,
                    mustChangePassword: true,
                    activatedAt: true,
                  },
                },
              },
            },
            enrollments: { orderBy: { enrolledAt: 'desc' } },
            registrationAudits: { orderBy: { registeredAt: 'desc' }, take: 3 },
            parentStudentLinks: {
              where: { isActive: true },
              orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
              include: {
                guardian: { include: { person: { include: { userAccount: { select: { username: true, email: true, status: true } } } } } },
              },
            },
          },
        }),
        () => this.prisma.academicYear.findMany({
          include: { terms: { orderBy: { sequenceNo: 'asc' } } },
          orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
        }),
        () => this.prisma.grade.findMany({ orderBy: { gradeNumber: 'asc' } }),
        () => this.prisma.section.findMany({
          where: { isActive: true },
          include: {
            academicYear: { select: { id: true, code: true, name: true } },
            grade: { select: { id: true, gradeNumber: true, name: true } },
            stream: { select: { id: true, code: true, name: true } },
          },
          orderBy: [{ grade: { gradeNumber: 'asc' } }, { name: 'asc' }],
        }),
        () => this.prisma.stream.findMany({ orderBy: { name: 'asc' } }),
        () => this.prisma.subject.findMany({ where: { isActive: true }, include: { department: true }, orderBy: { name: 'asc' } }),
        () => this.prisma.curriculum.findMany({
          where: { academicYearId: year.id },
          include: { subject: { include: { department: true } }, grade: true, stream: true },
        }),
        () => this.prisma.studentEnrollment.groupBy({
          by: ['sectionId'],
          where: { status: 'Active', sectionId: { not: null } },
          _count: { _all: true },
        }),
        () => this.prisma.digitalIdCard.findMany({
          orderBy: { issuedAt: 'desc' },
        }),
        () => this.prisma.studentAcademicRecord.groupBy({
          by: ['studentId'],
          _count: { _all: true },
        }),
        () => this.prisma.studentCourseRegistration.findMany({
          select: { studentEnrollmentId: true, semester: true },
        }),
      ], 3);

    const yearMap = new Map(years.map((y) => [y.id, y]));
    const gradeMap = new Map(grades.map((g) => [g.id, g]));
    const sectionMap = new Map(sections.map((s) => [s.id, s]));
    const streamMap = new Map(streams.map((st) => [st.id, st]));
    const secCountMap = new Map(sectionCounts.map((c) => [c.sectionId as string, c._count._all]));
    const recordCountMap = new Map(recordCounts.map((r) => [r.studentId, r._count._all]));

    const cardByEnrollment = new Map<string, any>();
    for (const c of activeCards) {
      if (!cardByEnrollment.has(c.studentEnrollmentId) || c.status === 'Active') {
        if (!cardByEnrollment.get(c.studentEnrollmentId) || cardByEnrollment.get(c.studentEnrollmentId).status !== 'Active') {
          cardByEnrollment.set(c.studentEnrollmentId, c);
        }
      }
    }

    const semestersByEnrollment = new Map<string, Set<string>>();
    for (const cr of courseRegs) {
      const set = semestersByEnrollment.get(cr.studentEnrollmentId) || new Set<string>();
      set.add(cr.semester);
      semestersByEnrollment.set(cr.studentEnrollmentId, set);
    }

    const cleanQ = String(filters?.q || '').trim().toLowerCase();
    const mappedStudents = enrolledStudents
      .map((s) => {
        const latestAudit = s.registrationAudits[0]?.detailsJson as Record<string, any> | null;
        const latestEnr = s.enrollments[0];
        const addressStreet = (s.person.addressJson as Record<string, any> | null)?.street || '';
        const enrIds = s.enrollments.map((e) => e.id);
        const latestCard = enrIds.map((eid) => cardByEnrollment.get(eid)).find(Boolean) || null;
        const allSemesters = new Set<string>();
        for (const eid of enrIds) {
          const sems = semestersByEnrollment.get(eid);
          sems?.forEach((sem) => allSemesters.add(sem));
        }

        return {
          id: s.id,
          studentCode: s.studentCode,
          accountManagementMode: s.accountManagementMode || 'Self',
          fullName: this.formatPersonName(s.person),
          firstName: s.person.firstName,
          middleName: s.person.middleName,
          lastName: s.person.lastName,
          email: s.person.userAccount?.email || s.person.primaryEmail || '',
          phone: s.person.primaryPhone || '',
          gender: s.person.gender || '',
          dateOfBirth: s.person.dateOfBirth ? s.person.dateOfBirth.toISOString().slice(0, 10) : '',
          address: addressStreet,
          username: s.person.userAccount?.username || '',
          accountStatus: s.person.userAccount?.status || 'Unknown',
          mustChangePassword: Boolean(s.person.userAccount?.mustChangePassword),
          registrationStatus: latestAudit?.registrationStatus || 'Registration Completed',
          accountProvisioningStatus: latestAudit?.accountProvisioningStatus || 'Student Account Created',
          credentialsDeliveryStatus:
            latestAudit?.credentialsDeliveryStatus ||
            (latestAudit?.emailSent === true ? 'Credentials Sent' : 'Delivery Status Unknown'),
          studentActivationStatus: s.person.userAccount?.mustChangePassword
            ? 'Awaiting First Login'
            : 'Student Activated',
          lifecycleStatus: s.currentLifecycleStatus,
          withdrawalDate: s.withdrawalDate,
          withdrawalReason: s.withdrawalReason,
          emailSent: latestAudit?.emailSent ?? null,
          emailError: latestAudit?.emailError ?? null,
          academicRecordsCount: recordCountMap.get(s.id) ?? 0,
          semesters: Array.from(allSemesters),
          activeIdCard: latestCard
            ? {
              id: latestCard.id,
              cardSerial: latestCard.cardSerial,
              status: latestCard.status,
              issuedAt: latestCard.issuedAt,
            }
            : null,
          guardians: s.parentStudentLinks.map((l) => ({
            linkId: l.id,
            guardianId: l.guardianId,
            fullName: this.formatPersonName(l.guardian.person),
            email: l.guardian.person.userAccount?.email || l.guardian.person.primaryEmail || '',
            phone: l.guardian.person.primaryPhone || '',
            relationshipType: l.relationshipType,
            verificationStatus: l.verificationStatus,
            isPrimary: l.isPrimary,
            academicAccess: l.academicAccess,
            financialAccess: l.financialAccess,
            notificationAccess: l.notificationAccess,
          })),
          enrollments: s.enrollments.map((enr) => ({
            id: enr.id,
            academicYearId: enr.academicYearId,
            academicYear: yearMap.get(enr.academicYearId)?.code || '',
            academicYearName: yearMap.get(enr.academicYearId)?.name || '',
            gradeId: enr.gradeId,
            gradeName: gradeMap.get(enr.gradeId)?.name || '',
            sectionId: enr.sectionId,
            sectionName: enr.sectionId ? sectionMap.get(enr.sectionId)?.name || null : null,
            streamId: enr.streamId,
            streamName: enr.streamId ? streamMap.get(enr.streamId)?.name || null : null,
            pathway: enr.pathway,
            status: enr.status,
            enrolledAt: enr.enrolledAt,
          })),
          latestEnrollment: latestEnr
            ? {
              id: latestEnr.id,
              academicYearId: latestEnr.academicYearId,
              academicYear: yearMap.get(latestEnr.academicYearId)?.code || '',
              academicYearName: yearMap.get(latestEnr.academicYearId)?.name || '',
              gradeId: latestEnr.gradeId,
              gradeName: gradeMap.get(latestEnr.gradeId)?.name || '',
              sectionId: latestEnr.sectionId,
              sectionName: latestEnr.sectionId ? sectionMap.get(latestEnr.sectionId)?.name || null : null,
              streamId: latestEnr.streamId,
              streamName: latestEnr.streamId ? streamMap.get(latestEnr.streamId)?.name || null : null,
              pathway: latestEnr.pathway,
              status: latestEnr.status,
            }
            : null,
        };
      })
      .filter((st) => {
        if (cleanQ) {
          const matchesText =
            st.fullName.toLowerCase().includes(cleanQ) ||
            st.studentCode.toLowerCase().includes(cleanQ) ||
            st.email.toLowerCase().includes(cleanQ) ||
            st.phone.toLowerCase().includes(cleanQ) ||
            st.username.toLowerCase().includes(cleanQ) ||
            (st.latestEnrollment?.sectionName || '').toLowerCase().includes(cleanQ);
          if (!matchesText) return false;
        }
        if (filters?.academicYearId && filters.academicYearId !== 'ALL') {
          if (!st.enrollments.some((e) => e.academicYearId === filters.academicYearId)) return false;
        }
        if (filters?.gradeId && filters.gradeId !== 'ALL') {
          if (!st.enrollments.some((e) => e.gradeId === filters.gradeId)) return false;
        }
        if (filters?.sectionId && filters.sectionId !== 'ALL') {
          if (!st.enrollments.some((e) => e.sectionId === filters.sectionId)) return false;
        }
        if (filters?.semester && filters.semester !== 'ALL') {
          if (!st.semesters.includes(filters.semester)) return false;
        }
        if (filters?.registrationStatus && filters.registrationStatus !== 'ALL') {
          const sMatch =
            st.lifecycleStatus.toLowerCase() === filters.registrationStatus.toLowerCase() ||
            st.enrollments.some(
              (e) => e.status.toLowerCase() === filters.registrationStatus!.toLowerCase(),
            );
          if (!sMatch) return false;
        }
        if (filters?.pathway && filters.pathway !== 'ALL') {
          if (
            !st.enrollments.some(
              (e) => e.pathway.toLowerCase() === filters.pathway!.toLowerCase(),
            )
          ) {
            return false;
          }
        }
        if (filters?.accountManagementMode && filters.accountManagementMode !== 'ALL') {
          if (
            st.accountManagementMode.toLowerCase() !==
            filters.accountManagementMode.toLowerCase()
          ) {
            return false;
          }
        }
        return true;
      });

    return {
      success: true,
      currentAcademicYear: year,
      academicYears: years,
      grades,
      sections: sections.map((sec) => ({
        ...sec,
        occupied: secCountMap.get(sec.id) ?? 0,
      })),
      streams,
      subjects,
      curricula,
      readyApplications: readyApps.map((a) => this.mapApplicationRow(a)),
      students: mappedStudents,
    };
  }

  async confirmApplicantEnrollment(
    body: {
      applicationNumber?: string;
      applicationId?: string;
      academicYearId?: string;
      gradeId?: string;
      sectionId?: string;
      streamId?: string;
      subjectIds?: string[];
      admissionSemester?: number | string;
      accountManagementMode?: 'Self' | 'Guardian';
      guardian?: GuardianInputDto;
      historicalRecords?: Array<{
        academicYear: string;
        gradeLevel: string;
        schoolName?: string;
        termName: string;
        subjects: Array<{ subjectName: string; score: number; maxMarks?: number; yearlyAverage?: number | null; rank?: number | null }>;
        /** TransferHistorical (default), DirectEntry, or MinistryExam (Grade 8 national examination). */
        sourceType?: string;
        /** MinistryExam only: the one national score out of 100. */
        ministryScore?: number | string | null;
        semesterRank?: string | number | null;
        annualAverage?: number | null;
        overallRank?: string | number | null;
      }>;
    },
    caller: { userId: string; actorCode: string; ipAddress?: string },
  ) {
    const key = body.applicationNumber || body.applicationId;
    if (!key) throw Errors.validation('applicationNumber or applicationId is required.');

    const app = await this.prisma.application.findFirst({
      where: {
        OR: [
          { applicationNumber: { equals: key, mode: 'insensitive' } },
          ...(key.length === 36 ? [{ id: key }] : []),
        ],
      },
      include: { subjectMarks: true, transferRecords: true },
    });
    if (!app) throw Errors.notFound('Application not found.');
    if (app.status !== 'PaymentVerified') {
      throw Errors.illegalState(
        `Application must have Finance payment verification before official enrollment (current: '${app.status}').`,
      );
    }

    if (app.enrolledStudentId) {
      throw Errors.conflict(`Application ${app.applicationNumber} has already been enrolled.`);
    }


    const [dupStudent, applicantPerson] = await Promise.all([
      this.prisma.student.findUnique({
        where: { personId: app.applicantPersonId },
      }),
      this.prisma.person.findUnique({
        where: { id: app.applicantPersonId },
      }),
    ]);
    if (dupStudent) {
      throw Errors.conflict(`A student record (${dupStudent.studentCode}) already exists for this applicant.`);
    }

    const resolvedEmail = (app.applicantEmail || applicantPerson?.primaryEmail || '').trim().toLowerCase();
    if (!resolvedEmail.includes('@')) {
      throw Errors.validation('A valid student email address is required before registration can be completed.');
    }
    // The guardian named on the application (validated at submission, with the uploaded ID document) is used when
    // the Registrar does not enter or pick one; a Registrar-entered guardian keeps the application's ID document.
    const applicationGuardianContact = this.guardianFromApplication(app.parentContactJson);
    // The guardian invited when the application was submitted is the one linked (same account, no duplicate).
    const applicationGuardian = applicationGuardianContact
      ? { ...applicationGuardianContact, guardianId: (app as { guardianId?: string | null }).guardianId ?? undefined }
      : null;
    const effectiveGuardian: GuardianInputDto | undefined = body.guardian
      ? {
        ...body.guardian,
        legalDocumentFileId: body.guardian.legalDocumentFileId || applicationGuardian?.legalDocumentFileId,
      }
      : applicationGuardian ?? undefined;
    const accountManagementMode = this.validateGuardianModePayload(
      body.accountManagementMode,
      effectiveGuardian,
      resolvedEmail,
    );

    const gradeRead = this.started(this.prisma.grade.findUnique({ where: { id: body.gradeId || app.targetGradeId } }));
    const sectionRead = this.startSectionReads(body.sectionId);
    const studentRoleRead = this.started(this.prisma.role.findUnique({ where: { code: ActorCode.ACT_11 } }));
    const year = await this.resolveAcademicYear(body.academicYearId);
    const grade = await gradeRead;
    if (!grade) throw Errors.notFound('Target grade not found.');
    assertEnrollmentGrade(grade);

    if (!body.sectionId) {
      throw Errors.validation('A section must be assigned before Registrar registration can be completed.');
    }
    const section = await sectionRead.section;
    if (!section || !section.isActive) throw Errors.notFound('Selected section is invalid or inactive.');
    if (section.academicYearId !== year.id || section.gradeId !== grade.id) {
      throw Errors.validation('Selected section does not belong to the chosen academic year and grade.');
    }
    const occupied = await sectionRead.occupied;
    if (occupied >= section.capacity) {
      throw Errors.conflict(`Section ${section.name} has reached maximum capacity (${section.capacity}).`);
    }

    const studentRole = await studentRoleRead;
    if (!studentRole) throw Errors.notFound('Student role ACT-11 missing.');

    const studentName = app.studentName || this.formatPersonName(applicantPerson) || 'Student';
    const email = resolvedEmail;
    const temporaryPassword = generateTemporaryPassword();
    const studentCodeRead = this.started(this.generateStudentCode());
    const usernameRead = this.started(this.ensureUniqueUsername(studentName));
    const passwordHashRead = this.started(argon2.hash(temporaryPassword, { type: argon2.argon2id }));
    const regFeesRead = this.started(registrationFeeStatus(this.prisma, app));
    const {
      rawToken: activationToken,
      tokenHash: activationTokenHash,
      expiresAt: credentialsExpiresAt,
    } = this.createActivationTokenPair(72);

    const admissionSem = Number(body.admissionSemester) === 2 ? 2 : null;
    const plannedCourses = await planCurriculumCourses(this.prisma, {
      academicYearId: year.id,
      academicYearName: year.name,
      gradeId: grade.id,
      gradeName: grade.name,
      requiresStream: grade.requiresStream,
      streamId: grade.requiresStream ? body.streamId || app.targetStreamId || null : null,
      sectionId: section.id,
      requestedSubjectIds: body.subjectIds,
      ...(admissionSem === 2 ? { semesters: ['Semester 2'] } : {}),
    });
    const courseSubjectIds = Array.from(new Set(plannedCourses.map((c) => c.subjectId)));
    const studentCode = await studentCodeRead;
    const username = await usernameRead;
    const passwordHash = await passwordHashRead;

    // Finance gate 2 (C-21): the registration fees of the approved tariff are paid, or waived by an authorized
    // exemption, before the student is registered. Issued now if Finance verified the fee before this rule existed.
    // Read before the transaction, for the report cards saved inside it.
    const recordReferencesRead = this.started(
      Array.isArray(body.historicalRecords) && body.historicalRecords.length > 0
        ? this.academicRecords?.loadRecordReferences?.()
        : undefined,
    );

    let regFees = await regFeesRead;
    if (!regFees.cleared && !regFees.invoiceId) {
      await this.prisma.$transaction((tx) => issueRegistrationInvoiceTx(tx, app.id));
      regFees = await registrationFeeStatus(this.prisma, app);
    }
    if (!regFees.cleared) {
      throw Errors.illegalState(
        `Registration fees are not paid: ${regFees.outstandingEtb.toFixed(2)} ETB outstanding on ${regFees.invoiceNumber ?? 'the registration invoice'}. ` +
        'The applicant pays them online or at the Finance Office; Finance can record an authorized exemption.',
        'REGISTRATION_FEES_UNPAID',
      );
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const registrationClaim = await tx.application.updateMany({
        where: {
          id: app.id,
          status: 'PaymentVerified',
          enrolledStudentId: null,
        },
        data: {
          status: 'RegistrationProcessing',
          registrarStatus: 'RegistrationInProgress',
        },
      });
      if (registrationClaim.count !== 1) {
        throw Errors.conflict(`Application ${app.applicationNumber} is no longer ready for Registrar registration.`);
      }

      const existingAcct = await tx.userAccount.findUnique({
        where: { personId: app.applicantPersonId },
        include: {
          userRoles: {
            where: { revokedAt: null },
            include: { role: { select: { code: true } } },
          },
        },
      });

      let studentPersonId = app.applicantPersonId;
      let shouldCreateSeparateUser = !existingAcct;

      if (existingAcct) {
        const hasApplicantRole = existingAcct.userRoles.some(
          (assignment) => assignment.role.code === ActorCode.ACT_13,
        );
        const conflictingRole = existingAcct.userRoles.find(
          (assignment) =>
            assignment.role.code !== ActorCode.ACT_13 &&
            assignment.role.code !== ActorCode.ACT_11,
        );
        if (conflictingRole) {
          throw Errors.conflict(
            'The applicant already holds a non-applicant staff or institutional account; resolve the existing account before registration.',
          );
        }
        if (hasApplicantRole) {
          // Never convert an applicant portal account (ACT-13) into a student account (ACT-11).
          const isolatedPerson = await tx.person.create({
            data: {
              firstName: applicantPerson?.firstName || 'Student',
              middleName: applicantPerson?.middleName || '',
              lastName: applicantPerson?.lastName || 'Scholar',
              gender: applicantPerson?.gender || 'Female',
              dateOfBirth: applicantPerson?.dateOfBirth || null,
              primaryPhone: applicantPerson?.primaryPhone || app.applicantPhone || '',
              primaryEmail: email,
              addressJson: applicantPerson?.addressJson ?? Prisma.JsonNull,
            },
          });
          studentPersonId = isolatedPerson.id;
          shouldCreateSeparateUser = true;
        }
      }

      const student = await tx.student.create({
        data: {
          personId: studentPersonId,
          studentCode,
          accountManagementMode,
          enrolledByUserId: caller.userId,
          currentLifecycleStatus: 'Active',
        },
      });

      const targetStreamId = grade.requiresStream ? body.streamId || app.targetStreamId || null : null;

      const enrollment = await tx.studentEnrollment.create({
        data: {
          studentId: student.id,
          academicYearId: year.id,
          gradeId: grade.id,
          streamId: targetStreamId,
          sectionId: body.sectionId || null,
          pathway: app.pathway === 'Transfer' ? 'Transfer' : 'New',
          ...(admissionSem === 2 ? { admissionSemester: 2 } : {}),
          status: 'Active',
        },
      });

      await registerEnrollmentCourses(tx, {
        studentId: student.id,
        studentEnrollmentId: enrollment.id,
        academicYearId: year.id,
        gradeId: grade.id,
        sectionId: body.sectionId || null,
        registeredByUserId: caller.userId,
        courses: plannedCourses,
      });

      // The applicant's admission invoices and payments now belong to the student (portal, receipts), and the
      // Enrollment fee paid at admission counts as billed for this year.
      await linkAdmissionInvoicesTx(tx, app.id, enrollment.id, student.id);

      const cardSerial = `ID-${studentCode.replace(/\//g, '-')}`;
      const qrHash = crypto.createHash('sha256').update(`${studentCode}:${enrollment.id}`).digest('hex');
      await tx.digitalIdCard.create({
        data: {
          studentEnrollmentId: enrollment.id,
          cardSerial,
          qrTokenHash: qrHash,
          status: 'Active',
        },
      });

      let userAccount: any = null;
      if (existingAcct && !shouldCreateSeparateUser) {
        userAccount = await tx.userAccount.update({
          where: { id: existingAcct.id },
          data: {
            username,
            email,
            passwordHash,
            status: 'Active',
            mustChangePassword: true,
            activatedAt: null,
            failedLoginCount: 0,
            lockedUntil: null,
          },
        });
        const studentRoleAssignment = await tx.userRole.findFirst({
          where: { userId: userAccount.id, roleId: studentRole.id, revokedAt: null },
        });
        if (!studentRoleAssignment) {
          await tx.userRole.create({
            data: {
              userId: userAccount.id,
              roleId: studentRole.id,
              assignedByUserId: caller.userId,
            },
          });
        }
      } else {
        userAccount = await tx.userAccount.create({
          data: {
            personId: studentPersonId,
            username,
            email: email || null,
            phone: app.applicantPhone || null,
            passwordHash,
            status: 'PendingActivation',
            mustChangePassword: false,
            activatedAt: null,
            createdByUserId: caller.userId,
          },
        });
        await tx.userRole.create({
          data: {
            userId: userAccount.id,
            roleId: studentRole.id,
            assignedByUserId: caller.userId,
          },
        });
      }

      if (typeof (tx as any).activationToken?.create === 'function') {
        await tx.activationToken.create({
          data: {
            userId: userAccount.id,
            purpose: 'Activation',
            tokenHash: activationTokenHash,
            channel: 'Email',
            expiresAt: credentialsExpiresAt,
          },
        });
      }

      const regAudit = await tx.registrationAudit.create({
        data: {
          studentId: student.id,
          registeredById: caller.userId,
          method: app.pathway === 'Transfer' ? 'TransferAdmission' : 'AdmissionApproval',
          applicationId: app.id,
          detailsJson: {
            applicationNumber: app.applicationNumber,
            studentCode,
            username,
            sectionId: body.sectionId || null,
            coursesCount: courseSubjectIds.length,
          },
        },
      });

      await tx.application.update({
        where: { id: app.id },
        data: {
          status: 'Enrolled',
          registrarStatus: 'Enrolled',
          enrolledStudentId: student.id,
        },
      });

      await tx.applicationStatusHistory.create({
        data: {
          applicationId: app.id,
          fromStatus: app.status,
          toStatus: 'Enrolled',
          actorUserId: caller.userId,
          reason: `Official registration finalized. Permanent ID ${studentCode} assigned.`,
        },
      });

      await this.audit.log(
        {
          entityType: 'Student',
          entityId: student.id,
          action: 'ENROLLMENT_CONFIRMED',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          ipAddress: caller.ipAddress,
          afterState: { studentCode, username, applicationNumber: app.applicationNumber },
        },
        tx,
      );

      // Prior report cards / Ministry results are part of the registration: saved atomically with it.
      if (Array.isArray(body.historicalRecords) && body.historicalRecords.length > 0 && this.academicRecords) {
        // Report-card subjects are MAFED courses chosen from course storage (validated by id and grade).
        await this.academicRecords.linkHistorySubjectsToCourses(
          body.historicalRecords.filter((hr: any) => hr?.sourceType !== 'MinistryExam' && Array.isArray(hr?.subjects) && hr.subjects.length),
        );
        const known: AcademicRecordContext = {
          student: { id: student.id, studentCode, enrollments: [enrollment] },
          ...(await recordReferencesRead),
          resultUnused: true,
        };
        for (const hr of body.historicalRecords) {
          const isMinistryRecord = hr.sourceType === 'MinistryExam';
          if (isMinistryRecord ? hr.ministryScore === null || hr.ministryScore === undefined || String(hr.ministryScore).trim() === '' : !hr.subjects?.length) continue;
          await this.academicRecords.saveStudentAcademicRecord(
            {
              studentId: student.id,
              academicYear: hr.academicYear,
              gradeLevel: hr.gradeLevel,
              schoolName: hr.schoolName || app.previousSchool || 'Previous School',
              sourceType: hr.sourceType === 'MinistryExam' || hr.sourceType === 'DirectEntry' ? hr.sourceType : 'TransferHistorical',
              termName: isMinistryRecord ? 'Ministry Examination' : hr.termName,
              ministryScore: hr.ministryScore,
              subjects: hr.subjects ?? [],
              semesterRank: hr.semesterRank,
              annualAverage: hr.annualAverage,
              overallRank: hr.overallRank,
              preserveExisting: true,
            },
            caller,
            tx,
            known,
          );
        }
      } else if (app.subjectMarks.length > 0 && this.academicRecords) {
        const groupedBySem = new Map<string, Array<{ subjectName: string; score: number; maxMarks: number }>>();
        for (const m of app.subjectMarks) {
          const sem = m.semester.toLowerCase().includes('2') ? 'Semester 2' : 'Semester 1';
          const list = groupedBySem.get(sem) || [];
          list.push({ subjectName: m.subjectName, score: Number(m.marks), maxMarks: Number(m.maxMarks || 100) });
          groupedBySem.set(sem, list);
        }
        // Admission subject marks come from the applicant's previous school/grade. File them as
        // historical records of the preceding academic year so they never occupy (or later collide
        // with) the student's current MAFED academic-year results.
        const previousGradeNumber =
          app.transferRecords[0]?.lastGradeCompleted ??
          (Number.isFinite(grade.gradeNumber) ? grade.gradeNumber - 1 : null);
        // Grade 8 history is the Ministry examination score only (Grade 9 applicants submit no subject marks).
        // Applicant-declared marks: linked to the grade's course of the same name where one exists.
        if (previousGradeNumber && previousGradeNumber !== 8) {
          await this.academicRecords.linkHistorySubjectsToCourses(
            [...groupedBySem.values()].map((subs) => ({ gradeLevel: `Grade ${previousGradeNumber}`, sourceType: 'TransferHistorical', subjects: subs }) as any),
            { strict: false },
          );
        }
        for (const [sem, subs] of previousGradeNumber === 8 ? [] : groupedBySem.entries()) {
          await this.academicRecords.saveStudentAcademicRecord(
            {
              studentId: student.id,
              academicYear: previousAcademicYearLabel(year.code),
              gradeLevel: previousGradeNumber ? `Grade ${previousGradeNumber}` : 'Previous Grade',
              schoolName: app.previousSchool || 'Previous School',
              sourceType: app.pathway === 'Transfer' ? 'TransferHistorical' : 'DirectEntry',
              termName: sem,
              subjects: subs,
              preserveExisting: true,
            },
            caller,
            tx,
          );
        }
      }

      await emitStudentNewsTx(tx, [
        { news: 'Registered', studentEnrollmentId: enrollment.id, gradeName: grade.name, yearName: year.name, applicationId: app.id, smsOnly: true, availableAt: afterGuardianLink() },
      ]);
      return { student, enrollment, userAccount, regAuditId: regAudit.id };
    }, { timeout: 30000 });

    // Independent post-commit work. The new student's year fees (tuition and other recurring fees of the approved
    // tariff) are invoiced at registration. A billing failure never undoes a registration: it is reported and
    // Finance bills from the desk.
    const yearBillingRead = this.billNewEnrollment(created.enrollment.id, caller);
    const guardianRead = this.started(
      this.handleGuardianProvisioning(created.student.id, studentCode, accountManagementMode, effectiveGuardian, caller),
    );
    const mailResult = email
      ? await this.mailer.sendStudentActivationEmail({
        toEmail: email,
        studentName,
        studentCode,
        username,
        activationToken,
        expiresAt: credentialsExpiresAt,
      })
      : { sent: false, error: 'Missing student email address.' };
    const guardianResult = await guardianRead;

    await this.prisma.registrationAudit.update({
      where: { id: created.regAuditId },
      data: {
        detailsJson: {
          applicationNumber: app.applicationNumber,
          studentCode,
          username,
          accountManagementMode,
          sectionId: body.sectionId || null,
          coursesCount: courseSubjectIds.length,
          registrationStatus: 'Registration Completed',
          accountProvisioningStatus: 'Student Account Created',
          credentialsDeliveryStatus: mailResult.sent ? 'Credentials Sent' : 'Credential Delivery Failed',
          studentActivationStatus: 'Awaiting First Login',
          emailSent: mailResult.sent,
          emailError: mailResult.error || null,
          guardianEmailSent: guardianResult?.emailSent ?? null,
          guardianEmailError: guardianResult?.emailError ?? null,
          dispatchedAt: new Date().toISOString(),
        },
      },
    });

    this.realtime?.publish({ domain: 'registrar', action: 'STUDENT_ENROLLED', targetStudentId: created.student.id });
    this.realtime?.publish({ domain: 'students', action: 'STUDENT_ENROLLED', targetStudentId: created.student.id });
    this.realtime?.publish({ domain: 'admissions', action: 'APPLICATION_ENROLLED', targetApplicationId: app.id });
    this.realtime?.publish({ domain: 'director', action: 'ENROLLMENT_UPDATED' });

    const yearBilling = await yearBillingRead;

    return {
      success: true,
      yearBilling,
      registrationStatus: 'Registration Completed',
      accountProvisioningStatus: 'Student Account Created',
      credentialsDeliveryStatus: mailResult.sent ? 'Credentials Sent' : 'Credential Delivery Failed',
      studentActivationStatus: 'Awaiting First Login',
      studentCode,
      username,
      accountManagementMode,
      emailSent: mailResult.sent,
      emailError: mailResult.error || null,
      guardianResult,
      student: {
        id: created.student.id,
        studentCode,
        accountManagementMode,
        fullName: studentName,
        email,
        username,
        gradeLevel: grade.name,
        sectionName: section.name || null,
      },
    };
  }

  /**
   * Registration-fee (finance gate 2) status of applications for the Registrar's queue, in one query:
   * invoice, total, paid and outstanding from the ledger.
   */
  private async registrationFeesFor(applicationIds: string[]) {
    const out = new Map<string, { invoiceNumber: string; totalEtb: number; paidEtb: number; outstandingEtb: number; status: string }>();
    if (applicationIds.length === 0) return out;
    const invoices = await this.prisma.invoice.findMany({
      where: {
        applicationId: { in: applicationIds },
        status: { not: 'Cancelled' },
        invoiceItems: { none: { feeItem: { category: { equals: 'Application', mode: 'insensitive' } } } },
      },
      select: {
        applicationId: true,
        invoiceNumber: true,
        totalAmountEtb: true,
        monthlyObligations: { select: { amountDue: true, amountAllocated: true, status: true } },
      },
      take: applicationIds.length * 2,
    });
    for (const inv of invoices) {
      const paid = inv.monthlyObligations.reduce((sum, o) => sum + Number(o.amountAllocated), 0);
      const outstanding = inv.monthlyObligations
        .filter((o) => o.status !== 'Adjusted')
        .reduce((sum, o) => sum + Math.max(0, Number(o.amountDue) - Number(o.amountAllocated)), 0);
      out.set(inv.applicationId!, {
        invoiceNumber: inv.invoiceNumber,
        totalEtb: Math.round(Number(inv.totalAmountEtb) * 100) / 100,
        paidEtb: Math.round(paid * 100) / 100,
        outstandingEtb: Math.round(outstanding * 100) / 100,
        status: outstanding <= 0.009 ? 'Paid' : paid > 0 ? 'PartiallyPaid' : 'Unpaid',
      });
    }
    return out;
  }

  /** Bills a new enrollment for the tariff fees not yet invoiced to it. Never throws. */
  private async billNewEnrollment(studentEnrollmentId: string, caller: { userId: string; actorCode: string; ipAddress?: string }) {
    try {
      const out = await this.prisma.$transaction((tx) => billEnrollmentFeesTx(tx, studentEnrollmentId));
      if (!out) return { invoiced: false, reason: 'Nothing to invoice: no approved tariff in force, or every fee is already invoiced.' };
      await this.audit.log({
        entityType: 'Invoice',
        entityId: out.invoice.id,
        action: 'ENROLLMENT_INVOICE_GENERATED',
        actorUserId: caller.userId,
        actorCode: caller.actorCode,
        ipAddress: caller.ipAddress,
        afterState: { invoiceNumber: out.invoice.invoiceNumber, studentEnrollmentId, feeVersionId: out.feeVersionId, feeItemIds: out.feeItemIds, atRegistration: true },
      });
      this.realtime?.publish({ domain: 'finance', action: 'INVOICE_ISSUED' } as any);
      return { invoiced: true, invoiceNumber: out.invoice.invoiceNumber, totalAmountEtb: out.invoice.totalAmountEtbNumber };
    } catch (err: any) {
      this.logger?.warn?.(`Invoicing enrollment ${studentEnrollmentId} at registration deferred: ${err?.message ?? err}`);
      return { invoiced: false, reason: String(err?.message ?? err).slice(0, 200) };
    }
  }

  async directRegisterStudent(
    body: {
      existingStudentId?: string;
      fullName: string;
      email: string;
      phone?: string;
      gender?: string;
      dateOfBirth?: string;
      address?: string;
      academicYearId?: string;
      gradeId?: string;
      gradeLevel: string;
      sectionId?: string;
      streamId?: string;
      streamName?: string;
      pathway?: string;
      subjectIds?: string[];
      admissionSemester?: number | string;
      accountManagementMode?: 'Self' | 'Guardian';
      guardian?: GuardianInputDto;
      historicalRecords?: Array<{
        academicYear: string;
        gradeLevel: string;
        schoolName?: string;
        termName: string;
        subjects: Array<{ subjectName: string; score: number; maxMarks?: number; yearlyAverage?: number | null; rank?: number | null }>;
        /** TransferHistorical (default), DirectEntry, or MinistryExam (Grade 8 national examination). */
        sourceType?: string;
        /** MinistryExam only: the one national score out of 100. */
        ministryScore?: number | string | null;
        semesterRank?: string | number | null;
        annualAverage?: number | null;
        overallRank?: string | number | null;
      }>;
      subjectMarks?: Array<{ subjectName: string; marks: number; maxMarks?: number; semester?: string }>;
      previousSchool?: string;
    },
    caller: { userId: string; actorCode: string; ipAddress?: string },
  ) {
    if (body.existingStudentId) {
      const enrolled = await this.enrollStudentAdditionalYear(
        body.existingStudentId,
        {
          academicYearId: body.academicYearId,
          gradeId: body.gradeId,
          gradeLevel: body.gradeLevel,
          sectionId: body.sectionId,
          streamId: body.streamId,
          streamName: body.streamName,
          pathway: body.pathway || 'Returning',
          subjectIds: body.subjectIds,
          accountManagementMode: body.accountManagementMode,
          guardian: body.guardian,
          historicalRecords: body.historicalRecords,
        },
        caller,
      );
      return enrolled;
    }

    const fullName = String(body.fullName || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const gradeLevel = String(body.gradeLevel || '').trim();
    if (fullName.length < 3) throw Errors.validation('Student full name is required.');
    if (!email.includes('@')) throw Errors.validation('Valid student email is required.');
    if (body.phone) {
      const normalizedPhone = normalizeEthiopianPhone(body.phone);
      if (!normalizedPhone) throw Errors.validation(`Student phone: ${ETHIOPIAN_PHONE_FORMAT_MESSAGE}`);
      body.phone = normalizedPhone;
    }
    if (!gradeLevel) throw Errors.validation('Target grade is required.');

    const accountManagementMode = this.validateGuardianModePayload(
      body.accountManagementMode,
      body.guardian,
      email,
    );

    const existingPersonRead = this.started(
      this.prisma.person.findFirst({
        where: { primaryEmail: { equals: email, mode: 'insensitive' } },
        include: { student: true, userAccount: true },
      }),
    );
    const yearRead = this.started(this.resolveAcademicYear(body.academicYearId));
    const gradeRead = this.started(this.resolveGradeByLevel(gradeLevel, body.gradeId));
    const streamRead = this.started(this.resolveStreamByName(body.streamName, body.streamId));
    const sectionRead = this.startSectionReads(body.sectionId);
    const studentRoleRead = this.started(this.prisma.role.findUnique({ where: { code: ActorCode.ACT_11 } }));
    const existingPerson = await existingPersonRead;
    if (existingPerson?.student || existingPerson?.userAccount) {
      throw Errors.conflict(`A student or user account already exists for email '${email}'.`);
    }

    const year = await yearRead;
    const grade = await gradeRead;
    const stream = await streamRead;

    const sec = await sectionRead.section;
    if (body.sectionId) {
      if (!sec || !sec.isActive) throw Errors.notFound('Selected section not found or inactive.');
      if (sec.academicYearId !== year.id || sec.gradeId !== grade.id) {
        throw Errors.validation('Selected section does not belong to the chosen academic year and grade.');
      }
      const occupied = await sectionRead.occupied;
      if (occupied >= sec.capacity) {
        throw Errors.conflict(`Section ${sec.name} has reached capacity (${sec.capacity}).`);
      }
    }

    const studentRole = await studentRoleRead;
    if (!studentRole) throw Errors.notFound('Student role ACT-11 missing.');

    const parts = fullName.split(/\s+/);
    const firstName = parts[0] || fullName;
    const middleName = parts.length >= 3 ? parts[1]! : '';
    const lastName = parts.length >= 3 ? parts.slice(2).join(' ') : parts[1] || 'Student';
    const temporaryPassword = generateTemporaryPassword();
    const studentCodeRead = this.started(this.generateStudentCode());
    const usernameRead = this.started(this.ensureUniqueUsername(fullName));
    const passwordHashRead = this.started(argon2.hash(temporaryPassword, { type: argon2.argon2id }));
    const {
      rawToken: directActivationToken,
      tokenHash: directActivationHash,
      expiresAt: directExpiresAt,
    } = this.createActivationTokenPair(72);

    const directAdmissionSem = Number(body.admissionSemester) === 2 ? 2 : null;
    const plannedCourses = await planCurriculumCourses(this.prisma, {
      academicYearId: year.id,
      academicYearName: year.name,
      gradeId: grade.id,
      gradeName: grade.name,
      requiresStream: grade.requiresStream,
      streamId: grade.requiresStream ? stream?.id ?? null : null,
      sectionId: body.sectionId || null,
      requestedSubjectIds: body.subjectIds,
      ...(directAdmissionSem === 2 ? { semesters: ['Semester 2'] } : {}),
    });
    const studentCode = await studentCodeRead;
    const username = await usernameRead;
    const passwordHash = await passwordHashRead;
    // Read before the transaction, for the report cards saved inside it.
    const recordReferencesRead = this.started(
      Array.isArray(body.historicalRecords) && body.historicalRecords.length > 0
        ? this.academicRecords?.loadRecordReferences?.()
        : undefined,
    );

    const created = await this.prisma.$transaction(async (tx) => {
      const person = await tx.person.create({
        data: {
          firstName,
          middleName,
          lastName,
          gender: String(body.gender || 'Female'),
          dateOfBirth: body.dateOfBirth ? new Date(body.dateOfBirth) : null,
          primaryPhone: String(body.phone || ''),
          primaryEmail: email,
          addressJson: body.address ? { street: String(body.address) } : Prisma.JsonNull,
        },
      });

      const student = await tx.student.create({
        data: {
          personId: person.id,
          studentCode,
          accountManagementMode,
          enrolledByUserId: caller.userId,
          currentLifecycleStatus: 'Active',
        },
      });

      const enrollment = await tx.studentEnrollment.create({
        data: {
          studentId: student.id,
          academicYearId: year.id,
          gradeId: grade.id,
          streamId: grade.requiresStream ? stream?.id ?? null : null,
          sectionId: body.sectionId || null,
          pathway: body.pathway || 'Direct',
          ...(directAdmissionSem === 2 ? { admissionSemester: 2 } : {}),
          status: 'Active',
        },
      });

      await registerEnrollmentCourses(tx, {
        studentId: student.id,
        studentEnrollmentId: enrollment.id,
        academicYearId: year.id,
        gradeId: grade.id,
        sectionId: body.sectionId || null,
        registeredByUserId: caller.userId,
        courses: plannedCourses,
      });

      const cardSerial = `ID-${studentCode.replace(/\//g, '-')}`;
      const qrHash = crypto.createHash('sha256').update(`${studentCode}:${enrollment.id}`).digest('hex');
      await tx.digitalIdCard.create({
        data: {
          studentEnrollmentId: enrollment.id,
          cardSerial,
          qrTokenHash: qrHash,
          status: 'Active',
        },
      });

      const account = await tx.userAccount.create({
        data: {
          personId: person.id,
          username,
          email,
          phone: body.phone || null,
          passwordHash,
          status: 'PendingActivation',
          mustChangePassword: false,
          activatedAt: null,
        },
      });

      await tx.userRole.create({
        data: {
          userId: account.id,
          roleId: studentRole.id,
          assignedByUserId: caller.userId,
        },
      });

      if (typeof (tx as any).activationToken?.create === 'function') {
        await tx.activationToken.create({
          data: {
            userId: account.id,
            purpose: 'Activation',
            tokenHash: directActivationHash,
            channel: 'Email',
            expiresAt: directExpiresAt,
          },
        });
      }

      const regAudit = await tx.registrationAudit.create({
        data: {
          studentId: student.id,
          registeredById: caller.userId,
          method: 'DirectRegistration',
          detailsJson: {
            studentCode,
            username,
            gradeLevel: grade.name,
            sectionId: body.sectionId || null,
          },
        },
      });

      await this.audit.log(
        {
          entityType: 'Student',
          entityId: student.id,
          action: 'DIRECT_REGISTRATION',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          ipAddress: caller.ipAddress,
          afterState: { studentCode, username, email },
        },
        tx,
      );

      // Prior records are saved atomically with the registration.
      if (Array.isArray(body.historicalRecords) && this.academicRecords) {
        // Report-card subjects are MAFED courses chosen from course storage (validated by id and grade).
        await this.academicRecords.linkHistorySubjectsToCourses(
          body.historicalRecords.filter((hr: any) => hr?.sourceType !== 'MinistryExam' && Array.isArray(hr?.subjects) && hr.subjects.length),
        );
        const known: AcademicRecordContext = {
          student: { id: student.id, studentCode, enrollments: [enrollment] },
          ...(await recordReferencesRead),
          resultUnused: true,
        };
        for (const hr of body.historicalRecords) {
          const isMinistryRecord = hr.sourceType === 'MinistryExam';
          if (isMinistryRecord ? hr.ministryScore === null || hr.ministryScore === undefined || String(hr.ministryScore).trim() === '' : !hr.subjects?.length) continue;
          await this.academicRecords.saveStudentAcademicRecord(
            {
              studentId: student.id,
              ...hr,
              ...(isMinistryRecord ? { termName: 'Ministry Examination', subjects: [] } : {}),
              sectionId: undefined,
              sourceType: hr.sourceType === 'MinistryExam' || hr.sourceType === 'DirectEntry' ? hr.sourceType : 'TransferHistorical',
              preserveExisting: true,
            },
            caller,
            tx,
            known,
          );
        }
      } else if (Array.isArray(body.subjectMarks) && body.subjectMarks.length > 0 && this.academicRecords) {
        // Marks typed at registration describe the student's previous grade; current-year MAFED marks
        // only ever come from the Teacher → Department Head → Head of Grade → Registrar chain.
        const bySemester = new Map<string, Array<{ subjectName: string; score: number; maxMarks: number }>>();
        for (const m of body.subjectMarks) {
          const sem = String(m.semester || '').includes('2') ? 'Semester 2' : 'Semester 1';
          bySemester.set(sem, [
            ...(bySemester.get(sem) ?? []),
            { subjectName: m.subjectName, score: Number(m.marks), maxMarks: Number(m.maxMarks || 100) },
          ]);
        }
        // Grade 8 history is the Ministry examination score only, never Grade 8 subject marks.
        if (Number.isFinite(grade.gradeNumber) && grade.gradeNumber - 1 !== 8) {
          await this.academicRecords.linkHistorySubjectsToCourses(
            [...bySemester.values()].map((subjects) => ({ gradeLevel: `Grade ${grade.gradeNumber - 1}`, sourceType: 'DirectEntry', subjects }) as any),
            { strict: false },
          );
        }
        for (const [sem, subjects] of grade.gradeNumber - 1 === 8 ? [] : bySemester) {
          await this.academicRecords.saveStudentAcademicRecord(
            {
              studentId: student.id,
              academicYear: previousAcademicYearLabel(year.code),
              gradeLevel: Number.isFinite(grade.gradeNumber) ? `Grade ${grade.gradeNumber - 1}` : 'Previous Grade',
              schoolName: body.previousSchool || 'Previous School',
              sourceType: 'DirectEntry',
              termName: sem,
              subjects,
              preserveExisting: true,
            },
            caller,
            tx,
          );
        }
      }

      await emitStudentNewsTx(tx, [
        { news: 'Registered', studentEnrollmentId: enrollment.id, gradeName: grade.name, yearName: year.name, smsOnly: true, availableAt: afterGuardianLink() },
      ]);
      return { student, enrollment, account, regAuditId: regAudit.id };
    }, { timeout: 30000 });

    // Independent post-commit work. The student is billed for the year's approved fees (tuition and every other
    // non-admission fee) like any other newly enrolled student. A billing problem never undoes the registration;
    // the fee distribution sweep retries it.
    const yearBillingRead = this.billNewEnrollment(created.enrollment.id, caller);
    const guardianRead = this.started(
      this.handleGuardianProvisioning(created.student.id, studentCode, accountManagementMode, body.guardian, caller),
    );
    const mailResult = await this.mailer.sendStudentActivationEmail({
      toEmail: email,
      studentName: fullName,
      studentCode,
      username,
      activationToken: directActivationToken,
      expiresAt: directExpiresAt,
    });
    const guardianResult = await guardianRead;

    await this.prisma.registrationAudit.update({
      where: { id: created.regAuditId },
      data: {
        detailsJson: {
          studentCode,
          username,
          accountManagementMode,
          gradeLevel: grade.name,
          sectionId: body.sectionId || null,
          emailSent: mailResult.sent,
          emailError: mailResult.error || null,
          guardianEmailSent: guardianResult?.emailSent ?? null,
          guardianEmailError: guardianResult?.emailError ?? null,
          dispatchedAt: new Date().toISOString(),
        },
      },
    });

    const yearBilling = await yearBillingRead;

    this.realtime?.publish({ domain: 'registrar', action: 'STUDENT_DIRECT_REGISTERED', targetStudentId: created.student.id });
    this.realtime?.publish({ domain: 'students', action: 'STUDENT_DIRECT_REGISTERED', targetStudentId: created.student.id });
    this.realtime?.publish({ domain: 'director', action: 'ENROLLMENT_UPDATED' });

    return {
      success: true,
      studentCode,
      username,
      accountManagementMode,
      emailSent: mailResult.sent,
      emailError: mailResult.error || null,
      guardianResult,
      yearBilling,
      student: {
        id: created.student.id,
        studentCode,
        accountManagementMode,
        fullName,
        email,
        username,
        gradeLevel: grade.name,
        sectionName: sec?.name || null,
      },
    };
  }

  /** The chosen section and how many active students it has, read together. */
  private startSectionReads(sectionId?: string | null) {
    return {
      section: sectionId ? this.started(this.prisma.section.findUnique({ where: { id: sectionId } })) : Promise.resolve(null),
      occupied: sectionId
        ? this.started(this.prisma.studentEnrollment.count({ where: { sectionId, status: 'Active' } }))
        : Promise.resolve(0),
    };
  }

  async enrollStudentAdditionalYear(
    studentIdOrCode: string,
    body: {
      academicYearId?: string;
      gradeId?: string;
      gradeLevel?: string;
      sectionId?: string;
      streamId?: string;
      streamName?: string;
      pathway?: string;
      subjectIds?: string[];
      admissionSemester?: number | string;
      accountManagementMode?: 'Self' | 'Guardian';
      guardian?: GuardianInputDto;
      historicalRecords?: Array<{
        academicYear: string;
        gradeLevel: string;
        schoolName?: string;
        termName: string;
        subjects: Array<{ subjectName: string; score: number; maxMarks?: number; yearlyAverage?: number | null; rank?: number | null }>;
        /** TransferHistorical (default), DirectEntry, or MinistryExam (Grade 8 national examination). */
        sourceType?: string;
        /** MinistryExam only: the one national score out of 100. */
        ministryScore?: number | string | null;
        semesterRank?: string | number | null;
        annualAverage?: number | null;
        overallRank?: string | number | null;
      }>;
    },
    caller: { userId: string; actorCode: string; ipAddress?: string },
  ) {
    const cleanId = String(studentIdOrCode || '').trim();
    if (!cleanId) throw Errors.validation('Student ID is required.');

    const yearRead = this.started(this.resolveAcademicYear(body.academicYearId));
    const gradeRead = this.started(this.resolveGradeByLevel(body.gradeLevel || 'Grade 9', body.gradeId));
    const streamRead = this.started(this.resolveStreamByName(body.streamName, body.streamId));
    const sectionRead = this.startSectionReads(body.sectionId);
    const student = await this.prisma.student.findFirst({
      where: {
        OR: [
          { studentCode: { equals: cleanId, mode: 'insensitive' } },
          ...(cleanId.length === 36 ? [{ id: cleanId }] : []),
        ],
      },
      include: { person: { include: { userAccount: true } } },
    });
    if (!student) throw Errors.notFound('Existing student record not found.');
    assertStudying(student.currentLifecycleStatus);

    const year = await yearRead;
    const grade = await gradeRead;
    const stream = await streamRead;

    const directAdmissionSem = Number(body.admissionSemester) === 2 ? 2 : null;
    const plannedCoursesRead = this.started(
      planCurriculumCourses(this.prisma, {
        academicYearId: year.id,
        academicYearName: year.name,
        gradeId: grade.id,
        gradeName: grade.name,
        requiresStream: grade.requiresStream,
        streamId: grade.requiresStream ? stream?.id ?? null : null,
        sectionId: body.sectionId || null,
        requestedSubjectIds: body.subjectIds,
        ...(directAdmissionSem === 2 ? { semesters: ['Semester 2'] } : {}),
      }),
    );
    assertMayEnterGrade(await priorYearDecision(this.prisma, student.id, year.startDate), grade.gradeNumber);
    // Strictly prevent duplicate registration in the same academic year (preserving permanent Student ID)
    const existingYearEnrollment = await this.prisma.studentEnrollment.findUnique({
      where: {
        ic_02_unique_student_year: {
          studentId: student.id,
          academicYearId: year.id,
        },
      },
    });

    if (existingYearEnrollment) {
      throw Errors.conflict(
        `Student ${student.studentCode} is already registered for academic year ${year.name}. Duplicate registration in the same academic year is not allowed.`,
        'STUDENT_ALREADY_ENROLLED_IN_YEAR',
      );
    }

    const sec = await sectionRead.section;
    if (body.sectionId) {
      if (!sec || !sec.isActive) throw Errors.notFound('Selected section not found or inactive.');
      if (sec.academicYearId !== year.id || sec.gradeId !== grade.id) {
        throw Errors.validation('Selected section does not belong to the chosen academic year and grade.');
      }
      const occupied = await sectionRead.occupied;
      if (occupied >= sec.capacity) {
        throw Errors.conflict(`Section ${sec.name} has reached capacity (${sec.capacity}).`);
      }
    }

    const modeToUse: 'Self' | 'Guardian' =
      body.accountManagementMode === 'Guardian'
        ? this.validateGuardianModePayload('Guardian', body.guardian, student.person.primaryEmail || undefined)
        : (student.accountManagementMode as 'Self' | 'Guardian') || 'Self';

    const plannedCourses = await plannedCoursesRead;
    const courseIds = Array.from(new Set(plannedCourses.map((c) => c.subjectId)));

    const enrollment = await this.prisma.$transaction(async (tx) => {
      if (body.sectionId) {
        await tx.$executeRaw`SELECT 1 FROM section WHERE id = ${body.sectionId}::uuid FOR UPDATE`;
        const secLocked = await tx.section.findUnique({ where: { id: body.sectionId }, select: { id: true, name: true, capacity: true } });
        if (secLocked) {
          const occ = await tx.studentEnrollment.count({ where: { sectionId: secLocked.id, status: 'Active' } });
          if (occ >= secLocked.capacity) {
            throw Errors.conflict(`Section ${secLocked.name} has reached capacity (${secLocked.capacity}).`);
          }
        }
      }
      await tx.student.update({
        where: { id: student.id },
        data: {
          currentLifecycleStatus: 'Active',
          ...(body.accountManagementMode ? { accountManagementMode: modeToUse } : {}),
        },
      });

      // Close (never delete) the student's still-active enrollments of EARLIER academic years so
      // historical classes stop listing the student while their records stay intact.
      const earlierYears = await tx.academicYear.findMany({
        where: { startDate: { lt: year.startDate } },
        select: { id: true },
      });
      if (earlierYears.length > 0) {
        await tx.studentEnrollment.updateMany({
          where: {
            studentId: student.id,
            status: 'Active',
            academicYearId: { in: earlierYears.map((y) => y.id) },
          },
          data: { status: 'Completed' },
        });
      }

      const createdEnr = await tx.studentEnrollment.create({
        data: {
          studentId: student.id,
          academicYearId: year.id,
          gradeId: grade.id,
          sectionId: body.sectionId || null,
          streamId: grade.requiresStream ? stream?.id ?? null : null,
          pathway: body.pathway || 'Returning',
          ...(directAdmissionSem === 2 ? { admissionSemester: 2 } : {}),
          status: 'Active',
        },
      });

      await registerEnrollmentCourses(tx, {
        studentId: student.id,
        studentEnrollmentId: createdEnr.id,
        academicYearId: year.id,
        gradeId: grade.id,
        sectionId: body.sectionId || null,
        registeredByUserId: caller.userId,
        courses: plannedCourses,
      });

      await tx.registrationAudit.create({
        data: {
          studentId: student.id,
          registeredById: caller.userId,
          method: 'AdditionalAcademicYear',
          detailsJson: {
            studentCode: student.studentCode,
            academicYear: year.code,
            gradeLevel: grade.name,
            sectionId: body.sectionId || null,
            coursesCount: courseIds.length,
          },
        },
      });

      await this.audit.log(
        {
          entityType: 'Student',
          entityId: student.id,
          action: 'ENROLL_ADDITIONAL_YEAR',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          afterState: {
            studentCode: student.studentCode,
            academicYear: year.name,
            gradeName: grade.name,
            sectionId: body.sectionId || null,
          },
        },
        tx,
      );

      // A year that is over is filled in as history: the family is not told about it.
      if (!year.endDate || new Date(year.endDate).getTime() >= Date.now()) {
        await emitStudentNewsTx(tx, [
          { news: 'Registered', studentEnrollmentId: createdEnr.id, gradeName: grade.name, yearName: year.name, availableAt: afterGuardianLink() },
        ]);
      }
      return createdEnr;
    });

    // Year fees of the approved tariff for the new year (retried by the fee distribution sweep on failure).
    const yearBilling = await this.billNewEnrollment(enrollment.id, caller);

    if (Array.isArray(body.historicalRecords) && this.academicRecords) {
      // Report-card subjects are MAFED courses chosen from course storage (validated by id and grade).
      await this.academicRecords.linkHistorySubjectsToCourses(
        body.historicalRecords.filter((hr: any) => hr?.sourceType !== 'MinistryExam' && Array.isArray(hr?.subjects) && hr.subjects.length),
      );
      const known: AcademicRecordContext = {
        student: { id: student.id, studentCode: student.studentCode, enrollments: [enrollment] },
        ...(body.historicalRecords.length > 0 ? await this.academicRecords.loadRecordReferences?.() : {}),
        resultUnused: true,
      };
      for (const hr of body.historicalRecords) {
        const isMinistryRecord = hr.sourceType === 'MinistryExam';
        if (isMinistryRecord ? hr.ministryScore === null || hr.ministryScore === undefined || String(hr.ministryScore).trim() === '' : !hr.subjects?.length) continue;
        // Prior history keeps its own source (Ministry, previous-school report card): it is never a MAFED record.
        await this.academicRecords.saveStudentAcademicRecord(
          {
            studentId: student.id,
            ...hr,
            ...(isMinistryRecord ? { termName: 'Ministry Examination', subjects: [] } : {}),
            sourceType: hr.sourceType === 'MinistryExam' || hr.sourceType === 'DirectEntry' ? hr.sourceType : 'TransferHistorical',
            preserveExisting: true,
          },
          caller,
          undefined,
          known,
        );
      }
    }

    const guardianResult =
      body.accountManagementMode === 'Guardian' && body.guardian
        ? await this.handleGuardianProvisioning(
          student.id,
          student.studentCode,
          'Guardian',
          body.guardian,
          caller,
        )
        : null;



    this.realtime?.publish({ domain: 'registrar', action: 'ADDITIONAL_YEAR_ENROLLED', targetStudentId: student.id });
    this.realtime?.publish({ domain: 'students', action: 'ADDITIONAL_YEAR_ENROLLED', targetStudentId: student.id });
    this.realtime?.publish({ domain: 'director', action: 'ENROLLMENT_UPDATED' });

    return {
      success: true,
      studentCode: student.studentCode,
      username: student.person.userAccount?.username || '',
      accountManagementMode: modeToUse,
      emailSent: false,
      emailError: null,
      guardianResult,
      yearBilling,
      student: {
        id: student.id,
        studentCode: student.studentCode,
        fullName: this.formatPersonName(student.person),
        email: student.person.primaryEmail || '',
        username: student.person.userAccount?.username || '',
        gradeLevel: grade.name,
        sectionName: sec?.name || null,
        academicYear: year.name,
        enrollmentId: enrollment.id,
      },
    };
  }

  async updateStudentProfile(
    studentIdOrCode: string,
    body: {
      fullName?: string;
      email?: string;
      phone?: string;
      gender?: string;
      dateOfBirth?: string;
      address?: string;
      accountManagementMode?: 'Self' | 'Guardian';
    },
    caller: { userId: string; actorCode: string },
  ) {
    const cleanId = String(studentIdOrCode || '').trim();
    const student = await this.prisma.student.findFirst({
      where: {
        OR: [
          { studentCode: { equals: cleanId, mode: 'insensitive' } },
          ...(cleanId.length === 36 ? [{ id: cleanId }] : []),
        ],
      },
      include: { person: { include: { userAccount: true } } },
    });
    if (!student) throw Errors.notFound('Student record not found.');

    const cleanEmail = body.email ? body.email.trim().toLowerCase() : undefined;
    if (cleanEmail && !cleanEmail.includes('@')) {
      throw Errors.validation('Please provide a valid student email address.');
    }

    if (cleanEmail && cleanEmail !== student.person.primaryEmail?.toLowerCase()) {
      const dup = await this.prisma.person.findFirst({
        where: {
          id: { not: student.personId },
          OR: [
            { primaryEmail: { equals: cleanEmail, mode: 'insensitive' } },
            { userAccount: { email: { equals: cleanEmail, mode: 'insensitive' } } },
          ],
        },
      });
      if (dup) throw Errors.conflict(`Email '${cleanEmail}' is already assigned to another user.`);
    }

    await this.prisma.$transaction(async (tx) => {
      const nameParts = body.fullName
        ? (() => {
          const p = body.fullName.trim().split(/\s+/).filter(Boolean);
          return {
            firstName: p[0] || student.person.firstName,
            middleName: p.length >= 3 ? p[1]! : '',
            lastName: p.length >= 3 ? p.slice(2).join(' ') : p[1] || student.person.lastName,
          };
        })()
        : null;

      await tx.person.update({
        where: { id: student.personId },
        data: {
          ...(nameParts || {}),
          ...(cleanEmail ? { primaryEmail: cleanEmail } : {}),
          ...(body.phone !== undefined ? { primaryPhone: body.phone.trim() } : {}),
          ...(body.gender !== undefined ? { gender: body.gender } : {}),
          ...(body.dateOfBirth !== undefined
            ? { dateOfBirth: body.dateOfBirth ? new Date(body.dateOfBirth) : null }
            : {}),
          ...(body.address !== undefined
            ? { addressJson: body.address ? { street: body.address.trim() } : Prisma.JsonNull }
            : {}),
        },
      });

      if (student.person.userAccount && (cleanEmail || body.phone !== undefined)) {
        await tx.userAccount.update({
          where: { id: student.person.userAccount.id },
          data: {
            ...(cleanEmail ? { email: cleanEmail } : {}),
            ...(body.phone !== undefined ? { phone: body.phone.trim() || null } : {}),
          },
        });
      }

      if (body.accountManagementMode) {
        await tx.student.update({
          where: { id: student.id },
          data: {
            accountManagementMode:
              body.accountManagementMode === 'Guardian' ? 'Guardian' : 'Self',
          },
        });
      }

      await this.audit.log(
        {
          entityType: 'Student',
          entityId: student.id,
          action: 'UPDATE',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          afterState: body as Record<string, any>,
        },
        tx,
      );
    });

    this.realtime?.publish({ domain: 'registrar', action: 'STUDENT_PROFILE_UPDATED', targetStudentId: student.id });
    this.realtime?.publish({ domain: 'students', action: 'STUDENT_PROFILE_UPDATED', targetStudentId: student.id });

    return { success: true, studentId: student.id, studentCode: student.studentCode };
  }

  async resendStudentActivation(
    identifier: string,
    caller: { userId: string; actorCode: string; ipAddress?: string; userAgent?: string },
  ) {
    const clean = (identifier || '').trim();
    if (!clean) throw Errors.validation('Student identifier is required.');

    const student = await this.prisma.student.findFirst({
      where: {
        OR: [
          { studentCode: { equals: clean, mode: 'insensitive' } },
          { person: { primaryEmail: { equals: clean, mode: 'insensitive' } } },
          { person: { userAccount: { username: { equals: clean, mode: 'insensitive' } } } },
          ...(clean.length === 36 ? [{ id: clean }] : []),
        ],
      },
      include: {
        person: { include: { userAccount: true } },
        enrollments: { orderBy: { enrolledAt: 'desc' }, take: 1 },
      },
    });

    const user = student?.person?.userAccount;
    if (!student || !user) {
      throw Errors.notFound(`No enrolled student account found matching '${clean}'.`);
    }

    const toEmail = (user.email || student.person.primaryEmail || '').trim();
    if (!toEmail) {
      throw Errors.validation('Student account has no email address for credential delivery.');
    }

    const isPending = user.status === 'PendingActivation' || user.status === 'Invited' || !user.activatedAt;
    const resetPurpose: 'Activation' | 'Recovery' = isPending ? 'Activation' : 'Recovery';
    const temporaryPassword = crypto.randomBytes(24).toString('hex');
    const passwordHash = await argon2.hash(temporaryPassword, { type: argon2.argon2id });
    const {
      rawToken: resendActivationToken,
      tokenHash: resendActivationHash,
      expiresAt: resendExpiresAt,
    } = this.createActivationTokenPair(72);

    await this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).activationToken?.updateMany === 'function') {
        await tx.activationToken.updateMany({
          where: { userId: user.id, purpose: resetPurpose, consumedAt: null },
          data: { consumedAt: new Date() },
        });
      }
      if (typeof (tx as any).activationToken?.create === 'function') {
        await tx.activationToken.create({
          data: {
            userId: user.id,
            purpose: resetPurpose,
            tokenHash: resendActivationHash,
            channel: 'Email',
            expiresAt: resendExpiresAt,
          },
        });
      }
      await tx.userAccount.update({
        where: { id: user.id },
        data: {
          ...(isPending ? { passwordHash, status: 'PendingActivation', mustChangePassword: false } : {}),
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });

      await this.audit.log(
        {
          entityType: 'Student',
          entityId: student.id,
          action: 'STUDENT_CREDENTIALS_RESENT',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          ipAddress: caller.ipAddress,
          userAgent: caller.userAgent,
          afterState: { studentCode: student.studentCode, username: user.username, toEmail },
        },
        tx,
      );
    });

    const fullName = this.formatPersonName(student.person);
    const mailResult = isPending
      ? await this.mailer.sendStudentActivationEmail({
        toEmail,
        studentName: fullName,
        studentCode: student.studentCode,
        username: user.username,
        activationToken: resendActivationToken,
        expiresAt: resendExpiresAt,
      })
      : await this.mailer.sendActivationInvite({
        toEmail,
        fullName,
        username: user.username,
        roleTitle: 'Student',
        activationToken: resendActivationToken,
        expiresAt: resendExpiresAt,
        purpose: 'Recovery',
      });

    await this.prisma.registrationAudit.create({
      data: {
        studentId: student.id,
        registeredById: caller.userId,
        method: 'CredentialResend',
        detailsJson: {
          studentCode: student.studentCode,
          username: user.username,
          registrationStatus: 'Registration Completed',
          accountProvisioningStatus: 'Student Account Created',
          credentialsDeliveryStatus: mailResult.sent ? 'Credentials Sent' : 'Credential Delivery Failed',
          studentActivationStatus: 'Awaiting First Login',
          emailSent: mailResult.sent,
          emailError: mailResult.error || null,
          dispatchedAt: new Date().toISOString(),
        },
      },
    });

    return {
      success: true,
      studentCode: student.studentCode,
      username: user.username,
      toEmail,
      registrationStatus: 'Registration Completed',
      accountProvisioningStatus: 'Student Account Created',
      credentialsDeliveryStatus: mailResult.sent ? 'Credentials Sent' : 'Credential Delivery Failed',
      studentActivationStatus: 'Awaiting First Login',
      emailSent: mailResult.sent,
      emailStatus: mailResult.status,
      emailError: mailResult.error || null,
    };
  }

  /** Adds course and instructor names to attendance rows read without them (fallback path). */
  private async withAttendanceCourse<T extends { id: string }>(rows: T[]): Promise<Array<T & Record<string, unknown>>> {
    if (!rows.length) return rows as any;
    const extra = await this.prisma.$queryRaw<Array<{ id: string; subjectName: string | null; subjectCode: string | null; instructorName: string | null; recordedByName: string | null }>>`
      SELECT ar.id, sj.name AS "subjectName", sj.code AS "subjectCode", ins.full_name AS "instructorName", rb.full_name AS "recordedByName"
        FROM attendance_record ar
        LEFT JOIN subject sj ON sj.id = ar.subject_id
        ${ATTENDANCE_INSTRUCTOR_JOINS}
       WHERE ar.id = ANY(${rows.map((r) => r.id)}::uuid[])`;
    const byId = new Map(extra.map((e) => [e.id, e]));
    return rows.map((r) => ({ ...r, ...(byId.get(r.id) ?? {}) }));
  }

  async getMyStudentProfile(session: SmisSession, requestedIdentifier?: string) {
    let student: any = null;
    const hasRaw = typeof (this.prisma as any).$queryRaw === 'function';

    if (hasRaw) {
      const studentSelect = Prisma.sql`
        SELECT
          s.id,
          s.person_id AS "personId",
          s.student_code AS "studentCode",
          s.account_management_mode AS "accountManagementMode",
          s.current_lifecycle_status AS "currentLifecycleStatus",
          s.withdrawal_date AS "withdrawalDate",
          s.withdrawal_reason AS "withdrawalReason",
          s.created_at AS "createdAt",
          json_build_object(
            'firstName', p.first_name,
            'middleName', p.middle_name,
            'lastName', p.last_name,
            'primaryEmail', p.primary_email,
            'primaryPhone', p.primary_phone,
            'gender', p.gender,
            'addressJson', p.address_json,
            'userAccount', CASE
              WHEN ua.id IS NOT NULL THEN json_build_object(
                'username', ua.username,
                'email', ua.email,
                'mustChangePassword', ua.must_change_password
              )
              ELSE NULL
            END
          ) AS person,
          COALESCE(
            (
              SELECT json_agg(
                json_build_object(
                  'id', se.id,
                  'academicYearId', se.academic_year_id,
                  'gradeId', se.grade_id,
                  'sectionId', se.section_id,
                  'streamId', se.stream_id,
                  'pathway', se.pathway,
                  'status', se.status,
                  'enrolledAt', se.enrolled_at
                )
                ORDER BY se.enrolled_at DESC
              )
              FROM student_enrollment se
              WHERE se.student_id = s.id
            ),
            '[]'::json
          ) AS enrollments,
          COALESCE(
            (
              SELECT json_agg(
                json_build_object(
                  'id', sar.id,
                  'studentId', sar.student_id,
                  'academicYear', sar.academic_year,
                  'grade', sar.grade,
                  'semester', sar.semester,
                  'subjectsJson', sar.subjects_json,
                  'totalMarks', sar.total_marks,
                  'averageMarks', sar.average_marks,
                  'semesterRank', sar.semester_rank,
                  'annualAverage', sar.annual_average,
                  'overallRank', sar.overall_rank,
                  'maxTotalMarks', sar.max_total_marks,
                  'sectionName', sar.section_name,
                  'schoolName', sar.school_name,
                  'sourceType', sar.source_type,
                  'promotionStatus', sar.promotion_status,
                  'createdAt', sar.created_at
                )
                ORDER BY sar.academic_year DESC, sar.semester ASC
              )
              FROM student_academic_record sar
              WHERE sar.student_id = s.id
            ),
            '[]'::json
          ) AS "academicRecords"
        FROM student s
        JOIN person p ON p.id = s.person_id
        LEFT JOIN user_account ua ON ua.person_id = p.id
      `;

      if (session.actorCode === ActorCode.ACT_11) {
        const [row] = await this.prisma.$queryRaw<Array<Record<string, any>>>`
          ${studentSelect}
          WHERE s.person_id::text = ${session.personId}
          LIMIT 1`;
        student = row || null;
        const cleanReq = requestedIdentifier?.trim();
        if (student && cleanReq && cleanReq !== student.id && cleanReq !== student.studentCode) {
          throw Errors.forbidden('Students may only access their own academic profile and records.');
        }
      } else if (
        [ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_04, ActorCode.ACT_12].includes(
          session.actorCode as ActorCode,
        )
      ) {
        const cleanId = requestedIdentifier?.trim() || null;
        if (session.actorCode === ActorCode.ACT_12) {
          const [row] = await this.prisma.$queryRaw<Array<Record<string, any>>>`
            ${studentSelect}
            WHERE EXISTS (
              SELECT 1
                FROM parent_student_link psl
                JOIN guardian g ON g.id = psl.guardian_id
                JOIN user_account gua ON gua.person_id = g.person_id
               WHERE psl.student_id = s.id
                 AND psl.verification_status = 'Verified'
                 AND psl.is_active = true
                 AND psl.academic_access = true
                 AND gua.id::text = ${session.userId}
            )
            ${cleanId ? Prisma.sql`AND (s.id::text = ${cleanId} OR s.student_code = ${cleanId})` : Prisma.empty}
            ORDER BY s.created_at DESC
            LIMIT 1`;
          student = row || null;
        } else {
          const [row] = await this.prisma.$queryRaw<Array<Record<string, any>>>`
            ${studentSelect}
            ${cleanId ? Prisma.sql`WHERE (s.id::text = ${cleanId} OR s.student_code = ${cleanId})` : Prisma.empty}
            ORDER BY s.created_at DESC
            LIMIT 1`;
          student = row || null;
        }
      }
    } else if (session.actorCode === ActorCode.ACT_11) {
      student = await this.prisma.student.findUnique({
        where: { personId: session.personId },
        include: {
          person: { include: { userAccount: { select: { username: true, email: true, mustChangePassword: true } } } },
          enrollments: { orderBy: { enrolledAt: 'desc' } },
          academicRecords: { orderBy: [{ academicYear: 'desc' }, { semester: 'asc' }] },
        },
      });
      const cleanReq = requestedIdentifier?.trim();
      if (student && cleanReq && cleanReq !== student.id && cleanReq !== student.studentCode) {
        throw Errors.forbidden('Students may only access their own academic profile and records.');
      }
    } else if (
      [ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_04, ActorCode.ACT_12].includes(
        session.actorCode as ActorCode,
      )
    ) {
      const cleanId = requestedIdentifier?.trim();
      if (session.actorCode === ActorCode.ACT_12) {
        const links = await this.prisma.parentStudentLink.findMany({
          where: {
            verificationStatus: 'Verified',
            isActive: true,
            academicAccess: true,
            guardian: { person: { userAccount: { id: session.userId } } },
          },
          include: {
            student: {
              include: {
                person: { include: { userAccount: { select: { username: true, email: true } } } },
                enrollments: { orderBy: { enrolledAt: 'desc' } },
                academicRecords: { orderBy: [{ academicYear: 'desc' }, { semester: 'asc' }] },
              },
            },
          },
        });
        student = cleanId
          ? links.find((l) => l.student.id === cleanId || l.student.studentCode === cleanId)?.student ?? null
          : links[0]?.student ?? null;
      } else {
        student = await this.prisma.student.findFirst({
          where: cleanId ? { OR: [{ id: cleanId }, { studentCode: cleanId }] } : undefined,
          orderBy: { createdAt: 'desc' },
          include: {
            person: { include: { userAccount: { select: { username: true, email: true } } } },
            enrollments: { orderBy: { enrolledAt: 'desc' } },
            academicRecords: { orderBy: [{ academicYear: 'desc' }, { semester: 'asc' }] },
          },
        });
      }
    }

    if (!student) {
      throw Errors.notFound('No active student record is bound to this account.');
    }

    const enrollmentIds = student.enrollments.map((e: any) => e.id);
    const activeEnrollment = student.enrollments.find((e: any) => e.status === 'Active') || student.enrollments[0];
    const sectionIds = Array.from(
      new Set(student.enrollments.map((e: any) => e.sectionId).filter(Boolean)),
    ) as string[];

    let years: any[];
    let grades: any[];
    let sections: any[];
    let streams: any[];
    let allSubjects: any[];
    let allDepartments: any[];
    let publishedResults: any[];
    let attendanceRows: any[];
    let attendanceTotals: AttendanceTotals | null = null;
    let invoices: any[];
    let payments: any[];
    let courseRegistrations: any[];
    let idCards: any[];
    let announcements: any[];
    let guardianLinks: any[];
    let sectionTeacherAssignments: any[];
    let currentCurriculum: any[];
    let historyData: any;

    if (hasRaw) {
      const [bundleRows, resolvedHistory] = await Promise.all([
        this.prisma.$queryRaw<Array<Record<string, any>>>`
          SELECT
            COALESCE((SELECT json_agg(json_build_object('id', ay.id, 'code', ay.code, 'name', ay.name, 'status', ay.status)) FROM academic_year ay), '[]'::json) AS years,
            COALESCE((SELECT json_agg(json_build_object('id', g.id, 'gradeNumber', g.grade_number, 'name', g.name)) FROM grade g), '[]'::json) AS grades,
            COALESCE(
              ${sectionIds.length
            ? Prisma.sql`(SELECT json_agg(json_build_object('id', sec.id, 'name', sec.name, 'gradeId', sec.grade_id, 'academicYearId', sec.academic_year_id)) FROM section sec WHERE sec.id = ANY(${sectionIds}::uuid[]))`
            : Prisma.sql`'[]'::json`
          },
              '[]'::json
            ) AS sections,
            COALESCE((SELECT json_agg(json_build_object('id', st.id, 'code', st.code, 'name', st.name)) FROM stream st), '[]'::json) AS streams,
            COALESCE(
              ${enrollmentIds.length
            ? Prisma.sql`(
                      SELECT json_agg(json_build_object('id', sub.id, 'code', sub.code, 'name', sub.name, 'departmentId', sub.department_id, 'department', json_build_object('name', COALESCE(d.name, 'General'))))
                        FROM subject sub
                        LEFT JOIN department d ON d.id = sub.department_id
                       WHERE sub.id IN (
                         SELECT DISTINCT cr2.subject_id
                           FROM course_registration cr2
                          WHERE cr2.student_enrollment_id = ANY(${enrollmentIds}::uuid[])
                       )
                    )`
            : Prisma.sql`'[]'::json`
          },
              '[]'::json
            ) AS "allSubjects",
            COALESCE(
              ${enrollmentIds.length
            ? Prisma.sql`(
                      SELECT json_agg(
                        json_build_object(
                          'id', pr.id,
                          'studentEnrollmentId', pr.student_enrollment_id,
                          'subjectId', pr.subject_id,
                          'finalScore', pr.final_score::double precision,
                          'publishedAt', pr.published_at,
                          'resultPublication', json_build_object('versionNo', rp.version_no, 'examination', json_build_object('name', ex.name))
                        )
                        ORDER BY pr.published_at DESC
                      )
                      FROM published_result pr
                      LEFT JOIN result_publication rp ON rp.id = pr.result_publication_id
                      LEFT JOIN examination ex ON ex.id = rp.examination_id
                      WHERE pr.student_enrollment_id = ANY(${enrollmentIds}::uuid[])
                        AND rp.is_current = true
                    )`
            : Prisma.sql`'[]'::json`
          },
              '[]'::json
            ) AS "publishedResults",
            COALESCE(
              ${enrollmentIds.length
            ? Prisma.sql`(
                      SELECT json_agg(json_build_object(
                        'id', ar.id, 'attendanceDate', ar.attendance_date, 'status', ar.status, 'periodNo', ar.period_no,
                        'subjectId', ar.subject_id, 'subjectName', sj.name, 'subjectCode', sj.code,
                        'instructorName', ins.full_name, 'recordedByName', rb.full_name,
                        'explanation', (
                          SELECT json_build_object('id', ae.id, 'status', ae.status, 'explanationText', ae.explanation_text, 'submittedAt', ae.created_at)
                            FROM absence_explanation ae
                           WHERE ae.attendance_record_id = ar.id
                           ORDER BY ae.created_at DESC
                           LIMIT 1
                        )
                      ) ORDER BY ar.attendance_date DESC)
                      FROM (SELECT id, attendance_date, status, period_no, subject_id, section_id, student_enrollment_id, recorded_by_user_id
                              FROM attendance_record WHERE student_enrollment_id = ANY(${enrollmentIds}::uuid[]) ORDER BY attendance_date DESC LIMIT 60) ar
                      LEFT JOIN subject sj ON sj.id = ar.subject_id
                      ${ATTENDANCE_INSTRUCTOR_JOINS}
                    )`
            : Prisma.sql`'[]'::json`
          },
              '[]'::json
            ) AS "attendanceRows",
            (SELECT json_object_agg(t.status, t.n)
               FROM (SELECT status, COUNT(*)::int AS n FROM attendance_record
                      WHERE student_enrollment_id = ${activeEnrollment?.id ?? null}::uuid GROUP BY status) t) AS "attendanceTotals",
            COALESCE(
              ${enrollmentIds.length
            ? Prisma.sql`(
                      SELECT json_agg(json_build_object('id', inv.id, 'invoiceNumber', inv.invoice_number, 'totalAmountEtb', inv.total_amount_etb::double precision, 'status', inv.status, 'issuedAt', inv.issued_at, 'obligationCount', ob.n, 'amountPaidEtb', ob.paid, 'remainingEtb', ob.remaining) ORDER BY inv.issued_at DESC)
                      FROM (SELECT id, invoice_number, total_amount_etb, status, issued_at FROM invoice WHERE student_enrollment_id = ANY(${enrollmentIds}::uuid[]) AND status <> 'Cancelled' ORDER BY issued_at DESC LIMIT 25) inv
                      LEFT JOIN LATERAL (
                        SELECT count(*)::int AS n,
                               COALESCE(sum(mo.amount_allocated), 0)::double precision AS paid,
                               COALESCE(sum(GREATEST(0, mo.amount_due - mo.amount_allocated)) FILTER (WHERE mo.status <> 'Adjusted'), 0)::double precision AS remaining
                        FROM monthly_obligation mo WHERE mo.invoice_id = inv.id
                      ) ob ON true
                    )`
            : Prisma.sql`'[]'::json`
          },
              '[]'::json
            ) AS invoices,
            COALESCE(
              (
                SELECT json_agg(
                  json_build_object(
                    'id', py.id, 'provider', py.provider, 'providerReference', py.provider_reference,
                    'amount', py.amount::double precision, 'status', py.status, 'createdAt', py.created_at,
                    'receipt', CASE WHEN py.receipt_number IS NOT NULL THEN json_build_object('receiptNumber', py.receipt_number) ELSE NULL END
                  )
                  ORDER BY py.created_at DESC
                )
                FROM (
                  SELECT p.id, p.provider, p.provider_reference, p.amount, p.status, p.created_at, rc.receipt_number
                    FROM payment p
                    LEFT JOIN receipt rc ON rc.payment_id = p.id
                   WHERE p.student_id = ${student.id}::uuid
                   ORDER BY p.created_at DESC
                   LIMIT 25
                ) py
              ),
              '[]'::json
            ) AS payments,
            COALESCE(
              ${enrollmentIds.length
            ? Prisma.sql`(
                      SELECT json_agg(
                        json_build_object(
                          'id', cr.id, 'subjectId', cr.subject_id, 'semester', cr.semester,
                          'maxMarks', cr.max_marks::double precision, 'status', cr.status,
                          'studentEnrollmentId', cr.student_enrollment_id, 'academicYearId', cr.academic_year_id
                        )
                        ORDER BY cr.semester ASC
                      )
                      FROM course_registration cr
                      WHERE cr.student_enrollment_id = ANY(${enrollmentIds}::uuid[])
                        AND cr.status <> 'Dropped'
                    )`
            : Prisma.sql`'[]'::json`
          },
              '[]'::json
            ) AS "courseRegistrations",
            COALESCE(
              ${enrollmentIds.length
            ? Prisma.sql`(
                      SELECT json_agg(json_build_object('id', dc.id, 'cardSerial', dc.card_serial, 'qrTokenHash', dc.qr_token_hash, 'status', dc.status, 'issuedAt', dc.issued_at))
                      FROM (
                        SELECT id, card_serial, qr_token_hash, status, issued_at
                          FROM digital_id_card
                         WHERE student_enrollment_id = ANY(${enrollmentIds}::uuid[]) AND status = 'Active'
                         ORDER BY issued_at DESC
                         LIMIT 1
                      ) dc
                    )`
            : Prisma.sql`'[]'::json`
          },
              '[]'::json
            ) AS "idCards",
            COALESCE(
              (
                SELECT json_agg(
                  json_build_object(
                    'id', a.id, 'title', a.title, 'bodySanitized', a.body_sanitized,
                    'audienceScope', a.audience_scope, 'status', a.status,
                    'publishedAt', a.published_at, 'createdAt', a.created_at
                  )
                  ORDER BY a.published_at DESC
                )
                FROM (
                  SELECT id, title, body_sanitized, audience_scope, status, published_at, created_at
                    FROM announcement a
                   WHERE status = 'Published' AND ${readableBySql(student.personId, [ActorCode.ACT_11])}
                   ORDER BY published_at DESC
                   LIMIT 10
                ) a
              ),
              '[]'::json
            ) AS announcements,
            COALESCE(
              (
                SELECT json_agg(
                  json_build_object(
                    'id', psl.id, 'guardianId', psl.guardian_id, 'relationshipType', psl.relationship_type,
                    'isPrimary', psl.is_primary, 'verificationStatus', psl.verification_status,
                    'guardian', json_build_object(
                      'person', json_build_object(
                        'firstName', gp.first_name, 'middleName', gp.middle_name, 'lastName', gp.last_name,
                        'primaryEmail', gp.primary_email, 'primaryPhone', gp.primary_phone,
                        'userAccount', CASE WHEN gua.id IS NOT NULL THEN json_build_object('status', gua.status) ELSE NULL END
                      )
                    )
                  )
                  ORDER BY psl.is_primary DESC, psl.created_at ASC
                )
                FROM parent_student_link psl
                JOIN guardian g ON g.id = psl.guardian_id
                JOIN person gp ON gp.id = g.person_id
                LEFT JOIN user_account gua ON gua.person_id = gp.id
                WHERE psl.student_id = ${student.id}::uuid AND psl.is_active = TRUE
              ),
              '[]'::json
            ) AS "guardianLinks",
            COALESCE(
              ${activeEnrollment?.sectionId
            ? Prisma.sql`(
                      SELECT json_agg(
                        json_build_object(
                          'subjectId', ta.subject_id,
                          'assignmentRole', ta.assignment_role,
                          'employee', json_build_object('person', json_build_object('firstName', tp.first_name, 'middleName', tp.middle_name, 'lastName', tp.last_name))
                        )
                        ORDER BY ta.assignment_role DESC
                      )
                      FROM teacher_assignment ta
                      JOIN employee emp ON emp.id = ta.employee_id
                      JOIN person tp ON tp.id = emp.person_id
                      WHERE ta.academic_year_id = ${activeEnrollment.academicYearId}::uuid
                        AND ta.section_id = ${activeEnrollment.sectionId}::uuid
                        AND ta.is_active = TRUE
                    )`
            : Prisma.sql`'[]'::json`
          },
              '[]'::json
            ) AS "sectionTeacherAssignments",
            COALESCE(
              ${activeEnrollment
            ? Prisma.sql`(
                      SELECT json_agg(
                        json_build_object(
                          'id', c.id, 'subjectId', c.subject_id, 'weeklyPeriods', c.weekly_periods,
                          'maxMarks', c.max_marks::double precision, 'semester', c.semester, 'streamId', c.stream_id
                        )
                      )
                      FROM curriculum c
                      WHERE c.academic_year_id = ${activeEnrollment.academicYearId}::uuid
                        AND c.grade_id = ${activeEnrollment.gradeId}::uuid
                        AND (c.stream_id IS NULL OR c.stream_id = ${activeEnrollment.streamId ?? null}::uuid)
                        AND c.is_active
                    )`
            : Prisma.sql`'[]'::json`
          },
              '[]'::json
            ) AS "currentCurriculum"
        `,
        this.academicRecords
          ? (this.academicRecords as any).getStudentAcademicHistory(student.id, session, {
            student,
            rawRecords: student.academicRecords,
            years: [],
            grades: [],
            sections: [],
            streams: [],
            authorized: true,
          })
          : Promise.resolve({ groupedYears: [], records: [] }),
      ]);
      const b = bundleRows[0] || {};
      years = Array.isArray(b.years) ? b.years : [];
      grades = Array.isArray(b.grades) ? b.grades : [];
      sections = Array.isArray(b.sections) ? b.sections : [];
      streams = Array.isArray(b.streams) ? b.streams : [];
      allSubjects = Array.isArray(b.allSubjects) ? b.allSubjects : [];
      allDepartments = [];
      publishedResults = Array.isArray(b.publishedResults) ? b.publishedResults : [];
      attendanceRows = Array.isArray(b.attendanceRows) ? b.attendanceRows : [];
      attendanceTotals = b.attendanceTotals ?? {};
      invoices = Array.isArray(b.invoices) ? b.invoices : [];
      payments = Array.isArray(b.payments) ? b.payments : [];
      courseRegistrations = Array.isArray(b.courseRegistrations) ? b.courseRegistrations : [];
      idCards = Array.isArray(b.idCards) ? b.idCards : [];
      announcements = Array.isArray(b.announcements) ? b.announcements : [];
      guardianLinks = Array.isArray(b.guardianLinks) ? b.guardianLinks : [];
      sectionTeacherAssignments = Array.isArray(b.sectionTeacherAssignments) ? b.sectionTeacherAssignments : [];
      currentCurriculum = Array.isArray(b.currentCurriculum) ? b.currentCurriculum : [];
      historyData = resolvedHistory;
    } else {
      [
        years,
        grades,
        sections,
        streams,
        allSubjects,
        allDepartments,
        publishedResults,
        attendanceRows,
        invoices,
        payments,
        courseRegistrations,
        idCards,
        announcements,
        guardianLinks,
        sectionTeacherAssignments,
        currentCurriculum,
      ] = await runWithConcurrency([
        () => this.prisma.academicYear.findMany(),
        () => this.prisma.grade.findMany(),
        () =>
          sectionIds.length
            ? this.prisma.section.findMany({ where: { id: { in: sectionIds } } })
            : Promise.resolve([] as any[]),
        () => this.prisma.stream.findMany(),
        () => this.prisma.subject.findMany({ select: { id: true, code: true, name: true, departmentId: true } }),
        () =>
          typeof (this.prisma as any).department?.findMany === 'function'
            ? this.prisma.department.findMany({ select: { id: true, name: true } })
            : Promise.resolve([] as any[]),
        () =>
          enrollmentIds.length
            ? this.prisma.publishedResult.findMany({
              where: { studentEnrollmentId: { in: enrollmentIds }, resultPublication: { isCurrent: true } },
              include: { resultPublication: { include: { examination: true } } },
              orderBy: { publishedAt: 'desc' },
            })
            : Promise.resolve([]),
        (): Promise<any[]> =>
          enrollmentIds.length
            ? this.prisma.attendanceRecord
              .findMany({
                where: { studentEnrollmentId: { in: enrollmentIds } },
                orderBy: { attendanceDate: 'desc' },
                take: 60,
              })
              .then((rows) => this.withAttendanceCourse(rows))
            : Promise.resolve([]),
        () =>
          enrollmentIds.length
            ? this.prisma.invoice
              .findMany({
                where: { studentEnrollmentId: { in: enrollmentIds }, status: { not: 'Cancelled' } },
                include: { monthlyObligations: { select: { amountDue: true, amountAllocated: true, status: true } } },
                orderBy: { issuedAt: 'desc' },
                take: 25,
              })
              .then((rows) =>
                rows.map((inv) => ({
                  ...inv,
                  obligationCount: inv.monthlyObligations.length,
                  amountPaidEtb: inv.monthlyObligations.reduce((t, o) => t + Number(o.amountAllocated), 0),
                  remainingEtb: inv.monthlyObligations
                    .filter((o) => o.status !== 'Adjusted')
                    .reduce((t, o) => t + Math.max(0, Number(o.amountDue) - Number(o.amountAllocated)), 0),
                })),
              ) as Promise<any[]>
            : Promise.resolve([]),
        () =>
          this.prisma.payment.findMany({
            where: { studentId: student.id },
            include: { receipt: true },
            orderBy: { createdAt: 'desc' },
            take: 25,
          }),
        () =>
          enrollmentIds.length
            ? this.prisma.studentCourseRegistration.findMany({
              where: { studentEnrollmentId: { in: enrollmentIds }, status: { not: 'Dropped' } },
              orderBy: [{ semester: 'asc' }],
            })
            : Promise.resolve([]),
        () =>
          enrollmentIds.length
            ? this.prisma.digitalIdCard.findMany({
              where: { studentEnrollmentId: { in: enrollmentIds }, status: 'Active' },
              orderBy: { issuedAt: 'desc' },
              take: 1,
            })
            : Promise.resolve([]),
        () =>
          this.prisma.announcement.findMany({
            where: { status: 'Published', audienceScope: { in: ['Public', 'AllAuthenticated'] } },
            orderBy: { publishedAt: 'desc' },
            take: 10,
          }),
        () =>
          this.prisma.parentStudentLink.findMany({
            where: { studentId: student.id, isActive: true },
            orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
            include: {
              guardian: {
                include: {
                  person: {
                    include: { userAccount: { select: { status: true } } },
                  },
                },
              },
            },
          }),
        () =>
          activeEnrollment?.sectionId
            ? this.prisma.teacherAssignment.findMany({
              where: {
                academicYearId: activeEnrollment.academicYearId,
                sectionId: activeEnrollment.sectionId,
                isActive: true,
              },
              orderBy: { assignmentRole: 'desc' },
              select: {
                subjectId: true,
                assignmentRole: true,
                employee: {
                  select: { person: { select: { firstName: true, middleName: true, lastName: true } } },
                },
              },
            })
            : Promise.resolve([] as any[]),
        () =>
          activeEnrollment
            ? this.prisma.curriculum.findMany({
              where: {
                academicYearId: activeEnrollment.academicYearId,
                gradeId: activeEnrollment.gradeId,
                OR: [
                  { streamId: null },
                  ...(activeEnrollment.streamId ? [{ streamId: activeEnrollment.streamId }] : []),
                ],
                isActive: true,
              },
              select: { subjectId: true, weeklyPeriods: true },
            })
            : Promise.resolve([] as any[]),
      ], 8);

      historyData = this.academicRecords
        ? await (this.academicRecords as any).getStudentAcademicHistory(student.id, session, {
          student,
          years,
          grades,
          sections,
          streams,
          authorized: true,
        })
        : { groupedYears: [], records: [] };
    }

    const yearMap = new Map(years.map((y) => [y.id, y]));
    const gradeMap = new Map(grades.map((g) => [g.id, g]));
    const sectionMap = new Map(sections.map((s) => [s.id, s]));
    const streamMap = new Map(streams.map((st) => [st.id, st]));
    const deptNameById = new Map(allDepartments.map((d: any) => [d.id, d.name]));
    const subjectMap = new Map(
      allSubjects.map((s: any) => [
        s.id,
        {
          ...s,
          department:
            s.department ??
            (s.departmentId ? { name: deptNameById.get(s.departmentId) || 'General' } : undefined),
        },
      ]),
    );

    // ---- Current academic-year courses vs. historical course enrollments -------------------
    const currentRegistrations = activeEnrollment
      ? courseRegistrations.filter((cr: any) => cr.studentEnrollmentId === activeEnrollment.id)
      : [];
    const currentSubjectIds = Array.from(new Set(currentRegistrations.map((cr: any) => cr.subjectId))) as string[];

    const registeredSubjectIds = new Set(currentSubjectIds);
    const currentTeacherAssignments = (sectionTeacherAssignments as any[]).filter((ta) =>
      registeredSubjectIds.has(ta.subjectId),
    );

    const teacherBySubject = new Map<string, string>();
    for (const ta of currentTeacherAssignments as any[]) {
      if (!teacherBySubject.has(ta.subjectId)) {
        teacherBySubject.set(ta.subjectId, this.formatPersonName(ta.employee?.person));
      }
    }
    const periodsBySubject = new Map<string, number>();
    for (const c of currentCurriculum as any[]) {
      periodsBySubject.set(c.subjectId, Math.max(periodsBySubject.get(c.subjectId) || 0, c.weeklyPeriods || 0));
    }

    const groupCourses = (rows: any[]) => {
      const bySubject = new Map<string, any>();
      for (const cr of rows) {
        const existing = bySubject.get(cr.subjectId);
        if (existing) {
          if (!existing.semesters.includes(cr.semester)) existing.semesters.push(cr.semester);
          continue;
        }
        const subInfo = cr.subject ?? subjectMap.get(cr.subjectId);
        const subCode = subInfo?.code ?? '';
        const subName = subInfo?.name ?? 'Subject';
        const deptName = subInfo?.department?.name || 'General';
        bySubject.set(cr.subjectId, {
          id: cr.id,
          subjectId: cr.subjectId,
          code: subCode,
          subjectCode: subCode,
          name: subName,
          subjectName: subName,
          departmentName: deptName,
          semester: cr.semester,
          semesters: [cr.semester],
          maxMarks: Number(cr.maxMarks || 100),
          status: cr.status,
          studentEnrollmentId: cr.studentEnrollmentId,
          academicYearId: cr.academicYearId,
        });
      }
      return Array.from(bySubject.values()).sort((a, b) => a.name.localeCompare(b.name));
    };

    let enrolledSubjects: any[] = groupCourses(currentRegistrations).map((c) => ({
      ...c,
      category: 'CORE',
      periodsPerWeek: periodsBySubject.get(c.subjectId) || 0,
      instructorName: teacherBySubject.get(c.subjectId) || null,
    }));

    if (enrolledSubjects.length === 0 && activeEnrollment) {
      // Display-only fallback for legacy enrollments created before course registration existed.
      const curr = hasRaw
        ? currentCurriculum
          .filter((c: any) => (c.streamId || null) === (activeEnrollment.streamId || null))
          .map((c: any) => ({ ...c, subject: subjectMap.get(c.subjectId) }))
        : await this.prisma.curriculum.findMany({
          where: {
            academicYearId: activeEnrollment.academicYearId,
            gradeId: activeEnrollment.gradeId,
            streamId: activeEnrollment.streamId || null,
            isActive: true,
          },
          include: { subject: { include: { department: true } } },
        });
      enrolledSubjects = curr
        .filter((c: any) => c.subject)
        .map((c: any) => ({
          id: c.id,
          subjectId: c.subjectId,
          code: c.subject.code,
          subjectCode: c.subject.code,
          name: c.subject.name,
          subjectName: c.subject.name,
          departmentName: c.subject.department?.name || 'General',
          semester: c.semester,
          semesters: [c.semester],
          maxMarks: Number(c.maxMarks || 100),
          status: 'CurriculumMapped',
          category: 'CORE',
          periodsPerWeek: c.weeklyPeriods || 0,
          instructorName: null,
        }));
    }

    const enrollmentById = new Map<string, any>(student.enrollments.map((e: any) => [e.id, e]));
    const historicalCourses = student.enrollments
      .filter((e: any) => !activeEnrollment || e.id !== activeEnrollment.id)
      .map((e: any) => {
        const ay = yearMap.get(e.academicYearId);
        return {
          studentEnrollmentId: e.id,
          academicYearId: e.academicYearId,
          academicYear: ay?.code || '',
          academicYearName: ay?.name || ay?.code || '',
          gradeName: gradeMap.get(e.gradeId)?.name || '',
          sectionName: e.sectionId ? sectionMap.get(e.sectionId)?.name || null : null,
          status: e.status,
          courses: groupCourses(courseRegistrations.filter((cr: any) => cr.studentEnrollmentId === e.id)),
        };
      })
      .filter((h: any) => h.courses.length > 0);

    const addressStreet = (student.person.addressJson as Record<string, any> | null)?.street || '';
    const activeAy = activeEnrollment ? yearMap.get(activeEnrollment.academicYearId) : undefined;
    const activeGrade = activeEnrollment ? gradeMap.get(activeEnrollment.gradeId) : undefined;
    const activeSection = activeEnrollment?.sectionId ? sectionMap.get(activeEnrollment.sectionId) : undefined;
    const activeStream = activeEnrollment?.streamId ? streamMap.get(activeEnrollment.streamId) : undefined;

    const mappedGrade = activeGrade?.name || 'Registered Student';
    const mappedSection = activeSection?.name || 'Pending Placement';

    const guardiansList = (guardianLinks || []).map((gl: any) => ({
      linkId: gl.id,
      guardianId: gl.guardianId,
      fullName: this.formatPersonName(gl.guardian?.person),
      email: gl.guardian?.person?.primaryEmail || '',
      phone: gl.guardian?.person?.primaryPhone || '',
      relationshipType: gl.relationshipType,
      isPrimary: Boolean(gl.isPrimary),
      verificationStatus: gl.verificationStatus,
      accountStatus: gl.guardian?.person?.userAccount?.status || 'Unknown',
    }));

    const primaryGuardian =
      guardiansList.find((g: any) => g.isPrimary && g.verificationStatus === 'Verified') ||
      guardiansList.find((g: any) => g.verificationStatus === 'Verified') ||
      guardiansList[0] ||
      null;

    const activeCard = idCards[0] || null;

    const profile = {
      id: student.id,
      studentCode: student.studentCode,
      studentIdNumber: student.studentCode,
      cardSerial: activeCard?.cardSerial || '',
      qrTokenHash: activeCard?.qrTokenHash || '',
      cardVerifyUrl: activeCard?.qrTokenHash ? cardVerifyPath(activeCard) : '',
      fullName: this.formatPersonName(student.person),
      firstName: student.person.firstName,
      lastName: student.person.lastName,
      username: student.person.userAccount?.username || session.username || '',
      email: student.person.primaryEmail || student.person.userAccount?.email || session.email || '',
      phone: student.person.primaryPhone || '',
      gender: student.person.gender || '',
      academicYear: activeAy?.name || activeAy?.code || '',
      grade: mappedGrade,
      section: mappedSection,
      stream: activeStream?.name || 'General Curriculum',
      campus: 'MAFED Academy Main Campus',
      addressCity: 'Addis Ababa',
      addressSubcity: addressStreet,
      enrollmentStatus: student.currentLifecycleStatus,
      lifecycleStatus: student.currentLifecycleStatus,
      accountManagementMode: student.accountManagementMode || 'Guardian',
      mustChangePassword: Boolean(student.person.userAccount?.mustChangePassword),
      guardianName: primaryGuardian?.fullName || '',
      guardianPhone: primaryGuardian?.phone || '',
      guardianEmail: primaryGuardian?.email || '',
      guardianRelation: primaryGuardian?.relationshipType || '',
      withdrawalDate: student.withdrawalDate,
      withdrawalReason: student.withdrawalReason,
    };

    return {
      success: true,
      student: profile,
      data: {
        profile,
        guardians: guardiansList,
        enrollments: student.enrollments.map((e: any) => ({
          id: e.id,
          academicYearId: e.academicYearId,
          academicYear: yearMap.get(e.academicYearId)?.code || '',
          academicYearName: yearMap.get(e.academicYearId)?.name || '',
          gradeId: e.gradeId,
          gradeName: gradeMap.get(e.gradeId)?.name || '',
          sectionId: e.sectionId,
          sectionName: e.sectionId ? sectionMap.get(e.sectionId)?.name || null : null,
          streamName: e.streamId ? streamMap.get(e.streamId)?.name || null : null,
          pathway: e.pathway,
          status: e.status,
        })),
        enrolledSubjects,
        currentAcademicYear: activeEnrollment
          ? {
            studentEnrollmentId: activeEnrollment.id,
            academicYearId: activeEnrollment.academicYearId,
            academicYear: activeAy?.code || '',
            academicYearName: activeAy?.name || activeAy?.code || '',
            gradeName: activeGrade?.name || null,
            sectionName: activeSection?.name || null,
            status: activeEnrollment.status,
          }
          : null,
        historicalCourses,
        digitalIdCard: idCards[0] || null,
        results: publishedResults.map((r: any) => {
          const subj = subjectMap.get(r.subjectId);
          const resultEnrollment = enrollmentById.get(r.studentEnrollmentId);
          const resultYear = resultEnrollment ? yearMap.get(resultEnrollment.academicYearId) : undefined;
          return {
            id: r.id,
            studentEnrollmentId: r.studentEnrollmentId,
            academicYearId: resultEnrollment?.academicYearId || null,
            academicYear: resultYear?.code || '',
            isCurrentYear: Boolean(activeEnrollment && r.studentEnrollmentId === activeEnrollment.id),
            subjectId: r.subjectId,
            subjectCode: subj?.code || '',
            subjectName: subj?.name || 'Subject',
            examinationName: r.resultPublication?.examination?.name || 'Term Assessment',
            finalScore: Number(r.finalScore),
            maxMarks: 100,
            percentage: Number(r.finalScore),
            versionNo: r.resultPublication?.versionNo ?? 1,
            publishedAt: r.publishedAt,
          };
        }),
        academicHistory: historyData.groupedYears,
        academicRecords: historyData.records,
        // The whole year, while the list below holds the newest 60 sessions.
        attendanceSummary: summarizeAttendance(attendanceTotals ?? countByStatus(attendanceRows)),
        attendance: attendanceRows.map((a: any) => ({
          id: a.id,
          sessionDate: a.attendanceDate,
          status: a.status,
          periodNo: a.periodNo ?? null,
          subjectId: a.subjectId ?? null,
          subjectName: a.subjectName ?? null,
          subjectCode: a.subjectCode ?? null,
          // The teacher assigned to this course, section and year; null when no assignment exists.
          instructorName: a.instructorName ?? null,
          recordedByName: a.recordedByName ?? null,
          explanation: a.explanation ?? null,
        })),
        finance: {
          invoices: invoices.map((inv: any) => ({
            id: inv.id,
            invoiceNumber: inv.invoiceNumber,
            totalAmountEtb: Number(inv.totalAmountEtb),
            status: inv.status,
            issuedAt: inv.issuedAt,
            // Paid and outstanding from the invoice's period obligations (same figures as the fees page).
            ...(Number(inv.obligationCount) > 0
              ? {
                amountPaidEtb: Math.round(Number(inv.amountPaidEtb) * 100) / 100,
                remainingEtb: Math.round(Number(inv.remainingEtb) * 100) / 100,
              }
              : {}),
          })),
          payments: payments.map((p: any) => ({
            id: p.id,
            provider: p.provider,
            providerReference: p.providerReference,
            amount: Number(p.amount),
            status: p.status,
            receiptNumber: p.receipt?.receiptNumber ?? null,
            createdAt: p.createdAt,
          })),
        },
        announcements,
      },
    };
  }

  async listReturningCases(query?: { q?: string; status?: string }) {
    if (query?.q?.trim()) {
      const q = query.q.trim();
      const [students, years, grades] = await Promise.all([
        this.prisma.student.findMany({
          where: {
            OR: [
              { studentCode: { contains: q, mode: 'insensitive' } },
              { person: { firstName: { contains: q, mode: 'insensitive' } } },
              { person: { middleName: { contains: q, mode: 'insensitive' } } },
              { person: { lastName: { contains: q, mode: 'insensitive' } } },
            ],
          },
          take: 25,
          include: {
            person: true,
            enrollments: { orderBy: { enrolledAt: 'desc' }, take: 1 },
          },
        }),
        this.prisma.academicYear.findMany(),
        this.prisma.grade.findMany(),
      ]);
      const yearMap = new Map(years.map((y) => [y.id, y]));
      const gradeMap = new Map(grades.map((g) => [g.id, g]));

      return {
        success: true,
        type: 'SEARCH_RESULTS',
        data: students.map((s) => ({
          id: s.id,
          studentCode: s.studentCode,
          fullName: this.formatPersonName(s.person),
          lifecycleStatus: s.currentLifecycleStatus,
          lastGrade: s.enrollments[0] ? gradeMap.get(s.enrollments[0].gradeId)?.name || null : null,
          lastYear: s.enrollments[0] ? yearMap.get(s.enrollments[0].academicYearId)?.code || null : null,
        })),
      };
    }

    const cases = await this.prisma.returningCase.findMany({
      where: query?.status ? { status: query.status } : undefined,
      orderBy: { createdAt: 'desc' },
      include: { student: { include: { person: true } } },
      take: 100,
    });
    // Re-enrollment invoices and clearance (from the tariff and the ledger), one batch for the page.
    const caseInvoices = cases.length
      ? await this.prisma.invoice.findMany({
        where: { returningCaseId: { in: cases.map((c) => c.id) }, status: { not: 'Cancelled' } },
        select: {
          returningCaseId: true,
          invoiceNumber: true,
          status: true,
          totalAmountEtb: true,
          monthlyObligations: { select: { periodNo: true, amountDue: true, amountAllocated: true, status: true }, orderBy: { periodNo: 'asc' } },
        },
        take: cases.length * 2,
      })
      : [];
    const billingByCase = new Map(
      caseInvoices.map((inv) => {
        const first = inv.monthlyObligations[0];
        const firstLeft = first && first.status !== 'Adjusted' ? Math.max(0, Number(first.amountDue) - Number(first.amountAllocated)) : 0;
        const paid = inv.monthlyObligations.reduce((sum, o) => sum + Number(o.amountAllocated), 0);
        const outstanding = inv.monthlyObligations
          .filter((o) => o.status !== 'Adjusted')
          .reduce((sum, o) => sum + Math.max(0, Number(o.amountDue) - Number(o.amountAllocated)), 0);
        return [
          inv.returningCaseId!,
          {
            invoiceNumber: inv.invoiceNumber,
            invoiceStatus: inv.status,
            totalEtb: Math.round(Number(inv.totalAmountEtb) * 100) / 100,
            paidEtb: Math.round(paid * 100) / 100,
            outstandingEtb: Math.round(outstanding * 100) / 100,
            requiredNowEtb: Math.round(Math.min(firstLeft, outstanding) * 100) / 100,
          },
        ] as const;
      }),
    );

    return {
      success: true,
      type: 'RETURNING_CASES',
      data: cases.map((c) => ({
        id: c.id,
        caseCode: c.caseCode,
        studentId: c.studentId,
        studentCode: c.student.studentCode,
        studentName: this.formatPersonName(c.student.person),
        currentGrade: c.currentGrade,
        targetGrade: c.targetGrade,
        promotionStatus: c.promotionStatus,
        financeCleared: c.financeCleared,
        financeStatus: c.financeStatus,
        paymentReference: c.paymentReference,
        registrarStatus: c.registrarStatus,
        status: c.status,
        createdAt: c.createdAt,
        billing: billingByCase.get(c.id) ?? null,
      })),
    };
  }

  async initiateReturningCase(
    body: { studentId: string; currentGrade?: string; targetGrade: string; streamRequested?: string; promotionStatus?: string },
    caller: { userId: string; actorCode: string; ipAddress?: string },
  ) {
    const yearRead = this.started(this.resolveAcademicYear());
    const caseCountRead = this.started(this.prisma.returningCase.count());
    const student = await this.prisma.student.findUnique({
      where: { id: body.studentId },
      include: { person: true, enrollments: { orderBy: { enrolledAt: 'desc' }, take: 1 } },
    });
    if (!student) throw Errors.notFound('Student not found.');

    const year = await yearRead;
    const prevGrade = student.enrollments[0] && !body.currentGrade
      ? await this.prisma.grade.findUnique({ where: { id: student.enrollments[0].gradeId } })
      : null;

    // The promotion status comes from the annual decision, never from the request.
    const prior = await priorYearDecision(this.prisma, student.id, year.startDate);
    assertMayEnterGrade(prior, Number((String(body.targetGrade ?? '').match(/\d+/) ?? ['0'])[0]));

    const seq = (await caseCountRead) + 1;
    const caseCode = `RET-${new Date().getFullYear()}-${String(seq).padStart(4, '0')}`;

    const created = await this.prisma.returningCase.create({
      data: {
        caseCode,
        studentId: student.id,
        academicYearId: year.id,
        currentGrade: body.currentGrade || prevGrade?.name || 'Grade 9',
        targetGrade: body.targetGrade,
        promotionStatus: prior ? { Pass: 'Promoted', Fail: 'Retained', Pending: 'Pending' }[prior.outcome] : 'Not decided',
        streamRequested: body.streamRequested || null,
        financeStatus: 'Pending',
        registrarStatus: 'PendingFinance',
        status: 'Awaiting Payment',
      },
    });

    await this.audit.log({
      entityType: 'ReturningCase',
      entityId: created.id,
      action: 'RETURNING_CASE_CREATED',
      actorUserId: caller.userId,
      actorCode: caller.actorCode,
      ipAddress: caller.ipAddress,
      afterState: { caseCode, studentCode: student.studentCode, targetGrade: body.targetGrade },
    });

    let billing: { invoiceNumber: string | null; requiredNowEtb: number; note?: string } = { invoiceNumber: null, requiredNowEtb: 0 };
    try {
      const out = await this.returningCaseBilling(created.id);
      billing = { invoiceNumber: out.invoice?.invoiceNumber ?? null, requiredNowEtb: out.clearance.requiredNowEtb };
      if (!out.invoice) billing.note = 'No fees to invoice: the approved tariff has no fees for the target grade.';
    } catch (err: any) {
      billing.note = String(err?.message ?? err).slice(0, 200);
    }

    this.realtime?.publish({ domain: 'registrar', action: 'RETURNING_CASE_CREATED', targetStudentId: student.id });
    this.realtime?.publish({ domain: 'finance', action: 'RETURNING_CASE_AWAITING_PAYMENT', targetStudentId: student.id });
    return { success: true, data: created, billing };
  }

  /** The returning case's re-enrollment invoice (created from the approved tariff when missing) and its clearance. */
  async returningCaseBilling(caseIdOrCode: string) {
    const retCase = await this.findReturningCase(caseIdOrCode);
    const grade = await this.resolveGradeByLevel(retCase.targetGrade);
    const invoice = await this.prisma.$transaction((tx) =>
      ensureReturningInvoiceTx(tx, { returningCaseId: retCase.id, studentId: retCase.studentId, academicYearId: retCase.academicYearId, gradeId: grade.id }),
    );
    const clearance = await returningClearance(this.prisma, retCase.id);
    return { retCase, invoice, clearance };
  }

  private async findReturningCase(caseIdOrCode: string) {
    const retCase = await this.prisma.returningCase.findFirst({
      where: {
        OR: [
          { caseCode: { equals: caseIdOrCode, mode: 'insensitive' } },
          ...(caseIdOrCode.length === 36 ? [{ id: caseIdOrCode }] : []),
        ],
      },
      include: { student: { include: { person: true } } },
    });
    if (!retCase) throw Errors.notFound('Returning case not found.');
    return retCase;
  }

  /**
   * Finance records a verified bank or mobile-money payment for a returning student's re-enrollment invoice.
   * The amount defaults to what clearance needs now (Enrollment fee + first tuition period, from the tariff);
   * the case is cleared by the shared payment outcomes once that is settled. Chapa payments are made by the
   * student or guardian from their portal and verified with Chapa, never recorded here.
   */
  async payReturningCase(
    caseIdOrCode: string,
    body: {
      provider?: string;
      providerReference?: string;
      amountEtb?: number;
      paymentMethod?: string;
      paymentReference?: string;
      amountPaidEtb?: number;
      notes?: string;
    },
    caller: { userId: string; actorCode: string; ipAddress?: string },
  ) {
    const { retCase, invoice, clearance } = await this.returningCaseBilling(caseIdOrCode);
    if (!invoice) {
      throw Errors.illegalState(
        'There is nothing to invoice for this re-enrollment: the approved tariff for the academic year has no fees for the target grade.',
        'NO_APPLICABLE_FEES',
      );
    }
    if (retCase.financeCleared) throw Errors.conflict('This returning case is already finance-cleared.', 'ALREADY_CLEARED');
    const provider = String(body.provider ?? body.paymentMethod ?? '').trim().toLowerCase();
    const providerReference = String(body.providerReference ?? body.paymentReference ?? '').trim();
    const requested = Number(body.amountEtb ?? body.amountPaidEtb);
    const amountEtb = Number.isFinite(requested) && requested > 0 ? requested : clearance.requiredNowEtb;

    const result = await this.prisma.$transaction(
      (tx) =>
        recordManualInvoicePaymentTx(tx, this.audit, {
          invoiceId: invoice.id,
          provider,
          providerReference,
          amountEtb,
          notes: body.notes ?? `Returning case ${retCase.caseCode}`,
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          ipAddress: caller.ipAddress,
        }),
      { timeout: 20000 },
    );
    const [updated, after] = await Promise.all([
      this.prisma.returningCase.findUnique({ where: { id: retCase.id } }),
      returningClearance(this.prisma, retCase.id),
    ]);
    this.realtime?.publish({ domain: 'finance', action: 'RETURNING_CASE_PAID', targetStudentId: retCase.studentId });
    if (updated?.financeCleared) this.realtime?.publish({ domain: 'registrar', action: 'RETURNING_CASE_READY', targetStudentId: retCase.studentId });
    return { success: true, data: updated, payment: result, clearance: after };
  }

  async confirmReturningCase(
    caseIdOrCode: string,
    caller: { userId: string; actorCode: string; ipAddress?: string },
  ) {
    const retCase = await this.prisma.returningCase.findFirst({
      where: {
        OR: [
          { caseCode: { equals: caseIdOrCode, mode: 'insensitive' } },
          ...(caseIdOrCode.length === 36 ? [{ id: caseIdOrCode }] : []),
        ],
      },
    });
    if (!retCase) throw Errors.notFound('Returning case not found.');
    assertStudying((await this.prisma.student.findUnique({ where: { id: retCase.studentId }, select: { currentLifecycleStatus: true } }))?.currentLifecycleStatus, { returning: true });
    if (!retCase.financeCleared) {
      // An authorized waiver or discount may have cleared it without a payment.
      const re = await this.prisma.$transaction((tx) =>
        reevaluateReturningCaseTx(tx, this.audit, retCase.id, { actorUserId: caller.userId, actorCode: caller.actorCode, verifiedBy: 'Finance' }),
      );
      if (!re) throw Errors.illegalState('Finance tuition clearance is required before re-enrollment confirmation.', 'FINANCE_CLEARANCE_REQUIRED');
    }

    const streamRead = this.started(this.resolveStreamByName(retCase.streamRequested));
    const existingEnrollmentRead = this.started(
      this.prisma.studentEnrollment.findUnique({
        where: {
          ic_02_unique_student_year: {
            studentId: retCase.studentId,
            academicYearId: retCase.academicYearId,
          },
        },
      }),
    );
    const grade = await this.resolveGradeByLevel(retCase.targetGrade);
    const caseYear = await this.prisma.academicYear.findUnique({ where: { id: retCase.academicYearId }, select: { startDate: true, name: true } });
    assertMayEnterGrade(await priorYearDecision(this.prisma, retCase.studentId, caseYear?.startDate), grade.gradeNumber);
    const stream = await streamRead;
    const targetStreamId = grade.requiresStream ? stream?.id ?? null : null;

    // The new academic-year enrollment is a separate row (IC-02: one per student per year), so
    // previous years' enrollments, course registrations and results are never touched here.
    const existingYearEnrollment = await existingEnrollmentRead;
    if (existingYearEnrollment && existingYearEnrollment.gradeId !== grade.id) {
      throw Errors.conflict(
        'The student already has an enrollment in a different grade for this academic year; resolve it before confirming the returning case.',
        'STUDENT_ALREADY_ENROLLED_IN_YEAR',
      );
    }

    const plannedCourses = await planCurriculumCourses(this.prisma, {
      academicYearId: retCase.academicYearId,
      gradeId: grade.id,
      gradeName: grade.name,
      requiresStream: grade.requiresStream,
      streamId: targetStreamId,
      sectionId: existingYearEnrollment?.sectionId ?? null,
    });

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.student.update({
        where: { id: retCase.studentId },
        data: { currentLifecycleStatus: 'Active' },
      });

      const yearEnrollment = await tx.studentEnrollment.upsert({
        where: {
          ic_02_unique_student_year: {
            studentId: retCase.studentId,
            academicYearId: retCase.academicYearId,
          },
        },
        update: {
          streamId: targetStreamId,
          pathway: 'Returning',
          status: 'Active',
        },
        create: {
          studentId: retCase.studentId,
          academicYearId: retCase.academicYearId,
          gradeId: grade.id,
          streamId: targetStreamId,
          pathway: 'Returning',
          status: 'Active',
        },
      });

      await linkReturningInvoicesTx(tx, retCase.id, yearEnrollment.id);

      await registerEnrollmentCourses(tx, {
        studentId: retCase.studentId,
        studentEnrollmentId: yearEnrollment.id,
        academicYearId: retCase.academicYearId,
        gradeId: grade.id,
        sectionId: yearEnrollment.sectionId,
        registeredByUserId: caller.userId,
        courses: plannedCourses,
      });

      const savedCase = await tx.returningCase.update({
        where: { id: retCase.id },
        data: {
          registrarStatus: 'Confirmed',
          status: 'Enrolled',
        },
      });
      await this.audit.log(
        {
          entityType: 'ReturningCase',
          entityId: retCase.id,
          action: 'RETURNING_ENROLLMENT_CONFIRMED',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          afterState: { caseCode: retCase.caseCode, gradeLevel: retCase.targetGrade },
        },
        tx,
      );
      await emitStudentNewsTx(tx, [
        { news: 'Registered', studentEnrollmentId: yearEnrollment.id, gradeName: grade.name, yearName: caseYear?.name ?? 'the new academic year', smsOnly: true },
      ]);
      return savedCase;
    });

    this.realtime?.publish({ domain: 'registrar', action: 'RETURNING_ENROLLMENT_CONFIRMED', targetStudentId: retCase.studentId });
    this.realtime?.publish({ domain: 'students', action: 'RETURNING_ENROLLMENT_CONFIRMED', targetStudentId: retCase.studentId });

    // Best effort: a failure is only logged, so the reply does not wait for the mail server.
    void (async () => {
      const yearRead = this.started(this.prisma.academicYear.findUnique({ where: { id: retCase.academicYearId } }));
      const studentRec = await this.prisma.student.findUnique({
        where: { id: retCase.studentId },
        include: {
          person: { select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { email: true } } } },
          parentStudentLinks: {
            where: { verificationStatus: 'Verified', notificationAccess: true, isActive: true },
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
      });
      const ay = await yearRead;
      const sName = this.formatPersonName(studentRec?.person) || studentRec?.studentCode || 'Student';
      const recipients = new Map<string, { toEmail: string; recipientName: string }>();
      const sEmail = (studentRec?.person?.primaryEmail || studentRec?.person?.userAccount?.email || '').trim();
      if (sEmail) recipients.set(sEmail.toLowerCase(), { toEmail: sEmail, recipientName: sName });
      for (const l of studentRec?.parentStudentLinks || []) {
        const gPerson = l.guardian?.person;
        const gEmail = (gPerson?.primaryEmail || gPerson?.userAccount?.email || '').trim();
        if (!gEmail) continue;
        const gName = this.formatPersonName(gPerson) || 'Parent / Guardian';
        if (!recipients.has(gEmail.toLowerCase())) {
          recipients.set(gEmail.toLowerCase(), { toEmail: gEmail, recipientName: gName });
        }
      }
      await Promise.allSettled(
        Array.from(recipients.values()).map(({ toEmail, recipientName }) =>
          this.mailer.sendReturningStudentConfirmationEmail({
            toEmail,
            studentName: recipientName === sName ? sName : `${recipientName} (re: ${sName})`,
            studentCode: studentRec?.studentCode || retCase.studentId,
            academicYearName: ay?.name || ay?.code || 'Current Academic Year',
            gradeName: grade.name,
            caseCode: retCase.caseCode,
          }),
        ),
      );
    })().catch((err: any) => {
      this.logger.warn(`Non-blocking returning enrollment email failed: ${err?.message || err}`);
    });

    return { success: true, data: updated };
  }
}
