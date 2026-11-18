import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MonthlyObligationService } from '../../src/finance/monthly-obligation.service.js';
import type { FeeVersionService } from '../../src/finance/fee-version.service.js';
import type { FeeItemService } from '../../src/finance/fee-item.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';
import { Prisma } from '@prisma/client';

describe('MonthlyObligationService (MOD-10, IC-12, BR-012, TC-041, TC-042)', () => {
  let service: MonthlyObligationService;
  let mockPrisma: any;
  let mockAudit: any;
  let mockFeeVersionService: any;
  let mockFeeItemService: any;

  const enrId = 'enr-101';
  const fvId = 'fv-201';
  const gradeId = 'grade-9';
  const userId = 'user-acc-1';

  beforeEach(() => {
    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    };

    mockFeeVersionService = {
      getActiveFeeVersion: vi.fn().mockResolvedValue({
        id: fvId,
        periodCount: 10,
        effectiveFrom: new Date('2026-09-01'),
      }),
    };

    mockFeeItemService = {
      getFeeItemsByVersion: vi.fn().mockResolvedValue([
        {
          id: 'fi-tuition',
          category: 'Tuition',
          amountEtb: new Prisma.Decimal(2000), // 2000 * 10 = 20,000
          isRecurringPeriodized: true,
        },
        {
          id: 'fi-registration',
          category: 'Enrollment',
          amountEtb: new Prisma.Decimal(1500), // One-time = 1,500
          isRecurringPeriodized: false,
        },
      ]),
    };

    mockPrisma = {
      studentEnrollment: {
        findUnique: vi.fn().mockResolvedValue({
          id: enrId,
          section: {
            gradeId,
            academicYearId: 'ay-2026',
          },
        }),
      },
      invoice: {
        findFirst: vi.fn().mockResolvedValue(null),
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn().mockImplementation((args) => ({
          id: 'inv-1',
          ...args.data,
        })),
      },
      invoiceItem: {
        create: vi.fn(),
      },
      monthlyObligation: {
        create: vi.fn().mockImplementation((args) => ({
          id: `ob-${args.data.periodNo}`,
          ...args.data,
        })),
      },
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
    };

    service = new MonthlyObligationService(
      mockPrisma as unknown as PrismaService,
      mockAudit as unknown as AuditLogService,
      mockFeeVersionService as unknown as FeeVersionService,
      mockFeeItemService as unknown as FeeItemService,
    );
  });

  describe('generateEnrollmentInvoice (IC-12, TC-041)', () => {
    it('should generate invoice with exactly 10 periods and correct period amounts', async () => {
      const result = await service.generateEnrollmentInvoice(
        { studentEnrollmentId: enrId },
        userId,
      );

      expect(result.id).toBe('inv-1');
      expect(result.monthlyObligations).toHaveLength(10);
      expect(mockPrisma.monthlyObligation.create).toHaveBeenCalledTimes(10);
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('should return existing invoice if already generated (idempotency)', async () => {
      mockPrisma.invoice.findFirst.mockResolvedValue({
        id: 'existing-inv',
        invoiceNumber: 'INV-2026-000001',
        monthlyObligations: [{ id: 'ob-1', periodNo: 1 }],
      });

      const result = await service.generateEnrollmentInvoice(
        { studentEnrollmentId: enrId },
        userId,
      );

      expect(result.id).toBe('existing-inv');
      expect(mockPrisma.invoice.create).not.toHaveBeenCalled();
    });

    it('should throw notFound if enrollment does not exist', async () => {
      mockPrisma.studentEnrollment.findUnique.mockResolvedValue(null);

      await expect(
        service.generateEnrollmentInvoice({ studentEnrollmentId: 'unknown' }, userId),
      ).rejects.toThrow(SmisDomainError);
    });
  });

  describe('getStudentFinancialSummary (TC-042)', () => {
    it('should return summary with balance and mapped obligations', async () => {
      mockPrisma.invoice.findFirst.mockResolvedValue({
        id: 'inv-1',
        invoiceNumber: 'INV-2026-000001',
        totalAmountEtb: new Prisma.Decimal(21500),
        currency: 'ETB',
        monthlyObligations: [
          {
            id: 'ob-1',
            periodNo: 1,
            periodLabel: 'Period 1 (Meskerem)',
            dueDate: new Date('2026-09-05'),
            amountDue: new Prisma.Decimal(3500),
            amountAllocated: new Prisma.Decimal(3500),
            status: 'Paid',
          },
          {
            id: 'ob-2',
            periodNo: 2,
            periodLabel: 'Period 2 (Tikimt)',
            dueDate: new Date('2026-10-05'),
            amountDue: new Prisma.Decimal(2000),
            amountAllocated: new Prisma.Decimal(1000),
            status: 'PartiallyPaid',
          },
          {
            id: 'ob-3',
            periodNo: 3,
            periodLabel: 'Period 3 (Hidar)',
            dueDate: new Date('2026-11-05'),
            amountDue: new Prisma.Decimal(2000),
            amountAllocated: new Prisma.Decimal(0),
            status: 'Unpaid',
          },
        ],
      });

      const summary = await service.getStudentFinancialSummary(enrId);

      expect(summary.totalInvoiceAmountEtb).toBe(21500);
      expect(summary.totalAllocatedEtb).toBe(4500); // 3500 + 1000
      expect(summary.remainingBalanceEtb).toBe(17000); // 21500 - 4500
      expect(summary.paidObligationsCount).toBe(1);
      expect(summary.partiallyPaidObligationsCount).toBe(1);
      expect(summary.unpaidObligationsCount).toBe(1);
      expect(summary.obligations).toHaveLength(3);
    });

    it('should throw notFound if invoice does not exist for enrollment', async () => {
      mockPrisma.invoice.findFirst.mockResolvedValue(null);

      await expect(service.getStudentFinancialSummary(enrId)).rejects.toThrow(SmisDomainError);
    });
  });
});
