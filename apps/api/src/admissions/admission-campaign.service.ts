import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface CreateCampaignDto {
  academicYearId?: string;
  name: string;
  opensAt: Date | string;
  closesAt: Date | string;
  allowGrade9Transfer?: boolean;
  applicationFeeRequired?: boolean;
  activateImmediately?: boolean;
}

/**
 * Enterprise Admission Campaign Service
 * Source Authority: Section 4.1, BR-001, C-23, UC-05
 *
 * Rules:
 * - opensAt must precede closesAt
 * - Only one Active campaign allowed per academic year
 * - Transitions: Draft -> Active -> Closed -> Active (re-open), or Archived
 */
@Injectable()
export class AdmissionCampaignService {
  private readonly logger = new Logger(AdmissionCampaignService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  /**
   * Lists all admission campaigns ordered newest first so officers can open, close, or re-open cycles.
   */
  async listCampaigns() {
    const [campaigns, academicYears] = await Promise.all([
      this.prisma.admissionCampaign.findMany({
        where: { status: { not: 'Archived' } },
        include: {
          seatCapacities: true,
          _count: { select: { applications: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.academicYear.findMany({
        select: { id: true, code: true, name: true, isCurrent: true },
      }),
    ]);

    const yearMap = new Map(academicYears.map((y) => [y.id, y]));

    return campaigns.map((c) => {
      const ay = yearMap.get(c.academicYearId);
      const seatQuotaJson: Record<string, number> = {};
      for (const cap of c.seatCapacities || []) {
        seatQuotaJson[cap.gradeId] = (seatQuotaJson[cap.gradeId] || 0) + cap.approvedSeats;
      }
      return {
        id: c.id,
        name: c.name,
        academicYearId: c.academicYearId,
        academicYear: ay ? `${ay.name} (${ay.code})` : undefined,
        status: c.status,
        opensAt: c.opensAt,
        closesAt: c.closesAt,
        startsAt: c.opensAt,
        endsAt: c.closesAt,
        allowGrade9Transfer: c.allowGrade9Transfer,
        applicationFeeRequired: c.applicationFeeRequired,
        applicationCount: c._count?.applications ?? 0,
        seatQuotaJson,
        createdAt: c.createdAt,
      };
    });
  }

  /**
   * Creates a new admission campaign in Draft (or immediately Active if requested).
   */
  async createCampaign(dto: CreateCampaignDto, userId: string): Promise<{ id: string; status: string }> {
    const opensAt = dto.opensAt instanceof Date ? dto.opensAt : new Date(dto.opensAt);
    const closesAt = dto.closesAt instanceof Date ? dto.closesAt : new Date(dto.closesAt);

    if (Number.isNaN(opensAt.getTime()) || Number.isNaN(closesAt.getTime())) {
      throw Errors.validation('Valid opening and closing dates are required.');
    }
    if (opensAt >= closesAt) {
      throw Errors.validation('Campaign opening date must precede closing date.');
    }

    let academicYearId = dto.academicYearId?.trim();
    if (!academicYearId) {
      const currentYear = await this.prisma.academicYear.findFirst({
        where: { OR: [{ isCurrent: true }, { status: 'Active' }] },
        orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
      });
      if (!currentYear) {
        throw Errors.validation('No active Academic Year found. Please create an Academic Year first.');
      }
      academicYearId = currentYear.id;
    }

    const campaign = await this.prisma.admissionCampaign.create({
      data: {
        academicYearId,
        name: String(dto.name || '').trim() || 'MAFED Admissions Intake',
        opensAt,
        closesAt,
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
      actorCode: ActorCode.ACT_05,
      actorUserId: userId,
      afterState: { id: campaign.id, name: campaign.name, status: 'Draft' },
    });

    if (dto.activateImmediately) {
      await this.activateCampaign(campaign.id, userId);
      return { id: campaign.id, status: 'Active' };
    }

    this.realtime?.publish({ domain: 'admissions', action: 'CAMPAIGN_CREATED', actorCode: ActorCode.ACT_05 });
    this.logger.log(`Admission campaign created: ${campaign.name} (${campaign.id})`);
    return { id: campaign.id, status: campaign.status };
  }

  /**
   * Activates or re-opens a campaign (Draft -> Active or Closed -> Active)
   */
  async activateCampaign(campaignId: string, userId: string): Promise<void> {
    const campaign = await this.prisma.admissionCampaign.findUnique({
      where: { id: campaignId },
    });

    if (!campaign) {
      throw Errors.notFound('Admission campaign not found.');
    }

    if (campaign.status === 'Active') {
      return;
    }

    if (campaign.status !== 'Draft' && campaign.status !== 'Closed') {
      throw Errors.illegalState(
        `Cannot activate campaign currently in '${campaign.status}' state. Only Draft or Closed campaigns may be activated.`,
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

    const now = new Date();
    const updateData: Record<string, any> = {
      status: 'Active',
      approvedByUserId: userId,
    };
    if (campaign.opensAt instanceof Date && campaign.opensAt > now) {
      updateData.opensAt = now;
    }
    if (campaign.closesAt instanceof Date && campaign.closesAt <= now) {
      throw Errors.validation(
        'Cannot activate a campaign whose closing date has already passed. Update its closing date first.',
        undefined,
        'CAMPAIGN_EXPIRED',
      );
    }

    await this.prisma.admissionCampaign.update({
      where: { id: campaignId },
      data: updateData,
    });

    await this.audit.log({
      entityType: 'AdmissionCampaign',
      entityId: campaignId,
      action: 'UPDATE',
      actorCode: ActorCode.ACT_05,
      actorUserId: userId,
      beforeState: { status: campaign.status },
      afterState: { status: 'Active' },
    });

    this.realtime?.publish({ domain: 'admissions', action: 'CAMPAIGN_ACTIVATED', actorCode: ActorCode.ACT_05 });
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
      actorCode: ActorCode.ACT_05,
      actorUserId: userId,
      beforeState: { status: 'Active' },
      afterState: { status: 'Closed' },
    });

    this.realtime?.publish({ domain: 'admissions', action: 'CAMPAIGN_CLOSED', actorCode: ActorCode.ACT_05 });
    this.logger.log(`Admission campaign closed: ${campaign.name} (${campaignId})`);
  }

  /**
   * One-click ON/OFF toggle for Admission Officer / Registrar / Admin / Super Admin.
   * When turning ON without an existing Draft/Closed campaign, initializes one under the active Academic Year.
   */
  async toggleAdmissionsState(params: {
    open: boolean;
    userId: string;
    campaignId?: string;
  }): Promise<{ success: boolean; isOpen: boolean; campaign: any; message: string }> {
    const now = new Date();

    if (!params.open) {
      const target = params.campaignId
        ? await this.prisma.admissionCampaign.findUnique({ where: { id: params.campaignId } })
        : await this.prisma.admissionCampaign.findFirst({
            where: { status: 'Active' },
            orderBy: { createdAt: 'desc' },
          });

      if (!target) {
        return {
          success: true,
          isOpen: false,
          campaign: null,
          message: 'Admissions intake is already closed.',
        };
      }

      if (target.status === 'Active') {
        await this.closeCampaign(target.id, params.userId);
      }

      const refreshed = await this.prisma.admissionCampaign.findUnique({ where: { id: target.id } });
      return {
        success: true,
        isOpen: false,
        campaign: refreshed,
        message: `Admission campaign "${target.name}" turned OFF (Closed).`,
      };
    }

    // Turning ON
    let target = params.campaignId
      ? await this.prisma.admissionCampaign.findUnique({ where: { id: params.campaignId } })
      : null;

    if (!target) {
      target = await this.prisma.admissionCampaign.findFirst({
        where: { status: { in: ['Active', 'Closed', 'Draft'] } },
        orderBy: [{ createdAt: 'desc' }],
      });
    }

    if (!target) {
      const currentYear = await this.prisma.academicYear.findFirst({
        where: { OR: [{ isCurrent: true }, { status: 'Active' }] },
        orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
      });
      if (!currentYear) {
        throw Errors.validation(
          'Cannot open admissions because no active Academic Year exists. Ask the Registrar to create and activate an Academic Year first.',
        );
      }
      const created = await this.createCampaign(
        {
          academicYearId: currentYear.id,
          name: `${currentYear.name} Admissions Intake`,
          opensAt: new Date(now.getTime() - 60 * 60 * 1000),
          closesAt: new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000),
          activateImmediately: true,
        },
        params.userId,
      );
      const loaded = await this.prisma.admissionCampaign.findUnique({ where: { id: created.id } });
      return {
        success: true,
        isOpen: true,
        campaign: loaded,
        message: `Admission campaign "${loaded?.name || 'Admissions Intake'}" created and turned ON.`,
      };
    }

    if (target.status === 'Active') {
      const needsDateUpdate =
        (target.opensAt instanceof Date && target.opensAt > now) ||
        (target.closesAt instanceof Date && target.closesAt <= now);
      if (needsDateUpdate) {
        await this.prisma.admissionCampaign.update({
          where: { id: target.id },
          data: {
            opensAt: target.opensAt > now ? now : target.opensAt,
            closesAt:
              target.closesAt <= now
                ? new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000)
                : target.closesAt,
          },
        });
      }
    } else {
      await this.activateCampaign(target.id, params.userId);
    }

    const active = await this.getActiveCampaign();
    return {
      success: true,
      isOpen: Boolean(active),
      campaign: active,
      message: `Admission campaign "${target.name}" turned ON and accepting applications.`,
    };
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
      orderBy: { createdAt: 'desc' },
    });

    return campaign;
  }

  async getLatestCampaignSummary() {
    return await this.prisma.admissionCampaign.findFirst({
      where: { status: { not: 'Archived' } },
      orderBy: { createdAt: 'desc' },
    });
  }
}
