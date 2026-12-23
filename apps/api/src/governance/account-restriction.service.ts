import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { Errors, OutboxEventType } from '@mafed/shared';
import { SessionService } from '../auth/session.service.js';

export interface ApplyAccountRestrictionDto {
  userId: string;
  governanceDecisionId: string;
  reason: string;
}

export interface SubmitAppealDto {
  accountRestrictionId: string;
  appealText: string;
}

export interface ReviewAppealDto {
  reviewId: string;
  outcome: 'Upheld' | 'Restored';
  decisionNotes?: string;
}

/**
 * Enterprise Account Restriction & Governance Hold Service (MOD-11, MOD-01, WF-10)
 * Source Authority: ARCHITECTURE.md, TC-058, EV-13, SC-06, SC-07, WF-10
 *
 * Rules:
 * - Governance Gate TC-058: Account restrictions REQUIRE a prior recorded governance decision
 * - Applying a restriction immediately queues EV-13 (Session Revocation) to terminate active sessions
 * - Restriction status lifecycle: Active -> Appealed -> Restored (or Upheld)
 * - Due process: Appeals must be reviewed by a distinct authorized reviewer (SC-06)
 */
@Injectable()
export class AccountRestrictionService {
  private readonly logger = new Logger(AccountRestrictionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly outbox: OutboxService,
    @Optional() private readonly sessionService?: SessionService,
  ) {}

  /**
   * Apply an account restriction with mandatory prior recorded governance decision (TC-058)
   */
  async applyRestriction(dto: ApplyAccountRestrictionDto, appliedByUserId: string) {
    if (!dto.governanceDecisionId) {
      throw Errors.illegalState(
        'Governance Gate TC-058 Violation: Account restrictions require a prior recorded governance decision.',
        'GOVERNANCE_DECISION_REQUIRED',
      );
    }

    if (!dto.reason || dto.reason.trim().length < 10) {
      throw Errors.validation('Restriction justification reason must be at least 10 characters.');
    }

    const [user, decision, activeExisting] = await Promise.all([
      this.prisma.userAccount.findUnique({
        where: { id: dto.userId },
      }),
      // Verify governance decision exists (TC-058)
      this.prisma.governanceDecision.findUnique({
        where: { id: dto.governanceDecisionId },
      }),
      // Check for existing active restriction
      this.prisma.accountRestriction.findFirst({
        where: {
          userId: dto.userId,
          status: { in: ['Active', 'Appealed'] },
        },
      }),
    ]);

    if (!user) {
      throw Errors.notFound(`User account ${dto.userId} not found.`);
    }

    if (!decision) {
      throw Errors.illegalState(
        `Governance Gate TC-058 Violation: Governance decision ${dto.governanceDecisionId} does not exist.`,
        'GOVERNANCE_DECISION_NOT_FOUND',
      );
    }

    if (activeExisting) {
      throw Errors.conflict(
        `User ${dto.userId} already has an active restriction (${activeExisting.id}).`,
      );
    }

    const restriction = await this.prisma.$transaction(async (tx) => {
      // 1. Create AccountRestriction record
      const created = await tx.accountRestriction.create({
        data: {
          userId: dto.userId,
          governanceDecisionId: dto.governanceDecisionId,
          reason: dto.reason.trim(),
          status: 'Active',
          appliedByUserId,
        },
      });

      // 2. Emit EV-13 Session Revocation outbox event to immediately invalidate active tokens
      await this.outbox.emit(
        {
          eventType: OutboxEventType.EV_13_SESSION_REVOCATION_REQUIRED,
          aggregateType: 'UserAccount',
          aggregateId: dto.userId,
          payload: {
            userId: dto.userId,
            reason: dto.reason.trim(),
            restrictionId: created.id,
            timestamp: new Date().toISOString(),
          },
        },
        tx,
      );

      // 3. Audit log
      await this.audit.log(
        {
          actorUserId: appliedByUserId,
          action: 'ACCOUNT_RESTRICTION_APPLIED',
          entityType: 'AccountRestriction',
          entityId: created.id,
          details: {
            targetUserId: dto.userId,
            governanceDecisionId: dto.governanceDecisionId,
            reason: dto.reason,
          },
        },
        tx,
      );

      this.logger.warn(
        `Account restriction applied to user ${dto.userId} (Decision: ${decision.decisionNumber})`,
      );

      return created;
    });

    await this.sessionService?.revokeAllUserSessions?.(dto.userId, 'AccountRestricted');
    return restriction;
  }

