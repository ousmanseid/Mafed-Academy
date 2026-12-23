import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { SeatCapacityService } from './seat-capacity.service.js';
import { ActorCode, Errors, OutboxEventType } from '@mafed/shared';

export interface SubmitApplicationDto {
  campaignId: string;
  targetGradeId: string;
  targetStreamId?: string | null;
  pathway: 'New' | 'Transfer';
  applicant: {
    firstName: string;
    middleName: string;
    lastName: string;
    gender: 'Male' | 'Female' | 'MALE' | 'FEMALE';
    dateOfBirth?: Date | string;
    primaryPhone: string;
    primaryEmail?: string;
  };
}

/**
 * Enterprise Admission Application Service
 * Source Authority: BR-001, PR-03, UC-05, WF-01, WF-02
 *
 * Rules:
 * - Application number format: APP-YYYY-SEQ (BR-001)
 * - Atomic applicant Person creation + Application registration
 * - Transactional outbox event EV-01 emitted upon submission
 */
@Injectable()
export class AdmissionApplicationService {
  private readonly logger = new Logger(AdmissionApplicationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly outbox: OutboxService,
    private readonly capacity: SeatCapacityService,
  ) {}

  /**
   * Submits a new admission application atomically
   */
  async submitApplication(
    dto: SubmitApplicationDto,
    submittedByUserId: string,
  ): Promise<{ id: string; applicationNumber: string; status: string }> {
    // 1. Verify that campaign is active and open
    const campaign = await this.prisma.admissionCampaign.findUnique({
      where: { id: dto.campaignId },
    });

    if (!campaign || campaign.status !== 'Active') {
      throw Errors.illegalState('Admission campaign is not active or has closed.', 'CAMPAIGN_INACTIVE');
    }

    const now = new Date();
    if (campaign.opensAt > now || campaign.closesAt < now) {
      throw Errors.illegalState('Admission window is not currently open for submissions.', 'CAMPAIGN_WINDOW_CLOSED');
    }

    // 2. Capacity gating check (IC-10)
    const applicationCount = this.prisma.application.count({ where: { campaignId: dto.campaignId } });
    applicationCount.catch(() => undefined); // awaited below
    await this.capacity.assertSeatAvailable(dto.campaignId, dto.targetGradeId, dto.targetStreamId);

    // 3. Generate sequential application number (BR-001)
    const yearNumber = campaign.opensAt.getFullYear();
    const count = await applicationCount;
    const applicationNumber = `APP-${yearNumber}-${String(count + 1).padStart(4, '0')}`;

    // 4. Execute atomic transaction (Applicant Person + Application + Outbox + Audit)
    return await this.prisma.$transaction(async (tx) => {
      // Create Applicant Person
      const applicantPerson = await tx.person.create({
        data: {
          firstName: dto.applicant.firstName,
          middleName: dto.applicant.middleName,
          lastName: dto.applicant.lastName,
          gender: dto.applicant.gender,
          dateOfBirth: dto.applicant.dateOfBirth,
          primaryPhone: dto.applicant.primaryPhone,
          primaryEmail: dto.applicant.primaryEmail,
        },
      });

      // Create Application
      const application = await tx.application.create({
        data: {
          applicationNumber,
          campaignId: dto.campaignId,
          applicantPersonId: applicantPerson.id,
          submittedByUserId,
          pathway: dto.pathway,
          targetGradeId: dto.targetGradeId,
          targetStreamId: dto.targetStreamId,
          status: 'Submitted',
          submittedAt: now,
        },
      });

      // Emit Outbox Event (EV-01)
      await this.outbox.emit(
        {
          eventType: OutboxEventType.EV_01_APPLICATION_SUBMITTED,
          aggregateType: 'Application',
          aggregateId: application.id,
          payload: {
            applicationId: application.id,
            applicationNumber: application.applicationNumber,
            applicantName: `${dto.applicant.firstName} ${dto.applicant.lastName}`,
            pathway: dto.pathway,
            targetGradeId: dto.targetGradeId,
          },
        },
        tx,
      );

      // Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'Application',
          entityId: application.id,
          action: 'CREATE',
          actorCode: ActorCode.ACT_13, // Applicant
          performedByPersonId: applicantPerson.id,
          afterState: {
            id: application.id,
            applicationNumber: application.applicationNumber,
            status: 'Submitted',
          },
        },
        tx,
      );

      this.logger.log(`Application submitted: ${application.applicationNumber} (${application.id})`);

      return {
        id: application.id,
        applicationNumber: application.applicationNumber,
        status: application.status,
      };
    });
  }

  /**
   * Retrieves an application with full applicant person profile
   */
  async getApplication(applicationId: string) {
    const application = await this.prisma.application.findUnique({
      where: { id: applicationId },
      include: {
        campaign: true,
        applicationDocuments: true,
        admissionDecisions: true,
        offers: true,
      },
    });

    if (!application) {
      throw Errors.notFound('The requested admission application was not found.');
    }

    return application;
  }
}
