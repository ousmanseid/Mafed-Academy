import { Injectable, Logger, Optional } from '@nestjs/common';
import { resolvePublicWebBaseUrl } from '../common/public-web-url.js';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { ActorCode, Errors } from '@mafed/shared';
import { normalizePhoneOnWrite } from '../common/phone-input.js';
import { PrismaService } from '../database/prisma.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { FileValidationService } from '../storage/file-validation.service.js';
import { ClamavScannerService } from '../storage/clamav-scanner.service.js';
import { PrivateStorageAdapter } from '../storage/private-storage.adapter.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import {
  buildEmailDeliverySummary,
  describeHiringStage,
  getHrRecruitmentEmail,
  nextApplicationCode,
  normalizeStage,
  parseStringList,
  readContractTerms,
} from './recruitment-helpers.js';
import type { EmailDispatchResult } from '../iam/iam-mailer.service.js';
import { filterRecipientsByPreference } from '../notification-preferences/notification-preference.policy.js';

export interface PublicDocumentUploadDto {
  documentLabel?: string;
  originalFilename: string;
  mimeType: string;
  contentBase64: string;
}

export interface SubmitPublicApplicationDto {
  firstName: string;
  middleName?: string;
  lastName: string;
  gender?: string;
  email: string;
  phone: string;
  qualificationSummary: string;
  teachingMajor: string;
  experienceYears?: number;
  personalSummary?: string;
  documents: PublicDocumentUploadDto[];
}

