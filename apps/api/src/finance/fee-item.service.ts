import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { Errors } from '@mafed/shared';
import { Prisma } from '@prisma/client';
import { feeKey } from './invoice-builder.js';

export type FeeCategory =
  | 'Application'
  | 'Registration'
  | 'Enrollment'
  | 'Educational'
  | 'Reinforcement'
  | 'Tuition'
  | 'Transport'
  | 'Meal'
  | 'Lab'
  | 'Exam'
  | 'Other';

export interface CreateFeeItemDto {
  feeVersionId: string;
  gradeId?: string; // Optional: null = school-wide
  category: FeeCategory;
  /** Optional label, e.g. "Science lab". Required for category Other. */
  description?: string;
  amountEtb: number;
  isRecurringPeriodized?: boolean;
  /** Payment deadline (YYYY-MM-DD) shown to payers. Optional. */
  dueDate?: string | null;
}

export interface UpdateFeeItemDto {
  amountEtb?: number;
  description?: string | null;
  /** YYYY-MM-DD, or null to remove the deadline. */
  dueDate?: string | null;
  /** Billed every period instead of once. Ignored for Application, Registration and Enrollment (always once). */
  isRecurringPeriodized?: boolean;
}

/** Parses an optional payment deadline. undefined = not given, null = cleared. */
export function parseFeeDueDate(value: unknown): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const text = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw Errors.validation('The payment deadline must be a date (YYYY-MM-DD).');
  const d = new Date(`${text}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== text) {
    throw Errors.validation('The payment deadline is not a valid date.');
  }
  return d;
}

function validAmount(value: unknown): number {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    throw Errors.validation('Fee amount must be greater than zero ETB.');
  }
  if (Math.round(amount * 100) !== amount * 100) {
    throw Errors.validation('Fee amount can have at most two decimal places.');
  }
  return amount;
}

const CATEGORY_LABEL = (c: string) => (c.toLowerCase() === 'other' ? 'fee' : `${c} fee`);

/**
 * Refuses a second fee with the same identity (category and grade; name too for Other) on one tariff.
 * Call inside the transaction after locking the tariff row, so two concurrent requests cannot both pass.
 */
async function assertNoDuplicateFee(
  tx: Prisma.TransactionClient,
  feeVersionId: string,
  fee: { category: string; description: string | null; gradeId: string | null },
  exceptFeeItemId?: string,
) {
  const siblings = await tx.feeItem.findMany({
    where: { feeVersionId, ...(exceptFeeItemId ? { id: { not: exceptFeeItemId } } : {}) },
    select: { id: true, category: true, description: true, gradeId: true, amountEtb: true },
    take: 500,
  });
  const key = feeKey(fee);
  const same = siblings.find((i) => feeKey(i) === key);
  if (same) {
    const scope = fee.gradeId ? 'this grade' : 'all grades';
    throw Errors.conflict(
      `This tariff already has a ${same.description?.trim() || CATEGORY_LABEL(same.category)} for ${scope} (${Number(same.amountEtb).toLocaleString('en-US')} ETB). Change that fee instead of adding another one.`,
      'FEE_ALREADY_IN_TARIFF',
    );
  }
}

/**
 * Enterprise Fee Item & Schedule Configuration Service
 * Source Authority: MOD-10, BR-006, TC-041
 *
 * Rules:
 * - BR-006: Distinct fee categories (Application, Enrollment, Educational, Reinforcement, Other)
 * - amountEtb must be > 0.00
 * - Fee items can only be created/modified when FeeVersion is Draft or Rejected (submitted versions are locked)
 * - Recurring periodized fees are billed across the 10 annual periods (IC-12)
 */
@Injectable()
export class FeeItemService {
  private readonly logger = new Logger(FeeItemService.name);

  public static readonly ALLOWED_CATEGORIES: FeeCategory[] = [
    'Application',
    'Registration',
    'Enrollment',
    'Educational',
    'Reinforcement',
    'Tuition',
    'Transport',
    'Meal',
    'Lab',
    'Exam',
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
    const amount = validAmount(dto.amountEtb);
    const dueDate = parseFeeDueDate(dto.dueDate) ?? null;
    const description = typeof dto.description === 'string' ? dto.description.trim().slice(0, 120) : '';
    if (dto.category === 'Other' && !description) {
      throw Errors.validation('Describe the fee (for example "Uniform") when the category is Other.');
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

    if (!['Draft', 'Rejected'].includes(feeVersion.status)) {
      throw Errors.conflict(
        `Cannot modify fee schedule of a fee version with status '${feeVersion.status}'. Only Draft or Rejected tariffs can be edited; a submitted tariff is locked while the Director reviews it.`,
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
      // Serialise changes to this tariff, then re-check its state and its fees under the lock.
      await tx.$queryRaw`SELECT id FROM fee_version WHERE id = ${dto.feeVersionId}::uuid FOR UPDATE`;
      const locked = await tx.feeVersion.findUnique({ where: { id: dto.feeVersionId }, select: { status: true } });
      if (!locked || !['Draft', 'Rejected'].includes(locked.status)) {
        throw Errors.conflict('This tariff was submitted or published meanwhile and can no longer be edited.', 'TARIFF_LOCKED');
      }
      await assertNoDuplicateFee(tx, dto.feeVersionId, { category: dto.category, description: description || null, gradeId: dto.gradeId || null });
      const feeItem = await tx.feeItem.create({
        data: {
          feeVersionId: dto.feeVersionId,
          gradeId: dto.gradeId || null,
          category: dto.category,
          description: description || null,
          amountEtb: new Prisma.Decimal(amount.toFixed(2)),
          dueDate,
          // Application and registration fees are paid once; recurring is only a default for the rest.
          isRecurringPeriodized:
            dto.category === 'Application' || dto.category === 'Registration' || dto.category === 'Enrollment'
              ? false
              : dto.isRecurringPeriodized ?? true,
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
            description: description || null,
            amountEtb: amount,
            isRecurringPeriodized: feeItem.isRecurringPeriodized,
            dueDate: dueDate ? dueDate.toISOString().slice(0, 10) : null,
          },
        },
        tx,
      );

      this.logger.log(`Created fee item ${feeItem.id}: ${dto.category} ${dto.amountEtb} ETB`);
      return feeItem;
    });
  }

  /**
   * Changes the amount, label or payment deadline of a fee on a Draft or Rejected tariff. A published tariff is
   * never edited (PR-04): Finance revises it as a new version. Recorded with before and after values.
   */
  async updateFeeItem(feeItemId: string, dto: UpdateFeeItemDto, userId: string) {
    const feeItem = await this.prisma.feeItem.findUnique({ where: { id: feeItemId }, include: { feeVersion: true } });
    if (!feeItem) throw Errors.notFound(`Fee item ${feeItemId} not found.`);
    if (!['Draft', 'Rejected'].includes(feeItem.feeVersion.status)) {
      throw Errors.conflict(
        `A ${feeItem.feeVersion.status} tariff cannot be edited. Create a revised version, then submit it for approval.`,
        'TARIFF_LOCKED',
      );
    }
    const data: Prisma.FeeItemUpdateInput = {};
    if (dto.amountEtb !== undefined && dto.amountEtb !== null) {
      data.amountEtb = new Prisma.Decimal(validAmount(dto.amountEtb).toFixed(2));
    }
    if (dto.description !== undefined) {
      const description = typeof dto.description === 'string' ? dto.description.trim().slice(0, 120) : '';
      if (feeItem.category === 'Other' && !description) {
        throw Errors.validation('Describe the fee (for example "Uniform") when the category is Other.');
      }
      data.description = description || null;
    }
    const dueDate = parseFeeDueDate(dto.dueDate);
    if (dueDate !== undefined) data.dueDate = dueDate;
    if (typeof dto.isRecurringPeriodized === 'boolean') {
      const oneTime = ['application', 'registration', 'enrollment'].includes(feeItem.category.toLowerCase());
      data.isRecurringPeriodized = oneTime ? false : dto.isRecurringPeriodized;
    }
    if (Object.keys(data).length === 0) throw Errors.validation('Nothing to change.');

    const day = (d: Date | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : null);
    return await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM fee_version WHERE id = ${feeItem.feeVersionId}::uuid FOR UPDATE`;
      const locked = await tx.feeVersion.findUnique({ where: { id: feeItem.feeVersionId }, select: { status: true } });
      if (!locked || !['Draft', 'Rejected'].includes(locked.status)) {
        throw Errors.conflict('This tariff was submitted or published meanwhile and can no longer be edited.', 'TARIFF_LOCKED');
      }
      // Renaming an Other fee changes its identity: it must not collide with another fee of the tariff.
      if (data.description !== undefined) {
        await assertNoDuplicateFee(
          tx,
          feeItem.feeVersionId,
          { category: feeItem.category, description: (data.description as string | null) ?? null, gradeId: feeItem.gradeId },
          feeItemId,
        );
      }
      const updated = await tx.feeItem.update({ where: { id: feeItemId }, data });
      await this.audit.log(
        {
          actorUserId: userId,
          action: 'FEE_ITEM_UPDATED',
          entityType: 'FeeItem',
          entityId: feeItemId,
          details: {
            feeVersionId: feeItem.feeVersionId,
            category: feeItem.category,
            description: updated.description,
            amountEtb: Number(updated.amountEtb),
            dueDate: day(updated.dueDate),
            before: { amountEtb: Number(feeItem.amountEtb), description: feeItem.description, dueDate: day(feeItem.dueDate) },
          },
        },
        tx,
      );
      return updated;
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
  async freezeFeeSchedule(feeVersionId: string, _userId: string) {
    const feeVersion = await this.prisma.feeVersion.findUnique({
      where: { id: feeVersionId },
      select: { id: true, status: true },
    });

    if (!feeVersion) {
      throw Errors.notFound(`Fee version ${feeVersionId} not found.`);
    }

    // A schedule is locked by Director approval: Approved/Active/Superseded versions reject every change
    // (createFeeItem / deleteFeeItem). There is no separate frozen flag to set.
    const frozen = !['Draft', 'Rejected'].includes(feeVersion.status);
    return { feeVersionId, status: feeVersion.status, frozen, message: frozen ? 'Schedule is locked.' : 'The schedule is locked when the School Director approves this version.' };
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

    if (!['Draft', 'Rejected'].includes(feeItem.feeVersion.status)) {
      throw Errors.conflict(
        `Cannot delete fee item from an immutable fee version in status '${feeItem.feeVersion.status}'.`,
      );
    }

    return await this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`SELECT id FROM fee_version WHERE id = ${feeItem.feeVersionId}::uuid FOR UPDATE`;
      }
      const lockedVersion = await tx.feeVersion.findUnique({
        where: { id: feeItem.feeVersionId },
        select: { status: true },
      });
      if (!lockedVersion || !['Draft', 'Rejected'].includes(lockedVersion.status)) {
        throw Errors.conflict(
          `Cannot delete fee item from an immutable fee version in status '${lockedVersion?.status ?? 'Unknown'}'.`,
        );
      }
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
