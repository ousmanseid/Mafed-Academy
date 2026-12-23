import { describe, it, expect, beforeEach, vi } from 'vitest';
import { PaymentAllocationService } from '../../src/finance/payment-allocation.service.js';
import { Prisma } from '@prisma/client';
import { executeRawMock, savedPeriods } from './saved-periods.js';

describe('PaymentAllocationService (IC-08, IC-09, P-7, TC-045, TC-049)', () => {
  let service: PaymentAllocationService;
  let mockPrisma: any;
  let mockAudit: any;

  beforeEach(() => {
    mockPrisma = {
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
      payment: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      monthlyObligation: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        update: vi.fn(),
      },
      paymentAllocation: {
        create: vi.fn(),
        createMany: vi.fn(),
      },
      $executeRaw: executeRawMock(),
      paymentEvent: {
        create: vi.fn(),
      },
      studentEnrollment: {
        findMany: vi.fn().mockResolvedValue([{ id: 'enr-1' }]),
      },
    };

    mockAudit = {
      log: vi.fn().mockResolvedValue({ id: 'aud-1' }),
    };

    service = new PaymentAllocationService(mockPrisma, mockAudit);
  });

  it('rejects allocation when payment is not in Verified status (P-6, BR-007, TC-045)', async () => {
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'pay-1',
      status: 'Initiated',
      amount: new Prisma.Decimal(1500),
      paymentAllocations: [],
    });

    await expect(
      service.allocatePayment('pay-1', [{ obligationId: 'ob-1', amountEtb: 500 }]),
    ).rejects.toThrow(/Only 'Verified' payments can be allocated/);
  });

  it('enforces IC-08: sum(allocations) <= payment.amount', async () => {
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'pay-1',
      status: 'Verified',
      amount: new Prisma.Decimal(1000),
      paymentAllocations: [
        { id: 'pa-1', amount: new Prisma.Decimal(800) },
      ],
    });

    // Attempting to allocate 300 more when 800 already allocated of 1000 total
    await expect(
      service.allocatePayment('pay-1', [{ obligationId: 'ob-1', amountEtb: 300 }]),
    ).rejects.toThrow(/IC-08 Violation: Total allocations/);
  });

  it('enforces IC-09: obligation.amount_allocated <= obligation.amount_due', async () => {
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'pay-1',
      status: 'Verified',
      amount: new Prisma.Decimal(2000),
      paymentAllocations: [],
    });

    mockPrisma.monthlyObligation.findUnique.mockResolvedValue({
      id: 'ob-1',
      periodLabel: 'Tikimt (Month 2)',
      amountDue: new Prisma.Decimal(1000),
      amountAllocated: new Prisma.Decimal(800),
      periodNo: 2,
    });

    // Attempting to allocate 400 when only 200 due remaining
    await expect(
      service.allocatePayment('pay-1', [{ obligationId: 'ob-1', amountEtb: 400 }]),
    ).rejects.toThrow(/IC-09 Violation: Obligation Tikimt/);
  });

  it('successfully executes decoupled multi-period allocation and marks fully paid obligations (P-7, TC-045)', async () => {
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'pay-1',
      status: 'Verified',
      amount: new Prisma.Decimal(1500),
      paymentAllocations: [],
    });

    mockPrisma.monthlyObligation.findUnique
      .mockResolvedValueOnce({
        id: 'ob-1',
        periodLabel: 'Meskerem (Month 1)',
        amountDue: new Prisma.Decimal(1000),
        amountAllocated: new Prisma.Decimal(0),
        periodNo: 1,
      })
      .mockResolvedValueOnce({
        id: 'ob-2',
        periodLabel: 'Tikimt (Month 2)',
        amountDue: new Prisma.Decimal(1000),
        amountAllocated: new Prisma.Decimal(0),
        periodNo: 2,
      });

    const result = await service.allocatePayment(
      'pay-1',
      [
        { obligationId: 'ob-1', amountEtb: 1000 },
        { obligationId: 'ob-2', amountEtb: 500 },
      ],
      'user-accountant-1',
    );

    expect(result.paymentId).toBe('pay-1');
    expect(result.totalAllocated).toBe(1500);
    expect(result.remainingUnallocated).toBe(0);
    expect(result.paymentStatus).toBe('Allocated');
    expect(result.allocations).toHaveLength(2);

    // Obligation 1 should be Paid, obligation 2 PartiallyPaid
    expect(savedPeriods(mockPrisma.$executeRaw)).toEqual([
      { id: 'ob-1', amountAllocated: '1000.00', status: 'Paid' },
      { id: 'ob-2', amountAllocated: '500.00', status: 'PartiallyPaid' },
    ]);
    // One allocation row per period, reported with the id it was stored under.
    const stored = mockPrisma.paymentAllocation.createMany.mock.calls[0][0].data;
    expect(stored.map((a: any) => [a.paymentId, a.obligationId, Number(a.amount), a.allocatedByUserId])).toEqual([
      ['pay-1', 'ob-1', 1000, 'user-accountant-1'],
      ['pay-1', 'ob-2', 500, 'user-accountant-1'],
    ]);
    expect(result.allocations.map((a) => a.allocationId)).toEqual(stored.map((a: any) => a.id));

    // Payment updated to Allocated
    expect(mockPrisma.payment.update).toHaveBeenCalledWith({
      where: { id: 'pay-1' },
      data: { status: 'Allocated' },
    });

    expect(mockAudit.log).toHaveBeenCalled();
  });

  it('supports FIFO auto-allocation across student unpaid obligations (P-7, TC-045)', async () => {
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'pay-2',
      studentId: 'student-99',
      status: 'Verified',
      amount: new Prisma.Decimal(1800),
      paymentAllocations: [],
    });

    mockPrisma.monthlyObligation.findMany.mockResolvedValue([
      {
        id: 'ob-1',
        periodNo: 1,
        periodLabel: 'Meskerem',
        amountDue: new Prisma.Decimal(1000),
        amountAllocated: new Prisma.Decimal(0),
      },
      {
        id: 'ob-2',
        periodNo: 2,
        periodLabel: 'Tikimt',
        amountDue: new Prisma.Decimal(1000),
        amountAllocated: new Prisma.Decimal(0),
      },
    ]);

    mockPrisma.monthlyObligation.findUnique
      .mockResolvedValueOnce({
        id: 'ob-1',
        periodLabel: 'Meskerem',
        amountDue: new Prisma.Decimal(1000),
        amountAllocated: new Prisma.Decimal(0),
        periodNo: 1,
      })
      .mockResolvedValueOnce({
        id: 'ob-2',
        periodLabel: 'Tikimt',
        amountDue: new Prisma.Decimal(1000),
        amountAllocated: new Prisma.Decimal(0),
        periodNo: 2,
      });

    const result = await service.autoAllocatePayment('pay-2', 'user-accountant-1');

    expect(result.totalAllocated).toBe(1800);
    expect(result.remainingUnallocated).toBe(0);
    expect(result.allocations).toHaveLength(2);
    expect(result.allocations[0].amountAllocated).toBe(1000);
    expect(result.allocations[1].amountAllocated).toBe(800);
    // Invoices are scoped through the student's enrollments (invoice has no student_id column).
    expect(mockPrisma.monthlyObligation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          invoice: expect.objectContaining({ studentEnrollmentId: { in: ['enr-1'] } }),
        }),
      }),
    );
  });
});
