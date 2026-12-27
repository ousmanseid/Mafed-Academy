import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { Errors, OutboxEventType } from '@mafed/shared';
import { dedupeFeeItems, loadEffectiveFeeVersion } from './invoice-builder.js';
import { NOT_DOCUMENT_FEES } from './document-fee.js';

export interface ProposeFeeVersionDto {
  academicYearId: string;
  name: string;
  effectiveFrom: string | Date;
  effectiveTo?: string | Date;
  periodCount?: number;
  /** Copy the fee items of an earlier version of the same academic year into the new proposal. */
  copyFromFeeVersionId?: string;
}

export interface ApproveFeeVersionDto {
  feeVersionId: string;
}

/**
 * Enterprise Fee Version & Effective-Dated Policy Management Service
 * Source Authority: MOD-10, WF-14, BR-023, PR-04, TC-040
 *
 * Workflow: Finance creates a Draft and adds its fees -> Finance submits it (Proposed) -> the School
 * Director approves it (Active) or rejects it with a reason (Rejected; Finance may revise and resubmit).
 * Only Draft and Rejected versions can be edited, so the Director approves exactly what was submitted.
 * Every step is in the audit log with its actor (created, fee added/removed, submitted, approved, rejected).
 *
 * Rules:
 * - BR-023: Fee version changes require School Director approval (ACT-03)
 * - PR-04: Fee versions are effective-dated and immutable once approved/active
 * - SC-06: Separation of duties: Submitter cannot approve their own proposed fee version
 * - Currency is strictly ETB
 * - Default institutional period count is 10 (BR-026, D-46)
 * - Approval is effective-dated: an earlier approved version stays in force until the day before the new
 *   version's effectiveFrom, then ends. Issued invoices keep their amounts; only new invoices use the new version.
 * - Emits EV-09 (fee_version.approved)
 */
/**
 * Why a tariff cannot be deleted, or null when it can: it is billing now (Active or Approved), or invoices were
 * issued from it. One rule for the delete action and for the tariff list's "deletable" flag.
 */
export function tariffDeleteBlocker(status: string, invoiceCount: number): string | null {
  if (invoiceCount > 0) {
    return `${invoiceCount} invoice${invoiceCount === 1 ? ' was' : 's were'} issued from this tariff, so it is kept for the financial record. It stays in the archive and is never billed again.`;
  }
  if (['Active', 'Approved'].includes(status)) {
    return 'This tariff is billing now. Publish a replacement or deactivate it first, then delete it.';
  }
  return null;
}

@Injectable()
export class FeeVersionService {
  private readonly logger = new Logger(FeeVersionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly outbox: OutboxService,
  ) {}

