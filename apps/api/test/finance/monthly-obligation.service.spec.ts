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

  describe('generateEnrollmentInvoice / billEnrollment (IC-12, TC-041)', () => {
    let created: any[];
    beforeEach(() => {
      created = [];
      mockPrisma.studentEnrollment.findUnique.mockResolvedValue({
        id: enrId,
        studentId: 'stu-1',
        academicYearId: 'ay-2026',
        gradeId,
        status: 'Active',
        student: { studentCode: 'MAFED/2026/0001' },
      });
      mockFeeVersionService.getActiveFeeVersion.mockResolvedValue({
        id: fvId,
        name: '2026/27 Fees',
        periodCount: 10,
        effectiveFrom: new Date('2026-09-01'),
      });
      mockFeeItemService.getFeeItemsByVersion.mockResolvedValue([
        { id: 'fi-tuition', category: 'Tuition', description: null, gradeId, amountEtb: new Prisma.Decimal(2000), isRecurringPeriodized: true },
        { id: 'fi-registration', category: 'Enrollment', description: null, gradeId: null, amountEtb: new Prisma.Decimal(1500), isRecurringPeriodized: false },
        { id: 'fi-application', category: 'Application', description: null, gradeId: null, amountEtb: new Prisma.Decimal(300), isRecurringPeriodized: false },
      ]);
      mockPrisma.$executeRaw = vi.fn().mockResolvedValue(1);
      mockPrisma.$queryRaw = vi.fn().mockResolvedValue([{ n: 41 }]);
      mockPrisma.invoiceItem.findMany = vi.fn().mockResolvedValue([]);
      mockPrisma.invoiceItem.createMany = vi.fn().mockResolvedValue({ count: 2 });
      mockPrisma.monthlyObligation.createMany = vi.fn(async ({ data }: any) => {
        data.forEach((d: any) => created.push({ id: `ob-${d.periodNo}`, ...d }));
        return { count: data.length };
      });
      mockPrisma.monthlyObligation.findMany = vi.fn(async () => created);
      mockPrisma.invoice.findUnique = vi.fn(async () => ({ id: 'inv-1', invoiceNumber: 'INV-2026-000042', monthlyObligations: created }));
    });

    it('bills the approved tariff: 10 periods, one-time fees in period 1, never the application fee', async () => {
      const result = await service.generateEnrollmentInvoice({ studentEnrollmentId: enrId }, userId);

      expect(mockPrisma.$executeRaw).toHaveBeenCalled(); // invoicing lock
      expect(mockPrisma.invoice.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          invoiceNumber: expect.stringMatching(/^INV-\d{4}-000042$/),
          feeVersionId: fvId,
          studentEnrollmentId: enrId,
          totalAmountEtb: new Prisma.Decimal('21500.00'), // 2000 x 10 + 1500
        }),
      });
      const billed = mockPrisma.invoiceItem.createMany.mock.calls[0][0].data.map((d: any) => d.feeItemId);
      expect(billed).toEqual(['fi-tuition', 'fi-registration']);
      expect(created).toHaveLength(10);
      expect(Number(created[0].amountDue)).toBe(3500);
      expect(created.slice(1).every((o) => Number(o.amountDue) === 2000)).toBe(true);
      expect(result.monthlyObligations).toHaveLength(10);
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('is idempotent: when every fee is already billed it returns the latest invoice', async () => {
      mockPrisma.invoiceItem.findMany.mockResolvedValue([
        { feeItemId: 'fi-tuition', feeItem: { category: 'Tuition', description: null, gradeId } },
        { feeItemId: 'fi-registration', feeItem: { category: 'Enrollment', description: null, gradeId: null } },
      ]);
      mockPrisma.invoice.findFirst.mockResolvedValue({ id: 'existing-inv', invoiceNumber: 'INV-2026-000001', monthlyObligations: [] });

      const result = await service.generateEnrollmentInvoice({ studentEnrollmentId: enrId }, userId);

      expect(result.id).toBe('existing-inv');
      expect(mockPrisma.invoice.create).not.toHaveBeenCalled();
    });

    it('refuses to bill a fee twice, also when a later tariff re-creates it', async () => {
      mockPrisma.invoiceItem.findMany.mockResolvedValue([
        { feeItemId: 'fi-registration-v1', feeItem: { category: 'Enrollment', description: null, gradeId: null } },
      ]);
      await expect(
        service.billEnrollment({ studentEnrollmentId: enrId, feeItemIds: ['fi-registration'] }, userId),
      ).rejects.toMatchObject({ subCode: 'FEE_ALREADY_INVOICED' });
      expect(mockPrisma.invoice.create).not.toHaveBeenCalled();
    });

    it('refuses fees that are not in the approved tariff for the student grade (or application fees)', async () => {
      await expect(
        service.billEnrollment({ studentEnrollmentId: enrId, feeItemIds: ['fi-grade-10'] }, userId),
      ).rejects.toMatchObject({ subCode: 'FEE_ITEM_NOT_APPLICABLE' });
      await expect(
        service.billEnrollment({ studentEnrollmentId: enrId, feeItemIds: ['fi-application'] }, userId),
      ).rejects.toMatchObject({ subCode: 'FEE_ITEM_NOT_APPLICABLE' });
    });

    it('does not bill withdrawn enrollments', async () => {
      mockPrisma.studentEnrollment.findUnique.mockResolvedValue({
        id: enrId, studentId: 'stu-1', academicYearId: 'ay-2026', gradeId, status: 'Withdrawn', student: { studentCode: 'X' },
      });
      await expect(service.generateEnrollmentInvoice({ studentEnrollmentId: enrId }, userId)).rejects.toMatchObject({
        subCode: 'ENROLLMENT_NOT_BILLABLE',
      });
    });

    it('should throw notFound if enrollment does not exist', async () => {
      mockPrisma.studentEnrollment.findUnique.mockResolvedValue(null);

      await expect(
        service.generateEnrollmentInvoice({ studentEnrollmentId: 'unknown' }, userId),
      ).rejects.toThrow(SmisDomainError);
    });

    it('legacy generation without an enrollment never invents an amount', async () => {
      await expect(service.generateProspectiveObligations({ annualTuitionEtb: 15000 } as any, userId)).rejects.toThrow(SmisDomainError);
      expect(mockPrisma.invoice.create).not.toHaveBeenCalled();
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
