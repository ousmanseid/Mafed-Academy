import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FeeItemService } from '../../src/finance/fee-item.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';
import { Prisma } from '@prisma/client';

describe('FeeItemService (MOD-10, BR-006, TC-041)', () => {
  let service: FeeItemService;
  let mockPrisma: any;
  let mockAudit: any;

  const fvId = 'fv-101';
  const userId = 'user-acc-1';

  beforeEach(() => {
    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    };

    mockPrisma = {
      feeVersion: {
        findUnique: vi.fn().mockResolvedValue({ id: fvId, status: 'Proposed' }),
      },
      grade: {
        findUnique: vi.fn().mockResolvedValue({ id: 'grade-9', name: 'Grade 9' }),
      },
      feeItem: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        delete: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
    };

    service = new FeeItemService(
      mockPrisma as unknown as PrismaService,
      mockAudit as unknown as AuditLogService,
    );
  });

  describe('createFeeItem (BR-006, TC-041)', () => {
    it('should create fee item with category Tuition and Decimal amount', async () => {
      mockPrisma.feeItem.create.mockResolvedValue({
        id: 'fi-1',
        feeVersionId: fvId,
        category: 'Tuition',
        amountEtb: new Prisma.Decimal(2500),
        isRecurringPeriodized: true,
      });

      const result = await service.createFeeItem(
        {
          feeVersionId: fvId,
          category: 'Tuition',
          amountEtb: 2500,
          isRecurringPeriodized: true,
        },
        userId,
      );

      expect(result.id).toBe('fi-1');
      expect(result.category).toBe('Tuition');
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('should reject fee item if amount is <= 0', async () => {
      await expect(
        service.createFeeItem(
          {
            feeVersionId: fvId,
            category: 'Tuition',
            amountEtb: 0,
          },
          userId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });

    it('should reject fee item with invalid category', async () => {
      await expect(
        service.createFeeItem(
          {
            feeVersionId: fvId,
            category: 'InvalidCategory' as any,
            amountEtb: 1000,
          },
          userId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });

    it('should reject creating fee item if fee version is already Active or Approved', async () => {
      mockPrisma.feeVersion.findUnique.mockResolvedValue({ id: fvId, status: 'Active' });

      await expect(
        service.createFeeItem(
          {
            feeVersionId: fvId,
            category: 'Tuition',
            amountEtb: 2000,
          },
          userId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });
  });

  describe('deleteFeeItem', () => {
    it('should delete fee item when fee version is Proposed', async () => {
      mockPrisma.feeItem.findUnique.mockResolvedValue({
        id: 'fi-1',
        feeVersionId: fvId,
        category: 'Transport',
        amountEtb: new Prisma.Decimal(800),
        feeVersion: { status: 'Proposed' },
      });

      const result = await service.deleteFeeItem('fi-1', userId);
      expect(result.deleted).toBe(true);
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('should reject deletion when parent fee version is Active', async () => {
      mockPrisma.feeItem.findUnique.mockResolvedValue({
        id: 'fi-1',
        feeVersion: { status: 'Active' },
      });

      await expect(service.deleteFeeItem('fi-1', userId)).rejects.toThrow(SmisDomainError);
    });
  });
});