  /**
   * Create a new fee version (Draft) for an academic year (WF-14, PR-04). Submit it for approval when its
   * fees are entered.
   */
  async proposeFeeVersion(dto: ProposeFeeVersionDto, proposedByUserId: string) {
    if (!dto.name || typeof dto.name !== 'string' || dto.name.trim().length === 0) {
      throw Errors.validation('Fee version name is required.');
    }
    if (!dto.academicYearId || typeof dto.academicYearId !== 'string') {
      throw Errors.validation('academicYearId is required.');
    }

    const academicYear = await this.prisma.academicYear.findUnique({
      where: { id: dto.academicYearId },
    });

    if (!academicYear) {
      throw Errors.notFound(`Academic year ${dto.academicYearId} not found.`);
    }

    // Defaults to the start of the academic year.
    const effectiveFrom = new Date(dto.effectiveFrom ?? academicYear.startDate ?? Date.now());
    if (Number.isNaN(effectiveFrom.getTime())) {
      throw Errors.validation('effectiveFrom must be a valid date.');
    }
    let effectiveTo: Date | null = null;

    if (dto.effectiveTo) {
      effectiveTo = new Date(dto.effectiveTo);
      if (effectiveTo < effectiveFrom) {
        throw Errors.validation('effectiveTo cannot be before effectiveFrom.');
      }
    }

    const periodCount = dto.periodCount === undefined || dto.periodCount === null ? 10 : Number(dto.periodCount);
    if (!Number.isInteger(periodCount) || periodCount < 1 || periodCount > 12) {
      throw Errors.validation('periodCount must be between 1 and 12 periods per year.');
    }

    return await this.prisma.$transaction(async (tx) => {
      // One version number at a time per year: concurrent revisions wait here instead of colliding.
      await tx.$queryRaw`SELECT id FROM academic_year WHERE id = ${dto.academicYearId}::uuid FOR UPDATE`;
      // Find latest version number for this academic year
      const latest = await tx.feeVersion.findFirst({
        where: { academicYearId: dto.academicYearId },
        orderBy: { versionNo: 'desc' },
      });

      const nextVersionNo = latest ? latest.versionNo + 1 : 1;

      const feeVersion = await tx.feeVersion.create({
        data: {
          academicYearId: dto.academicYearId,
          versionNo: nextVersionNo,
          name: dto.name.trim(),
          currency: 'ETB',
          periodCount,
          status: 'Draft',
          effectiveFrom,
          effectiveTo,
          proposedByUserId,
        },
      });

      let copiedItems = 0;
      let mergedDuplicates: Array<{ id: string; category: string; description: string | null; amountEtb: number }> = [];
      if (dto.copyFromFeeVersionId) {
        const source = await tx.feeVersion.findUnique({
          where: { id: dto.copyFromFeeVersionId },
          select: { academicYearId: true, feeItems: true },
        });
        if (!source || source.academicYearId !== dto.academicYearId) {
          throw Errors.validation('The version to copy from must belong to the same academic year.');
        }
        // A revision starts from one line per fee: a duplicated line of the source tariff is merged here.
        const { items: sourceItems, duplicates } = dedupeFeeItems(source.feeItems);
        mergedDuplicates = duplicates.map((d) => ({ id: d.id, category: d.category, description: d.description, amountEtb: Number(d.amountEtb) }));
        await tx.feeItem.createMany({
          data: sourceItems.map((item) => ({
            feeVersionId: feeVersion.id,
            gradeId: item.gradeId,
            category: item.category,
            description: item.description,
            amountEtb: item.amountEtb,
            isRecurringPeriodized: item.isRecurringPeriodized,
            dueDate: item.dueDate,
          })),
        });
        copiedItems = sourceItems.length;
      }

      await this.audit.log(
        {
          actorUserId: proposedByUserId,
          action: 'FEE_VERSION_CREATED',
          entityType: 'FeeVersion',
          entityId: feeVersion.id,
          details: {
            academicYearId: dto.academicYearId,
            versionNo: nextVersionNo,
            name: dto.name,
            periodCount,
            copiedFromFeeVersionId: dto.copyFromFeeVersionId ?? null,
            copiedItems,
            ...(mergedDuplicates.length ? { mergedDuplicateFeeItems: mergedDuplicates } : {}),
          },
        },
        tx,
      );

      this.logger.log(`Fee version created (Draft): ${feeVersion.name} v${nextVersionNo} (ID: ${feeVersion.id})`);
      return feeVersion;
    });
  }

  /**
   * School Director approves proposed fee version (BR-023, SC-06, TC-040, EV-09)
   */
  async approveFeeVersion(feeVersionId: string, approvedByUserId: string) {
    const feeVersion = await this.prisma.feeVersion.findUnique({
      where: { id: feeVersionId },
      include: {
        feeItems: true,
      },
    });

    if (!feeVersion) {
      throw Errors.notFound(`Fee version ${feeVersionId} not found.`);
    }

    if (feeVersion.status !== 'Proposed') {
      throw Errors.conflict(
        `Cannot approve fee version with status '${feeVersion.status}'. Expected 'Proposed'.`,
      );
    }

    if (feeVersion.feeItems.length === 0) {
      throw Errors.validation('Add at least one fee item before approving this fee version.', undefined, 'FEE_VERSION_EMPTY');
    }

    // Separation of Duties: Submitter cannot approve own fee proposal (SC-06)
    if (feeVersion.proposedByUserId === approvedByUserId) {
      throw Errors.forbidden(
        'Separation of duties violation: School Director cannot approve their own proposed fee version (SC-06).',
      );
    }

    const effectiveFrom = new Date(feeVersion.effectiveFrom);
    const today = new Date();
    const takesEffectNow = effectiveFrom.getTime() <= Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
    const dayBefore = new Date(effectiveFrom.getTime() - 86_400_000);

    return await this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`SELECT id FROM academic_year WHERE id = ${feeVersion.academicYearId}::uuid FOR UPDATE`;
        await (tx as any).$queryRaw`SELECT id FROM fee_version WHERE id = ${feeVersionId}::uuid FOR UPDATE`;
      }
      if (typeof (tx as any).feeItem?.count === 'function') {
        const lockedItemsCount = await tx.feeItem.count({ where: { feeVersionId } });
        if (lockedItemsCount === 0) {
          throw Errors.validation('Add at least one fee item before approving this fee version.', undefined, 'FEE_VERSION_EMPTY');
        }
      }
      // 1. Earlier approved versions of the year: fully replaced ones (same or later start, or the new one
      //    already in force) become Superseded; one still in force until the new start date ends the day before.
      const earlier = await tx.feeVersion.findMany({
        where: { academicYearId: feeVersion.academicYearId, status: { in: ['Approved', 'Active'] }, id: { not: feeVersionId } },
        select: { id: true, effectiveFrom: true, effectiveTo: true },
        take: 50,
      });
      const supersede = earlier.filter((v) => takesEffectNow || new Date(v.effectiveFrom) >= effectiveFrom).map((v) => v.id);
      const endEarly = earlier
        .filter((v) => !supersede.includes(v.id) && (!v.effectiveTo || new Date(v.effectiveTo) > dayBefore))
        .map((v) => v.id);
      if (supersede.length) {
        await tx.feeVersion.updateMany({ where: { id: { in: supersede } }, data: { status: 'Superseded' } });
      }
      if (endEarly.length) {
        await tx.feeVersion.updateMany({ where: { id: { in: endEarly } }, data: { effectiveTo: dayBefore } });
      }

