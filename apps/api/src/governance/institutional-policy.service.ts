import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { Errors } from '@mafed/shared';

export interface ScheduleMeetingDto {
  meetingCode: string;
  scheduledAt: Date | string;
  quorumNote?: string;
  reviewPackScopeJson?: Record<string, unknown>;
}

export interface RecordGovernanceDecisionDto {
  governanceMeetingId?: string;
  decisionNumber: string;
  decisionType: 'PolicyApproval' | 'AccountRestriction' | 'Expulsion' | 'General';
  targetEntityType: string;
  targetEntityId: string;
  summary: string;
}

/**
 * Enterprise Institutional Policy & Board Governance Service (MOD-11)
 * Source Authority: ARCHITECTURE.md, WF-14, ACT-03, ACT-15, SC-07, TC-058
 *
 * Rules:
 * - High-level policies, executive decisions and expulsions require recorded Board / Committee governance
 * - Meeting codes and decision numbers are strictly unique
 * - Full audit trail with director and board stakeholder attribution
 */
@Injectable()
export class InstitutionalPolicyService {
  private readonly logger = new Logger(InstitutionalPolicyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Schedule a formal School Board / Management Committee governance meeting (ACT-15, SC-07)
   */
  async scheduleMeeting(dto: ScheduleMeetingDto, scheduledByUserId: string) {
    if (!dto.meetingCode || dto.meetingCode.trim().length === 0) {
      throw Errors.validation('Meeting code is mandatory.');
    }

    const scheduledDate = new Date(dto.scheduledAt);
    if (isNaN(scheduledDate.getTime())) {
      throw Errors.validation('Valid scheduled meeting date required.');
    }

    const existing = await this.prisma.governanceMeeting.findUnique({
      where: { meetingCode: dto.meetingCode },
    });

    if (existing) {
      throw Errors.conflict(`Meeting with code '${dto.meetingCode}' already exists.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const meeting = await tx.governanceMeeting.create({
        data: {
          meetingCode: dto.meetingCode.trim(),
          scheduledAt: scheduledDate,
          quorumNote: dto.quorumNote || null,
          reviewPackScopeJson: (dto.reviewPackScopeJson as any) || null,
          status: 'Scheduled',
        },
      });

      await this.audit.log(
        {
          actorUserId: scheduledByUserId,
          action: 'GOVERNANCE_MEETING_SCHEDULED',
          entityType: 'GovernanceMeeting',
          entityId: meeting.id,
          details: {
            meetingCode: meeting.meetingCode,
            scheduledAt: meeting.scheduledAt.toISOString(),
          },
        },
        tx,
      );

      this.logger.log(`Scheduled governance meeting ${meeting.meetingCode} (ID: ${meeting.id})`);
      return meeting;
    });
  }

  /**
   * Record official governance decision made by the Board / Director (TC-058)
   */
  async recordDecision(dto: RecordGovernanceDecisionDto, decidedByUserId: string) {
    if (!dto.decisionNumber || dto.decisionNumber.trim().length === 0) {
      throw Errors.validation('Decision number is mandatory.');
    }

    if (!dto.summary || dto.summary.trim().length < 10) {
      throw Errors.validation('Decision summary must be at least 10 characters.');
    }

    const [existing, meeting] = await Promise.all([
      this.prisma.governanceDecision.findUnique({
        where: { decisionNumber: dto.decisionNumber },
      }),
      dto.governanceMeetingId
        ? this.prisma.governanceMeeting.findUnique({
            where: { id: dto.governanceMeetingId },
          })
        : null,
    ]);

    if (existing) {
      throw Errors.conflict(`Decision with number '${dto.decisionNumber}' already exists.`);
    }

    if (dto.governanceMeetingId && !meeting) {
      throw Errors.notFound(`Governance meeting ${dto.governanceMeetingId} not found.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const decision = await tx.governanceDecision.create({
        data: {
          governanceMeetingId: dto.governanceMeetingId || null,
          decisionNumber: dto.decisionNumber.trim(),
          decisionType: dto.decisionType,
          targetEntityType: dto.targetEntityType,
          targetEntityId: dto.targetEntityId,
          summary: dto.summary.trim(),
          decidedByUserId,
        },
      });

      await this.audit.log(
        {
          actorUserId: decidedByUserId,
          action: 'GOVERNANCE_DECISION_RECORDED',
          entityType: 'GovernanceDecision',
          entityId: decision.id,
          details: {
            decisionNumber: decision.decisionNumber,
            decisionType: decision.decisionType,
            targetEntityType: decision.targetEntityType,
            targetEntityId: decision.targetEntityId,
          },
        },
        tx,
      );

      this.logger.log(
        `Recorded governance decision ${decision.decisionNumber} type ${decision.decisionType}`,
      );
      return decision;
    });
  }

  /**
   * Conclude / Close governance meeting
   */
  async closeMeeting(meetingId: string, userId: string, quorumNote?: string) {
    const meeting = await this.prisma.governanceMeeting.findUnique({
      where: { id: meetingId },
    });

    if (!meeting) {
      throw Errors.notFound(`Governance meeting ${meetingId} not found.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const updated = await tx.governanceMeeting.update({
        where: { id: meetingId },
        data: {
          status: 'Concluded',
          quorumNote: quorumNote || meeting.quorumNote,
        },
      });

      await this.audit.log(
        {
          actorUserId: userId,
          action: 'GOVERNANCE_MEETING_CONCLUDED',
          entityType: 'GovernanceMeeting',
          entityId: meetingId,
          details: { meetingId, status: 'Concluded' },
        },
        tx,
      );

      return updated;
    });
  }

  /**
   * Retrieve meeting by ID with decisions
   */
  async getMeetingById(meetingId: string) {
    const meeting = await this.prisma.governanceMeeting.findUnique({
      where: { id: meetingId },
      include: {
        decisions: true,
      },
    });

    if (!meeting) {
      throw Errors.notFound(`Governance meeting ${meetingId} not found.`);
    }

    return meeting;
  }

  /**
   * List recent governance meetings
   */
  async listMeetings(status?: string) {
    return await this.prisma.governanceMeeting.findMany({
      where: status ? { status } : undefined,
      orderBy: { scheduledAt: 'desc' },
      include: {
        _count: {
          select: { decisions: true },
        },
      },
    });
  }

  /**
   * List decisions for a specific target entity
   */
  async getDecisionsForEntity(targetEntityType?: string, targetEntityId?: string) {
    const normalizedType = targetEntityType?.trim();
    const normalizedId = targetEntityId?.trim();
    const isUuid =
      !!normalizedId &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(normalizedId);

    if (normalizedId && normalizedId !== 'all' && !isUuid) {
      return [];
    }

    return await this.prisma.governanceDecision.findMany({
      where: {
        ...(normalizedType && normalizedType !== 'all'
          ? { targetEntityType: normalizedType }
          : {}),
        ...(isUuid ? { targetEntityId: normalizedId } : {}),
      },
      include: {
        meeting: true,
      },
      orderBy: { decidedAt: 'desc' },
      take: 200,
    });
  }
}