  /**
   * Submit an appeal against an active account restriction (WF-10)
   */
  async submitAppeal(dto: SubmitAppealDto, appellantUserId: string, allowAdminOverride = false) {
    if (!dto.appealText || dto.appealText.trim().length < 15) {
      throw Errors.validation('Appeal submission text must be at least 15 characters.');
    }

    const restriction = await this.prisma.accountRestriction.findUnique({
      where: { id: dto.accountRestrictionId },
    });

    if (!restriction) {
      throw Errors.notFound(`Account restriction ${dto.accountRestrictionId} not found.`);
    }

    if (!allowAdminOverride && restriction.userId !== appellantUserId) {
      throw Errors.forbidden('You may only appeal an account restriction applied to your own account.');
    }

    if (restriction.status !== 'Active') {
      throw Errors.illegalState(
        `Cannot appeal restriction in status '${restriction.status}'. Only Active restrictions can be appealed.`,
      );
    }

    return await this.prisma.$transaction(async (tx) => {
      // 1. Update restriction status to Appealed
      await tx.accountRestriction.update({
        where: { id: restriction.id },
        data: { status: 'Appealed' },
      });

      // 2. Create pending review record
      const review = await tx.restrictionReview.create({
        data: {
          accountRestrictionId: restriction.id,
          appealText: dto.appealText.trim(),
          outcome: 'Pending',
        },
      });

      // 3. Audit log
      await this.audit.log(
        {
          actorUserId: appellantUserId,
          action: 'ACCOUNT_RESTRICTION_APPEAL_SUBMITTED',
          entityType: 'RestrictionReview',
          entityId: review.id,
          details: {
            accountRestrictionId: restriction.id,
            targetUserId: restriction.userId,
          },
        },
        tx,
      );

      return review;
    });
  }

  /**
   * Review appeal and render decision: Upheld or Restored (SC-06, WF-10)
   */
  async reviewAppeal(dto: ReviewAppealDto, reviewerUserId: string) {
    if (!['Upheld', 'Restored'].includes(dto.outcome)) {
      throw Errors.validation(`Invalid appeal outcome '${dto.outcome}'. Allowed: Upheld, Restored.`);
    }

    const review = await this.prisma.restrictionReview.findUnique({
      where: { id: dto.reviewId },
      include: {
        accountRestriction: true,
      },
    });

    if (!review) {
      throw Errors.notFound(`Restriction review ${dto.reviewId} not found.`);
    }

    if (review.outcome !== 'Pending') {
      throw Errors.illegalState(
        `Restriction review ${dto.reviewId} has already been determined (${review.outcome}).`,
      );
    }

    // SC-06: Separation of duties check
    if (review.accountRestriction.appliedByUserId === reviewerUserId) {
      throw Errors.separationOfDuties(
        'Separation of Duties Violation: Reviewer cannot be the same officer who applied the original restriction.',
      );
    }

    return await this.prisma.$transaction(async (tx) => {
      const now = new Date();

      // Update review record
      const updatedReview = await tx.restrictionReview.update({
        where: { id: review.id },
        data: {
          outcome: dto.outcome,
          decisionNotes: dto.decisionNotes || null,
          reviewerUserId,
          reviewedAt: now,
        },
      });

      // If restored, update restriction status to Restored and set restoredAt
      if (dto.outcome === 'Restored') {
        await tx.accountRestriction.update({
          where: { id: review.accountRestrictionId },
          data: {
            status: 'Restored',
            restoredAt: now,
          },
        });
      } else {
        // If upheld, reset status back to Active
        await tx.accountRestriction.update({
          where: { id: review.accountRestrictionId },
          data: {
            status: 'Active',
          },
        });
      }

      await this.audit.log(
        {
          actorUserId: reviewerUserId,
          action:
            dto.outcome === 'Restored'
              ? 'ACCOUNT_RESTRICTION_RESTORED'
              : 'ACCOUNT_RESTRICTION_UPHELD',
          entityType: 'RestrictionReview',
          entityId: review.id,
          details: {
            accountRestrictionId: review.accountRestrictionId,
            outcome: dto.outcome,
            notes: dto.decisionNotes,
          },
        },
        tx,
      );

      this.logger.log(
        `Restriction review ${dto.reviewId} resolved with outcome: ${dto.outcome}`,
      );

      return updatedReview;
    });
  }

  /**
   * Check if a user currently has an active account restriction
   */
  async hasActiveRestriction(userId: string) {
    const active = await this.prisma.accountRestriction.findFirst({
      where: {
        userId,
        status: { in: ['Active', 'Appealed'] },
      },
      include: {
        governanceDecision: true,
      },
    });

    return {
      restricted: !!active,
      restriction: active || null,
    };
  }

  /**
   * List restrictions with optional user filter
   */
  async listRestrictions(userId?: string) {
    return await this.prisma.accountRestriction.findMany({
      where: userId ? { userId } : undefined,
      include: {
        governanceDecision: true,
        restrictionReviews: true,
      },
      orderBy: { appliedAt: 'desc' },
    });
  }
}