      // 2. Mark this fee version as Approved & Active (conditional: two Directors cannot both decide it)
      const moved = await tx.feeVersion.updateMany({
        where: { id: feeVersionId, status: 'Proposed' },
        data: { status: 'Active', approvedByUserId },
      });
      if (moved.count !== 1) throw Errors.conflict('This tariff was decided by someone else. Refresh and try again.');
      const approvedVersion = await tx.feeVersion.findUniqueOrThrow({ where: { id: feeVersionId } });

      // 3. Emit transactional outbox event EV-09: fee_version.approved
      await this.outbox.emit(
        {
          eventType: OutboxEventType.EV_09_FEE_VERSION_APPROVED,
          aggregateType: 'fee_version',
          aggregateId: feeVersion.id,
          payload: {
            feeVersionId: feeVersion.id,
            academicYearId: feeVersion.academicYearId,
            versionNo: feeVersion.versionNo,
            approvedByUserId,
            effectiveFrom: feeVersion.effectiveFrom,
          },
        },
        tx,
      );

      // 4. Record audit log
      await this.audit.log(
        {
          actorUserId: approvedByUserId,
          action: 'FEE_VERSION_APPROVED',
          entityType: 'FeeVersion',
          entityId: feeVersion.id,
          details: {
            academicYearId: feeVersion.academicYearId,
            versionNo: feeVersion.versionNo,
            itemCount: feeVersion.feeItems.length,
            effectiveFrom: feeVersion.effectiveFrom,
            supersededFeeVersionIds: supersede,
            endedEarlyFeeVersionIds: endEarly,
          },
        },
        tx,
      );

