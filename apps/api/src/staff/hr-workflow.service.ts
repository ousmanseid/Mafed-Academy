import { Injectable, Logger, Optional } from '@nestjs/common';
import { LOOPBACK_LINK_WARNING, resolvePublicWebBaseUrl } from '../common/public-web-url.js';
import { createHash, randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { ActorCode, Errors, OutboxEventType } from '@mafed/shared';
import { normalizePhoneOnWrite } from '../common/phone-input.js';
import { PrismaService } from '../database/prisma.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { getSyncEpoch } from '../common/sync-epoch.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { FileValidationService } from '../storage/file-validation.service.js';
import { ClamavScannerService } from '../storage/clamav-scanner.service.js';
import { PrivateStorageAdapter } from '../storage/private-storage.adapter.js';
import { FileDownloadService } from '../storage/file-download.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { AccountService } from '../auth/account.service.js';
import { PasswordService } from '../auth/password.service.js';
import {
  buildEmailDeliverySummary,
  describeHiringStage,
  generateTemporaryPassword,
  getHrRecruitmentEmail,
  getMissingSmtpConfigKeys,
  getTemporaryPasswordTtlHours,
  fitColumnText,
  deriveJobTitleFromVacancy,
  EMPLOYEE_JOB_TITLE_MAX,
  CREDENTIAL_QUALIFICATION_MAX,
  firstFreeInSeries,
  nextApplicationCode,
  nextEmployeeCode,
  nextFreeUsername,
  normalizeStage,
  parseStringList,
  POST_APPROVAL_STAGES,
  readContractTerms,
  renderVacancyAnnouncementBody,
  type ContractTerms,
} from './recruitment-helpers.js';
import type { EmailDispatchResult } from '../iam/iam-mailer.service.js';
import { allowsNotification, filterRecipientsByPreference } from '../notification-preferences/notification-preference.policy.js';

@Injectable()
export class HrWorkflowService {
  private readonly logger = new Logger(HrWorkflowService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly outbox: OutboxService,
    private readonly fileValidation: FileValidationService,
    private readonly clamav: ClamavScannerService,
    private readonly storage: PrivateStorageAdapter,
    private readonly fileDownload: FileDownloadService,
    @Optional() private readonly mailer?: IamMailerService,
    @Optional() private readonly accountService?: AccountService,
    @Optional() private readonly passwordService?: PasswordService,
    @Optional() private readonly realtime?: RealtimeService,
  ) { }

  private catalogCache: {
    departments: Array<{ id: string; name: string; code: string }>;
    subjects: Array<{ id: string; code: string; name: string; departmentId: string }>;
    epoch: string;
    expiresAt: number;
  } | null = null;

  private async getCachedDepartmentsAndSubjects() {
    const canCache = typeof (this.prisma as any).$queryRaw === 'function';
    const epoch = getSyncEpoch('academics', 'registrar');
    if (canCache && this.catalogCache && this.catalogCache.epoch === epoch && Date.now() < this.catalogCache.expiresAt) {
      return this.catalogCache;
    }
    const [departments, subjects] = await Promise.all([
      this.prisma.department.findMany({ select: { id: true, name: true, code: true }, orderBy: { name: 'asc' } }),
      typeof (this.prisma as any).subject?.findMany === 'function'
        ? this.prisma.subject.findMany({
          where: { isActive: true },
          select: { id: true, code: true, name: true, departmentId: true },
          orderBy: { name: 'asc' },
        })
        : Promise.resolve([]),
    ]);
    const entry = { departments, subjects, epoch, expiresAt: Date.now() + 15_000 };
    if (canCache) {
      this.catalogCache = entry;
    }
    return entry;
  }

  private getWebBaseUrl(): string {
    return resolvePublicWebBaseUrl().url;
  }

  /** Non-null when emailed links would only open on the server machine (localhost base URL). */
  private getEmailLinkWarning(): string | null {
    const base = resolvePublicWebBaseUrl();
    if (!base.isLoopback) return null;
    this.logger.warn(`Emailed links use ${base.url} (${base.source}); recipients on other devices cannot open them.`);
    return LOOPBACK_LINK_WARNING;
  }

  private generateToken(validityHours = 72): { rawToken: string; tokenHash: string; expiresAt: Date } {
    if (this.accountService) {
      return this.accountService.generateSecureToken(validityHours);
    }
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + validityHours * 3600000);
    return { rawToken, tokenHash, expiresAt };
  }

  private hashToken(rawToken: string): string {
    if (this.accountService) {
      return this.accountService.hashToken(rawToken);
    }
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private async recordStatusTransition(
    tx: any,
    applicationId: string,
    fromStatus: string | null,
    toStatus: string,
    userId: string | null,
    actorCode: string,
    comment?: string | null,
  ) {
    if (typeof tx?.recruitmentStatusHistory?.create === 'function') {
      await tx.recruitmentStatusHistory.create({
        data: {
          recruitmentApplicationId: applicationId,
          fromStatus,
          toStatus,
          changedByUserId: userId,
          changedByActorCode: actorCode,
          comment: comment?.trim() || null,
        },
      });
    }
  }

  private async recordEmailLog(params: {
    recruitmentApplicationId: string;
    recipientEmail: string;
    recipientType?: 'Applicant' | 'HR';
    templateType: string;
    stageAtDispatch: string;
    fallbackSubject: string;
    result?: EmailDispatchResult | null;
    triggeredByUserId?: string;
  }) {
    const repo = (this.prisma as any).recruitmentEmailLog;
    if (!repo || typeof repo.create !== 'function') return;
    try {
      const hrEmail = this.mailer?.getHrRecruitmentEmail?.() || getHrRecruitmentEmail();
      await repo.create({
        data: {
          recruitmentApplicationId: params.recruitmentApplicationId,
          recipientEmail: params.recipientEmail,
          recipientType: params.recipientType || 'Applicant',
          senderEmail: params.result?.senderEmail || hrEmail,
          replyToEmail: params.result?.replyToEmail || hrEmail,
          subject: params.result?.subject || params.fallbackSubject,
          bodyPreview: params.result?.bodyPreview || null,
          templateType: params.templateType,
          stageAtDispatch: params.stageAtDispatch,
          deliveryStatus: params.result?.status || 'SMTP_NOT_CONFIGURED',
          providerMessageId: params.result?.messageId || null,
          errorMessage: params.result?.error || null,
          triggeredByUserId: params.triggeredByUserId || null,
        },
      });
    } catch (err: any) {
      this.logger.warn(`Failed to write recruitment_email_log row: ${err?.message || err}`);
    }
  }

  private buildContractUrl(rawToken: string): string {
    return `${this.getWebBaseUrl()}/vacancies/contract?token=${encodeURIComponent(rawToken)}`;
  }

  private buildHrHiringUrl(): string {
    return `${this.getWebBaseUrl()}/hr/hiring`;
  }

  private buildTrackerRefUrl(applicationCodeOrId: string): string {
    return `${this.getWebBaseUrl()}/vacancies/track?ref=${encodeURIComponent(applicationCodeOrId)}`;
  }

  private buildSignedAttachmentUrls(attachmentsJson: unknown, fallbackCvFileId?: string | null) {
    const items: Array<{
      documentFileId: string;
      label: string;
      originalFilename: string;
      mimeType: string;
      downloadUrl: string;
    }> = [];

    if (Array.isArray(attachmentsJson)) {
      for (const raw of attachmentsJson) {
        if (raw && typeof raw === 'object' && (raw as any).documentFileId) {
          const docId = String((raw as any).documentFileId);
          const signed = this.fileDownload.generateSignedToken(docId);
          items.push({
            documentFileId: docId,
            label: String((raw as any).label || (raw as any).originalFilename || 'Document'),
            originalFilename: String((raw as any).originalFilename || 'document'),
            mimeType: String((raw as any).mimeType || 'application/octet-stream'),
            downloadUrl: `/api/v1/files/${docId}/download?token=${signed.token}&expiresAt=${signed.expiresAt}`,
          });
        }
      }
    }

    if (fallbackCvFileId && !items.some((i) => i.documentFileId === fallbackCvFileId)) {
      const signed = this.fileDownload.generateSignedToken(fallbackCvFileId);
      items.push({
        documentFileId: fallbackCvFileId,
        label: 'Curriculum Vitae (CV)',
        originalFilename: 'cv-document',
        mimeType: 'application/pdf',
        downloadUrl: `/api/v1/files/${fallbackCvFileId}/download?token=${signed.token}&expiresAt=${signed.expiresAt}`,
      });
    }

    return items;
  }

  async getOverview() {
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const [row] = await this.prisma.$queryRaw<Array<Record<string, any>>>`
        SELECT
          (SELECT COUNT(*)::int FROM employee WHERE employment_status <> 'Exited') AS "activeEmployees",
          (SELECT COUNT(*)::int FROM employee WHERE employment_status = 'Exited') AS "exitedEmployees",
          (SELECT COUNT(*)::int FROM employee WHERE registration_source = 'ExistingTeacher' AND employment_status <> 'Exited') AS "existingTeachersCount",
          (SELECT COUNT(*)::int FROM employment_contract WHERE status = 'Active' AND contract_type = 'Permanent') AS "fullTimeCount",
          (SELECT COUNT(*)::int FROM employment_contract WHERE status = 'Active' AND contract_type <> 'Permanent') AS "contractCount",
          (SELECT COALESCE(SUM(salary_etb), 0)::double precision FROM employment_contract WHERE status = 'Active') AS "monthlyPayrollEtb",
          (SELECT COUNT(*)::int FROM vacancy WHERE status IN ('Published', 'Open', 'Reviewing')) AS "activeVacanciesCount",
          (SELECT COUNT(*)::int FROM vacancy WHERE status = 'Draft') AS "draftVacanciesCount",
          (SELECT COUNT(*)::int FROM vacancy WHERE status = 'Closed') AS "closedVacanciesCount",
          (SELECT COUNT(*)::int FROM leave_request WHERE status IN ('Submitted', 'Pending')) AS "pendingLeavesCount",
          (SELECT COUNT(*)::int FROM recruitment_application WHERE status IN ('SelectedForDirector', 'AwaitingDirectorApproval')) AS "pendingDirectorHiringCount",
          (SELECT COUNT(*)::int FROM interview WHERE status = 'Scheduled') AS "interviewsScheduledCount",
          COALESCE(
            (SELECT json_agg(json_build_object('status', ra.status, 'cnt', ra.cnt))
               FROM (SELECT status, COUNT(*)::int AS cnt FROM recruitment_application GROUP BY status) ra),
            '[]'::json
          ) AS "appGroups"
      `;

      const applicationsByStage: Record<string, number> = {};
      let totalApplicationsCount = 0;
      const appGroups = Array.isArray(row?.appGroups) ? row.appGroups : [];
      for (const g of appGroups) {
        const cnt = Number(g.cnt || 0);
        totalApplicationsCount += cnt;
        const normalized = normalizeStage(g.status);
        applicationsByStage[normalized] = (applicationsByStage[normalized] || 0) + cnt;
      }
      const activeEmployees = Number(row?.activeEmployees ?? 0);
      const exitedEmployees = Number(row?.exitedEmployees ?? 0);
      const totalEver = activeEmployees + exitedEmployees;
      const facultyRetentionPct =
        totalEver > 0 ? Math.round((activeEmployees / totalEver) * 1000) / 10 : 0;
      const activeVacanciesCount = Number(row?.activeVacanciesCount ?? 0);

      return {
        totalStaffCount: activeEmployees,
        fullTimeCount: Number(row?.fullTimeCount ?? 0),
        contractCount: Number(row?.contractCount ?? 0),
        activeVacanciesCount,
        openVacanciesCount: activeVacanciesCount,
        draftVacanciesCount: Number(row?.draftVacanciesCount ?? 0),
        closedVacanciesCount: Number(row?.closedVacanciesCount ?? 0),
        totalApplicationsCount,
        applicationsByStage,
        interviewsScheduledCount: Number(row?.interviewsScheduledCount ?? 0),
        pendingLeavesCount: Number(row?.pendingLeavesCount ?? 0),
        pendingDirectorHiringCount: Number(row?.pendingDirectorHiringCount ?? 0),
        hiredTeachersCount: applicationsByStage['Hired'] || 0,
        existingTeachersRegisteredCount: Number(row?.existingTeachersCount ?? 0),
        facultyRetentionPct,
        monthlyPayrollEtb: Number(row?.monthlyPayrollEtb ?? 0),
        smtpConfigured: this.mailer?.isConfigured() ?? false,
        missingSmtpConfig: getMissingSmtpConfigKeys(),
      };
    }

    const [
      activeEmployees,
      exitedEmployees,
      activeContracts,
      activeVacanciesCount,
      pendingLeavesCount,
      pendingDirectorHiringCount,
      extraVacancies,
      allApps,
      interviewsScheduledCount,
      existingTeacherRows,
    ] = await Promise.all([
      this.prisma.employee.count({ where: { employmentStatus: { not: 'Exited' } } }),
      this.prisma.employee.count({ where: { employmentStatus: 'Exited' } }),
      this.prisma.employmentContract.findMany({
        where: { status: 'Active' },
        select: { contractType: true, salaryEtb: true },
      }),
      this.prisma.vacancy.count({ where: { status: { in: ['Published', 'Open', 'Reviewing'] } } }),
      this.prisma.leaveRequest.count({ where: { status: { in: ['Submitted', 'Pending'] } } }),
      this.prisma.recruitmentApplication.count({
        where: { status: { in: ['SelectedForDirector', 'AwaitingDirectorApproval'] } },
      }),
      typeof this.prisma.vacancy?.findMany === 'function'
        ? this.prisma.vacancy.findMany({ select: { status: true } })
        : Promise.resolve([]),
      typeof this.prisma.recruitmentApplication?.findMany === 'function'
        ? this.prisma.recruitmentApplication.findMany({ select: { status: true } })
        : Promise.resolve([]),
      typeof (this.prisma as any).interview?.count === 'function'
        ? (this.prisma as any).interview.count({ where: { status: 'Scheduled' } })
        : Promise.resolve(0),
      typeof this.prisma.employee?.findMany === 'function'
        ? this.prisma.employee.findMany({
          where: { registrationSource: 'ExistingTeacher', employmentStatus: { not: 'Exited' } },
          select: { id: true },
        })
        : Promise.resolve([]),
    ]);

    const applicationsByStage: Record<string, number> = {};
    for (const app of allApps ?? []) {
      const normalized = normalizeStage(app.status);
      applicationsByStage[normalized] = (applicationsByStage[normalized] || 0) + 1;
    }

    const fullTimeCount = activeContracts.filter((c) => c.contractType === 'Permanent').length;
    const contractCount = activeContracts.filter((c) => c.contractType !== 'Permanent').length;
    const monthlyPayrollEtb = activeContracts.reduce((sum, c) => sum + Number(c.salaryEtb), 0);
    const totalEver = activeEmployees + exitedEmployees;
    const facultyRetentionPct =
      totalEver > 0 ? Math.round((activeEmployees / totalEver) * 1000) / 10 : 0;

    return {
      totalStaffCount: activeEmployees,
      fullTimeCount,
      contractCount,
      activeVacanciesCount,
      openVacanciesCount: activeVacanciesCount,
      draftVacanciesCount: (extraVacancies ?? []).filter((v) => v.status === 'Draft').length,
      closedVacanciesCount: (extraVacancies ?? []).filter((v) => v.status === 'Closed').length,
      totalApplicationsCount: (allApps ?? []).length,
      applicationsByStage,
      interviewsScheduledCount: interviewsScheduledCount ?? 0,
      pendingLeavesCount,
      pendingDirectorHiringCount,
      hiredTeachersCount: applicationsByStage['Hired'] || 0,
      existingTeachersRegisteredCount: (existingTeacherRows ?? []).length,
      facultyRetentionPct,
      monthlyPayrollEtb,
      smtpConfigured: this.mailer?.isConfigured() ?? false,
      missingSmtpConfig: getMissingSmtpConfigKeys(),
    };
  }

  async listSubjects() {
    const { subjects, departments } = await this.getCachedDepartmentsAndSubjects();
    const deptMap = new Map(departments.map((d) => [d.id, d]));
    return subjects.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      departmentId: s.departmentId,
      departmentName: deptMap.get(s.departmentId)?.name || 'Academic Department',
    }));
  }

  async uploadHrDocument(
    dto: { originalFilename: string; mimeType: string; contentBase64: string },
    userId: string,
    actorCode: string,
  ) {
    if (!dto?.contentBase64 || !dto?.originalFilename || !dto?.mimeType) {
      throw Errors.validation('Document file name, MIME type, and file content are required.');
    }

    const base64Clean = dto.contentBase64.includes(',')
      ? dto.contentBase64.split(',').pop() || ''
      : dto.contentBase64;
    const buffer = Buffer.from(base64Clean, 'base64');

    const validated = this.fileValidation.validate(buffer, dto.mimeType, dto.originalFilename);
    await this.clamav.scan(validated.buffer);
    const stored = await this.storage.save(validated.buffer, validated.originalName);

    const doc = await this.prisma.documentFile.create({
      data: {
        storageKey: stored.storageKey,
        originalFilename: validated.originalName,
        mimeType: validated.mimeType,
        byteSize: BigInt(stored.sizeBytes),
        sha256Hex: stored.sha256Checksum,
        scanStatus: 'Clean',
        uploadedByUserId: userId,
      },
    });

    await this.audit.log({
      entityType: 'DocumentFile',
      entityId: doc.id,
      eventCategory: 'HR',
      action: 'HR_DOCUMENT_UPLOADED',
      actorUserId: userId,
      actorCode,
      afterState: { originalFilename: doc.originalFilename, mimeType: doc.mimeType },
    });

    const signed = this.fileDownload.generateSignedToken(doc.id);
    return {
      documentFileId: doc.id,
      originalFilename: doc.originalFilename,
      mimeType: doc.mimeType,
      sizeBytes: stored.sizeBytes,
      downloadUrl: `/api/v1/files/${doc.id}/download?token=${signed.token}&expiresAt=${signed.expiresAt}`,
    };
  }

  async listVacancies() {
    const [vacancies, { departments, subjects }] = await Promise.all([
      this.prisma.vacancy.findMany({
        orderBy: { createdAt: 'desc' },
        take: 500,
        include: {
          _count: { select: { recruitmentApplications: true } },
        },
      }),
      this.getCachedDepartmentsAndSubjects(),
    ]);

    const deptMap = new Map(departments.map((d) => [d.id, d.name]));
    const subjectMap = new Map(subjects.map((s) => [s.id, s]));

    return vacancies.map((v) => {
      const subject = v.subjectId ? subjectMap.get(v.subjectId) : null;
      return {
        id: v.id,
        vacancyCode: v.vacancyCode || `VAC-${v.id.slice(0, 8).toUpperCase()}`,
        title: v.title,
        departmentId: v.departmentId,
        department: deptMap.get(v.departmentId) || 'Academic Department',
        subjectId: v.subjectId,
        subjectName: subject?.name || null,
        subjectCode: subject?.code || null,
        requiredMajor: v.requiredMajor || subject?.name || null,
        openPositions: v.openingsCount,
        qualificationRequired: v.qualificationRequired || 'B.Ed / B.Sc + PGDT or Equivalent',
        experienceRequired: v.experienceRequired || null,
        requiredDocuments: parseStringList(v.requiredDocumentsJson),
        eligibilityRequirements: v.eligibilityRequirements || null,
        openDate: (v.opensAt || v.createdAt).toISOString().split('T')[0],
        opensAt: v.opensAt || v.createdAt,
        deadlineDate: v.closesAt.toISOString().split('T')[0],
        closesAt: v.closesAt,
        status: v.status,
        publishedAnnouncementId: v.publishedAnnouncementId,
        publishedAt: v.publishedAt ? v.publishedAt.toISOString() : null,
        applicantsCount: v._count.recruitmentApplications,
        postedDate: v.createdAt.toISOString().split('T')[0],
      };
    });
  }

  async createVacancy(
    dto: {
      title: string;
      departmentId?: string;
      subjectId?: string;
      requiredMajor?: string;
      openPositions?: number;
      qualificationRequired?: string;
      experienceRequired?: string;
      requiredDocuments?: string[] | string;
      eligibilityRequirements?: string;
      openDate?: string;
      deadlineDate?: string;
      status?: 'Draft' | 'Published';
      publishNow?: boolean;
    },
    userId: string,
    actorCode: string,
  ) {
    const title = dto.title?.trim();
    if (!title || title.length < 3) {
      throw Errors.validation('Vacancy title must be at least 3 characters.');
    }

    let departmentId = dto.departmentId?.trim() || '';
    if (!departmentId) {
      const firstDept = await this.prisma.department.findFirst({ orderBy: { name: 'asc' } });
      if (!firstDept) {
        throw Errors.validation('No institutional departments exist to associate with the vacancy.');
      }
      departmentId = firstDept.id;
    }

    const opensAt = dto.openDate ? new Date(dto.openDate) : new Date();
    const closesAt = dto.deadlineDate
      ? new Date(dto.deadlineDate)
      : new Date(Date.now() + 30 * 86400000);
    if (isNaN(opensAt.getTime()) || isNaN(closesAt.getTime())) {
      throw Errors.validation('Valid opening and closing dates are required.');
    }
    if (closesAt < opensAt) {
      throw Errors.validation('Closing deadline must be on or after the opening date.');
    }

    const requiredDocs = parseStringList(dto.requiredDocuments);
    const effectiveDocs =
      requiredDocs.length > 0 ? requiredDocs : ['CV / Resume', 'Academic Degree Certificate'];
    const shouldPublish = dto.publishNow === true || dto.status === 'Published';
    const year = new Date().getFullYear();
    const [vacancyCode, dept, subject] = await Promise.all([
      this.prisma.vacancy.count().then((count) =>
        firstFreeInSeries(
          count + 1,
          (n) => `VAC-${year}-${String(n).padStart(3, '0')}`,
          async (codes) =>
            (
              await this.prisma.vacancy.findMany({
                where: { vacancyCode: { in: codes } },
                select: { vacancyCode: true },
              })
            ).map((v) => v.vacancyCode ?? ''),
        ),
      ),
      this.prisma.department.findUnique({ where: { id: departmentId }, select: { name: true } }),
      dto.subjectId
        ? this.prisma.subject.findUnique({ where: { id: dto.subjectId }, select: { id: true, name: true } })
        : Promise.resolve(null),
    ]);

    const vacancy = await this.prisma.$transaction(async (tx) => {
      const created = await tx.vacancy.create({
        data: {
          vacancyCode,
          departmentId,
          subjectId: subject?.id || null,
          title,
          requiredMajor: dto.requiredMajor?.trim() || subject?.name || null,
          qualificationRequired: dto.qualificationRequired?.trim() || null,
          experienceRequired: dto.experienceRequired?.trim() || null,
          requiredDocumentsJson: effectiveDocs,
          eligibilityRequirements: dto.eligibilityRequirements?.trim() || null,
          openingsCount: Math.max(1, Number(dto.openPositions || 1)),
          status: shouldPublish ? 'Published' : 'Draft',
          opensAt,
          closesAt,
          publishedAt: shouldPublish ? new Date() : null,
        },
      });

      if (shouldPublish) {
        const body = renderVacancyAnnouncementBody({
          vacancyCode,
          title,
          departmentName: dept?.name || 'Academic Department',
          subjectName: subject?.name,
          requiredMajor: created.requiredMajor,
          qualificationRequired: created.qualificationRequired,
          experienceRequired: created.experienceRequired,
          requiredDocuments: effectiveDocs,
          eligibilityRequirements: created.eligibilityRequirements,
          openingsCount: created.openingsCount,
          opensAt,
          closesAt,
        });

        const announcement = await tx.announcement.create({
          data: {
            title: `Teaching Vacancy: ${title}`,
            bodySanitized: body,
            audienceScope: 'Public',
            audienceFilterJson: {
              category: 'Vacancy',
              targetAudience: 'PUBLIC',
              vacancyId: created.id,
              applyPath: `/vacancies/${created.id}`,
              deadlineDate: closesAt.toISOString().split('T')[0],
              pinned: true,
            },
            status: 'Published',
            publishedAt: new Date(),
          },
        });

        const withAnnouncement = await tx.vacancy.update({
          where: { id: created.id },
          data: { publishedAnnouncementId: announcement.id },
        });

        await this.outbox.emit(
          OutboxEventType.EV_11_ANNOUNCEMENT_OR_ALERT_PUBLISHED,
          {
            aggregateType: 'Vacancy',
            aggregateId: created.id,
            announcementId: announcement.id,
            status: 'Published',
          },
          tx,
        );

        await this.audit.log(
          {
            entityType: 'Vacancy',
            entityId: created.id,
            eventCategory: 'HR',
            action: 'HR_VACANCY_CREATED_AND_PUBLISHED',
            actorUserId: userId,
            actorCode,
            afterState: {
              vacancyCode,
              title,
              departmentId,
              announcementId: announcement.id,
            },
          },
          tx,
        );

        return withAnnouncement;
      }

      await this.audit.log(
        {
          entityType: 'Vacancy',
          entityId: created.id,
          eventCategory: 'HR',
          action: 'HR_VACANCY_DRAFT_CREATED',
          actorUserId: userId,
          actorCode,
          afterState: { vacancyCode, title, departmentId, status: 'Draft' },
        },
        tx,
      );

      return created;
    });

    return vacancy;
  }

  async updateVacancy(
    vacancyId: string,
    dto: {
      title?: string;
      departmentId?: string;
      subjectId?: string | null;
      requiredMajor?: string | null;
      openPositions?: number;
      qualificationRequired?: string | null;
      experienceRequired?: string | null;
      requiredDocuments?: string[] | string;
      eligibilityRequirements?: string | null;
      openDate?: string;
      deadlineDate?: string;
    },
    userId: string,
    actorCode: string,
  ) {
    const existing = await this.prisma.vacancy.findUnique({ where: { id: vacancyId } });
    if (!existing) throw Errors.notFound(`Vacancy ${vacancyId} not found.`);
    if (existing.status === 'Closed') {
      throw Errors.conflict('Closed vacancies cannot be modified.');
    }

    const opensAt = dto.openDate ? new Date(dto.openDate) : existing.opensAt || existing.createdAt;
    const closesAt = dto.deadlineDate ? new Date(dto.deadlineDate) : existing.closesAt;
    if (isNaN(opensAt.getTime()) || isNaN(closesAt.getTime()) || closesAt < opensAt) {
      throw Errors.validation('Opening date and closing deadline must form a valid date range.');
    }

    const nextDepartmentId = dto.departmentId?.trim() || existing.departmentId;
    const nextSubjectId = dto.subjectId !== undefined ? dto.subjectId || null : existing.subjectId;
    const nextRequiredDocs =
      dto.requiredDocuments !== undefined
        ? parseStringList(dto.requiredDocuments)
        : parseStringList(existing.requiredDocumentsJson);

    const [dept, subject] = await Promise.all([
      this.prisma.department.findUnique({ where: { id: nextDepartmentId }, select: { name: true } }),
      nextSubjectId
        ? this.prisma.subject.findUnique({ where: { id: nextSubjectId }, select: { name: true } })
        : Promise.resolve(null),
    ]);

    return await this.prisma.$transaction(async (tx) => {
      const updated = await tx.vacancy.update({
        where: { id: vacancyId },
        data: {
          title: dto.title?.trim() || existing.title,
          departmentId: nextDepartmentId,
          subjectId: nextSubjectId,
          requiredMajor:
            dto.requiredMajor !== undefined
              ? dto.requiredMajor?.trim() || null
              : existing.requiredMajor,
          openingsCount:
            dto.openPositions !== undefined
              ? Math.max(1, Number(dto.openPositions))
              : existing.openingsCount,
          qualificationRequired:
            dto.qualificationRequired !== undefined
              ? dto.qualificationRequired?.trim() || null
              : existing.qualificationRequired,
          experienceRequired:
            dto.experienceRequired !== undefined
              ? dto.experienceRequired?.trim() || null
              : existing.experienceRequired,
          requiredDocumentsJson: nextRequiredDocs,
          eligibilityRequirements:
            dto.eligibilityRequirements !== undefined
              ? dto.eligibilityRequirements?.trim() || null
              : existing.eligibilityRequirements,
          opensAt,
          closesAt,
        },
      });

      if (
        ['Published', 'Open'].includes(updated.status) &&
        updated.publishedAnnouncementId
      ) {
        const body = renderVacancyAnnouncementBody({
          vacancyCode: updated.vacancyCode || `VAC-${updated.id.slice(0, 8).toUpperCase()}`,
          title: updated.title,
          departmentName: dept?.name || 'Academic Department',
          subjectName: subject?.name,
          requiredMajor: updated.requiredMajor,
          qualificationRequired: updated.qualificationRequired,
          experienceRequired: updated.experienceRequired,
          requiredDocuments: nextRequiredDocs,
          eligibilityRequirements: updated.eligibilityRequirements,
          openingsCount: updated.openingsCount,
          opensAt,
          closesAt,
        });

        await tx.announcement.update({
          where: { id: updated.publishedAnnouncementId },
          data: {
            title: `Teaching Vacancy: ${updated.title}`,
            bodySanitized: body,
            audienceFilterJson: {
              category: 'Vacancy',
              targetAudience: 'PUBLIC',
              vacancyId: updated.id,
              applyPath: `/vacancies/${updated.id}`,
              deadlineDate: closesAt.toISOString().split('T')[0],
              pinned: true,
            },
          },
        });
      }

      await this.audit.log(
        {
          entityType: 'Vacancy',
          entityId: vacancyId,
          eventCategory: 'HR',
          action: 'HR_VACANCY_UPDATED',
          actorUserId: userId,
          actorCode,
          beforeState: { title: existing.title, status: existing.status },
          afterState: { title: updated.title, status: updated.status },
        },
        tx,
      );

      return updated;
    });
  }

  async publishVacancy(vacancyId: string, userId: string, actorCode: string) {
    const existing = await this.prisma.vacancy.findUnique({ where: { id: vacancyId } });
    if (!existing) throw Errors.notFound(`Vacancy ${vacancyId} not found.`);
    if (existing.status === 'Closed') {
      throw Errors.conflict('Closed vacancies cannot be published. Create a new vacancy instead.');
    }

    const [dept, subject] = await Promise.all([
      this.prisma.department.findUnique({ where: { id: existing.departmentId }, select: { name: true } }),
      existing.subjectId
        ? this.prisma.subject.findUnique({ where: { id: existing.subjectId }, select: { name: true } })
        : Promise.resolve(null),
    ]);

    const docs = parseStringList(existing.requiredDocumentsJson);
    const body = renderVacancyAnnouncementBody({
      vacancyCode: existing.vacancyCode || `VAC-${existing.id.slice(0, 8).toUpperCase()}`,
      title: existing.title,
      departmentName: dept?.name || 'Academic Department',
      subjectName: subject?.name,
      requiredMajor: existing.requiredMajor,
      qualificationRequired: existing.qualificationRequired,
      experienceRequired: existing.experienceRequired,
      requiredDocuments: docs,
      eligibilityRequirements: existing.eligibilityRequirements,
      openingsCount: existing.openingsCount,
      opensAt: existing.opensAt || existing.createdAt,
      closesAt: existing.closesAt,
    });

    return await this.prisma.$transaction(async (tx) => {
      let announcementId = existing.publishedAnnouncementId;
      const announcementData = {
        title: `Teaching Vacancy: ${existing.title}`,
        bodySanitized: body,
        audienceScope: 'Public',
        audienceFilterJson: {
          category: 'Vacancy',
          targetAudience: 'PUBLIC',
          vacancyId: existing.id,
          applyPath: `/vacancies/${existing.id}`,
          deadlineDate: existing.closesAt.toISOString().split('T')[0],
          pinned: true,
        },
        status: 'Published',
        publishedAt: new Date(),
      };

      if (announcementId) {
        await tx.announcement.update({
          where: { id: announcementId },
          data: announcementData,
        });
      } else {
        const ann = await tx.announcement.create({ data: announcementData });
        announcementId = ann.id;
      }

      const updated = await tx.vacancy.update({
        where: { id: vacancyId },
        data: {
          status: 'Published',
          publishedAnnouncementId: announcementId,
          publishedAt: existing.publishedAt || new Date(),
        },
      });

      await this.outbox.emit(
        OutboxEventType.EV_11_ANNOUNCEMENT_OR_ALERT_PUBLISHED,
        {
          aggregateType: 'Vacancy',
          aggregateId: vacancyId,
          announcementId,
          status: 'Published',
        },
        tx,
      );

      await this.audit.log(
        {
          entityType: 'Vacancy',
          entityId: vacancyId,
          eventCategory: 'HR',
          action: 'HR_VACANCY_PUBLISHED',
          actorUserId: userId,
          actorCode,
          beforeState: { status: existing.status },
          afterState: { status: 'Published', announcementId },
        },
        tx,
      );

      return { vacancy: updated, announcementId };
    });
  }

  async closeVacancy(vacancyId: string, userId: string, actorCode: string) {
    const existing = await this.prisma.vacancy.findUnique({ where: { id: vacancyId } });
    if (!existing) {
      throw Errors.notFound(`Vacancy ${vacancyId} not found.`);
    }
    if (existing.status === 'Closed') {
      throw Errors.conflict('Vacancy is already closed.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const closed = await tx.vacancy.update({
        where: { id: vacancyId },
        data: { status: 'Closed' },
      });

      if (existing.publishedAnnouncementId && typeof tx?.announcement?.update === 'function') {
        await tx.announcement.update({
          where: { id: existing.publishedAnnouncementId },
          data: { status: 'Withdrawn' },
        });
      }

      await this.audit.log(
        {
          entityType: 'Vacancy',
          entityId: vacancyId,
          eventCategory: 'HR',
          action: 'HR_VACANCY_CLOSED',
          actorUserId: userId,
          actorCode,
          beforeState: { status: existing.status },
          afterState: { status: 'Closed' },
        },
        tx,
      );

      return closed;
    });

    return updated;
  }

  async getVacancyApplicants(vacancyId: string) {
    const vacancy = await this.prisma.vacancy.findUnique({ where: { id: vacancyId } });
    if (!vacancy) throw Errors.notFound(`Vacancy ${vacancyId} not found.`);
    const applications = await this.listApplications({ vacancyId });
    return { vacancy, applications };
  }

  async listApplications(filter?: {
    applicationId?: string;
    vacancyId?: string;
    status?: string;
    search?: string;
    submittedFrom?: string;
    submittedTo?: string;
    statusIn?: string[];
    limit?: number;
  }) {
    const normalizedFilterStatus = filter?.status?.trim();
    const search = filter?.search?.trim().toLowerCase();
    const submittedFromDate = filter?.submittedFrom?.trim()
      ? new Date(`${filter.submittedFrom.trim()}T00:00:00.000Z`)
      : null;
    const submittedToDate = filter?.submittedTo?.trim()
      ? new Date(`${filter.submittedTo.trim()}T23:59:59.999Z`)
      : null;

    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const hrContactEmail = this.mailer?.getHrRecruitmentEmail?.() || getHrRecruitmentEmail();
      const hasApplicationId = Boolean(filter?.applicationId);
      const hasVacancyFilter = Boolean(filter?.vacancyId && filter.vacancyId !== 'ALL');
      const hasStatusIn = Boolean(filter?.statusIn && filter.statusIn.length > 0);
      const hasSearch = Boolean(search);
      const searchPattern = search ? `%${search}%` : '';
      const hasFrom = Boolean(submittedFromDate && !isNaN(submittedFromDate.getTime()));
      const hasTo = Boolean(submittedToDate && !isNaN(submittedToDate.getTime()));
      const limitVal = Math.min(Math.max(Number(filter?.limit || 250), 1), 500);
      const rawApps = await this.prisma.$queryRaw<Array<Record<string, any>>>`
        SELECT
          ra.id,
          ra.application_code AS "applicationCode",
          ra.candidate_id AS "candidateId",
          ra.vacancy_id AS "vacancyId",
          ra.status,
          ra.experience_years AS "experienceYears",
          ra.teaching_major AS "teachingMajor",
          ra.personal_summary AS "personalSummary",
          ra.attachments_json AS "attachmentsJson",
          ra.qualifications_verified AS "qualificationsVerified",
          ra.internal_notes AS "internalNotes",
          ra.rejection_reason AS "rejectionReason",
          ra.offer_salary_etb::double precision AS "offerSalaryEtb",
          ra.offer_contract_type AS "offerContractType",
          ra.offer_start_date AS "offerStartDate",
          ra.offer_issued_at AS "offerIssuedAt",
          ra.offer_expires_at AS "offerExpiresAt",
          ra.offer_responded_at AS "offerRespondedAt",
          ra.offer_response_note AS "offerResponseNote",
          ra.offer_version AS "offerVersion",
          ra.offer_terms_json AS "offerTermsJson",
          ra.offer_accepted_version AS "offerAcceptedVersion",
          ra.hired_employee_id AS "hiredEmployeeId",
          he.employee_code AS "hiredEmployeeCode",
          (SELECT ua.status FROM user_account ua WHERE ua.person_id = he.person_id LIMIT 1) AS "hiredAccountStatus",
          (SELECT COALESCE(ua.must_change_password, false) FROM user_account ua WHERE ua.person_id = he.person_id LIMIT 1) AS "hiredMustChangePassword",
          ra.submitted_at AS "submittedAt",
          ra.updated_at AS "updatedAt",
          p.first_name AS "firstName",
          p.last_name AS "lastName",
          p.primary_email AS "primaryEmail",
          p.primary_phone AS "primaryPhone",
          c.cv_file_id AS "cvFileId",
          c.qualification_summary AS "qualificationSummary",
          v.vacancy_code AS "vacancyCode",
          v.title AS "vacancyTitle",
          v.department_id AS "departmentId",
          v.required_major AS "vacancyRequiredMajor",
          d.name AS "departmentName",
          COALESCE(
            (
              SELECT json_agg(
                json_build_object(
                  'id', iv.id,
                  'scheduledAt', iv.scheduled_at,
                  'locationOrLink', iv.location_or_link,
                  'interviewNotes', iv.interview_notes,
                  'outcomeSummary', iv.outcome_summary,
                  'status', iv.status,
                  'evaluations', COALESCE(
                    (
                      SELECT json_agg(
                        json_build_object(
                          'id', ev.id,
                          'score', ev.score::double precision,
                          'recommendation', ev.recommendation,
                          'notes', ev.notes
                        )
                      )
                      FROM evaluation ev
                      WHERE ev.interview_id = iv.id
                    ),
                    '[]'::json
                  )
                )
                ORDER BY iv.scheduled_at DESC
              )
              FROM interview iv
              WHERE iv.recruitment_application_id = ra.id
            ),
            '[]'::json
          ) AS "interviews",
          (
            SELECT json_build_object('decision', hd.decision, 'reason', hd.reason)
              FROM hiring_decision hd
             WHERE hd.recruitment_application_id = ra.id
             ORDER BY hd.decided_at DESC
             LIMIT 1
          ) AS "latestDecision",
          COALESCE(
            (
              SELECT json_agg(
                json_build_object(
                  'id', sh.id,
                  'fromStatus', sh.from_status,
                  'toStatus', sh.to_status,
                  'changedByUserId', sh.changed_by_user_id,
                  'changedByActorCode', sh.changed_by_actor_code,
                  'comment', sh.comment,
                  'createdAt', sh.created_at,
                  'actorFirstName', shp.first_name,
                  'actorLastName', shp.last_name,
                  'actorUsername', shu.username,
                  'actorEmail', shu.email
                )
                ORDER BY sh.created_at DESC
              )
              FROM recruitment_status_history sh
              LEFT JOIN user_account shu ON shu.id = sh.changed_by_user_id
              LEFT JOIN person shp ON shp.id = shu.person_id
              WHERE sh.recruitment_application_id = ra.id
            ),
            '[]'::json
          ) AS "statusHistory",
          COALESCE(
            (
              SELECT json_agg(
                json_build_object(
                  'id', el.id,
                  'recipientEmail', el.recipient_email,
                  'recipientType', el.recipient_type,
                  'senderEmail', el.sender_email,
                  'replyToEmail', el.reply_to_email,
                  'subject', el.subject,
                  'bodyPreview', el.body_preview,
                  'templateType', el.template_type,
                  'stageAtDispatch', el.stage_at_dispatch,
                  'deliveryStatus', el.delivery_status,
                  'providerMessageId', el.provider_message_id,
                  'errorMessage', el.error_message,
                  'triggeredByUserId', el.triggered_by_user_id,
                  'createdAt', el.created_at,
                  'actorFirstName', elp.first_name,
                  'actorLastName', elp.last_name,
                  'actorUsername', elu.username
                )
                ORDER BY el.created_at DESC
              )
              FROM recruitment_email_log el
              LEFT JOIN user_account elu ON elu.id = el.triggered_by_user_id
              LEFT JOIN person elp ON elp.id = elu.person_id
              WHERE el.recruitment_application_id = ra.id
            ),
            '[]'::json
          ) AS "emailLogs"
        FROM recruitment_application ra
        JOIN candidate c ON c.id = ra.candidate_id
        JOIN person p ON p.id = c.person_id
        JOIN vacancy v ON v.id = ra.vacancy_id
        LEFT JOIN department d ON d.id = v.department_id
        LEFT JOIN employee he ON he.id = ra.hired_employee_id
        WHERE 1 = 1
          ${hasApplicationId ? Prisma.sql`AND ra.id = ${filter!.applicationId}::uuid` : Prisma.empty}
          ${hasVacancyFilter ? Prisma.sql`AND ra.vacancy_id = ${filter!.vacancyId}::uuid` : Prisma.empty}
          ${hasStatusIn ? Prisma.sql`AND ra.status = ANY(${filter!.statusIn}::text[])` : Prisma.empty}
          ${hasFrom ? Prisma.sql`AND ra.submitted_at >= ${submittedFromDate!}` : Prisma.empty}
          ${hasTo ? Prisma.sql`AND ra.submitted_at <= ${submittedToDate!}` : Prisma.empty}
          ${hasSearch
          ? Prisma.sql`AND (
                  COALESCE(ra.application_code, '') ILIKE ${searchPattern}
                  OR COALESCE(ra.teaching_major, '') ILIKE ${searchPattern}
                  OR CONCAT_WS(' ', p.first_name, p.last_name) ILIKE ${searchPattern}
                  OR COALESCE(p.primary_email, '') ILIKE ${searchPattern}
                  OR COALESCE(c.qualification_summary, '') ILIKE ${searchPattern}
                  OR COALESCE(v.title, '') ILIKE ${searchPattern}
                )`
          : Prisma.empty
        }
        ORDER BY ra.submitted_at DESC
        LIMIT ${limitVal}`;

      return rawApps
        .map((app) => {
          const canonicalStatus = normalizeStage(app.status);
          const interviews = Array.isArray(app.interviews) ? app.interviews : [];
          const evals = interviews.flatMap((i: any) => i.evaluations || []);
          const interviewScore =
            evals.length > 0
              ? Math.round(evals.reduce((s: number, e: any) => s + Number(e.score), 0) / evals.length)
              : undefined;
          const latestDecision = app.latestDecision || null;
          const latestInterview = interviews[0] || null;
          const candidateName = `${app.firstName} ${app.lastName}`.trim();
          const email = app.primaryEmail || '';
          const phone = app.primaryPhone || '';
          const code = app.applicationCode || `APP-${String(app.id).slice(0, 8).toUpperCase()}`;
          const historyList = Array.isArray(app.statusHistory) ? app.statusHistory : [];
          const submittedAtDate = new Date(app.submittedAt);
          const updatedAtDate = app.updatedAt ? new Date(app.updatedAt) : null;
          const latestHistDate = historyList[0]?.createdAt ? new Date(historyList[0].createdAt) : null;
          const candidateDates = [updatedAtDate, latestHistDate, submittedAtDate].filter(
            (d): d is Date => d instanceof Date && !isNaN(d.getTime()),
          );
          const lastUpdatedDate =
            candidateDates.length > 0
              ? new Date(Math.max(...candidateDates.map((d) => d.getTime())))
              : submittedAtDate;

          return {
            id: app.id,
            applicationCode: code,
            candidateId: app.candidateId,
            candidateName,
            email,
            phone,
            degree: app.qualificationSummary || 'Qualification on file',
            teachingMajor: app.teachingMajor || app.vacancyRequiredMajor || null,
            experienceYears: app.experienceYears,
            personalSummary: app.personalSummary,
            qualificationsVerified: app.qualificationsVerified,
            internalNotes: app.internalNotes,
            rejectionReason: app.rejectionReason,
            hrContactEmail,
            attachments: this.buildSignedAttachmentUrls(app.attachmentsJson, app.cvFileId),
            vacancyId: app.vacancyId,
            vacancyCode: app.vacancyCode || `VAC-${String(app.vacancyId).slice(0, 8).toUpperCase()}`,
            vacancyTitle: app.vacancyTitle,
            departmentId: app.departmentId,
            department: app.departmentName || 'Academic Department',
            status: canonicalStatus,
            rawStatus: app.status,
            interviewScore,
            latestInterviewId: latestInterview?.id ?? null,
            latestInterview: latestInterview
              ? {
                id: latestInterview.id,
                scheduledAt: new Date(latestInterview.scheduledAt).toISOString(),
                locationOrLink: latestInterview.locationOrLink,
                interviewNotes: latestInterview.interviewNotes,
                outcomeSummary: latestInterview.outcomeSummary,
                status: latestInterview.status,
                evaluations: (latestInterview.evaluations || []).map((e: any) => ({
                  id: e.id,
                  score: Number(e.score),
                  recommendation: e.recommendation,
                  notes: e.notes,
                })),
              }
              : null,
            directorApprovalStatus: latestDecision
              ? String(latestDecision.decision).toUpperCase()
              : 'PENDING',
            decisionReason: latestDecision?.reason || null,
            offer:
              app.offerIssuedAt || app.offerSalaryEtb
                ? {
                  salaryEtb: app.offerSalaryEtb ? Number(app.offerSalaryEtb) : null,
                  contractType: app.offerContractType,
                  startDate: app.offerStartDate
                    ? new Date(app.offerStartDate).toISOString().split('T')[0]
                    : null,
                  issuedAt: app.offerIssuedAt ? new Date(app.offerIssuedAt).toISOString() : null,
                  expiresAt: app.offerExpiresAt ? new Date(app.offerExpiresAt).toISOString() : null,
                  respondedAt: app.offerRespondedAt ? new Date(app.offerRespondedAt).toISOString() : null,
                  responseNote: app.offerResponseNote,
                }
                : null,
            ...describeHiringStage(app.status, app.offerExpiresAt ? new Date(app.offerExpiresAt) : null),
            contract: readContractTerms(app.offerTermsJson)
              ? {
                ...readContractTerms(app.offerTermsJson)!,
                versionNo: app.offerVersion ?? readContractTerms(app.offerTermsJson)!.versionNo,
                acceptedVersion: app.offerAcceptedVersion ?? null,
                respondedAt: app.offerRespondedAt ? new Date(app.offerRespondedAt).toISOString() : null,
              }
              : null,
            hiredEmployeeId: app.hiredEmployeeId,
            hiredEmployeeCode: app.hiredEmployeeCode || null,
            hiredAccountStatus: app.hiredAccountStatus || null,
            hiredMustChangePassword: Boolean(app.hiredMustChangePassword),
            statusHistory: historyList.map((h: any) => {
              const actorFullName =
                h.actorFirstName || h.actorLastName
                  ? `${h.actorFirstName ?? ''} ${h.actorLastName ?? ''}`.trim()
                  : h.actorUsername || h.actorEmail;
              return {
                id: h.id,
                fromStatus: h.fromStatus ? normalizeStage(h.fromStatus) : null,
                toStatus: normalizeStage(h.toStatus),
                changedByUserId: h.changedByUserId || null,
                changedByName:
                  actorFullName ||
                  (h.changedByActorCode === 'PUBLIC_APPLICANT'
                    ? candidateName
                    : h.changedByActorCode || 'System'),
                changedByEmail: h.actorEmail || null,
                changedByActorCode: h.changedByActorCode,
                comment: h.comment,
                createdAt: new Date(h.createdAt).toISOString(),
              };
            }),
            emailLogs: (Array.isArray(app.emailLogs) ? app.emailLogs : []).map((log: any) => {
              const actorFullName =
                log.actorFirstName || log.actorLastName
                  ? `${log.actorFirstName ?? ''} ${log.actorLastName ?? ''}`.trim()
                  : log.actorUsername;
              return {
                id: log.id,
                recipientEmail: log.recipientEmail,
                recipientType: log.recipientType,
                senderEmail: log.senderEmail,
                replyToEmail: log.replyToEmail,
                subject: log.subject,
                bodyPreview: log.bodyPreview,
                templateType: log.templateType,
                stageAtDispatch: log.stageAtDispatch,
                deliveryStatus: log.deliveryStatus,
                providerMessageId: log.providerMessageId,
                errorMessage: log.errorMessage,
                triggeredByName:
                  actorFullName || (log.triggeredByUserId ? 'HR Admin' : 'Automated System'),
                createdAt: new Date(log.createdAt).toISOString(),
              };
            }),
            submittedAt: submittedAtDate.toISOString().split('T')[0],
            submittedAtIso: submittedAtDate.toISOString(),
            lastUpdatedAt: lastUpdatedDate.toISOString(),
          };
        })
        .filter((item) => {
          if (
            normalizedFilterStatus &&
            normalizedFilterStatus !== 'ALL' &&
            item.status !== normalizeStage(normalizedFilterStatus)
          ) {
            return false;
          }
          if (submittedFromDate && !isNaN(submittedFromDate.getTime())) {
            if (new Date(item.submittedAtIso) < submittedFromDate) return false;
          }
          if (submittedToDate && !isNaN(submittedToDate.getTime())) {
            if (new Date(item.submittedAtIso) > submittedToDate) return false;
          }
          if (search) {
            const hay = `${item.applicationCode} ${item.candidateName} ${item.email} ${item.degree} ${item.teachingMajor || ''} ${item.vacancyTitle}`.toLowerCase();
            return hay.includes(search);
          }
          return true;
        });
    }

    const [applications, departments, employees] = await Promise.all([
      this.prisma.recruitmentApplication.findMany({
        where: {
          ...(filter?.vacancyId && filter.vacancyId !== 'ALL'
            ? { vacancyId: filter.vacancyId }
            : {}),
        },
        orderBy: { submittedAt: 'desc' },
        include: {
          vacancy: true,
          candidate: { include: { person: true } },
          interviews: {
            include: { evaluations: true },
            orderBy: { scheduledAt: 'desc' },
          },
          hiringDecisions: {
            orderBy: { decidedAt: 'desc' },
          },
          statusHistory: {
            orderBy: { createdAt: 'desc' },
          },
          emailLogs: {
            orderBy: { createdAt: 'desc' },
          },
        } as any,
      }),
      this.prisma.department.findMany({ select: { id: true, name: true } }),
      this.prisma.employee.findMany({
        select: {
          id: true,
          employeeCode: true,
          person: { select: { userAccount: { select: { status: true, mustChangePassword: true } } } },
        },
      }),
    ]);

    const userIds = new Set<string>();
    for (const app of applications as any[]) {
      for (const h of app.statusHistory || []) {
        if (h.changedByUserId) userIds.add(h.changedByUserId);
      }
      for (const e of app.emailLogs || []) {
        if (e.triggeredByUserId) userIds.add(e.triggeredByUserId);
      }
    }

    const userMap = new Map<string, { fullName: string; email: string }>();
    const userRepo = (this.prisma as any).userAccount;
    if (userIds.size > 0 && userRepo && typeof userRepo.findMany === 'function') {
      const users = await userRepo.findMany({
        where: { id: { in: Array.from(userIds) } },
        select: {
          id: true,
          email: true,
          username: true,
          person: { select: { firstName: true, lastName: true } },
        },
      });
      for (const u of users || []) {
        const fullName = u.person
          ? `${u.person.firstName} ${u.person.lastName}`.trim()
          : u.username || u.email || 'HR Officer';
        userMap.set(u.id, { fullName, email: u.email || '' });
      }
    }

    const deptMap = new Map(departments.map((d) => [d.id, d.name]));
    const empCodeMap = new Map(employees.map((e) => [e.id, e.employeeCode]));
    const empAccountStatusMap = new Map(
      employees.map((e: any) => [e.id, (e.person?.userAccount?.status as string | undefined) || null]),
    );
    const empMustChangePasswordMap = new Map(
      employees.map((e: any) => [e.id, Boolean(e.person?.userAccount?.mustChangePassword)]),
    );
    const hrContactEmail = this.mailer?.getHrRecruitmentEmail?.() || getHrRecruitmentEmail();

    return (applications as any[])
      .map((app) => {
        const canonicalStatus = normalizeStage(app.status);
        const evals = (app.interviews || []).flatMap((i: any) => i.evaluations || []);
        const interviewScore =
          evals.length > 0
            ? Math.round(evals.reduce((s: number, e: any) => s + Number(e.score), 0) / evals.length)
            : undefined;
        const latestDecision = app.hiringDecisions?.[0];
        const latestInterview = app.interviews?.[0] || null;
        const candidateName = `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim();
        const email = app.candidate.person.primaryEmail || '';
        const phone = app.candidate.person.primaryPhone || '';
        const code = app.applicationCode || `APP-${app.id.slice(0, 8).toUpperCase()}`;

        const historyList = Array.isArray(app.statusHistory) ? app.statusHistory : [];
        const latestHistoryAt = historyList[0]?.createdAt;
        const candidateDates = [app.updatedAt, latestHistoryAt, app.submittedAt].filter(
          (d): d is Date => d instanceof Date,
        );
        const lastUpdatedDate =
          candidateDates.length > 0
            ? new Date(Math.max(...candidateDates.map((d) => d.getTime())))
            : app.submittedAt;

        return {
          id: app.id,
          applicationCode: code,
          candidateId: app.candidateId,
          candidateName,
          email,
          phone,
          degree: app.candidate.qualificationSummary || 'Qualification on file',
          teachingMajor: app.teachingMajor || app.vacancy.requiredMajor || null,
          experienceYears: app.experienceYears,
          personalSummary: app.personalSummary,
          qualificationsVerified: app.qualificationsVerified,
          internalNotes: app.internalNotes,
          rejectionReason: app.rejectionReason,
          hrContactEmail,
          attachments: this.buildSignedAttachmentUrls(app.attachmentsJson, app.candidate.cvFileId),
          vacancyId: app.vacancyId,
          vacancyCode: app.vacancy.vacancyCode || `VAC-${app.vacancy.id.slice(0, 8).toUpperCase()}`,
          vacancyTitle: app.vacancy.title,
          departmentId: app.vacancy.departmentId,
          department: deptMap.get(app.vacancy.departmentId) || 'Academic Department',
          status: canonicalStatus,
          rawStatus: app.status,
          interviewScore,
          latestInterviewId: latestInterview?.id ?? null,
          latestInterview: latestInterview
            ? {
              id: latestInterview.id,
              scheduledAt: latestInterview.scheduledAt.toISOString(),
              locationOrLink: latestInterview.locationOrLink,
              interviewNotes: latestInterview.interviewNotes,
              outcomeSummary: latestInterview.outcomeSummary,
              status: latestInterview.status,
              evaluations: (latestInterview.evaluations || []).map((e: any) => ({
                id: e.id,
                score: Number(e.score),
                recommendation: e.recommendation,
                notes: e.notes,
              })),
            }
            : null,
          directorApprovalStatus: latestDecision
            ? latestDecision.decision.toUpperCase()
            : 'PENDING',
          decisionReason: latestDecision?.reason || null,
          offer:
            app.offerIssuedAt || app.offerSalaryEtb
              ? {
                salaryEtb: app.offerSalaryEtb ? Number(app.offerSalaryEtb) : null,
                contractType: app.offerContractType,
                startDate: app.offerStartDate
                  ? app.offerStartDate.toISOString().split('T')[0]
                  : null,
                issuedAt: app.offerIssuedAt ? app.offerIssuedAt.toISOString() : null,
                expiresAt: app.offerExpiresAt ? app.offerExpiresAt.toISOString() : null,
                respondedAt: app.offerRespondedAt ? app.offerRespondedAt.toISOString() : null,
                responseNote: app.offerResponseNote,
              }
              : null,
          ...describeHiringStage(app.status, app.offerExpiresAt),
          contract: readContractTerms(app.offerTermsJson)
            ? {
              ...readContractTerms(app.offerTermsJson)!,
              versionNo: app.offerVersion ?? readContractTerms(app.offerTermsJson)!.versionNo,
              acceptedVersion: app.offerAcceptedVersion ?? null,
              respondedAt: app.offerRespondedAt ? app.offerRespondedAt.toISOString() : null,
            }
            : null,
          hiredEmployeeId: app.hiredEmployeeId,
          hiredEmployeeCode: app.hiredEmployeeId ? empCodeMap.get(app.hiredEmployeeId) || null : null,
          hiredAccountStatus: app.hiredEmployeeId ? empAccountStatusMap.get(app.hiredEmployeeId) || null : null,
          hiredMustChangePassword: app.hiredEmployeeId
            ? Boolean(empMustChangePasswordMap.get(app.hiredEmployeeId))
            : false,
          statusHistory: historyList.map((h: any) => {
            const actorUser = h.changedByUserId ? userMap.get(h.changedByUserId) : undefined;
            return {
              id: h.id,
              fromStatus: h.fromStatus ? normalizeStage(h.fromStatus) : null,
              toStatus: normalizeStage(h.toStatus),
              changedByUserId: h.changedByUserId || null,
              changedByName:
                actorUser?.fullName ||
                (h.changedByActorCode === 'PUBLIC_APPLICANT'
                  ? candidateName
                  : h.changedByActorCode || 'System'),
              changedByEmail: actorUser?.email || null,
              changedByActorCode: h.changedByActorCode,
              comment: h.comment,
              createdAt: h.createdAt.toISOString(),
            };
          }),
          emailLogs: (Array.isArray(app.emailLogs) ? app.emailLogs : []).map((log: any) => {
            const actorUser = log.triggeredByUserId ? userMap.get(log.triggeredByUserId) : undefined;
            return {
              id: log.id,
              recipientEmail: log.recipientEmail,
              recipientType: log.recipientType,
              senderEmail: log.senderEmail,
              replyToEmail: log.replyToEmail,
              subject: log.subject,
              bodyPreview: log.bodyPreview,
              templateType: log.templateType,
              stageAtDispatch: log.stageAtDispatch,
              deliveryStatus: log.deliveryStatus,
              providerMessageId: log.providerMessageId,
              errorMessage: log.errorMessage,
              triggeredByName:
                actorUser?.fullName || (log.triggeredByUserId ? 'HR Admin' : 'Automated System'),
              createdAt:
                log.createdAt instanceof Date ? log.createdAt.toISOString() : String(log.createdAt),
            };
          }),
          submittedAt: app.submittedAt.toISOString().split('T')[0],
          submittedAtIso: app.submittedAt.toISOString(),
          lastUpdatedAt: lastUpdatedDate.toISOString(),
        };
      })
      .filter((item) => {
        if (
          normalizedFilterStatus &&
          normalizedFilterStatus !== 'ALL' &&
          item.status !== normalizeStage(normalizedFilterStatus)
        ) {
          return false;
        }
        if (submittedFromDate && !isNaN(submittedFromDate.getTime())) {
          if (new Date(item.submittedAtIso) < submittedFromDate) return false;
        }
        if (submittedToDate && !isNaN(submittedToDate.getTime())) {
          if (new Date(item.submittedAtIso) > submittedToDate) return false;
        }
        if (search) {
          const hay = `${item.applicationCode} ${item.candidateName} ${item.email} ${item.degree} ${item.teachingMajor || ''} ${item.vacancyTitle}`.toLowerCase();
          return hay.includes(search);
        }
        return true;
      });
  }

  async getApplicationDetail(applicationId: string) {
    const matched = await this.listApplications({ applicationId, limit: 1 });
    const match = matched.find((a) => a.id === applicationId);
    if (!match) {
      throw Errors.notFound(`Recruitment application ${applicationId} not found.`);
    }
    return match;
  }

  async listHrCandidates() {
    const [vacancies, applications, { departments, subjects: rawSubjects }] = await Promise.all([
      this.listVacancies(),
      this.listApplications({ limit: 500 }),
      this.getCachedDepartmentsAndSubjects(),
    ]);
    const deptMap = new Map(departments.map((d) => [d.id, d]));
    const subjects = rawSubjects.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      departmentId: s.departmentId,
      departmentName: deptMap.get(s.departmentId)?.name || 'Academic Department',
    }));

    return {
      success: true,
      vacancies,
      departments,
      subjects,
      applications,
    };
  }

  async registerCandidateManually(body: any, userId: string, actorCode: string) {
    if (body?.type !== 'candidate') {
      return await this.createVacancy(body, userId, actorCode);
    }

    const fullName = String(body.fullName || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    if (!fullName || !email.includes('@')) {
      throw Errors.validation('Candidate fullName and valid email are required.');
    }
    const candidatePhone = normalizePhoneOnWrite(body.phone);

    let cvFileId = body.documentFileId ? String(body.documentFileId) : '';
    let uploadedFilePayload:
      | { buffer: Buffer; mimeType: string; originalName: string }
      | undefined;

    if (!cvFileId) {
      const rawBase64 = body.cvContentBase64 ? String(body.cvContentBase64) : '';
      const originalName = String(body.cvFilename || '');
      const mimeType = String(body.cvMimeType || 'application/pdf');
      if (!rawBase64 || !originalName) {
        throw Errors.validation(
          'A verified CV document upload (PDF/JPEG/PNG) or documentFileId is required for candidate registration.',
        );
      }
      const cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',').pop() || '' : rawBase64;
      const buffer = Buffer.from(cleanBase64, 'base64');
      const validated = this.fileValidation.validate(buffer, mimeType, originalName);
      await this.clamav.scan(validated.buffer);
      uploadedFilePayload = validated;
    } else {
      const existingDoc = await this.prisma.documentFile.findUnique({ where: { id: cvFileId } });
      if (!existingDoc) {
        throw Errors.notFound(`Uploaded CV document ${cvFileId} not found.`);
      }
    }

    const parts = fullName.split(/\s+/);
    const savedUpload = uploadedFilePayload
      ? await this.storage.save(uploadedFilePayload.buffer, uploadedFilePayload.originalName)
      : null;

    const { rawToken, tokenHash } = this.generateToken(720);
    const applicationCode = await nextApplicationCode(this.prisma);

    const result = await this.prisma.$transaction(async (tx) => {
      const person = await tx.person.create({
        data: {
          firstName: parts[0] || fullName,
          middleName: '',
          lastName: parts.slice(1).join(' ') || 'Candidate',
          gender: 'UNSPECIFIED',
          primaryPhone: candidatePhone,
          primaryEmail: email,
        },
      });
      if (!cvFileId && savedUpload && uploadedFilePayload) {
        const cvFile = await tx.documentFile.create({
          data: {
            storageKey: savedUpload.storageKey,
            originalFilename: uploadedFilePayload.originalName,
            mimeType: uploadedFilePayload.mimeType,
            byteSize: BigInt(savedUpload.sizeBytes),
            sha256Hex: savedUpload.sha256Checksum,
            scanStatus: 'Clean',
            uploadedByUserId: userId,
          },
        });
        cvFileId = cvFile.id;
      }
      const candidate = await tx.candidate.create({
        data: {
          personId: person.id,
          cvFileId,
          qualificationSummary: body.qualifications ? String(body.qualifications) : null,
        },
      });

      let application: any = null;
      if (body.vacancyId) {
        application = await tx.recruitmentApplication.create({
          data: {
            applicationCode,
            vacancyId: String(body.vacancyId),
            candidateId: candidate.id,
            status: 'Submitted',
            experienceYears: Math.max(0, Number(body.experienceYears || 0)),
            teachingMajor: body.teachingMajor ? String(body.teachingMajor) : null,
            trackingTokenHash: tokenHash,
            attachmentsJson: cvFileId
              ? [{ documentFileId: cvFileId, label: 'CV Document', originalFilename: uploadedFilePayload?.originalName || 'cv.pdf', mimeType: uploadedFilePayload?.mimeType || 'application/pdf' }]
              : [],
          },
        });
        await this.recordStatusTransition(
          tx,
          application.id,
          null,
          'Submitted',
          userId,
          actorCode,
          'Candidate registered via HR Office.',
        );
      }
      await this.audit.log(
        {
          entityType: 'Candidate',
          entityId: candidate.id,
          eventCategory: 'HR',
          action: 'HR_CANDIDATE_REGISTERED',
          actorUserId: userId,
          actorCode,
        },
        tx,
      );
      return { candidate, application, trackingToken: rawToken };
    });

    return { success: true, ...result };
  }

  async reviewApplication(
    applicationId: string,
    dto: {
      internalNotes?: string;
      qualificationsVerified?: boolean;
      moveToUnderReview?: boolean;
      comment?: string;
    },
    userId: string,
    actorCode: string,
  ) {
    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { id: applicationId },
      include: {
        vacancy: true,
        candidate: { include: { person: true } },
      },
    });
    if (!app) throw Errors.notFound(`Recruitment application ${applicationId} not found.`);

    const currentStage = normalizeStage(app.status);
    const shouldTransition =
      currentStage === 'Submitted' && (dto.moveToUnderReview !== false);
    const nextStatus = shouldTransition ? 'UnderReview' : app.status;

    const updated = await this.prisma.$transaction(async (tx) => {
      const nextApp = await tx.recruitmentApplication.update({
        where: { id: applicationId },
        data: {
          status: nextStatus,
          ...(dto.internalNotes !== undefined
            ? { internalNotes: dto.internalNotes.trim() || null }
            : {}),
          ...(dto.qualificationsVerified !== undefined
            ? { qualificationsVerified: Boolean(dto.qualificationsVerified) }
            : {}),
        },
      });

      if (shouldTransition || dto.comment || dto.qualificationsVerified !== undefined) {
        await this.recordStatusTransition(
          tx,
          applicationId,
          app.status,
          nextStatus,
          userId,
          actorCode,
          dto.comment?.trim() ||
          (dto.qualificationsVerified !== undefined
            ? `Qualifications verification marked: ${dto.qualificationsVerified ? 'Verified' : 'Unverified'}.`
            : 'HR Officer initiated dossier review.'),
        );
      }

      await this.audit.log(
        {
          entityType: 'RecruitmentApplication',
          entityId: applicationId,
          eventCategory: 'HR',
          action: 'APPLICATION_REVIEW_UPDATED',
          actorUserId: userId,
          actorCode,
          beforeState: {
            status: app.status,
            qualificationsVerified: app.qualificationsVerified,
          },
          afterState: {
            status: nextStatus,
            qualificationsVerified: nextApp.qualificationsVerified,
          },
        },
        tx,
      );

      return nextApp;
    });

    let emailDelivery = buildEmailDeliverySummary(undefined, this.mailer?.isConfigured() ?? false);
    const email = app.candidate?.person?.primaryEmail;
    if (shouldTransition && this.mailer && email) {
      const code = app.applicationCode || applicationId;
      const raw = await this.mailer.sendRecruitmentStageUpdate({
        toEmail: email,
        applicantName: `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim(),
        applicationCode: code,
        vacancyTitle: app.vacancy.title,
        statusLabel: 'UnderReview',
        comment: 'HR has begun reviewing your qualifications and application dossier.',
        trackingUrl: this.buildTrackerRefUrl(code),
      });
      emailDelivery = buildEmailDeliverySummary(raw, this.mailer.isConfigured());
      await this.recordEmailLog({
        recruitmentApplicationId: applicationId,
        recipientEmail: email,
        templateType: 'StageUpdate:UnderReview',
        stageAtDispatch: 'UnderReview',
        fallbackSubject: `MAFED Academy — Application ${code} Update: UnderReview`,
        result: raw,
        triggeredByUserId: userId,
      });
    }

    return { application: updated, emailDelivery };
  }

  async shortlistApplication(
    applicationId: string,
    userId: string,
    actorCode: string,
    comment?: string,
  ) {
    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { id: applicationId },
      include: {
        vacancy: true,
        candidate: { include: { person: true } },
      },
    });
    if (!app) throw Errors.notFound(`Recruitment application ${applicationId} not found.`);
    const current = normalizeStage(app.status);
    if (!['Submitted', 'UnderReview', 'OnHold'].includes(current)) {
      throw Errors.conflict(
        `Only Submitted, Under Review, or On Hold applications can be shortlisted (current: ${current}).`,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.recruitmentApplication.update({
        where: { id: applicationId },
        data: { status: 'Shortlisted' },
      });

      await this.recordStatusTransition(
        tx,
        applicationId,
        app.status,
        'Shortlisted',
        userId,
        actorCode,
        comment?.trim() || 'Candidate shortlisted by HR Officer.',
      );

      await this.audit.log(
        {
          entityType: 'RecruitmentApplication',
          entityId: applicationId,
          eventCategory: 'HR',
          action: 'CANDIDATE_SHORTLISTED',
          actorUserId: userId,
          actorCode,
          beforeState: { status: app.status },
          afterState: { status: 'Shortlisted' },
        },
        tx,
      );

      return next;
    });

    let emailDelivery = buildEmailDeliverySummary(undefined, this.mailer?.isConfigured() ?? false);
    const email = app.candidate?.person?.primaryEmail;
    if (this.mailer && email) {
      const code = app.applicationCode || applicationId;
      const raw = await this.mailer.sendRecruitmentStageUpdate({
        toEmail: email,
        applicantName: `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim(),
        applicationCode: code,
        vacancyTitle: app.vacancy.title,
        statusLabel: 'Shortlisted',
        comment: comment?.trim() || 'Congratulations! Your application has been shortlisted.',
        trackingUrl: this.buildTrackerRefUrl(code),
      });
      emailDelivery = buildEmailDeliverySummary(raw, this.mailer.isConfigured());
      await this.recordEmailLog({
        recruitmentApplicationId: applicationId,
        recipientEmail: email,
        templateType: 'StageUpdate:Shortlisted',
        stageAtDispatch: 'Shortlisted',
        fallbackSubject: `MAFED Academy — Application ${code} Update: Shortlisted`,
        result: raw,
        triggeredByUserId: userId,
      });
    }

    return { ...updated, emailDelivery };
  }

  async rejectApplication(
    applicationId: string,
    dto: { reason: string; comment?: string },
    userId: string,
    actorCode: string,
  ) {
    const reason = dto.reason?.trim() || '';
    if (reason.length < 5) {
      throw Errors.validation('A documented rejection reason (minimum 5 characters) is required.');
    }

    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { id: applicationId },
      include: {
        vacancy: true,
        candidate: { include: { person: true } },
      },
    });
    if (!app) throw Errors.notFound(`Recruitment application ${applicationId} not found.`);

    const current = normalizeStage(app.status);
    if (['Hired', 'Closed', 'Rejected'].includes(current)) {
      throw Errors.conflict(`Application cannot be rejected from terminal state '${current}'.`);
    }
    if (current === 'AwaitingDirectorApproval' && actorCode !== ActorCode.ACT_03) {
      throw Errors.forbidden(
        'Statutory rule BR-021: Applications awaiting Director approval must be decided by the School Director.',
        'DIRECTOR_HIRING_AUTHORITY_REQUIRED',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.recruitmentApplication.update({
        where: { id: applicationId },
        data: {
          status: 'Rejected',
          rejectionReason: reason,
        },
      });

      await this.recordStatusTransition(
        tx,
        applicationId,
        app.status,
        'Rejected',
        userId,
        actorCode,
        dto.comment?.trim() ? `${reason} (${dto.comment.trim()})` : reason,
      );

      await this.audit.log(
        {
          entityType: 'RecruitmentApplication',
          entityId: applicationId,
          eventCategory: 'HR',
          action: 'APPLICATION_REJECTED',
          actorUserId: userId,
          actorCode,
          beforeState: { status: app.status },
          afterState: { status: 'Rejected', reason },
        },
        tx,
      );

      return next;
    });

    let emailDelivery = buildEmailDeliverySummary(undefined, this.mailer?.isConfigured() ?? false);
    const email = app.candidate?.person?.primaryEmail;
    if (this.mailer && email) {
      const code = app.applicationCode || applicationId;
      const raw = await this.mailer.sendRecruitmentRejection({
        toEmail: email,
        applicantName: `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim(),
        applicationCode: code,
        vacancyTitle: app.vacancy.title,
        reason,
        trackingUrl: this.buildTrackerRefUrl(code),
      });
      emailDelivery = buildEmailDeliverySummary(raw, this.mailer.isConfigured());
      await this.recordEmailLog({
        recruitmentApplicationId: applicationId,
        recipientEmail: email,
        templateType: 'StageUpdate:Rejected',
        stageAtDispatch: 'Rejected',
        fallbackSubject: `MAFED Academy — Application Outcome (${code})`,
        result: raw,
        triggeredByUserId: userId,
      });
    }

    return { application: updated, emailDelivery };
  }

  async scheduleInterview(
    applicationId: string,
    dto: {
      scheduledAt: string;
      locationOrLink?: string;
      notes?: string;
      panelUserIds?: string[];
    },
    userId: string,
    actorCode: string,
  ) {
    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { id: applicationId },
      include: {
        vacancy: true,
        candidate: { include: { person: true } },
      },
    });
    if (!app) throw Errors.notFound(`Recruitment application ${applicationId} not found.`);
    const current = normalizeStage(app.status);
    if (
      ![
        'Submitted',
        'UnderReview',
        'Shortlisted',
        'OnHold',
        'InterviewScheduled',
        'InterviewCompleted',
      ].includes(current)
    ) {
      throw Errors.conflict(`Cannot schedule interview in status '${current}'.`);
    }

    const scheduledAt = new Date(dto.scheduledAt);
    if (isNaN(scheduledAt.getTime())) {
      throw Errors.validation('Valid interview date and time required.');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const interview = await tx.interview.create({
        data: {
          recruitmentApplicationId: applicationId,
          scheduledAt,
          locationOrLink: dto.locationOrLink?.trim() || 'MAFED Academy Main Campus / HR Room',
          interviewNotes: dto.notes?.trim() || null,
          panelUserIdsJson: dto.panelUserIds && dto.panelUserIds.length > 0 ? dto.panelUserIds : [userId],
          status: 'Scheduled',
        },
      });

      const updatedApp = await tx.recruitmentApplication.update({
        where: { id: applicationId },
        data: { status: 'InterviewScheduled' },
      });

      await this.recordStatusTransition(
        tx,
        applicationId,
        app.status,
        'InterviewScheduled',
        userId,
        actorCode,
        `Interview scheduled for ${scheduledAt.toISOString()} (${interview.locationOrLink}).`,
      );

      await this.audit.log(
        {
          entityType: 'Interview',
          entityId: interview.id,
          eventCategory: 'HR',
          action: 'INTERVIEW_SCHEDULED',
          actorUserId: userId,
          actorCode,
          afterState: {
            applicationId,
            scheduledAt: scheduledAt.toISOString(),
            locationOrLink: interview.locationOrLink,
          },
        },
        tx,
      );

      return { interview, application: updatedApp };
    });

    let emailDelivery = buildEmailDeliverySummary(undefined, this.mailer?.isConfigured() ?? false);
    const email = app.candidate?.person?.primaryEmail;
    if (this.mailer && email) {
      const code = app.applicationCode || applicationId;
      const raw = await this.mailer.sendInterviewNotification({
        toEmail: email,
        applicantName: `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim(),
        applicationCode: code,
        vacancyTitle: app.vacancy.title,
        scheduledAt,
        locationOrLink: result.interview.locationOrLink || undefined,
        notes: result.interview.interviewNotes || undefined,
        isReschedule: false,
        trackingUrl: this.buildTrackerRefUrl(code),
      });
      emailDelivery = buildEmailDeliverySummary(raw, this.mailer.isConfigured());
      await this.recordEmailLog({
        recruitmentApplicationId: applicationId,
        recipientEmail: email,
        templateType: 'InterviewInvite',
        stageAtDispatch: 'InterviewScheduled',
        fallbackSubject: `MAFED Academy — Interview Invitation (${code})`,
        result: raw,
        triggeredByUserId: userId,
      });
    }

    return { ...result, emailDelivery };
  }

  async rescheduleInterview(
    interviewId: string,
    dto: { scheduledAt: string; locationOrLink?: string; notes?: string },
    userId: string,
    actorCode: string,
  ) {
    const existing = await this.prisma.interview.findUnique({
      where: { id: interviewId },
      include: {
        recruitmentApplication: {
          include: {
            vacancy: true,
            candidate: { include: { person: true } },
          },
        },
      },
    });
    if (!existing) throw Errors.notFound(`Interview ${interviewId} not found.`);

    const scheduledAt = new Date(dto.scheduledAt);
    if (isNaN(scheduledAt.getTime())) {
      throw Errors.validation('Valid revised interview date and time required.');
    }

    const app = existing.recruitmentApplication;
    const result = await this.prisma.$transaction(async (tx) => {
      const interview = await tx.interview.update({
        where: { id: interviewId },
        data: {
          scheduledAt,
          locationOrLink: dto.locationOrLink?.trim() || existing.locationOrLink,
          interviewNotes:
            dto.notes !== undefined ? dto.notes.trim() || null : existing.interviewNotes,
          status: 'Scheduled',
        },
      });

      const updatedApp = await tx.recruitmentApplication.update({
        where: { id: app.id },
        data: { status: 'InterviewScheduled' },
      });

      await this.recordStatusTransition(
        tx,
        app.id,
        app.status,
        'InterviewScheduled',
        userId,
        actorCode,
        `Interview rescheduled to ${scheduledAt.toISOString()}.`,
      );

      await this.audit.log(
        {
          entityType: 'Interview',
          entityId: interviewId,
          eventCategory: 'HR',
          action: 'INTERVIEW_RESCHEDULED',
          actorUserId: userId,
          actorCode,
          beforeState: { scheduledAt: existing.scheduledAt.toISOString() },
          afterState: { scheduledAt: scheduledAt.toISOString() },
        },
        tx,
      );

      return { interview, application: updatedApp };
    });

    let emailDelivery = buildEmailDeliverySummary(undefined, this.mailer?.isConfigured() ?? false);
    const email = app.candidate?.person?.primaryEmail;
    if (this.mailer && email) {
      const code = app.applicationCode || app.id;
      const raw = await this.mailer.sendInterviewNotification({
        toEmail: email,
        applicantName: `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim(),
        applicationCode: code,
        vacancyTitle: app.vacancy.title,
        scheduledAt,
        locationOrLink: result.interview.locationOrLink || undefined,
        notes: result.interview.interviewNotes || undefined,
        isReschedule: true,
        trackingUrl: this.buildTrackerRefUrl(code),
      });
      emailDelivery = buildEmailDeliverySummary(raw, this.mailer.isConfigured());
      await this.recordEmailLog({
        recruitmentApplicationId: app.id,
        recipientEmail: email,
        templateType: 'InterviewRescheduled',
        stageAtDispatch: 'InterviewScheduled',
        fallbackSubject: `MAFED Academy — Interview Schedule Updated (${code})`,
        result: raw,
        triggeredByUserId: userId,
      });
    }

    return { ...result, emailDelivery };
  }

  async recordEvaluation(
    interviewId: string,
    dto: { score: number; recommendation: string; notes?: string; outcomeSummary?: string },
    evaluatorUserId: string,
    actorCode: string,
  ) {
    const score = Number(dto.score);
    if (isNaN(score) || score < 0 || score > 100) {
      throw Errors.validation('Interview evaluation score must be between 0 and 100.');
    }
    const allowedRecs = ['StrongHire', 'Hire', 'Hold', 'Reject'];
    const recommendation = dto.recommendation || 'Hire';
    if (!allowedRecs.includes(recommendation)) {
      throw Errors.validation(`Recommendation must be one of: ${allowedRecs.join(', ')}.`);
    }

    const interview = await this.prisma.interview.findUnique({
      where: { id: interviewId },
      include: {
        recruitmentApplication: {
          include: {
            vacancy: true,
            candidate: { include: { person: true } },
          },
        },
      },
    });
    if (!interview) throw Errors.notFound(`Interview ${interviewId} not found.`);

    const transitionedToCompleted =
      interview.recruitmentApplication &&
      ['InterviewScheduled', 'Interviewed', 'Shortlisted'].includes(
        normalizeStage(interview.recruitmentApplication.status),
      );

    const result = await this.prisma.$transaction(async (tx) => {
      const evaluation = await tx.evaluation.upsert({
        where: {
          interviewId_evaluatorUserId: {
            interviewId,
            evaluatorUserId,
          },
        },
        update: {
          score,
          recommendation,
          notes: dto.notes?.trim() || null,
        },
        create: {
          interviewId,
          evaluatorUserId,
          score,
          recommendation,
          notes: dto.notes?.trim() || null,
        },
      });

      await tx.interview.update({
        where: { id: interviewId },
        data: {
          status: 'Completed',
          outcomeSummary:
            dto.outcomeSummary?.trim() ||
            `Score: ${score}/100 | Recommendation: ${recommendation}`,
        },
      });

      if (transitionedToCompleted && interview.recruitmentApplication) {
        await tx.recruitmentApplication.update({
          where: { id: interview.recruitmentApplicationId },
          data: { status: 'InterviewCompleted' },
        });
        await this.recordStatusTransition(
          tx,
          interview.recruitmentApplicationId,
          interview.recruitmentApplication.status,
          'InterviewCompleted',
          evaluatorUserId,
          actorCode,
          `Interview completed (score ${score}/100, recommendation ${recommendation}).`,
        );
      }

      await this.audit.log(
        {
          entityType: 'Evaluation',
          entityId: evaluation.id,
          eventCategory: 'HR',
          action: 'INTERVIEW_EVALUATION_RECORDED',
          actorUserId: evaluatorUserId,
          actorCode,
          afterState: { interviewId, score, recommendation },
        },
        tx,
      );

      return evaluation;
    });

    const app = interview.recruitmentApplication as any;
    const email = app?.candidate?.person?.primaryEmail;
    if (transitionedToCompleted && this.mailer && email && app?.vacancy) {
      const code = app.applicationCode || app.id;
      const raw = await this.mailer.sendRecruitmentStageUpdate({
        toEmail: email,
        applicantName: `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim(),
        applicationCode: code,
        vacancyTitle: app.vacancy.title,
        statusLabel: 'InterviewCompleted',
        comment: 'Your interview has been marked as completed. HR is finalizing review.',
        trackingUrl: this.buildTrackerRefUrl(code),
      });
      await this.recordEmailLog({
        recruitmentApplicationId: app.id,
        recipientEmail: email,
        templateType: 'StageUpdate:InterviewCompleted',
        stageAtDispatch: 'InterviewCompleted',
        fallbackSubject: `MAFED Academy — Application ${code} Update: InterviewCompleted`,
        result: raw,
        triggeredByUserId: evaluatorUserId,
      });
    }

    return result;
  }

  async recommendForHiring(
    applicationId: string,
    dto: { comment?: string; internalNotes?: string },
    userId: string,
    actorCode: string,
  ) {
    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { id: applicationId },
      include: {
        vacancy: true,
        candidate: { include: { person: true } },
      },
    });
    if (!app) throw Errors.notFound(`Recruitment application ${applicationId} not found.`);
    const current = normalizeStage(app.status);
    if (!['Shortlisted', 'InterviewCompleted', 'Selected', 'OnHold'].includes(current)) {
      throw Errors.conflict(
        `Candidate must be Shortlisted, InterviewCompleted, Selected, or OnHold before recommending for hiring (current: ${current}).`,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.recruitmentApplication.update({
        where: { id: applicationId },
        data: {
          status: 'RecommendedForHiring',
          ...(dto.internalNotes !== undefined
            ? { internalNotes: dto.internalNotes.trim() || app.internalNotes }
            : {}),
        },
      });

      await this.recordStatusTransition(
        tx,
        applicationId,
        app.status,
        'RecommendedForHiring',
        userId,
        actorCode,
        dto.comment?.trim() || 'HR prepared hiring recommendation for School Director review.',
      );

      await this.audit.log(
        {
          entityType: 'RecruitmentApplication',
          entityId: applicationId,
          eventCategory: 'HR',
          action: 'RECOMMENDED_FOR_HIRING',
          actorUserId: userId,
          actorCode,
          beforeState: { status: app.status },
          afterState: { status: 'RecommendedForHiring' },
        },
        tx,
      );

      return next;
    });

    const email = (app as any).candidate?.person?.primaryEmail;
    if (this.mailer && email && (app as any).vacancy) {
      const code = app.applicationCode || applicationId;
      const raw = await this.mailer.sendRecruitmentStageUpdate({
        toEmail: email,
        applicantName: `${(app as any).candidate.person.firstName} ${(app as any).candidate.person.lastName}`.trim(),
        applicationCode: code,
        vacancyTitle: (app as any).vacancy.title,
        statusLabel: 'RecommendedForHiring',
        comment:
          dto.comment?.trim() ||
          'HR has recommended your application for final School Director review.',
        trackingUrl: this.buildTrackerRefUrl(code),
      });
      await this.recordEmailLog({
        recruitmentApplicationId: applicationId,
        recipientEmail: email,
        templateType: 'StageUpdate:RecommendedForHiring',
        stageAtDispatch: 'RecommendedForHiring',
        fallbackSubject: `MAFED Academy — Application ${code} Update: RecommendedForHiring`,
        result: raw,
        triggeredByUserId: userId,
      });
    }

    return updated;
  }

  async submitToDirector(
    applicationId: string,
    userId: string,
    actorCode: string,
    comment?: string,
  ) {
    const [app, directors] = await Promise.all([
      this.prisma.recruitmentApplication.findUnique({
        where: { id: applicationId },
        include: {
          candidate: { include: { person: true } },
          vacancy: true,
        },
      }),
      this.prisma.userRole.findMany({
        where: { revokedAt: null, role: { code: ActorCode.ACT_03 }, user: { status: 'Active' } },
        select: {
          userId: true,
          user: { select: { email: true, username: true, person: { select: { firstName: true, lastName: true, primaryEmail: true } } } },
        },
      }),
    ]);
    if (!app) throw Errors.notFound(`Recruitment application ${applicationId} not found.`);
    const current = normalizeStage(app.status);
    if (
      !['Shortlisted', 'InterviewCompleted', 'Selected', 'RecommendedForHiring'].includes(current)
    ) {
      throw Errors.conflict(
        `Candidate must be Shortlisted, InterviewCompleted, Selected, or RecommendedForHiring before Director submission (current: ${current}).`,
      );
    }

    const notified = await filterRecipientsByPreference(this.prisma, directors.map((d) => d.userId), 'Academic');
    const updated = await this.prisma.$transaction(async (tx) => {
      const nextApp = await tx.recruitmentApplication.update({
        where: { id: applicationId },
        data: { status: 'AwaitingDirectorApproval' },
      });

      await this.recordStatusTransition(
        tx,
        applicationId,
        app.status,
        'AwaitingDirectorApproval',
        userId,
        actorCode,
        comment?.trim() || 'Submitted to School Director for final hiring approval (BR-021).',
      );

      const candidateName = `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim();
      const directorRows = notified.map((recipientUserId) => ({
        recipientUserId,
        category: 'Academic',
        title: 'Director Hiring Approval Required (BR-021)',
        body: `HR Officer submitted ${candidateName} for vacancy "${app.vacancy.title}" for School Director hiring sign-off.`,
      }));
      if (directorRows.length > 0) {
        if (typeof (tx.notification as any).createMany === 'function') {
          await tx.notification.createMany({ data: directorRows });
        } else {
          await Promise.all(directorRows.map((data) => tx.notification.create({ data })));
        }
      }

      await this.audit.log(
        {
          entityType: 'RecruitmentApplication',
          entityId: applicationId,
          eventCategory: 'HR',
          action: 'SUBMITTED_TO_DIRECTOR_FOR_HIRING',
          actorUserId: userId,
          actorCode,
          beforeState: { status: app.status },
          afterState: { status: 'AwaitingDirectorApproval' },
        },
        tx,
      );

      return nextApp;
    });
    this.realtime?.pushNotifications(notified); // after commit

    if (this.mailer && typeof this.mailer.sendDirectorHiringApprovalRequest === 'function') {
      const candidateName = `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim();
      const code = app.applicationCode || applicationId;
      const reviewUrl = `${this.mailer.getSmtpConfig().webBaseUrl.replace(/\/$/, '')}/director/appeals`;
      for (const dir of directors) {
        const dirEmail = (dir.user?.email || dir.user?.person?.primaryEmail || '').trim();
        if (!dirEmail) continue;
        const dirName =
          `${dir.user?.person?.firstName ?? ''} ${dir.user?.person?.lastName ?? ''}`.trim() ||
          dir.user?.username ||
          'School Director';
        void this.mailer
          .sendDirectorHiringApprovalRequest({
            toEmail: dirEmail,
            directorName: dirName,
            candidateName,
            vacancyTitle: app.vacancy.title,
            referenceCode: code,
            reviewUrl,
          })
          .catch(() => undefined);
      }
    }

    const email = app.candidate?.person?.primaryEmail;
    if (this.mailer && email) {
      const code = app.applicationCode || applicationId;
      const raw = await this.mailer.sendRecruitmentStageUpdate({
        toEmail: email,
        applicantName: `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim(),
        applicationCode: code,
        vacancyTitle: app.vacancy.title,
        statusLabel: 'AwaitingDirectorApproval',
        comment:
          comment?.trim() ||
          'Your file has been forwarded to the School Director for final hiring approval.',
        trackingUrl: this.buildTrackerRefUrl(code),
      });
      await this.recordEmailLog({
        recruitmentApplicationId: applicationId,
        recipientEmail: email,
        templateType: 'StageUpdate:AwaitingDirectorApproval',
        stageAtDispatch: 'AwaitingDirectorApproval',
        fallbackSubject: `MAFED Academy — Application ${code} Update: AwaitingDirectorApproval`,
        result: raw,
        triggeredByUserId: userId,
      });
    }

    return updated;
  }

  /**
   * BR-021 & UC-40: Exclusive School Director Final Hiring Approval
   */
  async recordDirectorHiringDecision(
    applicationId: string,
    dto: { decision: 'Approved' | 'Rejected'; reason?: string },
    directorUserId: string,
    actorCode: string,
  ) {
    if (actorCode !== ActorCode.ACT_03) {
      throw Errors.forbidden(
        'Statutory rule BR-021: Only the School Director may approve or reject hiring decisions.',
        'DIRECTOR_HIRING_AUTHORITY_REQUIRED',
      );
    }

    if (!['Approved', 'Rejected'].includes(dto.decision)) {
      throw Errors.validation("Decision must be 'Approved' or 'Rejected'.");
    }

    if (dto.decision === 'Rejected' && (!dto.reason || dto.reason.trim().length < 5)) {
      throw Errors.validation('A documented reason (minimum 5 characters) is required when rejecting a candidate.');
    }

    const [app, hrUsers] = await Promise.all([
      this.prisma.recruitmentApplication.findUnique({
        where: { id: applicationId },
        include: { candidate: { include: { person: true } }, vacancy: true },
      }),
      this.prisma.userRole.findMany({
        where: { revokedAt: null, role: { code: ActorCode.ACT_06 }, user: { status: 'Active' } },
        select: { userId: true },
      }),
    ]);
    if (!app) throw Errors.notFound(`Recruitment application ${applicationId} not found.`);
    const current = normalizeStage(app.status);
    if (!['AwaitingDirectorApproval', 'RecommendedForHiring', 'Selected'].includes(current)) {
      throw Errors.conflict(
        `Application must be in 'AwaitingDirectorApproval' state before Director decision (current: ${current}).`,
      );
    }

    const nextStatus = dto.decision === 'Approved' ? 'Approved' : 'Rejected';
    const notified = await filterRecipientsByPreference(this.prisma, hrUsers.map((h) => h.userId), 'Academic');
    const result = await this.prisma.$transaction(async (tx) => {
      const decisionRecord = await tx.hiringDecision.create({
        data: {
          recruitmentApplicationId: applicationId,
          directorUserId,
          decision: dto.decision,
          reason: dto.reason?.trim() || null,
        },
      });

      const updatedApp = await tx.recruitmentApplication.update({
        where: { id: applicationId },
        data: {
          status: nextStatus,
          ...(dto.decision === 'Rejected' ? { rejectionReason: dto.reason?.trim() || null } : {}),
        },
      });

      await this.recordStatusTransition(
        tx,
        applicationId,
        app.status,
        nextStatus,
        directorUserId,
        actorCode,
        dto.decision === 'Approved'
          ? 'School Director approved hiring recommendation. Ready for HR formal offer issuance.'
          : dto.reason?.trim() || 'Rejected by School Director.',
      );

      const candidateName = `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim();
      if (notified.length > 0) {
        await tx.notification.createMany({
          data: notified.map((recipientUserId) => ({
            recipientUserId,
            category: 'Academic',
            title: `Director Hiring Decision: ${dto.decision}`,
            body: `School Director ${dto.decision.toLowerCase()} hiring dossier for ${candidateName} (${app.vacancy.title}).`,
          })),
        });
      }

      await this.audit.log(
        {
          entityType: 'HiringDecision',
          entityId: decisionRecord.id,
          eventCategory: 'HR',
          action: `DIRECTOR_HIRING_${dto.decision.toUpperCase()}`,
          actorUserId: directorUserId,
          actorCode,
          afterState: {
            applicationId,
            decision: dto.decision,
            nextStatus,
            reason: dto.reason?.trim() || null,
          },
        },
        tx,
      );

      return { decision: decisionRecord, application: updatedApp };
    });
    this.realtime?.pushNotifications(notified); // after commit

    // The candidate email and the HR alert do not depend on each other; both results are in the answer.
    const emailCandidate = async () => {
      const email = app.candidate?.person?.primaryEmail;
      if (!this.mailer || !email) {
        return buildEmailDeliverySummary(undefined, this.mailer?.isConfigured() ?? false);
      }
      const code = app.applicationCode || applicationId;
      const candidateName = `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim();
      const raw =
        dto.decision === 'Approved'
          ? await this.mailer.sendRecruitmentStageUpdate({
            toEmail: email,
            applicantName: candidateName,
            applicationCode: code,
            vacancyTitle: app.vacancy.title,
            statusLabel: 'Approved',
            comment:
              'Your candidacy received School Director approval. HR will issue your formal employment offer shortly.',
            trackingUrl: this.buildTrackerRefUrl(code),
          })
          : await this.mailer.sendRecruitmentRejection({
            toEmail: email,
            applicantName: candidateName,
            applicationCode: code,
            vacancyTitle: app.vacancy.title,
            reason: dto.reason?.trim() || 'Application not approved for hire.',
            trackingUrl: this.buildTrackerRefUrl(code),
          });
      await this.recordEmailLog({
        recruitmentApplicationId: applicationId,
        recipientEmail: email,
        templateType: `DirectorDecision:${nextStatus}`,
        stageAtDispatch: nextStatus,
        fallbackSubject: `MAFED Academy — Application ${code} Decision: ${nextStatus}`,
        result: raw,
        triggeredByUserId: directorUserId,
      });
      return buildEmailDeliverySummary(raw, this.mailer.isConfigured());
    };

    const emailHr = async () => {
      if (!this.mailer) return buildEmailDeliverySummary(undefined, false);
      const code = app.applicationCode || applicationId;
      const candidateName = `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim();
      const hrEmail = this.mailer.getHrRecruitmentEmail();
      const rawHr = await this.mailer.sendHrRecruitmentAlert({
        toEmail: hrEmail,
        title: `Director ${dto.decision === 'Approved' ? 'Approved' : 'Rejected'} ${candidateName} (${code})`,
        lines: [
          `The School Director ${dto.decision === 'Approved' ? 'approved' : 'rejected'} ${candidateName} for "${app.vacancy.title}" (${code}).`,
          dto.decision === 'Approved'
            ? 'Next step: prepare the employment contract and send it to the candidate from the HR Hiring page. No further Director approval is required.'
            : `Reason: ${dto.reason?.trim() || 'Not provided.'}`,
        ],
        actionUrl: this.buildHrHiringUrl(),
        actionLabel: 'Open HR Hiring',
        templateType: `DIRECTOR_DECISION_HR_ALERT`,
        dedupeKey: `director_decision_${applicationId}_${result.decision.id}`,
      });
      await this.recordEmailLog({
        recruitmentApplicationId: applicationId,
        recipientEmail: hrEmail,
        recipientType: 'HR',
        templateType: 'DirectorDecisionHrAlert',
        stageAtDispatch: nextStatus,
        fallbackSubject: `MAFED Academy HR Alert — Director decision (${code})`,
        result: rawHr,
        triggeredByUserId: directorUserId,
      });
      return buildEmailDeliverySummary(rawHr, this.mailer.isConfigured());
    };

    const [emailDelivery, hrEmailDelivery] = await Promise.all([emailCandidate(), emailHr()]);
    return { ...result, emailDelivery, hrEmailDelivery };
  }

  /**
   * HR prepares the employment contract for a Director-approved candidate and sends it to the
   * candidate's registered email with a secure, single-use, time-limited review link.
   * Only the SHA-256 hash of the link token is stored.
   */
  async issueEmploymentOffer(
    applicationId: string,
    dto: {
      salaryEtb: number;
      contractType?: 'Permanent' | 'FixedTerm' | 'Probation';
      startDate: string;
      endDate?: string | null;
      positionTitle?: string;
      benefits?: string;
      workingHours?: string;
      otherTerms?: string;
      expiresInDays?: number;
      notes?: string;
    },
    hrUserId: string,
    actorCode: string,
  ) {
    const salaryEtb = Number(dto.salaryEtb);
    if (!Number.isFinite(salaryEtb) || salaryEtb <= 0) {
      throw Errors.validation('A valid positive monthly salary (ETB) is required for an employment contract.');
    }
    const startDate = new Date(dto.startDate);
    if (!dto.startDate || isNaN(startDate.getTime())) {
      throw Errors.validation('A valid contract start date is required.');
    }

    const contractType = dto.contractType || 'Permanent';
    if (!['Permanent', 'FixedTerm', 'Probation'].includes(contractType)) {
      throw Errors.validation("Employment type must be 'Permanent', 'FixedTerm', or 'Probation'.");
    }
    let endDate: Date | null = null;
    if (contractType !== 'Permanent') {
      endDate = dto.endDate ? new Date(dto.endDate) : null;
      if (!endDate || isNaN(endDate.getTime())) {
        throw Errors.validation(`A contract end date is required for ${contractType} employment.`);
      }
      if (endDate.getTime() <= startDate.getTime()) {
        throw Errors.validation('Contract end date must be after the start date.');
      }
    }
    const clean = (v: unknown, max: number) => {
      const t = typeof v === 'string' ? v.trim() : '';
      if (t.length > max) throw Errors.validation(`Contract text fields are limited to ${max} characters.`);
      return t || null;
    };
    const benefits = clean(dto.benefits, 1000);
    const workingHours = clean(dto.workingHours, 200);
    const otherTerms = clean(dto.otherTerms, 4000);
    const notes = clean(dto.notes, 1000);

    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { id: applicationId },
      include: { vacancy: true, candidate: { include: { person: true } } },
    });
    if (!app) throw Errors.notFound(`Recruitment application ${applicationId} not found.`);
    const current = normalizeStage(app.status);
    if (current !== 'Approved') {
      throw Errors.conflict(
        `An employment contract can only be sent after School Director approval ('Approved'; current: ${current}).`,
        'DIRECTOR_APPROVAL_REQUIRED',
      );
    }
    const email = app.candidate?.person?.primaryEmail?.trim().toLowerCase() || '';
    if (!email) {
      throw Errors.conflict('The candidate has no registered email address for the contract.');
    }

    const department = await this.prisma.department.findUnique({
      where: { id: app.vacancy.departmentId },
      select: { id: true, name: true },
    });
    const positionTitle = clean(dto.positionTitle, 160) || app.vacancy.title;

    const expiresInDays = Math.max(1, Math.min(60, Number(dto.expiresInDays || 14)));
    const offerIssuedAt = new Date();
    const offerExpiresAt = new Date(offerIssuedAt.getTime() + expiresInDays * 86400000);
    const versionNo = (app.offerVersion || 0) + 1;
    const { rawToken, tokenHash } = this.generateToken(expiresInDays * 24);
    const terms: ContractTerms = {
      versionNo,
      positionTitle,
      departmentId: department?.id || null,
      departmentName: department?.name || null,
      contractType: contractType as ContractTerms['contractType'],
      salaryEtb,
      benefits,
      startDate: startDate.toISOString().split('T')[0]!,
      endDate: endDate ? endDate.toISOString().split('T')[0]! : null,
      workingHours,
      otherTerms,
      issuedAt: offerIssuedAt.toISOString(),
      expiresAt: offerExpiresAt.toISOString(),
    };

    const updated = await this.prisma.$transaction(async (tx) => {
      // Conditional update: two HR sessions cannot both issue a contract for one approval.
      const claimed = await tx.recruitmentApplication.updateMany({
        where: { id: applicationId, status: app.status },
        data: {
          status: 'OfferIssued',
          offerSalaryEtb: salaryEtb,
          offerContractType: contractType,
          offerStartDate: startDate,
          offerIssuedAt,
          offerExpiresAt,
          offerRespondedAt: null,
          offerResponseNote: null,
          offerTokenHash: tokenHash,
          offerTokenUsedAt: null,
          offerVersion: versionNo,
          offerTermsJson: terms as unknown as Prisma.InputJsonValue,
          offerAcceptedVersion: null,
        },
      });
      if (claimed.count !== 1) {
        throw Errors.conflict('The contract for this candidate was already sent by another HR session.');
      }

      await this.recordStatusTransition(
        tx,
        applicationId,
        app.status,
        'OfferIssued',
        hrUserId,
        actorCode,
        `Employment contract v${versionNo} sent to ${email} (${contractType}, ${salaryEtb.toLocaleString()} ETB, start ${terms.startDate}${terms.endDate ? `, end ${terms.endDate}` : ''}).${notes ? ` ${notes}` : ''}`,
      );

      await this.audit.log(
        {
          entityType: 'RecruitmentApplication',
          entityId: applicationId,
          eventCategory: 'HR',
          action: 'EMPLOYMENT_CONTRACT_SENT',
          actorUserId: hrUserId,
          actorCode,
          afterState: { status: 'OfferIssued', contract: terms },
        },
        tx,
      );

      return tx.recruitmentApplication.findUniqueOrThrow({ where: { id: applicationId } });
    });

    const emailDelivery = await this.dispatchContractEmail(app, terms, rawToken, offerExpiresAt, hrUserId, false);
    const { offerTokenHash: _hidden, ...application } = updated;
    return { application, contract: terms, ...describeHiringStage(updated.status, offerExpiresAt), emailDelivery };
  }

  /** HR re-sends a contract that is awaiting the candidate: rotates the one-time link. */
  async resendContractOffer(applicationId: string, hrUserId: string, actorCode: string) {
    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { id: applicationId },
      include: { vacancy: true, candidate: { include: { person: true } } },
    });
    if (!app) throw Errors.notFound(`Recruitment application ${applicationId} not found.`);
    if (normalizeStage(app.status) !== 'OfferIssued') {
      throw Errors.conflict('Only a contract awaiting the candidate response can be re-sent.');
    }
    let terms = readContractTerms(app.offerTermsJson);
    if (!terms) {
      // Offer sent before secure contract links existed: snapshot its recorded terms as v1.
      if (!app.offerSalaryEtb || !app.offerStartDate) {
        throw Errors.conflict('This offer has no recorded terms; HR must prepare a new contract.', 'CONTRACT_TERMS_MISSING');
      }
      const department = await this.prisma.department.findUnique({
        where: { id: app.vacancy.departmentId },
        select: { id: true, name: true },
      });
      terms = {
        versionNo: Math.max(1, app.offerVersion || 0),
        positionTitle: app.vacancy.title,
        departmentId: department?.id || null,
        departmentName: department?.name || null,
        contractType: (app.offerContractType || 'Permanent') as ContractTerms['contractType'],
        salaryEtb: Number(app.offerSalaryEtb),
        benefits: null,
        startDate: app.offerStartDate.toISOString().split('T')[0]!,
        endDate: null,
        workingHours: null,
        otherTerms: null,
        issuedAt: (app.offerIssuedAt || new Date()).toISOString(),
        expiresAt: (app.offerExpiresAt || new Date()).toISOString(),
      };
    }
    const now = Date.now();
    const offerExpiresAt =
      app.offerExpiresAt && app.offerExpiresAt.getTime() > now
        ? app.offerExpiresAt
        : new Date(now + 7 * 86400000);
    const hours = Math.max(1, Math.ceil((offerExpiresAt.getTime() - now) / 3600000));
    const { rawToken, tokenHash } = this.generateToken(hours);
    const nextTerms = { ...terms, expiresAt: offerExpiresAt.toISOString() };
    await this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`SELECT id FROM recruitment_application WHERE id = ${applicationId}::uuid FOR UPDATE`;
      }
      const rotated = await tx.recruitmentApplication.updateMany({
        where: { id: applicationId, status: 'OfferIssued', offerTokenUsedAt: null },
        data: {
          offerTokenHash: tokenHash,
          offerExpiresAt,
          offerTermsJson: nextTerms as unknown as Prisma.InputJsonValue,
          offerVersion: nextTerms.versionNo,
        },
      });
      if (rotated.count !== 1) {
        throw Errors.conflict('The candidate has already responded to this contract.');
      }
      await this.audit.log(
        {
          entityType: 'RecruitmentApplication',
          entityId: applicationId,
          eventCategory: 'HR',
          action: 'EMPLOYMENT_CONTRACT_LINK_REISSUED',
          actorUserId: hrUserId,
          actorCode,
          afterState: { versionNo: terms.versionNo, expiresAt: offerExpiresAt.toISOString() },
        },
        tx,
      );
    });
    const emailDelivery = await this.dispatchContractEmail(app, nextTerms, rawToken, offerExpiresAt, hrUserId, true);
    return { applicationId, status: 'OfferIssued', ...describeHiringStage('OfferIssued', offerExpiresAt), emailDelivery };
  }

  private async dispatchContractEmail(
    app: { id: string; applicationCode: string | null; candidate: { person: { firstName: string; lastName: string; primaryEmail: string | null } } },
    terms: ContractTerms,
    rawToken: string,
    expiresAt: Date,
    hrUserId: string,
    isReissue: boolean,
  ) {
    const email = app.candidate.person.primaryEmail?.trim().toLowerCase() || '';
    const linkWarning = this.getEmailLinkWarning();
    if (!this.mailer || !email) {
      return { ...buildEmailDeliverySummary(undefined, this.mailer?.isConfigured() ?? false), linkWarning };
    }
    const code = app.applicationCode || app.id;
    const raw = await this.mailer.sendEmploymentOfferEmail({
      toEmail: email,
      applicantName: `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim(),
      applicationCode: code,
      vacancyTitle: terms.positionTitle,
      departmentName: terms.departmentName || undefined,
      contractType: terms.contractType,
      salaryEtb: terms.salaryEtb,
      startDate: terms.startDate,
      endDate: terms.endDate,
      benefits: terms.benefits,
      versionNo: terms.versionNo,
      expiresAt,
      contractUrl: this.buildContractUrl(rawToken),
      isReissue,
    });
    await this.recordEmailLog({
      recruitmentApplicationId: app.id,
      recipientEmail: email,
      templateType: isReissue ? 'EmploymentContractReissue' : 'EmploymentContract',
      stageAtDispatch: 'OfferIssued',
      fallbackSubject: `Mafed Academy — Employment Contract Offer (${code})`,
      result: raw,
      triggeredByUserId: hrUserId,
    });
    return { ...buildEmailDeliverySummary(raw, this.mailer.isConfigured()), linkWarning };
  }

  async onboardHiredCandidate(
    applicationId: string,
    dto: {
      qualifiedSubjectIds?: string[];
      jobTitle?: string;
      employmentType?: 'Permanent' | 'FixedTerm' | 'Probation';
      salaryEtb?: number;
      hireDate?: string;
      campusAllocation?: string;
    },
    hrUserId: string,
    actorCode: string,
  ) {
    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { id: applicationId },
      include: {
        vacancy: true,
        candidate: {
          include: {
            person: {
              include: { employee: true, userAccount: true },
            },
          },
        },
      },
    });
    if (!app) throw Errors.notFound(`Recruitment application ${applicationId} not found.`);

    const current = normalizeStage(app.status);
    if (current === 'Hired') {
      throw Errors.conflict(
        'A teacher account has already been created for this candidate.',
        'TEACHER_ALREADY_ONBOARDED',
      );
    }
    if (current !== 'OfferAccepted') {
      throw Errors.conflict(
        `Teacher account creation requires an accepted employment contract (current: ${current}).`,
        'CONTRACT_NOT_ACCEPTED',
      );
    }
    // No second Director approval: the Director approved before the contract was sent, and the
    // candidate's acceptance of that contract is the only remaining gate (BR-021 satisfied once).
    const acceptedTerms = readContractTerms(app.offerTermsJson);

    const person = app.candidate.person;
    if (person.employee) {
      throw Errors.conflict(
        `Employee record already exists for this candidate (${person.employee.employeeCode}).`,
      );
    }
    if (person.userAccount) {
      throw Errors.conflict('A UserAccount already exists for this person.');
    }

    const email = person.primaryEmail?.trim().toLowerCase() || '';
    if (!email || !email.includes('@')) {
      throw Errors.validation('Candidate email is required to provision a teacher account.');
    }

    const [existingEmailAccount, teacherRole, dept] = await Promise.all([
      this.prisma.userAccount.findFirst({
        where: { email },
        select: { id: true, username: true },
      }),
      this.prisma.role.findUnique({
        where: { code: ActorCode.ACT_08 },
      }),
      this.prisma.department.findUnique({
        where: { id: app.vacancy.departmentId },
        select: { id: true, name: true },
      }),
    ]);
    if (existingEmailAccount) {
      throw Errors.conflict(`User account already exists with email ${email}.`);
    }
    if (!teacherRole) {
      throw Errors.notFound('System role ACT-08 (Teacher) is not seeded in the database.');
    }

    const qualifiedSubjectIds =
      dto.qualifiedSubjectIds && dto.qualifiedSubjectIds.length > 0
        ? dto.qualifiedSubjectIds
        : app.vacancy.subjectId
          ? [app.vacancy.subjectId]
          : [];

    // The employment contract is created from the exact terms the candidate accepted.
    const acceptedStart = acceptedTerms?.startDate
      ? new Date(acceptedTerms.startDate)
      : app.offerStartDate || null;
    const hireDate = dto.hireDate ? new Date(dto.hireDate) : acceptedStart || new Date();
    if (isNaN(hireDate.getTime())) {
      throw Errors.validation('A valid hire date is required.');
    }
    // Job title: an explicit HR value must fit; otherwise reuse the vacancy title, fitted to the column.
    const requestedJobTitle = dto.jobTitle?.replace(/\s+/g, ' ').trim() || '';
    if (requestedJobTitle.length > EMPLOYEE_JOB_TITLE_MAX) {
      throw Errors.validation(`Job title must be at most ${EMPLOYEE_JOB_TITLE_MAX} characters.`);
    }
    const jobTitle =
      requestedJobTitle || deriveJobTitleFromVacancy(app.vacancy.title) || 'Teacher';
    const contractType = (acceptedTerms?.contractType || app.offerContractType || 'Permanent') as string;
    const salaryEtb = Number(acceptedTerms?.salaryEtb ?? app.offerSalaryEtb);
    if (!Number.isFinite(salaryEtb) || salaryEtb <= 0) {
      throw Errors.conflict('The accepted contract has no valid salary on record.', 'CONTRACT_TERMS_MISSING');
    }
    const contractEndDate = acceptedTerms?.endDate ? new Date(acceptedTerms.endDate) : null;
    const ttlHours = getTemporaryPasswordTtlHours();
    const { rawToken, tokenHash, expiresAt } = this.generateToken(ttlHours);
    const temporaryPassword = generateTemporaryPassword();
    const temporaryPasswordHash = this.passwordService
      ? await this.passwordService.hash(temporaryPassword)
      : await new PasswordService().hash(temporaryPassword);

    const onboarded = await this.prisma.$transaction(async (tx) => {
      // Atomically claim the accepted application so double-clicks / concurrent HR sessions
      // cannot create a second Employee, Teacher account or contract.
      const claim = await tx.recruitmentApplication.updateMany({
        where: { id: applicationId, status: 'OfferAccepted', hiredEmployeeId: null },
        data: { status: 'Hired' },
      });
      if (claim.count !== 1) {
        throw Errors.conflict(
          'This candidate is already being onboarded or has already been onboarded.',
          'TEACHER_ALREADY_ONBOARDED',
        );
      }
      const year = new Date().getFullYear();
      const employeeCode = await nextEmployeeCode(tx);

      const usernameSlug = `${person.firstName}.${person.lastName}`
        .toLowerCase()
        .replace(/[^a-z0-9.]/g, '')
        .slice(0, 40) || 'teacher';
      const username = await nextFreeUsername(tx, usernameSlug);

      const employee = await tx.employee.create({
        data: {
          personId: person.id,
          employeeCode,
          departmentId: app.vacancy.departmentId,
          jobTitle,
          employmentStatus: 'Active',
          registrationSource: 'Recruitment',
          teachingMajor: app.teachingMajor || app.vacancy.requiredMajor || null,
          qualifiedSubjectIdsJson: qualifiedSubjectIds,
          hireDate,
        },
        include: { person: true },
      });

      await tx.employmentContract.create({
        data: {
          employeeId: employee.id,
          versionNo: 1,
          contractType,
          startDate: hireDate,
          endDate: contractType === 'Permanent' ? null : contractEndDate,
          salaryEtb,
          status: 'Active',
        },
      });

      if (app.candidate.qualificationSummary) {
        await tx.employeeCredential.create({
          data: {
            employeeId: employee.id,
            qualificationName: fitColumnText(app.candidate.qualificationSummary, CREDENTIAL_QUALIFICATION_MAX),
            institutionName: 'Verified during MAFED Recruitment',
            graduationYear: year - Math.max(1, app.experienceYears),
            moeEquivalenceCertified: app.qualificationsVerified,
            documentFileId: app.candidate.cvFileId,
            status: app.qualificationsVerified ? 'Verified' : 'PendingVerification',
            ...(app.qualificationsVerified
              ? { verifiedByUserId: hrUserId, verifiedAt: new Date() }
              : {}),
          },
        });
      }

      // Provision UserAccount in PendingActivation with a single-use expiring setup link (never plaintext password in email).
      const userAccount = await tx.userAccount.create({
        data: {
          personId: person.id,
          username,
          email,
          phone: person.primaryPhone || null,
          passwordHash: temporaryPasswordHash,
          status: 'PendingActivation',
          mustChangePassword: false,
          activatedAt: null,
          department: dept?.name || null,
          createdByUserId: hrUserId,
        },
      });

      await tx.userRole.create({
        data: {
          userId: userAccount.id,
          roleId: teacherRole.id,
          assignedByUserId: hrUserId,
        },
      });

      await tx.activationToken.create({
        data: {
          userId: userAccount.id,
          purpose: 'Activation',
          channel: 'Email',
          tokenHash,
          expiresAt,
        },
      });

      const updatedApp = await tx.recruitmentApplication.update({
        where: { id: applicationId },
        data: {
          status: 'Hired',
          hiredEmployeeId: employee.id,
        },
      });

      await this.recordStatusTransition(
        tx,
        applicationId,
        app.status,
        'Hired',
        hrUserId,
        actorCode,
        `HR created teacher account after contract acceptance (v${app.offerAcceptedVersion ?? app.offerVersion ?? 1}): ${employeeCode}, username ${username} (PendingActivation, single-use setup link issued). No second Director approval required.`,
      );

      // Auto-close vacancy if all openings are now filled
      const hiredCount = await tx.recruitmentApplication.count({
        where: { vacancyId: app.vacancyId, status: 'Hired' },
      });
      if (hiredCount >= app.vacancy.openingsCount) {
        await tx.vacancy.update({
          where: { id: app.vacancyId },
          data: { status: 'Closed' },
        });
        if (app.vacancy.publishedAnnouncementId) {
          await tx.announcement.update({
            where: { id: app.vacancy.publishedAnnouncementId },
            data: { status: 'Withdrawn' },
          });
        }
      }

      await this.audit.log(
        {
          entityType: 'Employee',
          entityId: employee.id,
          eventCategory: 'HR',
          action: 'RECRUITMENT_CANDIDATE_ONBOARDED',
          actorUserId: hrUserId,
          actorCode,
          afterState: {
            employeeCode,
            userAccountId: userAccount.id,
            username,
            applicationId,
            roleCode: ActorCode.ACT_08,
            accountStatus: 'PendingActivation',
            mustChangePassword: false,
          },
        },
        tx,
      );

      return { employee, userAccount, updatedApp };
    }, { maxWait: 10000, timeout: 30000 }).catch((err: unknown) => {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw Errors.conflict(
          'A teacher record or account already exists for this candidate (duplicate prevented).',
          'TEACHER_ALREADY_ONBOARDED',
        );
      }
      throw err;
    });

    const recipientName = `${person.firstName} ${person.lastName}`.trim();
    const rawEmail = this.mailer
      ? await this.mailer.sendActivationInvite({
        toEmail: email,
        fullName: recipientName,
        username: onboarded.userAccount.username,
        roleTitle: 'Teacher',
        activationToken: rawToken,
        expiresAt,
        purpose: 'Activation',
      })
      : undefined;

    const emailDelivery = {
      ...buildEmailDeliverySummary(rawEmail, this.mailer?.isConfigured() ?? false),
      linkWarning: this.getEmailLinkWarning(),
    };
    await this.recordEmailLog({
      recruitmentApplicationId: applicationId,
      recipientEmail: email,
      templateType: 'TeacherAccountSetup',
      stageAtDispatch: 'Hired',
      fallbackSubject: 'Mafed Academy — Activate Your Teacher Account',
      result: rawEmail,
      triggeredByUserId: hrUserId,
    });

    const notif = await this.prisma.notification.create({
      data: {
        recipientUserId: onboarded.userAccount.id,
        category: 'Security',
        title: 'Teacher Account Setup Link Issued',
        body: `Your MAFED Academy employee profile (${onboarded.employee.employeeCode}) and teacher account (${onboarded.userAccount.username}) have been created. Open your expiring activation email link to set your password and activate your account.`,
      },
    });
    if (typeof (this.prisma as any).notificationDelivery?.create === 'function') {
      await (this.prisma as any).notificationDelivery.create({
        data: {
          notificationId: notif.id,
          channel: 'Email',
          providerMessageId: emailDelivery.messageId || null,
          status: emailDelivery.sent ? 'Delivered' : 'Failed',
        },
      });
    }

    return {
      employee: onboarded.employee,
      userAccountId: onboarded.userAccount.id,
      username: onboarded.userAccount.username,
      email,
      accountStatus: onboarded.userAccount.status,
      mustChangePassword: Boolean(onboarded.userAccount.mustChangePassword),
      assignmentStatus: 'AWAITING_ASSIGNMENT',
      application: onboarded.updatedApp,
      emailDelivery,
      // Email failure never rolls back a valid registration; HR can resend from the Teacher List.
      resendActivationPath: `/hr/employees/${onboarded.employee.id}/resend-activation`,
    };
  }

  async closeApplication(
    applicationId: string,
    comment: string | undefined,
    userId: string,
    actorCode: string,
  ) {
    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { id: applicationId },
    });
    if (!app) throw Errors.notFound(`Recruitment application ${applicationId} not found.`);
    const current = normalizeStage(app.status);
    if (current === 'Hired') {
      throw Errors.conflict('Hired applications cannot be moved to Closed.');
    }
    if (current === 'Closed') {
      throw Errors.conflict('Application is already closed.');
    }

    return await this.prisma.$transaction(async (tx) => {
      const updated = await tx.recruitmentApplication.update({
        where: { id: applicationId },
        data: { status: 'Closed' },
      });
      await this.recordStatusTransition(
        tx,
        applicationId,
        app.status,
        'Closed',
        userId,
        actorCode,
        comment?.trim() || 'Application file closed by HR.',
      );
      await this.audit.log(
        {
          entityType: 'RecruitmentApplication',
          entityId: applicationId,
          eventCategory: 'HR',
          action: 'APPLICATION_CLOSED',
          actorUserId: userId,
          actorCode,
          beforeState: { status: app.status },
          afterState: { status: 'Closed' },
        },
        tx,
      );
      return updated;
    });
  }

  async updateApplicationStatus(
    applicationId: string,
    dto: {
      status: string;
      reason?: string;
      comment?: string;
      internalNotes?: string;
    },
    userId: string,
    actorCode: string,
  ) {
    const requestedStatus = normalizeStage(String(dto.status || '').trim());
    if (!requestedStatus) {
      throw Errors.validation('Target application status is required.');
    }

    if (requestedStatus === 'Rejected') {
      return await this.rejectApplication(
        applicationId,
        {
          reason: dto.reason?.trim() || dto.comment?.trim() || '',
          comment: dto.comment,
        },
        userId,
        actorCode,
      );
    }

    if (requestedStatus === 'AwaitingDirectorApproval') {
      const updated = await this.submitToDirector(applicationId, userId, actorCode, dto.comment);
      return { application: updated };
    }

    if (requestedStatus === 'Closed') {
      const updated = await this.closeApplication(applicationId, dto.comment, userId, actorCode);
      return { application: updated };
    }

    if (requestedStatus === 'InterviewScheduled') {
      throw Errors.validation(
        'Use Schedule Interview to assign interview date, time, and meeting details.',
      );
    }

    if (
      ['Approved', 'OfferIssued', 'OfferAccepted', 'OfferDeclined', 'Hired'].includes(
        requestedStatus,
      )
    ) {
      throw Errors.forbidden(
        `Status '${requestedStatus}' requires the designated Director approval, candidate offer response, or teacher onboarding gate.`,
        'STAGE_GATE_REQUIRED',
      );
    }

    const allowedHrDirectStatuses = new Set([
      'Submitted',
      'UnderReview',
      'Shortlisted',
      'InterviewCompleted',
      'Selected',
      'OnHold',
      'RecommendedForHiring',
    ]);
    if (!allowedHrDirectStatuses.has(requestedStatus)) {
      throw Errors.validation(`Unsupported HR status transition target '${requestedStatus}'.`);
    }

    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { id: applicationId },
      include: {
        vacancy: true,
        candidate: { include: { person: true } },
      },
    });
    if (!app) throw Errors.notFound(`Recruitment application ${applicationId} not found.`);

    const current = normalizeStage(app.status);
    if (['Hired', 'Closed', 'Rejected'].includes(current)) {
      throw Errors.conflict(`Cannot update status from terminal state '${current}'.`);
    }
    if (POST_APPROVAL_STAGES.has(current)) {
      throw Errors.conflict(
        `A Director-approved candidate (current: ${current}) cannot be moved back to an earlier recruitment stage. Continue with the contract or onboarding actions.`,
        'POST_APPROVAL_STAGE_LOCKED',
      );
    }
    if (current === 'AwaitingDirectorApproval' && actorCode !== ActorCode.ACT_03) {
      throw Errors.forbidden(
        'Statutory rule BR-021: Applications awaiting Director approval cannot be modified by HR until Director decision.',
        'DIRECTOR_HIRING_AUTHORITY_REQUIRED',
      );
    }

    const commentText =
      dto.comment?.trim() ||
      (requestedStatus === 'OnHold'
        ? 'Application placed on hold pending staffing review.'
        : requestedStatus === 'Selected'
          ? 'Applicant selected by HR as a finalist.'
          : `Application status updated to ${requestedStatus} by HR.`);

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.recruitmentApplication.update({
        where: { id: applicationId },
        data: {
          status: requestedStatus,
          ...(dto.internalNotes !== undefined
            ? { internalNotes: dto.internalNotes.trim() || null }
            : {}),
        },
      });

      await this.recordStatusTransition(
        tx,
        applicationId,
        app.status,
        requestedStatus,
        userId,
        actorCode,
        commentText,
      );

      await this.audit.log(
        {
          entityType: 'RecruitmentApplication',
          entityId: applicationId,
          eventCategory: 'HR',
          action: 'APPLICATION_STATUS_UPDATED',
          actorUserId: userId,
          actorCode,
          beforeState: { status: app.status },
          afterState: { status: requestedStatus, comment: commentText },
        },
        tx,
      );

      return next;
    });

    let emailDelivery = buildEmailDeliverySummary(undefined, this.mailer?.isConfigured() ?? false);
    const email = app.candidate?.person?.primaryEmail;
    if (this.mailer && email) {
      const code = app.applicationCode || applicationId;
      const raw = await this.mailer.sendRecruitmentStageUpdate({
        toEmail: email,
        applicantName: `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim(),
        applicationCode: code,
        vacancyTitle: app.vacancy.title,
        statusLabel: requestedStatus,
        comment: commentText,
        trackingUrl: this.buildTrackerRefUrl(code),
      });
      emailDelivery = buildEmailDeliverySummary(raw, this.mailer.isConfigured());
      await this.recordEmailLog({
        recruitmentApplicationId: applicationId,
        recipientEmail: email,
        templateType: `StageUpdate:${requestedStatus}`,
        stageAtDispatch: requestedStatus,
        fallbackSubject: `MAFED Academy — Application ${code} Update: ${requestedStatus}`,
        result: raw,
        triggeredByUserId: userId,
      });
    }

    return { application: updated, emailDelivery };
  }

  async communicateWithApplicant(
    applicationId: string,
    dto: { subject: string; message: string },
    hrUserId: string,
    actorCode: string,
  ) {
    const subjectLine = dto.subject?.trim() || '';
    const messageBody = dto.message?.trim() || '';
    if (subjectLine.length < 3 || messageBody.length < 5) {
      throw Errors.validation(
        'Email subject (min 3 characters) and message body (min 5 characters) are required.',
      );
    }

    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { id: applicationId },
      include: {
        vacancy: true,
        candidate: { include: { person: true } },
      },
    });
    if (!app) throw Errors.notFound(`Recruitment application ${applicationId} not found.`);

    const email = app.candidate?.person?.primaryEmail;
    if (!email) {
      throw Errors.conflict('Applicant email address is not on file.');
    }

    let senderName = 'MAFED Academy Human Resources';
    const userRepo = (this.prisma as any).userAccount;
    if (userRepo && typeof userRepo.findUnique === 'function') {
      const sender = await userRepo.findUnique({
        where: { id: hrUserId },
        select: {
          email: true,
          username: true,
          person: { select: { firstName: true, lastName: true } },
        },
      });
      if (sender?.person) {
        senderName = `${sender.person.firstName} ${sender.person.lastName}`.trim();
      } else if (sender?.username) {
        senderName = sender.username;
      }
    }

    const code = app.applicationCode || applicationId;
    const raw = this.mailer
      ? await this.mailer.sendHrDirectApplicantEmail({
        toEmail: email,
        applicantName: `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim(),
        applicationCode: code,
        vacancyTitle: app.vacancy.title,
        subjectLine,
        messageBody,
        senderName,
        trackingUrl: this.buildTrackerRefUrl(code),
      })
      : undefined;

    const emailDelivery = buildEmailDeliverySummary(raw, this.mailer?.isConfigured() ?? false);
    await this.recordEmailLog({
      recruitmentApplicationId: applicationId,
      recipientEmail: email,
      templateType: 'HrDirectCommunication',
      stageAtDispatch: normalizeStage(app.status),
      fallbackSubject: `MAFED Academy HR (${code}) — ${subjectLine}`,
      result: raw,
      triggeredByUserId: hrUserId,
    });

    await this.audit.log({
      entityType: 'RecruitmentApplication',
      entityId: applicationId,
      eventCategory: 'HR',
      action: 'HR_DIRECT_COMMUNICATION_SENT',
      actorUserId: hrUserId,
      actorCode,
      afterState: {
        recipientEmail: email,
        subject: subjectLine,
        deliveryStatus: emailDelivery.status,
      },
    });

    return { applicationId, emailDelivery };
  }

  async resendApplicantNotification(
    applicationId: string,
    dto: { templateType?: string },
    hrUserId: string,
    actorCode: string,
  ) {
    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { id: applicationId },
      include: {
        vacancy: true,
        candidate: { include: { person: true } },
        interviews: { orderBy: { scheduledAt: 'desc' } },
      },
    });
    if (!app) throw Errors.notFound(`Recruitment application ${applicationId} not found.`);

    const email = app.candidate?.person?.primaryEmail;
    if (!email) {
      throw Errors.conflict('Applicant email address is not on file.');
    }

    const code = app.applicationCode || applicationId;
    const canonicalStatus = normalizeStage(app.status);
    const applicantName = `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim();
    const trackingUrl = this.buildTrackerRefUrl(code);
    const latestInterview = app.interviews?.[0];

    let raw: EmailDispatchResult | undefined;
    if (this.mailer) {
      if (canonicalStatus === 'Submitted') {
        raw = await this.mailer.sendRecruitmentApplicationConfirmation({
          toEmail: email,
          applicantName,
          applicationCode: code,
          vacancyTitle: app.vacancy.title,
          trackingUrl,
        });
      } else if (canonicalStatus === 'InterviewScheduled' && latestInterview) {
        raw = await this.mailer.sendInterviewNotification({
          toEmail: email,
          applicantName,
          applicationCode: code,
          vacancyTitle: app.vacancy.title,
          scheduledAt: latestInterview.scheduledAt,
          locationOrLink: latestInterview.locationOrLink || undefined,
          notes: latestInterview.interviewNotes || undefined,
          isReschedule: false,
          trackingUrl,
        });
      } else if (canonicalStatus === 'Rejected') {
        raw = await this.mailer.sendRecruitmentRejection({
          toEmail: email,
          applicantName,
          applicationCode: code,
          vacancyTitle: app.vacancy.title,
          reason: app.rejectionReason || undefined,
          trackingUrl,
        });
      } else if (canonicalStatus === 'OfferIssued') {
        return await this.resendContractOffer(applicationId, hrUserId, actorCode);
      } else {
        raw = await this.mailer.sendRecruitmentStageUpdate({
          toEmail: email,
          applicantName,
          applicationCode: code,
          vacancyTitle: app.vacancy.title,
          statusLabel: canonicalStatus,
          comment:
            dto.templateType?.trim() ||
            `Current status update for application ${code}: ${canonicalStatus}.`,
          trackingUrl,
        });
      }
    }

    const emailDelivery = buildEmailDeliverySummary(raw, this.mailer?.isConfigured() ?? false);
    await this.recordEmailLog({
      recruitmentApplicationId: applicationId,
      recipientEmail: email,
      templateType: `ManualResend:${canonicalStatus}`,
      stageAtDispatch: canonicalStatus,
      fallbackSubject: `MAFED Academy — Application ${code} Status: ${canonicalStatus}`,
      result: raw,
      triggeredByUserId: hrUserId,
    });

    await this.audit.log({
      entityType: 'RecruitmentApplication',
      entityId: applicationId,
      eventCategory: 'HR',
      action: 'RECRUITMENT_NOTIFICATION_RESENT',
      actorUserId: hrUserId,
      actorCode,
      afterState: {
        status: canonicalStatus,
        recipientEmail: email,
        deliveryStatus: emailDelivery.status,
      },
    });

    return { applicationId, status: canonicalStatus, emailDelivery };
  }

  async listHiringDocket() {
    const docketStatuses = [
      'RecommendedForHiring',
      'AwaitingDirectorApproval',
      'Approved',
      'OfferIssued',
      'OfferAccepted',
      'OfferDeclined',
      'Hired',
      'Rejected',
    ];
    const filtered = await this.listApplications({ statusIn: docketStatuses });
    return filtered.filter((app) => docketStatuses.includes(app.status));
  }

  async decideLeave(
    leaveId: string,
    dto: {
      decision: 'Approved' | 'Rejected';
      reason?: string;
      substituteEmployeeId?: string;
    },
    reviewerUserId: string,
    actorCode: string,
  ) {
    if (!['Approved', 'Rejected'].includes(dto.decision)) {
      throw Errors.validation("Leave decision must be 'Approved' or 'Rejected'.");
    }
    if (dto.decision === 'Rejected' && (!dto.reason || dto.reason.trim().length < 5)) {
      throw Errors.validation('Denial rationale (minimum 5 characters) is required when rejecting leave.');
    }

    const leave = await this.prisma.leaveRequest.findUnique({
      where: { id: leaveId },
      include: { employee: { include: { person: { include: { userAccount: true } } } } },
    });
    if (!leave) {
      throw Errors.notFound(`Leave request ${leaveId} not found.`);
    }
    if (!['Submitted', 'Pending'].includes(leave.status)) {
      throw Errors.conflict(`Leave request is already finalized (${leave.status}).`);
    }

    const substituteId = dto.substituteEmployeeId || leave.substituteEmployeeId || null;
    if (substituteId) {
      if (substituteId === leave.employeeId) {
        throw Errors.validation('Substitute teacher cannot be the employee requesting leave.');
      }
    }
    const recipientUserId = leave.employee.person.userAccount?.id;
    const [subEmp, notifyEmployee] = await Promise.all([
      substituteId ? this.prisma.employee.findUnique({ where: { id: substituteId } }) : null,
      recipientUserId ? allowsNotification(this.prisma, recipientUserId, 'Academic') : false,
    ]);
    if (substituteId) {
      if (!subEmp) {
        throw Errors.notFound(`Designated substitute employee ${substituteId} not found.`);
      }
      if (subEmp.employmentStatus !== 'Active') {
        throw Errors.validation(`Designated substitute employee must be Active (current status: ${subEmp.employmentStatus}).`);
      }
    }

    const notified: string[] = [];
    const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Addis_Ababa' }).format(new Date());
    const txResult = await this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`SELECT id FROM leave_request WHERE id = ${leaveId}::uuid FOR UPDATE`;
      }
      const moved = await tx.leaveRequest.updateMany({
        where: { id: leaveId, status: { in: ['Submitted', 'Pending'] } },
        data: {
          status: dto.decision,
          reviewedByUserId: reviewerUserId,
          reviewedAt: new Date(),
          substituteEmployeeId: substituteId,
          decisionReason: dto.reason?.trim() || null,
        },
      });
      if (moved.count !== 1) {
        throw Errors.conflict('Leave request was already finalized by another reviewer.');
      }
      const updated = await tx.leaveRequest.findUniqueOrThrow({ where: { id: leaveId } });

      if (dto.decision === 'Approved') {
        const startStr = leave.startDate.toISOString().split('T')[0]!;
        const endStr = leave.endDate.toISOString().split('T')[0]!;
        if (startStr <= todayStr && todayStr <= endStr && leave.employee.employmentStatus === 'Active') {
          await tx.employee.update({
            where: { id: leave.employeeId },
            data: { employmentStatus: 'OnLeave' },
          });
        }
      }

      if (recipientUserId && notifyEmployee) {
        notified.push(recipientUserId);
        await tx.notification.create({
          data: {
            recipientUserId,
            category: 'Academic',
            title: `Leave Request ${dto.decision}`,
            body: `Your ${leave.leaveType} leave request (${leave.startDate.toISOString().split('T')[0]} to ${leave.endDate.toISOString().split('T')[0]}) was ${dto.decision.toLowerCase()}${dto.reason ? `: ${dto.reason.trim()}` : '.'}`,
          },
        });
      }

      await this.outbox.emit(
        OutboxEventType.EV_11_ANNOUNCEMENT_OR_ALERT_PUBLISHED,
        {
          aggregateType: 'LeaveRequest',
          aggregateId: leaveId,
          employeeId: leave.employeeId,
          status: dto.decision,
        },
        tx,
      );

      await this.audit.log(
        {
          entityType: 'LeaveRequest',
          entityId: leaveId,
          eventCategory: 'HR',
          action: `LEAVE_${dto.decision.toUpperCase()}`,
          actorUserId: reviewerUserId,
          actorCode,
          beforeState: { status: leave.status },
          afterState: {
            status: dto.decision,
            substituteEmployeeId: substituteId,
            decisionReason: dto.reason?.trim() || null,
          },
        },
        tx,
      );

      return updated;
    });
    this.realtime?.pushNotifications(notified); // after commit
    const empEmail = (leave.employee.person.userAccount?.email || leave.employee.person.primaryEmail || '').trim();
    if (this.mailer && empEmail && typeof this.mailer.sendLeaveDecisionEmail === 'function') {
      const empName = `${leave.employee.person.firstName ?? ''} ${leave.employee.person.lastName ?? ''}`.trim() || 'Staff Member';
      void this.mailer
        .sendLeaveDecisionEmail({
          toEmail: empEmail,
          recipientName: empName,
          leaveType: leave.leaveType,
          startDate: leave.startDate.toISOString().split('T')[0]!,
          endDate: leave.endDate.toISOString().split('T')[0]!,
          decision: dto.decision,
          reason: dto.reason?.trim() || undefined,
          dedupeKey: `leave_${leaveId}_${dto.decision}`,
        })
        .catch(() => undefined);
    }
    return txResult;
  }

  async listCredentials() {
    const credentials = await this.prisma.employeeCredential.findMany({
      orderBy: { createdAt: 'desc' },
      take: 1000,
      include: {
        employee: { include: { person: true } },
      },
    });

    return credentials.map((c) => {
      const signed = c.documentFileId
        ? this.fileDownload.generateSignedToken(c.documentFileId)
        : null;
      return {
        id: c.id,
        employeeId: c.employeeId,
        employeeCode: c.employee.employeeCode,
        employeeName: `${c.employee.person.firstName} ${c.employee.person.lastName}`.trim(),
        qualificationName: c.qualificationName,
        institutionName: c.institutionName,
        graduationYear: c.graduationYear,
        moeEquivalenceCertified: c.moeEquivalenceCertified,
        documentFileId: c.documentFileId,
        downloadUrl: signed
          ? `/api/v1/files/${c.documentFileId}/download?token=${signed.token}&expiresAt=${signed.expiresAt}`
          : null,
        status:
          c.status === 'Verified'
            ? 'Verified'
            : c.status === 'Rejected'
              ? 'Rejected'
              : 'Pending Verification',
        rawStatus: c.status,
        verifiedAt: c.verifiedAt ? c.verifiedAt.toISOString().split('T')[0] : null,
      };
    });
  }

  async createCredential(
    dto: {
      employeeId: string;
      qualificationName: string;
      institutionName: string;
      graduationYear: number;
      moeEquivalenceCertified?: boolean;
      documentFileId?: string;
    },
    userId: string,
    actorCode: string,
  ) {
    if (!dto.employeeId || !dto.qualificationName?.trim() || !dto.institutionName?.trim()) {
      throw Errors.validation('Employee, qualification name, and institution name are required.');
    }
    const year = Number(dto.graduationYear);
    if (isNaN(year) || year < 1950 || year > new Date().getFullYear() + 1) {
      throw Errors.validation('Valid graduation year is required.');
    }

    const emp = await this.prisma.employee.findUnique({ where: { id: dto.employeeId } });
    if (!emp) throw Errors.notFound(`Employee ${dto.employeeId} not found.`);

    const created = await this.prisma.employeeCredential.create({
      data: {
        employeeId: dto.employeeId,
        qualificationName: dto.qualificationName.trim(),
        institutionName: dto.institutionName.trim(),
        graduationYear: year,
        moeEquivalenceCertified: Boolean(dto.moeEquivalenceCertified),
        documentFileId: dto.documentFileId || null,
        status: 'PendingVerification',
      },
    });

    await this.audit.log({
      entityType: 'EmployeeCredential',
      entityId: created.id,
      eventCategory: 'HR',
      action: 'EMPLOYEE_CREDENTIAL_RECORDED',
      actorUserId: userId,
      actorCode,
      afterState: {
        employeeId: dto.employeeId,
        qualificationName: created.qualificationName,
      },
    });

    return created;
  }

  async verifyCredential(
    credentialId: string,
    dto: { status?: 'Verified' | 'Rejected'; moeEquivalenceCertified?: boolean },
    userId: string,
    actorCode: string,
  ) {
    const existing = await this.prisma.employeeCredential.findUnique({
      where: { id: credentialId },
    });
    if (!existing) throw Errors.notFound(`Credential ${credentialId} not found.`);

    const nextStatus = dto.status === 'Rejected' ? 'Rejected' : 'Verified';
    const updated = await this.prisma.employeeCredential.update({
      where: { id: credentialId },
      data: {
        status: nextStatus,
        moeEquivalenceCertified:
          dto.moeEquivalenceCertified !== undefined
            ? Boolean(dto.moeEquivalenceCertified)
            : nextStatus === 'Verified',
        verifiedByUserId: userId,
        verifiedAt: new Date(),
      },
    });

    await this.audit.log({
      entityType: 'EmployeeCredential',
      entityId: credentialId,
      eventCategory: 'HR',
      action: `CREDENTIAL_${nextStatus.toUpperCase()}`,
      actorUserId: userId,
      actorCode,
      beforeState: { status: existing.status },
      afterState: {
        status: nextStatus,
        moeEquivalenceCertified: updated.moeEquivalenceCertified,
      },
    });

    return updated;
  }
}
