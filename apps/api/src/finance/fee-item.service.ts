import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { Errors } from '@mafed/shared';
import { Prisma } from '@prisma/client';

export type FeeCategory =
  | 'Application'
  | 'Enrollment'
  | 'Educational'
  | 'Reinforcement'
  | 'Tuition'
  | 'Transport'
  | 'Meal'
  | 'Other';

export interface CreateFeeItemDto {
  feeVersionId: string;
  gradeId?: string; // Optional: null = school-wide
  category: FeeCategory;
  amountEtb: number;
  isRecurringPeriodized?: boolean;
}

/**
 * Enterprise Fee Item & Schedule Configuration Service
 * Source Authority: MOD-10, BR-006, TC-041
 *
 * Rules:
 * - BR-006: Distinct fee categories (Application, Enrollment, Educational, Reinforcement, Other)
 * - amountEtb must be > 0.00
 * - Fee items can only be created/modified when FeeVersion is Draft or Proposed
 * - Recurring periodized fees are billed across the 10 annual periods (IC-12)
 */
@Injectable()
export class FeeItemService {
  private readonly logger = new Logger(FeeItemService.name);

  public static readonly ALLOWED_CATEGORIES: FeeCategory[] = [
    'Application',
    'Enrollment',
    'Educational',
    'Reinforcement',
    'Tuition',
    'Transport',
    'Meal',
    'Other',
  ];

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Create a fee item for a proposed fee version (BR-006, TC-041)
   */
  async createFeeItem(dto: CreateFeeItemDto, userId: string) {
    if (dto.amountEtb <= 0) {
      throw Errors.validation('Fee amount must be greater than zero ETB.');
    }

    if (!FeeItemService.ALLOWED_CATEGORIES.includes(dto.category)) {
      throw Errors.validation(
        `Invalid fee category '${dto.category}'. Allowed categories: ${FeeItemService.ALLOWED_CATEGORIES.join(', ')}.`,
      );
    }

    const feeVersion = await this.prisma.feeVersion.findUnique({
      where: { id: dto.feeVersionId },
    });

    if (!feeVersion) {
      throw Errors.notFound(`Fee version ${dto.feeVersionId} not found.`);
    }

    if (!['Draft', 'Proposed'].includes(feeVersion.status)) {
      throw Errors.conflict(
        `Cannot modify fee schedule of a fee version with status '${feeVersion.status}'. Only Draft or Proposed fee schedules can be modified.`,
      );
    }

    if (dto.gradeId) {
      const grade = await this.prisma.grade.findUnique({
        where: { id: dto.gradeId },
      });
      if (!grade) {
        throw Errors.notFound(`Grade ${dto.gradeId} not found.`);
      }
    }

    return await this.prisma.$transaction(async (tx) => {
      const feeItem = await tx.feeItem.create({
        data: {
          feeVersionId: dto.feeVersionId,
          gradeId: dto.gradeId || null,
          category: dto.category,
          amountEtb: new Prisma.Decimal(dto.amountEtb),
          isRecurringPeriodized: dto.isRecurringPeriodized ?? true,
        },
      });

      await this.audit.log(
        {
          actorUserId: userId,
          action: 'FEE_ITEM_CREATED',
          entityType: 'FeeItem',
          entityId: feeItem.id,
          details: {
            feeVersionId: dto.feeVersionId,
            gradeId: dto.gradeId,
            category: dto.category,
            amountEtb: dto.amountEtb,
            isRecurringPeriodized: feeItem.isRecurringPeriodized,
          },
        },
        tx,
      );

      this.logger.log(`Created fee item ${feeItem.id}: ${dto.category} ${dto.amountEtb} ETB`);
      return feeItem;
    });
  }

  /**
   * Retrieve all fee items for a fee version (alias for schedule)
   */
  async getFeeSchedule(feeVersionId: string, gradeId?: string, streamId?: string) {
    return await this.getFeeItemsByVersion(feeVersionId, gradeId);
  }

  /**
   * Freeze fee schedule to prevent further alterations (BR-006, TC-041)
   */
  async freezeFeeSchedule(feeVersionId: string, userId: string) {
    const feeVersion = await this.prisma.feeVersion.findUnique({
      where: { id: feeVersionId },
    });

    if (!feeVersion) {
      throw Errors.notFound(`Fee version ${feeVersionId} not found.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const updated = await tx.feeVersion.update({
        where: { id: feeVersionId },
        data: { isScheduleFrozen: true },
      });

      await this.audit.log(
        {
          actorUserId: userId,
          action: 'FEE_SCHEDULE_FROZEN',
          entityType: 'FeeVersion',
          entityId: feeVersionId,
          details: { feeVersionId },
        },
        tx,
      );

      this.logger.log(`Fee schedule frozen for fee version ${feeVersionId}`);
      return updated;
    });
  }

  /**
   * Retrieve all fee items for a fee version
   */
  async getFeeItemsByVersion(feeVersionId: string, gradeId?: string) {
    const whereClause: any = { feeVersionId };
    if (gradeId) {
      whereClause.OR = [{ gradeId }, { gradeId: null }];
    }

    return await this.prisma.feeItem.findMany({
      where: whereClause,
      include: {
        feeVersion: true,
      },
    });
  }

  /**
   * Delete a fee item (only if fee version is not Approved/Active)
   */
  async deleteFeeItem(feeItemId: string, userId: string) {
    const feeItem = await this.prisma.feeItem.findUnique({
      where: { id: feeItemId },
      include: {
        feeVersion: true,
      },
    });

    if (!feeItem) {
      throw Errors.notFound(`Fee item ${feeItemId} not found.`);
    }

    if (!['Draft', 'Proposed'].includes(feeItem.feeVersion.status)) {
      throw Errors.conflict(
        `Cannot delete fee item from an immutable fee version in status '${feeItem.feeVersion.status}'.`,
      );
    }

    return await this.prisma.$transaction(async (tx) => {
      await tx.feeItem.delete({
        where: { id: feeItemId },
      });

      await this.audit.log(
        {
          actorUserId: userId,
          action: 'FEE_ITEM_DELETED',
          entityType: 'FeeItem',
          entityId: feeItemId,
          details: {
            feeVersionId: feeItem.feeVersionId,
            category: feeItem.category,
            amountEtb: Number(feeItem.amountEtb),
          },
        },
        tx,
      );

      return { deleted: true, id: feeItemId };
    });
  }
}