      this.logger.log(`Fee version ${feeVersion.id} v${feeVersion.versionNo} approved by Director ${approvedByUserId}`);
      return approvedVersion;
    });
  }

  /**
   * Finance submits a Draft (or a Rejected version it has revised) to the School Director (WF-14).
   */
  async submitFeeVersion(feeVersionId: string, submittedByUserId: string) {
    const feeVersion = await this.prisma.feeVersion.findUnique({
      where: { id: feeVersionId },
      select: { id: true, status: true, academicYearId: true, versionNo: true, name: true, _count: { select: { feeItems: true } } },
    });
    if (!feeVersion) throw Errors.notFound(`Fee version ${feeVersionId} not found.`);
    if (!['Draft', 'Rejected'].includes(feeVersion.status)) {
      throw Errors.conflict(`Only a Draft or Rejected tariff can be submitted; this one is '${feeVersion.status}'.`);
    }
    if (feeVersion._count.feeItems === 0) {
      throw Errors.validation('Add at least one fee before submitting this tariff for approval.', undefined, 'FEE_VERSION_EMPTY');
    }
    return await this.prisma.$transaction(async (tx) => {
      // One revision waits for the Director at a time per year: concurrent submits are serialised on the year,
      // so two changes can never be approved one over the other.
      await tx.$queryRaw`SELECT id FROM academic_year WHERE id = ${feeVersion.academicYearId}::uuid FOR UPDATE`;
      const waiting = await tx.feeVersion.findFirst({
        where: { academicYearId: feeVersion.academicYearId, status: 'Proposed', id: { not: feeVersionId } },
        select: { name: true, versionNo: true },
      });
      if (waiting) {
        throw Errors.conflict(
          `"${waiting.name}" (v${waiting.versionNo}) is already waiting for the School Director's decision. Submit this one after it is approved or rejected.`,
          'TARIFF_AWAITING_APPROVAL',
        );
      }
      // Conditional update: a concurrent submit or decision on the same version cannot both succeed.
      const moved = await tx.feeVersion.updateMany({
        where: { id: feeVersionId, status: feeVersion.status },
        data: { status: 'Proposed' },
      });
      if (moved.count !== 1) throw Errors.conflict('This tariff changed while you were submitting it. Refresh and try again.');
      await this.audit.log(
        {
          actorUserId: submittedByUserId,
          action: 'FEE_VERSION_SUBMITTED',
          entityType: 'FeeVersion',
          entityId: feeVersionId,
          details: {
            academicYearId: feeVersion.academicYearId,
            versionNo: feeVersion.versionNo,
            fromStatus: feeVersion.status,
            itemCount: feeVersion._count.feeItems,
          },
        },
        tx,
      );
      return tx.feeVersion.findUniqueOrThrow({ where: { id: feeVersionId } });
    });
  }

  /**
   * Finance permanently deletes a tariff no invoice was ever issued from, whatever its status (Draft, Rejected,
   * awaiting approval, Superseded or Deactivated). Its fees go with it; the audit log keeps what it contained.
   * The tariff billing now (Active or Approved) must be replaced or deactivated first, and a tariff with invoices
   * is kept for the financial record (the database refuses it too: invoices restrict deletion).
   */
  async deleteUnusedFeeVersion(feeVersionId: string, userId: string) {
    return await this.prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM fee_version WHERE id = ${feeVersionId}::uuid FOR UPDATE`;
      if (!locked) throw Errors.notFound('Tariff not found.');
      const version = await tx.feeVersion.findUniqueOrThrow({
        where: { id: feeVersionId },
        select: {
          id: true,
          name: true,
          versionNo: true,
          status: true,
          academicYearId: true,
          feeItems: { select: { category: true, description: true, gradeId: true, amountEtb: true } },
          _count: { select: { invoices: true } },
        },
      });
      const blocked = tariffDeleteBlocker(version.status, version._count.invoices);
      if (blocked) throw Errors.conflict(blocked, 'TARIFF_NOT_DELETABLE');
      await tx.feeVersion.delete({ where: { id: feeVersionId } });
      await this.audit.log(
        {
          actorUserId: userId,
          action: 'FEE_VERSION_DELETED',
          entityType: 'FeeVersion',
          entityId: feeVersionId,
          details: {
            academicYearId: version.academicYearId,
            versionNo: version.versionNo,
            name: version.name,
            status: version.status,
            feeItems: version.feeItems.map((i) => ({ ...i, amountEtb: Number(i.amountEtb) })),
          },
        },
        tx,
      );
      return { deleted: true, id: feeVersionId, name: version.name, versionNo: version.versionNo };
    });
  }

  /**
   * School Director rejects a submitted tariff with a reason (BR-023). It is never billable; Finance can
   * revise its fees and submit it again.
   */
  async rejectFeeVersion(feeVersionId: string, rejectedByUserId: string, reason: string) {
    const why = typeof reason === 'string' ? reason.trim().slice(0, 500) : '';
    if (why.length < 5) throw Errors.validation('Give a reason (at least 5 characters) for rejecting this tariff.');
    const feeVersion = await this.prisma.feeVersion.findUnique({
      where: { id: feeVersionId },
      select: { id: true, status: true, academicYearId: true, versionNo: true },
    });
    if (!feeVersion) throw Errors.notFound(`Fee version ${feeVersionId} not found.`);
    if (feeVersion.status !== 'Proposed') {
      throw Errors.conflict(`Only a tariff awaiting approval can be rejected; this one is '${feeVersion.status}'.`);
    }
    return await this.prisma.$transaction(async (tx) => {
      const moved = await tx.feeVersion.updateMany({ where: { id: feeVersionId, status: 'Proposed' }, data: { status: 'Rejected' } });
      if (moved.count !== 1) throw Errors.conflict('This tariff was decided by someone else. Refresh and try again.');
      await this.audit.log(
        {
          actorUserId: rejectedByUserId,
          action: 'FEE_VERSION_REJECTED',
          entityType: 'FeeVersion',
          entityId: feeVersionId,
          reason: why,
          details: { academicYearId: feeVersion.academicYearId, versionNo: feeVersion.versionNo, reason: why },
        },
        tx,
      );
      this.logger.log(`Fee version ${feeVersionId} v${feeVersion.versionNo} rejected by Director ${rejectedByUserId}`);
      return tx.feeVersion.findUniqueOrThrow({ where: { id: feeVersionId } });
    });
  }

  /**
   * Finance (or the Director) withdraws a published tariff: it stops applying to new invoices at once.
   * Invoices already issued from it, and payments against them, are never changed (BR-024). A reason is
   * required and recorded. If an earlier tariff was cut short only to make room for this one (a scheduled
   * replacement), its end date is restored so the earlier fees keep applying.
   */
  async deactivateFeeVersion(feeVersionId: string, userId: string, reason: string) {
    const why = typeof reason === 'string' ? reason.trim().slice(0, 500) : '';
    if (why.length < 5) throw Errors.validation('Give a reason (at least 5 characters) for deactivating this tariff.');
    const feeVersion = await this.prisma.feeVersion.findUnique({
      where: { id: feeVersionId },
      select: { id: true, status: true, academicYearId: true, versionNo: true, name: true, effectiveFrom: true },
    });
    if (!feeVersion) throw Errors.notFound(`Fee version ${feeVersionId} not found.`);
    if (!['Active', 'Approved'].includes(feeVersion.status)) {
      throw Errors.conflict(`Only a published tariff can be deactivated; this one is '${feeVersion.status}'.`, 'TARIFF_NOT_PUBLISHED');
    }
    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const dayBefore = new Date(new Date(feeVersion.effectiveFrom).getTime() - 86_400_000);
    return await this.prisma.$transaction(async (tx) => {
      const moved = await tx.feeVersion.updateMany({
        where: { id: feeVersionId, status: feeVersion.status },
        data: { status: 'Deactivated', deactivatedAt: now, deactivatedByUserId: userId, deactivationReason: why },
      });
      if (moved.count !== 1) throw Errors.conflict('This tariff changed while you were deactivating it. Refresh and try again.');
      // A scheduled replacement withdrawn before it starts: the tariff it would have replaced keeps applying.
      const restored = new Date(feeVersion.effectiveFrom) > today
        ? await tx.feeVersion.findMany({
            where: {
              academicYearId: feeVersion.academicYearId,
              status: { in: ['Active', 'Approved'] },
              id: { not: feeVersionId },
              effectiveTo: dayBefore,
            },
            select: { id: true },
            take: 10,
          })
        : [];
      if (restored.length) {
        await tx.feeVersion.updateMany({ where: { id: { in: restored.map((r) => r.id) } }, data: { effectiveTo: null } });
      }
      await this.audit.log(
        {
          actorUserId: userId,
          action: 'FEE_VERSION_DEACTIVATED',
          entityType: 'FeeVersion',
          entityId: feeVersionId,
          reason: why,
          details: {
            academicYearId: feeVersion.academicYearId,
            versionNo: feeVersion.versionNo,
            fromStatus: feeVersion.status,
            reason: why,
            restoredFeeVersionIds: restored.map((r) => r.id),
          },
        },
        tx,
      );
      this.logger.log(`Fee version ${feeVersionId} v${feeVersion.versionNo} deactivated by ${userId}`);
      return tx.feeVersion.findUniqueOrThrow({ where: { id: feeVersionId } });
    });
  }

  /**
   * Get active fee version for an academic year
   */
  async getActiveFeeVersion(academicYearId: string, asOf: Date = new Date()) {
    // The approved version in force on asOf (Approved is accepted for versions approved before Active).
    const active = await loadEffectiveFeeVersion(this.prisma, academicYearId, asOf);

    if (!active) {
      throw Errors.notFound(`No active fee version found for academic year ${academicYearId}.`);
    }

    return active;
  }

  /**
   * List fee versions for an academic year
   */
  async listFeeVersions(academicYearId: string) {
    return await this.prisma.feeVersion.findMany({
      where: { academicYearId, ...NOT_DOCUMENT_FEES },
      include: {
        feeItems: true,
      },
      orderBy: { versionNo: 'desc' },
    });
  }
}