@Injectable()
export class PublicRecruitmentService {
  private readonly logger = new Logger(PublicRecruitmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly fileValidation: FileValidationService,
    private readonly clamav: ClamavScannerService,
    private readonly storage: PrivateStorageAdapter,
    @Optional() private readonly mailer?: IamMailerService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private generateTrackingToken(): { rawToken: string; tokenHash: string } {
    const rawToken = randomBytes(32).toString('hex');
    return { rawToken, tokenHash: this.hashToken(rawToken) };
  }

  private getWebBaseUrl(): string {
    return resolvePublicWebBaseUrl().url;
  }

  async listPublicVacancies() {
    const [vacancies, departments, subjects] = await Promise.all([
      this.prisma.vacancy.findMany({
        where: { status: { in: ['Published', 'Open'] } },
        orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.department.findMany({ select: { id: true, name: true, code: true } }),
      this.prisma.subject.findMany({ select: { id: true, name: true, code: true } }),
    ]);

    const deptMap = new Map(departments.map((d) => [d.id, d]));
    const subjectMap = new Map(subjects.map((s) => [s.id, s]));

    return vacancies.map((v) => {
      const dept = deptMap.get(v.departmentId);
      const subject = v.subjectId ? subjectMap.get(v.subjectId) : null;
      return {
        id: v.id,
        vacancyCode: v.vacancyCode || `VAC-${v.id.slice(0, 8).toUpperCase()}`,
        title: v.title,
        departmentId: v.departmentId,
        departmentName: dept?.name || 'Academic Department',
        subjectId: v.subjectId,
        subjectName: subject?.name || null,
        requiredMajor: v.requiredMajor || subject?.name || null,
        qualificationRequired: v.qualificationRequired || 'B.Ed / B.Sc + PGDT or Equivalent',
        experienceRequired: v.experienceRequired || null,
        requiredDocuments: parseStringList(v.requiredDocumentsJson),
        eligibilityRequirements: v.eligibilityRequirements || null,
        openingsCount: v.openingsCount,
        opensAt: (v.opensAt || v.createdAt).toISOString().split('T')[0],
        closesAt: v.closesAt.toISOString().split('T')[0],
        isOpenForApplications: new Date() <= v.closesAt,
        publishedAt: v.publishedAt ? v.publishedAt.toISOString().split('T')[0] : null,
        status: v.status,
      };
    });
  }

  async getPublicVacancy(vacancyId: string) {
    const vacancy = await this.prisma.vacancy.findUnique({ where: { id: vacancyId } });
    if (!vacancy || !['Published', 'Open'].includes(vacancy.status)) {
      throw Errors.notFound('This teacher vacancy is not currently published or open.');
    }

    const [department, subject] = await Promise.all([
      this.prisma.department.findUnique({
        where: { id: vacancy.departmentId },
        select: { id: true, name: true, code: true },
      }),
      vacancy.subjectId
        ? this.prisma.subject.findUnique({
            where: { id: vacancy.subjectId },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve(null),
    ]);

    return {
      id: vacancy.id,
      vacancyCode: vacancy.vacancyCode || `VAC-${vacancy.id.slice(0, 8).toUpperCase()}`,
      title: vacancy.title,
      departmentId: vacancy.departmentId,
      departmentName: department?.name || 'Academic Department',
      subjectId: vacancy.subjectId,
      subjectName: subject?.name || null,
      requiredMajor: vacancy.requiredMajor || subject?.name || null,
      qualificationRequired: vacancy.qualificationRequired || 'B.Ed / B.Sc + PGDT or Equivalent',
      experienceRequired: vacancy.experienceRequired || null,
      requiredDocuments: parseStringList(vacancy.requiredDocumentsJson),
      eligibilityRequirements: vacancy.eligibilityRequirements || null,
      openingsCount: vacancy.openingsCount,
      opensAt: (vacancy.opensAt || vacancy.createdAt).toISOString().split('T')[0],
      closesAt: vacancy.closesAt.toISOString().split('T')[0],
      isOpenForApplications:
        (!vacancy.opensAt || new Date() >= vacancy.opensAt) && new Date() <= vacancy.closesAt,
      publishedAt: vacancy.publishedAt ? vacancy.publishedAt.toISOString().split('T')[0] : null,
      status: vacancy.status,
    };
  }

  async submitPublicApplication(vacancyId: string, dto: SubmitPublicApplicationDto) {
    const vacancy = await this.prisma.vacancy.findUnique({ where: { id: vacancyId } });
    if (!vacancy || !['Published', 'Open'].includes(vacancy.status)) {
      throw Errors.notFound('Published vacancy not found.');
    }

    const now = new Date();
    if (vacancy.opensAt && now < vacancy.opensAt) {
      throw Errors.conflict(
        `Applications for this vacancy open on ${vacancy.opensAt.toISOString().split('T')[0]}.`,
      );
    }
    if (now > vacancy.closesAt) {
      throw Errors.conflict('The application deadline for this vacancy has passed.');
    }

    const email = dto?.email?.trim().toLowerCase() || '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw Errors.validation('A valid applicant email address is required.');
    }

    const firstName = dto?.firstName?.trim() || '';
    const lastName = dto?.lastName?.trim() || '';
    const phone = normalizePhoneOnWrite(dto?.phone, { required: true, label: 'Contact phone number' });
    const qualificationSummary = dto?.qualificationSummary?.trim() || '';
    const teachingMajor = dto?.teachingMajor?.trim() || '';
    if (firstName.length < 2 || lastName.length < 2) {
      throw Errors.validation('First and last name are required.');
    }
    if (!qualificationSummary || !teachingMajor) {
      throw Errors.validation('Academic qualification and teaching major are required.');
    }

    const docsInput = Array.isArray(dto?.documents) ? dto.documents : [];
    if (docsInput.length === 0) {
      throw Errors.validation('At least one supporting document (e.g., CV or degree certificate) must be uploaded.');
    }

    const experienceYears = Math.max(0, Number(dto?.experienceYears || 0));
    if (Number.isNaN(experienceYears) || experienceYears > 60) {
      throw Errors.validation('Experience years must be a valid non-negative number.');
    }

    // Validate and scan every uploaded document before persisting anything
    const validatedDocs: Array<{
      label: string;
      buffer: Buffer;
      mimeType: string;
      originalName: string;
    }> = [];
    for (const item of docsInput) {
      if (!item?.contentBase64 || !item?.originalFilename || !item?.mimeType) {
        throw Errors.validation('Each uploaded document must include file name, MIME type, and file bytes.');
      }
      const cleanBase64 = item.contentBase64.includes(',')
        ? item.contentBase64.split(',').pop() || ''
        : item.contentBase64;
      const buffer = Buffer.from(cleanBase64, 'base64');
      const validated = this.fileValidation.validate(buffer, item.mimeType, item.originalFilename);
      await this.clamav.scan(validated.buffer);
      validatedDocs.push({
        label: item.documentLabel?.trim() || item.originalFilename,
        buffer: validated.buffer,
        mimeType: validated.mimeType,
        originalName: validated.originalName,
      });
    }

    // Prevent duplicate applications for the same vacancy and candidate email
    const existingCandidate = await this.prisma.candidate.findFirst({
      where: { person: { primaryEmail: email } },
      include: { person: true },
    });
    if (existingCandidate) {
      const dup = await this.prisma.recruitmentApplication.findUnique({
        where: {
          vacancyId_candidateId: {
            vacancyId,
            candidateId: existingCandidate.id,
          },
        },
      });
      if (dup) {
        throw Errors.conflict(
          `An application (${dup.applicationCode || dup.id}) has already been submitted with this email for this vacancy.`,
          'DUPLICATE_VACANCY_APPLICATION',
        );
      }
    }

    const savedFiles = await Promise.all(
      validatedDocs.map(async (d) => ({
        ...d,
        stored: await this.storage.save(d.buffer, d.originalName),
      })),
    );

    const { rawToken, tokenHash } = this.generateTrackingToken();
    const [notified, applicationCode] = await Promise.all([
      this.prisma.userRole
        .findMany({
          where: { revokedAt: null, role: { code: ActorCode.ACT_06 }, user: { status: 'Active' } },
          select: { userId: true },
        })
        .then((hrUsers) =>
          filterRecipientsByPreference(this.prisma, hrUsers.map((h) => h.userId), 'Announcement'),
        ),
      nextApplicationCode(this.prisma),
    ]);

    // Anyone can type any e-mail address here, so this form never changes a person who already exists (their phone
    // number also receives password codes). A different name or phone is noted on the application for HR.
    const known = existingCandidate?.person;
    const typedName = [firstName, dto.middleName?.trim(), lastName].filter(Boolean).join(' ');
    const knownName = [known?.firstName, known?.middleName, known?.lastName].filter(Boolean).join(' ');
    const contactNote =
      known && (knownName.toLowerCase() !== typedName.toLowerCase() || known.primaryPhone !== phone)
        ? `Written on this application: ${typedName}, ${phone}. The record already on file was not changed.`
        : null;

    const created = await this.prisma.$transaction(async (tx) => {
      const person = known
        ? known
        : await tx.person.create({
            data: {
              firstName,
              middleName: dto.middleName?.trim() || '',
              lastName,
              gender: dto.gender?.trim() || 'UNSPECIFIED',
              primaryPhone: phone,
              primaryEmail: email,
            },
          });

      const attachmentsMeta = savedFiles.map((file) => ({
        documentFileId: randomUUID() as string,
        label: file.label,
        originalFilename: file.originalName,
        mimeType: file.mimeType as string,
      }));
      if (savedFiles.length > 0) {
        await tx.documentFile.createMany({
          data: savedFiles.map((file, i) => ({
            id: attachmentsMeta[i]!.documentFileId,
            storageKey: file.stored.storageKey,
            originalFilename: file.originalName,
            mimeType: file.mimeType,
            byteSize: BigInt(file.stored.sizeBytes),
            sha256Hex: file.stored.sha256Checksum,
            scanStatus: 'Clean',
            uploadedByUserId: person.id,
          })),
        });
      }

      const primaryCvId = attachmentsMeta[0]?.documentFileId;
      if (!primaryCvId) {
        // candidate.cv_file_id is NOT NULL in the database; at least one document is validated above.
        throw Errors.validation('At least one supporting document (e.g., CV or degree certificate) must be uploaded.');
      }

      const candidate = existingCandidate
        ? await tx.candidate.update({
            where: { id: existingCandidate.id },
            data: {
              cvFileId: primaryCvId || existingCandidate.cvFileId,
              qualificationSummary,
            },
          })
        : await tx.candidate.create({
            data: {
              personId: person.id,
              cvFileId: primaryCvId,
              qualificationSummary,
            },
          });

      const application = await tx.recruitmentApplication.create({
        data: {
          applicationCode,
          vacancyId,
          candidateId: candidate.id,
          status: 'Submitted',
          experienceYears,
          teachingMajor,
          personalSummary: dto.personalSummary?.trim() || null,
          ...(contactNote ? { internalNotes: contactNote } : {}),
          attachmentsJson: attachmentsMeta,
          trackingTokenHash: tokenHash,
        },
      });

      await tx.recruitmentStatusHistory.create({
        data: {
          recruitmentApplicationId: application.id,
          fromStatus: null,
          toStatus: 'Submitted',
          changedByUserId: null,
          changedByActorCode: 'PUBLIC_APPLICANT',
          comment: 'Online public application submitted with verified supporting documents.',
        },
      });

      const applicantName = `${firstName} ${lastName}`.trim();
      if (notified.length > 0) {
        await tx.notification.createMany({
          data: notified.map((recipientUserId) => ({
            recipientUserId,
            category: 'Announcement',
            title: `New Teacher Application: ${vacancy.title}`,
            body: `${applicantName} submitted application ${applicationCode} for "${vacancy.title}".`,
          })),
        });
      }

      await this.audit.log(
        {
          entityType: 'RecruitmentApplication',
          entityId: application.id,
          eventCategory: 'HR',
          action: 'PUBLIC_APPLICATION_SUBMITTED',
          actorCode: 'PUBLIC_APPLICANT',
          afterState: {
            applicationCode,
            vacancyId,
            email,
            teachingMajor,
            attachmentsCount: attachmentsMeta.length,
          },
        },
        tx,
      );

      return { application, candidate, person, attachmentsMeta };
    }, { maxWait: 10000, timeout: 30000 });
    this.realtime?.pushNotifications(notified); // after commit

    const trackingUrl = `${this.getWebBaseUrl()}/vacancies/track?token=${encodeURIComponent(rawToken)}`;
    const applicantName = `${firstName} ${lastName}`.trim();
    const hrRecipientEmail = this.mailer?.getHrRecruitmentEmail() || getHrRecruitmentEmail();
    const hrReviewUrl = `${this.getWebBaseUrl()}/hr/candidates?applicationId=${encodeURIComponent(created.application.id)}`;
    // Both results are part of the answer; the two messages do not depend on each other.
    const [rawEmailResult, rawHrAlertResult] = await Promise.all([
      this.mailer?.sendRecruitmentApplicationConfirmation({
        toEmail: email,
        applicantName,
        applicationCode,
        vacancyTitle: vacancy.title,
        trackingUrl,
      }),
      this.mailer?.sendNewApplicationAlertToHr({
        toEmail: hrRecipientEmail,
        applicantName,
        applicantEmail: email,
        applicantPhone: phone,
        applicationCode,
        vacancyTitle: vacancy.title,
        teachingMajor,
        experienceYears,
        reviewUrl: hrReviewUrl,
      }),
    ]);
    const emailDelivery = buildEmailDeliverySummary(
      rawEmailResult,
      this.mailer?.isConfigured() ?? false,
    );
    const hrAlertDelivery = buildEmailDeliverySummary(
      rawHrAlertResult,
      this.mailer?.isConfigured() ?? false,
    );
    await Promise.all([
      this.recordRecruitmentEmailLog({
        recruitmentApplicationId: created.application.id,
        recipientEmail: email,
        recipientType: 'Applicant',
        templateType: 'ApplicationConfirmation',
        stageAtDispatch: 'Submitted',
        fallbackSubject: `MAFED Academy — Teaching Application Received (${applicationCode})`,
        result: rawEmailResult,
      }),
      this.recordRecruitmentEmailLog({
        recruitmentApplicationId: created.application.id,
        recipientEmail: hrRecipientEmail,
        recipientType: 'HR',
        templateType: 'HrNewApplicationAlert',
        stageAtDispatch: 'Submitted',
        fallbackSubject: `MAFED HR Alert — New Application ${applicationCode}: ${vacancy.title}`,
        result: rawHrAlertResult,
      }),
    ]);

    return {
      applicationId: created.application.id,
      applicationCode,
      vacancyId: vacancy.id,
      vacancyTitle: vacancy.title,
      status: created.application.status,
      trackingToken: rawToken,
      trackingPath: `/vacancies/track?token=${encodeURIComponent(rawToken)}`,
      submittedAt: created.application.submittedAt.toISOString(),
      lastUpdatedAt:
        created.application.updatedAt?.toISOString() ||
        created.application.submittedAt.toISOString(),
      hrContactEmail: hrRecipientEmail,
      emailDelivery,
      hrAlertDelivery,
    };
  }

  private async recordRecruitmentEmailLog(params: {
    recruitmentApplicationId: string;
    recipientEmail: string;
    recipientType: 'Applicant' | 'HR';
    templateType: string;
    stageAtDispatch: string;
    fallbackSubject: string;
    result?: EmailDispatchResult | null;
    triggeredByUserId?: string;
  }): Promise<void> {
    const repo = (this.prisma as any).recruitmentEmailLog;
    if (!repo || typeof repo.create !== 'function') return;
    try {
      const hrEmail = this.mailer?.getHrRecruitmentEmail() || getHrRecruitmentEmail();
      await repo.create({
        data: {
          recruitmentApplicationId: params.recruitmentApplicationId,
          recipientEmail: params.recipientEmail,
          recipientType: params.recipientType,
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

  private async formatTrackedApplication(app: any) {
    const dept = await this.prisma.department.findUnique({
      where: { id: app.vacancy.departmentId },
      select: { name: true },
    });

    const latestInterview = app.interviews?.[0] || null;
    const canonicalStatus = normalizeStage(app.status);
    const historyRows = Array.isArray(app.statusHistory) ? app.statusHistory : [];
    const latestHistoryAt =
      historyRows.length > 0 ? historyRows[historyRows.length - 1].createdAt : null;
    const timestamps = [app.updatedAt, latestHistoryAt, app.submittedAt].filter(
      (d): d is Date => d instanceof Date,
    );
    const lastUpdatedDate =
      timestamps.length > 0
        ? new Date(Math.max(...timestamps.map((d) => d.getTime())))
        : new Date();

    return {
      applicationId: app.id,
      applicationCode: app.applicationCode || `APP-${app.id.slice(0, 8).toUpperCase()}`,
      applicantName: `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim(),
      email: app.candidate.person.primaryEmail,
      vacancyId: app.vacancy.id,
      vacancyCode: app.vacancy.vacancyCode || `VAC-${app.vacancy.id.slice(0, 8).toUpperCase()}`,
      vacancyTitle: app.vacancy.title,
      departmentName: dept?.name || 'Academic Department',
      hrContactEmail: this.mailer?.getHrRecruitmentEmail() || getHrRecruitmentEmail(),
      status: canonicalStatus,
      rawStatus: app.status,
      submittedAt: app.submittedAt.toISOString(),
      lastUpdatedAt: lastUpdatedDate.toISOString(),
      rejectionReason: canonicalStatus === 'Rejected' ? app.rejectionReason : null,
      interview: latestInterview
        ? {
            scheduledAt: latestInterview.scheduledAt.toISOString(),
            locationOrLink: latestInterview.locationOrLink,
            status: latestInterview.status,
          }
        : null,
      offer:
        ['OfferIssued', 'OfferAccepted', 'OfferDeclined', 'Hired'].includes(canonicalStatus)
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
      timeline: historyRows.map((h: any) => ({
        fromStatus: h.fromStatus ? normalizeStage(h.fromStatus) : null,
        toStatus: normalizeStage(h.toStatus),
        comment: h.comment,
        at: h.createdAt.toISOString(),
      })),
    };
  }

  async lookupPublicApplication(dto?: { email?: string; applicationCode?: string }) {
    const email = dto?.email?.trim().toLowerCase() || '';
    const applicationCode = dto?.applicationCode?.trim().toUpperCase() || '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw Errors.validation('A valid applicant email address is required.');
    }
    if (!applicationCode || applicationCode.length < 4) {
      throw Errors.validation('A valid Application Reference ID is required.');
    }

    const app = await this.prisma.recruitmentApplication.findFirst({
      where: {
        applicationCode,
        candidate: {
          person: { primaryEmail: email },
        },
      },
      include: {
        vacancy: true,
        candidate: { include: { person: true } },
        interviews: { orderBy: { scheduledAt: 'desc' } },
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });

    if (!app) {
      throw Errors.notFound(
        'No application matched that email address and application reference ID.',
      );
    }

    return this.formatTrackedApplication(app);
  }

  async trackPublicApplication(rawToken: string) {
    if (!rawToken || rawToken.trim().length < 24) {
      throw Errors.validation('A valid tracking token is required.');
    }

    const tokenHash = this.hashToken(rawToken.trim());
    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { trackingTokenHash: tokenHash },
      include: {
        vacancy: true,
        candidate: { include: { person: true } },
        interviews: { orderBy: { scheduledAt: 'desc' } },
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });

    if (!app) {
      throw Errors.notFound('No recruitment application matched the provided tracking link.');
    }

    return this.formatTrackedApplication(app);
  }

  async requestPublicTrackingLink(dto?: { email?: string; applicationCode?: string }) {
    const email = dto?.email?.trim().toLowerCase() || '';
    const applicationCode = dto?.applicationCode?.trim().toUpperCase() || '';
    if (!email || !applicationCode) {
      throw Errors.validation('Both applicant email and application reference code are required.');
    }

    const app = await this.prisma.recruitmentApplication.findFirst({
      where: {
        applicationCode,
        candidate: {
          person: { primaryEmail: email },
        },
      },
      include: {
        vacancy: true,
        candidate: { include: { person: true } },
      },
    });

    if (!app) {
      const emailDelivery = buildEmailDeliverySummary(
        undefined,
        this.mailer?.isConfigured() ?? false,
      );
      return {
        requested: true,
        dispatched: false,
        message:
          'If an application matches that email and reference code, a secure tracking link will be emailed.',
        emailDelivery,
      };
    }

    const { rawToken, tokenHash } = this.generateTrackingToken();
    await this.prisma.recruitmentApplication.update({
      where: { id: app.id },
      data: { trackingTokenHash: tokenHash },
    });

    const trackingUrl = `${this.getWebBaseUrl()}/vacancies/track?token=${encodeURIComponent(rawToken)}`;
    const applicantName = `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim();

    const rawResult = this.mailer
      ? await this.mailer.sendRecruitmentStageUpdate({
          toEmail: email,
          applicantName,
          applicationCode: app.applicationCode || applicationCode,
          vacancyTitle: app.vacancy.title,
          statusLabel: normalizeStage(app.status),
          comment: 'Use the secure link below to review your current application status.',
          trackingUrl,
        })
      : undefined;

    const emailDelivery = buildEmailDeliverySummary(
      rawResult,
      this.mailer?.isConfigured() ?? false,
    );

    await this.recordRecruitmentEmailLog({
      recruitmentApplicationId: app.id,
      recipientEmail: email,
      recipientType: 'Applicant',
      templateType: 'TrackingLinkRequest',
      stageAtDispatch: normalizeStage(app.status),
      fallbackSubject: `MAFED Academy — Application ${app.applicationCode || applicationCode} Tracking Link`,
      result: rawResult,
    });

    return {
      requested: true,
      dispatched: emailDelivery.sent,
      message: emailDelivery.sent
        ? 'A fresh secure tracking link has been accepted by the mail server for your registered email address.'
        : emailDelivery.status === 'SMTP_NOT_CONFIGURED'
          ? 'Email service is not configured, so the tracking link email could not be sent.'
          : 'We could not send the tracking link email right now due to a mail delivery error. Please try again shortly.',
      emailDelivery,
    };
  }

  /**
   * Legacy tracker endpoint. Responding to an employment contract now requires the secret,
   * single-use contract token from the candidate's email; email + reference code (both of
   * which can be known to third parties) is no longer accepted.
   */
  async respondToPublicOffer(dto?: {
    token?: string;
    email?: string;
    applicationCode?: string;
    decision?: 'Accept' | 'Decline';
    note?: string;
  }) {
    return await this.respondToContract({
      token: dto?.token || '',
      decision: dto?.decision as 'Accept' | 'Decline',
      note: dto?.note,
    });
  }

  private assertContractTokenShape(rawToken: string) {
    if (!/^[a-f0-9]{64}$/i.test(rawToken)) {
      throw Errors.validation('Use the secure contract link from your email to view or respond to your contract.');
    }
  }

  /** Candidate opens the secure link: returns only their own contract. */
  async getContractByToken(rawTokenInput: string) {
    const rawToken = (rawTokenInput || '').trim();
    this.assertContractTokenShape(rawToken);
    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { offerTokenHash: this.hashToken(rawToken) },
      include: { vacancy: true, candidate: { include: { person: true } } },
    });
    if (!app) {
      throw Errors.notFound('This contract link is invalid or has been replaced by a newer link.');
    }
    const terms = readContractTerms(app.offerTermsJson);
    if (!terms) {
      throw Errors.notFound('This contract link is invalid or has been replaced by a newer link.');
    }
    const stage = normalizeStage(app.status);
    const expired = !!app.offerExpiresAt && app.offerExpiresAt.getTime() < Date.now();
    const responded = !!app.offerTokenUsedAt || stage !== 'OfferIssued';
    const { contractStatus } = describeHiringStage(app.status, app.offerExpiresAt);
    const person = app.candidate.person;
    const maskedEmail = (person.primaryEmail || '').replace(/^(.{2}).*(@.*)$/, '$1***$2');
    return {
      applicationCode: app.applicationCode || `APP-${app.id.slice(0, 8).toUpperCase()}`,
      candidateName: `${person.firstName} ${person.lastName}`.trim(),
      candidateEmail: maskedEmail,
      contract: {
        ...terms,
        versionNo: app.offerVersion || terms.versionNo,
      },
      contractStatus,
      canRespond: !responded && !expired,
      expired,
      respondedAt: app.offerRespondedAt ? app.offerRespondedAt.toISOString() : null,
      acceptedVersion: app.offerAcceptedVersion ?? null,
      hrContactEmail: this.mailer?.getHrRecruitmentEmail() || getHrRecruitmentEmail(),
    };
  }

  /**
   * Candidate accepts or rejects their own contract. The token is consumed atomically in
   * the same UPDATE that changes the status, so it cannot be replayed or raced.
   * Acceptance moves straight to HR onboarding: there is no second Director approval.
   */
  async respondToContract(dto?: { token?: string; decision?: 'Accept' | 'Decline' | 'Reject'; note?: string }) {
    const rawToken = (dto?.token || '').trim();
    this.assertContractTokenShape(rawToken);
    const decision = dto?.decision === 'Reject' ? 'Decline' : dto?.decision;
    if (decision !== 'Accept' && decision !== 'Decline') {
      throw Errors.validation("Contract response must be 'Accept' or 'Reject'.");
    }
    const note = typeof dto?.note === 'string' ? dto.note.trim().slice(0, 1000) || null : null;
    const tokenHash = this.hashToken(rawToken);

    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { offerTokenHash: tokenHash },
      include: { vacancy: true, candidate: { include: { person: true } } },
    });
    if (!app) {
      throw Errors.notFound('This contract link is invalid or has been replaced by a newer link.');
    }
    if (app.offerTokenUsedAt || normalizeStage(app.status) !== 'OfferIssued') {
      throw Errors.conflict('You have already responded to this contract. This link cannot be used again.', 'CONTRACT_ALREADY_RESPONDED');
    }
    if (app.offerExpiresAt && app.offerExpiresAt.getTime() < Date.now()) {
      throw Errors.conflict('This contract link has expired. Please contact HR for a new link.', 'CONTRACT_LINK_EXPIRED');
    }

    const nextStatus = decision === 'Accept' ? 'OfferAccepted' : 'OfferDeclined';
    const versionNo = app.offerVersion || readContractTerms(app.offerTermsJson)?.versionNo || 1;
    const respondedAt = new Date();
    const candidateName = `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim();
    const code = app.applicationCode || app.id;

    const hrUsers = await this.prisma.userRole.findMany({
      where: { revokedAt: null, role: { code: ActorCode.ACT_06 }, user: { status: 'Active' } },
      select: { userId: true },
      take: 50,
    });

    const notified = await filterRecipientsByPreference(
      this.prisma,
      hrUsers.map((h) => h.userId),
      'Announcement',
    );
    const updated = await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.recruitmentApplication.updateMany({
        where: {
          id: app.id,
          offerTokenHash: tokenHash,
          offerTokenUsedAt: null,
          status: app.status,
          offerExpiresAt: app.offerExpiresAt ? { gt: respondedAt } : undefined,
        },
        data: {
          status: nextStatus,
          offerTokenUsedAt: respondedAt,
          offerRespondedAt: respondedAt,
          offerResponseNote: note,
          offerAcceptedVersion: decision === 'Accept' ? versionNo : null,
        },
      });
      if (consumed.count !== 1) {
        throw Errors.conflict('You have already responded to this contract. This link cannot be used again.', 'CONTRACT_ALREADY_RESPONDED');
      }

      await tx.recruitmentStatusHistory.create({
        data: {
          recruitmentApplicationId: app.id,
          fromStatus: app.status,
          toStatus: nextStatus,
          changedByActorCode: 'PUBLIC_APPLICANT',
          comment:
            decision === 'Accept'
              ? `Candidate accepted employment contract v${versionNo}; ready for HR onboarding (no further Director approval required)${note ? `: ${note}` : '.'}`
              : `Candidate rejected employment contract v${versionNo}${note ? `: ${note}` : '.'}`,
        },
      });

      if (notified.length > 0) {
        await tx.notification.createMany({
          data: notified.map((recipientUserId) => ({
            recipientUserId,
            category: 'Announcement',
            title: decision === 'Accept' ? 'Contract Accepted — Create Teacher Account' : 'Contract Rejected',
            body:
              decision === 'Accept'
                ? `${candidateName} (${code}) accepted contract v${versionNo} for ${app.vacancy.title}. Create the teacher account from HR Hiring.`
                : `${candidateName} (${code}) rejected contract v${versionNo} for ${app.vacancy.title}.`,
          })),
        });
      }

      await this.audit.log(
        {
          entityType: 'RecruitmentApplication',
          entityId: app.id,
          eventCategory: 'HR',
          action: decision === 'Accept' ? 'CONTRACT_ACCEPTED' : 'CONTRACT_REJECTED',
          actorCode: 'PUBLIC_APPLICANT',
          beforeState: { status: app.status },
          afterState: { status: nextStatus, versionNo, respondedAt: respondedAt.toISOString(), note },
        },
        tx,
      );

      return tx.recruitmentApplication.findUniqueOrThrow({ where: { id: app.id } });
    });
    this.realtime?.pushNotifications(notified); // after commit

    // Notifications happen after commit: a delivery failure never undoes the recorded response.
    const hrEmail = this.mailer?.getHrRecruitmentEmail() || getHrRecruitmentEmail();
    let hrRaw: EmailDispatchResult | undefined;
    let candidateRaw: EmailDispatchResult | undefined;
    if (this.mailer) {
      const candidateEmail = app.candidate.person.primaryEmail;
      [hrRaw, candidateRaw] = await Promise.all([
        this.mailer.sendOfferDecisionNotificationToHr({
          toEmail: hrEmail,
          applicantName: candidateName,
          applicationCode: code,
          vacancyTitle: app.vacancy.title,
          decision: nextStatus,
          note: note || undefined,
        }),
        candidateEmail
          ? this.mailer.sendContractResponseConfirmation({
              toEmail: candidateEmail,
              applicantName: candidateName,
              applicationCode: code,
              vacancyTitle: app.vacancy.title,
              decision: decision === 'Accept' ? 'Accepted' : 'Rejected',
              respondedAt,
              versionNo,
            })
          : undefined,
      ]);
      const hrLog = this.recordRecruitmentEmailLog({
        recruitmentApplicationId: app.id,
        recipientEmail: hrEmail,
        recipientType: 'HR',
        templateType: decision === 'Accept' ? 'ContractAcceptedHrAlert' : 'ContractRejectedHrAlert',
        stageAtDispatch: nextStatus,
        fallbackSubject: `Mafed Academy HR Alert — Contract ${decision === 'Accept' ? 'Accepted' : 'Rejected'} (${code})`,
        result: hrRaw,
      });
      // recordRecruitmentEmailLog never throws, so the first log can run beside the second.
      if (candidateEmail) {
        await this.recordRecruitmentEmailLog({
          recruitmentApplicationId: app.id,
          recipientEmail: candidateEmail,
          recipientType: 'Applicant',
          templateType: decision === 'Accept' ? 'ContractAcceptedConfirmation' : 'ContractRejectedConfirmation',
          stageAtDispatch: nextStatus,
          fallbackSubject: `Mafed Academy — Employment Contract ${decision === 'Accept' ? 'Accepted' : 'Rejected'} (${code})`,
          result: candidateRaw,
        });
      }
      await hrLog;
    }

    const configured = this.mailer?.isConfigured() ?? false;
    return {
      applicationId: updated.id,
      applicationCode: updated.applicationCode,
      status: updated.status,
      ...describeHiringStage(updated.status, updated.offerExpiresAt),
      acceptedVersion: updated.offerAcceptedVersion,
      respondedAt: respondedAt.toISOString(),
      lastUpdatedAt: updated.updatedAt?.toISOString() || respondedAt.toISOString(),
      emailDelivery: buildEmailDeliverySummary(candidateRaw, configured),
      hrEmailDelivery: buildEmailDeliverySummary(hrRaw, configured),
    };
  }
}
