import { Injectable, Logger, Optional } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { FileValidationService } from '../storage/file-validation.service.js';
import { ClamavScannerService } from '../storage/clamav-scanner.service.js';
import { PrivateStorageAdapter } from '../storage/private-storage.adapter.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import {
  buildEmailDeliverySummary,
  normalizeStage,
  parseStringList,
} from './recruitment-helpers.js';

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
  ) {}

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private generateTrackingToken(): { rawToken: string; tokenHash: string } {
    const rawToken = randomBytes(32).toString('hex');
    return { rawToken, tokenHash: this.hashToken(rawToken) };
  }

  private getWebBaseUrl(): string {
    return process.env.WEB_BASE_URL?.trim() || 'http://localhost:3000';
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

    const email = dto.email?.trim().toLowerCase() || '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw Errors.validation('A valid applicant email address is required.');
    }

    const firstName = dto.firstName?.trim() || '';
    const lastName = dto.lastName?.trim() || '';
    const phone = dto.phone?.trim() || '';
    const qualificationSummary = dto.qualificationSummary?.trim() || '';
    const teachingMajor = dto.teachingMajor?.trim() || '';
    if (firstName.length < 2 || lastName.length < 2 || phone.length < 7) {
      throw Errors.validation('Full name and valid contact phone number are required.');
    }
    if (!qualificationSummary || !teachingMajor) {
      throw Errors.validation('Academic qualification and teaching major are required.');
    }

    const docsInput = Array.isArray(dto.documents) ? dto.documents : [];
    if (docsInput.length === 0) {
      throw Errors.validation('At least one supporting document (e.g., CV or degree certificate) must be uploaded.');
    }

    const experienceYears = Math.max(0, Number(dto.experienceYears || 0));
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
    const hrUsers = await this.prisma.userRole.findMany({
      where: { revokedAt: null, role: { code: ActorCode.ACT_06 }, user: { status: 'Active' } },
      select: { userId: true },
    });

    const year = new Date().getFullYear();
    let appSeq = (await this.prisma.recruitmentApplication.count()) + 1;
    let applicationCode = `REC-${year}-${String(appSeq).padStart(4, '0')}`;
    if (typeof (this.prisma.recruitmentApplication as any).findUnique === 'function') {
      while (await this.prisma.recruitmentApplication.findUnique({ where: { applicationCode } })) {
        appSeq++;
        applicationCode = `REC-${year}-${String(appSeq).padStart(4, '0')}`;
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const person = existingCandidate?.person
        ? await tx.person.update({
            where: { id: existingCandidate.person.id },
            data: {
              firstName,
              middleName: dto.middleName?.trim() ?? existingCandidate.person.middleName,
              lastName,
              primaryPhone: phone,
            },
          })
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

      const attachmentsMeta: Array<{
        documentFileId: string;
        label: string;
        originalFilename: string;
        mimeType: string;
      }> = [];

      for (const file of savedFiles) {
        const docRow = await tx.documentFile.create({
          data: {
            storageKey: file.stored.storageKey,
            originalFilename: file.originalName,
            mimeType: file.mimeType,
            byteSize: BigInt(file.stored.sizeBytes),
            sha256Hex: file.stored.sha256Checksum,
            scanStatus: 'Clean',
            uploadedByUserId: person.id,
          },
        });
        attachmentsMeta.push({
          documentFileId: docRow.id,
          label: file.label,
          originalFilename: docRow.originalFilename,
          mimeType: docRow.mimeType,
        });
      }

      const primaryCvId = attachmentsMeta[0]?.documentFileId || null;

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
      for (const hr of hrUsers) {
        await tx.notification.create({
          data: {
            recipientUserId: hr.userId,
            category: 'Announcement',
            title: `New Teacher Application: ${vacancy.title}`,
            body: `${applicantName} submitted application ${applicationCode} for "${vacancy.title}".`,
          },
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

    const trackingUrl = `${this.getWebBaseUrl()}/vacancies/track?token=${encodeURIComponent(rawToken)}`;
    const applicantName = `${firstName} ${lastName}`.trim();
    const rawEmailResult = this.mailer
      ? await this.mailer.sendRecruitmentApplicationConfirmation({
          toEmail: email,
          applicantName,
          applicationCode,
          vacancyTitle: vacancy.title,
          trackingUrl,
        })
      : undefined;
    const emailDelivery = buildEmailDeliverySummary(
      rawEmailResult,
      this.mailer?.isConfigured() ?? false,
    );

    return {
      applicationId: created.application.id,
      applicationCode,
      vacancyId: vacancy.id,
      vacancyTitle: vacancy.title,
      status: created.application.status,
      trackingToken: rawToken,
      trackingPath: `/vacancies/track?token=${encodeURIComponent(rawToken)}`,
      submittedAt: created.application.submittedAt.toISOString(),
      emailDelivery,
    };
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

    const dept = await this.prisma.department.findUnique({
      where: { id: app.vacancy.departmentId },
      select: { name: true },
    });

    const latestInterview = app.interviews[0] || null;
    const canonicalStatus = normalizeStage(app.status);

    return {
      applicationId: app.id,
      applicationCode: app.applicationCode || `APP-${app.id.slice(0, 8).toUpperCase()}`,
      applicantName: `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim(),
      email: app.candidate.person.primaryEmail,
      vacancyId: app.vacancy.id,
      vacancyCode: app.vacancy.vacancyCode || `VAC-${app.vacancy.id.slice(0, 8).toUpperCase()}`,
      vacancyTitle: app.vacancy.title,
      departmentName: dept?.name || 'Academic Department',
      status: canonicalStatus,
      rawStatus: app.status,
      submittedAt: app.submittedAt.toISOString(),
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
      timeline: app.statusHistory.map((h) => ({
        fromStatus: h.fromStatus ? normalizeStage(h.fromStatus) : null,
        toStatus: normalizeStage(h.toStatus),
        comment: h.comment,
        at: h.createdAt.toISOString(),
      })),
    };
  }

  async requestPublicTrackingLink(dto: { email: string; applicationCode: string }) {
    const email = dto.email?.trim().toLowerCase() || '';
    const applicationCode = dto.applicationCode?.trim().toUpperCase() || '';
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

    return {
      requested: true,
      dispatched: emailDelivery.sent,
      message: emailDelivery.sent
        ? 'A fresh secure tracking link has been sent to your registered email address.'
        : 'Email service is not configured, so the tracking link email could not be delivered.',
      emailDelivery,
    };
  }

  async respondToPublicOffer(dto: {
    token: string;
    decision: 'Accept' | 'Decline';
    note?: string;
  }) {
    if (!dto.token || dto.token.trim().length < 24) {
      throw Errors.validation('Valid application tracking token is required.');
    }
    if (!['Accept', 'Decline'].includes(dto.decision)) {
      throw Errors.validation("Offer response must be 'Accept' or 'Decline'.");
    }

    const tokenHash = this.hashToken(dto.token.trim());
    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { trackingTokenHash: tokenHash },
      include: {
        vacancy: true,
        candidate: { include: { person: true } },
      },
    });

    if (!app) {
      throw Errors.notFound('Invalid application offer link.');
    }

    const currentStage = normalizeStage(app.status);
    if (currentStage !== 'OfferIssued') {
      throw Errors.conflict(
        `Employment offer cannot be responded to from stage '${currentStage}'.`,
      );
    }
    if (app.offerExpiresAt && new Date() > app.offerExpiresAt) {
      throw Errors.conflict('This employment offer has expired. Contact HR for renewal.');
    }

    const nextStatus = dto.decision === 'Accept' ? 'OfferAccepted' : 'OfferDeclined';
    const note = dto.note?.trim() || null;

    const hrUsers = await this.prisma.userRole.findMany({
      where: {
        revokedAt: null,
        role: { code: ActorCode.ACT_06 },
        user: { status: 'Active' },
      },
      include: {
        user: { select: { id: true, email: true } },
      },
    });

    const updated = await this.prisma.$transaction(async (tx) => {
      const nextApp = await tx.recruitmentApplication.update({
        where: { id: app.id },
        data: {
          status: nextStatus,
          offerRespondedAt: new Date(),
          offerResponseNote: note,
        },
      });

      await tx.recruitmentStatusHistory.create({
        data: {
          recruitmentApplicationId: app.id,
          fromStatus: app.status,
          toStatus: nextStatus,
          changedByActorCode: 'PUBLIC_APPLICANT',
          comment:
            dto.decision === 'Accept'
              ? `Candidate accepted employment offer${note ? `: ${note}` : '.'}`
              : `Candidate declined employment offer${note ? `: ${note}` : '.'}`,
        },
      });

      const candidateName = `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim();
      for (const hr of hrUsers) {
        await tx.notification.create({
          data: {
            recipientUserId: hr.userId,
            category: 'Announcement',
            title: `Candidate ${dto.decision === 'Accept' ? 'Accepted' : 'Declined'} Offer`,
            body: `${candidateName} (${app.applicationCode || app.id}) ${dto.decision === 'Accept' ? 'accepted' : 'declined'} the employment offer for ${app.vacancy.title}.`,
          },
        });
      }

      await this.audit.log(
        {
          entityType: 'RecruitmentApplication',
          entityId: app.id,
          eventCategory: 'HR',
          action: dto.decision === 'Accept' ? 'OFFER_ACCEPTED' : 'OFFER_DECLINED',
          actorCode: 'PUBLIC_APPLICANT',
          beforeState: { status: app.status },
          afterState: { status: nextStatus, note },
        },
        tx,
      );

      return nextApp;
    });

    const candidateName = `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim();
    const hrEmails = hrUsers.map((h) => h.user?.email).filter((e): e is string => Boolean(e));
    const primaryHrEmail = hrEmails[0];
    let rawResult;
    if (this.mailer && primaryHrEmail) {
      rawResult = await this.mailer.sendOfferDecisionNotificationToHr({
        toEmail: primaryHrEmail,
        applicantName: candidateName,
        applicationCode: app.applicationCode || app.id,
        vacancyTitle: app.vacancy.title,
        decision: dto.decision === 'Accept' ? 'OfferAccepted' : 'OfferDeclined',
        note: note || undefined,
      });
    }

    return {
      applicationId: updated.id,
      applicationCode: updated.applicationCode,
      status: updated.status,
      respondedAt: updated.offerRespondedAt?.toISOString(),
      emailDelivery: buildEmailDeliverySummary(
        rawResult,
        this.mailer?.isConfigured() ?? false,
      ),
    };
  }
}
