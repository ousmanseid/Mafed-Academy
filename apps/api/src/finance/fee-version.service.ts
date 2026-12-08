import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { Errors, OutboxEventType } from '@mafed/shared';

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
 * Rules:
 * - BR-023: Fee version changes require School Director approval (ACT-03)
 * - PR-04: Fee versions are effective-dated and immutable once approved/active
 * - SC-06: Separation of duties: Submitter cannot approve their own proposed fee version
 * - Currency is strictly ETB
 * - Default institutional period count is 10 (BR-026, D-46)
 * - Approving a fee version supersedes prior active versions for the academic year
 * - Emits EV-09 (fee_version.approved)
 */
@Injectable()
export class FeeVersionService {
  private readonly logger = new Logger(FeeVersionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly outbox: OutboxService,
  ) {}

  /**
   * Propose a new fee version for an academic year (WF-14, PR-04)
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
          status: 'Proposed',
          effectiveFrom,
          effectiveTo,
          proposedByUserId,
        },
      });

      let copiedItems = 0;
      if (dto.copyFromFeeVersionId) {
        const source = await tx.feeVersion.findUnique({
          where: { id: dto.copyFromFeeVersionId },
          select: { academicYearId: true, feeItems: true },
        });
        if (!source || source.academicYearId !== dto.academicYearId) {
          throw Errors.validation('The version to copy from must belong to the same academic year.');
        }
        await tx.feeItem.createMany({
          data: source.feeItems.map((item) => ({
            feeVersionId: feeVersion.id,
            gradeId: item.gradeId,
            category: item.category,
            description: item.description,
            amountEtb: item.amountEtb,
            isRecurringPeriodized: item.isRecurringPeriodized,
          })),
        });
        copiedItems = source.feeItems.length;
      }

      await this.audit.log(
        {
          actorUserId: proposedByUserId,
          action: 'FEE_VERSION_PROPOSED',
          entityType: 'FeeVersion',
          entityId: feeVersion.id,
          details: {
            academicYearId: dto.academicYearId,
            versionNo: nextVersionNo,
            name: dto.name,
            periodCount,
            copiedFromFeeVersionId: dto.copyFromFeeVersionId ?? null,
            copiedItems,
          },
        },
        tx,
      );

      this.logger.log(`Fee version proposed: ${feeVersion.name} v${nextVersionNo} (ID: ${feeVersion.id})`);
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

    return await this.prisma.$transaction(async (tx) => {
      // 1. Supersede any previously Active or Approved fee version for this academic year
      await tx.feeVersion.updateMany({
        where: {
          academicYearId: feeVersion.academicYearId,
          status: { in: ['Approved', 'Active'] },
          id: { not: feeVersionId },
        },
        data: {
          status: 'Superseded',
        },
      });

      // 2. Mark this fee version as Approved & Active
      const approvedVersion = await tx.feeVersion.update({
        where: { id: feeVersionId },
        data: {
          status: 'Active',
          approvedByUserId,
        },
      });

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
          },
        },
        tx,
      );

      this.logger.log(`Fee version ${feeVersion.id} v${feeVersion.versionNo} approved by Director ${approvedByUserId}`);
      return approvedVersion;
    });
  }

  /**
   * Get active fee version for an academic year
   */
  async getActiveFeeVersion(academicYearId: string) {
    const active = await this.prisma.feeVersion.findFirst({
      // Approval sets Active; Approved is accepted for versions approved before that rule.
      where: {
        academicYearId,
        status: { in: ['Active', 'Approved'] },
      },
      include: {
        feeItems: true,
      },
      orderBy: { versionNo: 'desc' },
    });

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
      where: { academicYearId },
      include: {
        feeItems: true,
      },
      orderBy: { versionNo: 'desc' },
    });
  }
}
