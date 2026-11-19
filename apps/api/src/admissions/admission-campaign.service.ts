import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface CreateCampaignDto {
  academicYearId: string;
  name: string;
  opensAt: Date;
  closesAt: Date;
  allowGrade9Transfer?: boolean;
  applicationFeeRequired?: boolean;
}

/**
 * Enterprise Admission Campaign Service
 * Source Authority: Section 4.1, BR-001, C-23, UC-05
 *
 * Rules:
 * - opensAt must precede closesAt
 * - Only one Active campaign allowed per academic year
 * - Transitions: Draft -> Active -> Closed -> Archived
 */
@Injectable()
export class AdmissionCampaignService {
  private readonly logger = new Logger(AdmissionCampaignService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Creates a new admission campaign in Draft status
   */
  async createCampaign(dto: CreateCampaignDto, userId: string): Promise<{ id: string; status: string }> {
    if (dto.opensAt >= dto.closesAt) {
      throw Errors.validation('Campaign opening date must precede closing date.');
    }

    const campaign = await this.prisma.admissionCampaign.create({
      data: {
        academicYearId: dto.academicYearId,
        name: dto.name,
        opensAt: dto.opensAt,
        closesAt: dto.closesAt,
        allowGrade9Transfer: dto.allowGrade9Transfer ?? false,
        applicationFeeRequired: dto.applicationFeeRequired ?? true,
        status: 'Draft',
        approvedByUserId: userId,
      },
    });

    await this.audit.log({
      entityType: 'AdmissionCampaign',
      entityId: campaign.id,
      action: 'CREATE',
      actorCode: ActorCode.ACT_02, // Director or Admissions Officer
      afterState: { id: campaign.id, name: campaign.name, status: 'Draft' },
    });

    this.logger.log(`Admission campaign created: ${campaign.name} (${campaign.id})`);
    return { id: campaign.id, status: campaign.status };
  }

  /**
   * Activates a campaign (Draft -> Active)
   */
  async activateCampaign(campaignId: string, userId: string): Promise<void> {
    const campaign = await this.prisma.admissionCampaign.findUnique({
      where: { id: campaignId },
    });

    if (!campaign) {
      throw Errors.notFound('Admission campaign not found.');
    }

    if (campaign.status !== 'Draft') {
      throw Errors.illegalState(
        `Cannot activate campaign currently in '${campaign.status}' state. Only Draft campaigns may be activated.`,
        'INVALID_CAMPAIGN_TRANSITION',
      );
    }

    // Check for existing Active campaign in the same academic year
    const existingActive = await this.prisma.admissionCampaign.findFirst({
      where: {
        academicYearId: campaign.academicYearId,
        status: 'Active',
        id: { not: campaignId },
      },
    });

    if (existingActive) {
      throw Errors.conflict(
        `An active admission campaign '${existingActive.name}' already exists for this academic year.`,
        'ACTIVE_CAMPAIGN_CONFLICT',
      );
    }

    await this.prisma.admissionCampaign.update({
      where: { id: campaignId },
      data: { status: 'Active', approvedByUserId: userId },
    });

    await this.audit.log({
      entityType: 'AdmissionCampaign',
      entityId: campaignId,
      action: 'UPDATE',
      actorCode: ActorCode.ACT_02,
      beforeState: { status: 'Draft' },
      afterState: { status: 'Active' },
    });

    this.logger.log(`Admission campaign activated: ${campaign.name} (${campaignId})`);
  }

  /**
   * Closes an active campaign (Active -> Closed)
   */
  async closeCampaign(campaignId: string, userId: string): Promise<void> {
    const campaign = await this.prisma.admissionCampaign.findUnique({
      where: { id: campaignId },
    });

    if (!campaign) {
      throw Errors.notFound('Admission campaign not found.');
    }

    if (campaign.status !== 'Active') {
      throw Errors.illegalState(
        `Cannot close campaign in '${campaign.status}' state. Only Active campaigns may be closed.`,
        'INVALID_CAMPAIGN_TRANSITION',
      );
    }

    await this.prisma.admissionCampaign.update({
      where: { id: campaignId },
      data: { status: 'Closed' },
    });

    await this.audit.log({
      entityType: 'AdmissionCampaign',
      entityId: campaignId,
      action: 'UPDATE',
      actorCode: ActorCode.ACT_02,
      beforeState: { status: 'Active' },
      afterState: { status: 'Closed' },
    });

    this.logger.log(`Admission campaign closed: ${campaign.name} (${campaignId})`);
  }

  /**
   * Retrieves the current open Active campaign
   */
  async getActiveCampaign(): Promise<{ id: string; name: string; status: string; opensAt: Date; closesAt: Date } | null> {
    const now = new Date();
    const campaign = await this.prisma.admissionCampaign.findFirst({
      where: {
        status: 'Active',
        opensAt: { lte: now },
        closesAt: { gte: now },
      },
    });

    return campaign;
  }
}
