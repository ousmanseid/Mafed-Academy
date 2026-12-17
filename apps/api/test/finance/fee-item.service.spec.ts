import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FeeItemService, parseFeeDueDate } from '../../src/finance/fee-item.service.js';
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
        findUnique: vi.fn().mockResolvedValue({ id: fvId, status: 'Draft' }),
      },
      grade: {
        findUnique: vi.fn().mockResolvedValue({ id: 'grade-9', name: 'Grade 9' }),
      },
      feeItem: {
        findUnique: vi.fn(),
        // The tariff's other fees, checked for a duplicate before a fee is added or changed.
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn(),
        delete: vi.fn(),
        update: vi.fn(),
      },
      // Row locks (SELECT ... FOR UPDATE) taken inside the transaction.
      $queryRaw: vi.fn().mockResolvedValue([{ id: 'locked' }]),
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
    it('should delete fee item when fee version is Draft', async () => {
      mockPrisma.feeItem.findUnique.mockResolvedValue({
        id: 'fi-1',
        feeVersionId: fvId,
        category: 'Transport',
        amountEtb: new Prisma.Decimal(800),
        feeVersion: { status: 'Draft' },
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

  describe('payment deadline and fee changes on a school-wide tariff', () => {
    it('parses the payment deadline: absent, cleared or a valid YYYY-MM-DD date', () => {
      expect(parseFeeDueDate(undefined)).toBeUndefined();
      expect(parseFeeDueDate(null)).toBeNull();
      expect(parseFeeDueDate('')).toBeNull();
      expect(parseFeeDueDate('2026-10-05')!.toISOString().slice(0, 10)).toBe('2026-10-05');
      expect(() => parseFeeDueDate('05/10/2026')).toThrow(SmisDomainError);
    });

    it('changes the amount and deadline of a fee on a draft tariff and audits the before/after values', async () => {
      mockPrisma.feeItem.findUnique.mockResolvedValue({
        id: 'fi-1',
        feeVersionId: fvId,
        category: 'Tuition',
        description: null,
        amountEtb: new Prisma.Decimal(2500),
        dueDate: null,
        feeVersion: { id: fvId, status: 'Draft' },
      });
      mockPrisma.feeItem.update.mockImplementation(async ({ data }: any) => ({
        id: 'fi-1',
        description: null,
        amountEtb: data.amountEtb,
        dueDate: data.dueDate,
      }));

      await service.updateFeeItem('fi-1', { amountEtb: 2750, dueDate: '2026-10-05' }, userId);

      const data = mockPrisma.feeItem.update.mock.calls[0][0].data;
      expect(Number(data.amountEtb)).toBe(2750);
      expect(data.dueDate.toISOString().slice(0, 10)).toBe('2026-10-05');
      expect(mockAudit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'FEE_ITEM_UPDATED',
          details: expect.objectContaining({
            feeVersionId: fvId,
            amountEtb: 2750,
            dueDate: '2026-10-05',
            before: { amountEtb: 2500, description: null, dueDate: null },
          }),
        }),
        expect.anything(),
      );
    });

    it('refuses to change a fee of a submitted or published tariff (history is never rewritten)', async () => {
      for (const status of ['Proposed', 'Active', 'Approved', 'Deactivated']) {
        mockPrisma.feeItem.findUnique.mockResolvedValue({
          id: 'fi-1',
          feeVersionId: fvId,
          category: 'Tuition',
          amountEtb: new Prisma.Decimal(2500),
          feeVersion: { id: fvId, status },
        });
        await expect(service.updateFeeItem('fi-1', { amountEtb: 1 }, userId)).rejects.toMatchObject({ subCode: 'TARIFF_LOCKED' });
      }
      expect(mockPrisma.feeItem.update).not.toHaveBeenCalled();
    });
  });
});
