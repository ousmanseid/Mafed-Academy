import { describe, it, expect, beforeEach, vi } from 'vitest';
import { RefundAdjustmentService } from '../../src/finance/refund-adjustment.service.js';
import { Prisma } from '@prisma/client';

describe('RefundAdjustmentService (BR-024, BR-025, SC-06, SC-29, TC-046)', () => {
  let service: RefundAdjustmentService;
  let mockPrisma: any;
  let mockAudit: any;

  beforeEach(() => {
    mockPrisma = {
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
      payment: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      refund: {
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      paymentEvent: {
        create: vi.fn(),
      },
      invoice: {
        findUnique: vi.fn(),
      },
      monthlyObligation: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      adjustment: {
        create: vi.fn(),
      },
    };

    mockAudit = {
      log: vi.fn().mockResolvedValue({ id: 'aud-1' }),
    };

    service = new RefundAdjustmentService(mockPrisma, mockAudit);
  });

  describe('Refund Workflow (BR-024, SC-06, TC-046)', () => {
    it('rejects refund request when reason is under 10 characters', async () => {
      await expect(
        service.requestRefund(
          { paymentId: 'pay-1', amountEtb: 500, reason: 'Short' },
          'accountant-1',
        ),
      ).rejects.toThrow(/justification reason must be at least 10 characters/);
    });

    it('rejects refund request when refund exceeds available balance', async () => {
      mockPrisma.payment.findUnique.mockResolvedValue({
        id: 'pay-1',
        amount: new Prisma.Decimal(1000),
        status: 'Receipted',
        refunds: [
          { status: 'Approved', amountEtb: new Prisma.Decimal(700) },
        ],
      });

      await expect(
        service.requestRefund(
          {
            paymentId: 'pay-1',
            amountEtb: 400,
            reason: 'Excess payment withdrawal request',
          },
          'accountant-1',
        ),
      ).rejects.toThrow(/exceeds available refundable balance/);
    });

    it('successfully creates refund request in Pending status', async () => {
      mockPrisma.payment.findUnique.mockResolvedValue({
        id: 'pay-1',
        amount: new Prisma.Decimal(1000),
        status: 'Receipted',
        refunds: [],
      });

      mockPrisma.refund.create.mockImplementation(async ({ data }: any) => ({
        id: 'ref-1',
        ...data,
        createdAt: new Date(),
      }));

      const result = await service.requestRefund(
        {
          paymentId: 'pay-1',
          amountEtb: 1000,
          reason: 'Student transferred to another school',
        },
        'accountant-1',
      );

      expect(result.status).toBe('Pending');
      expect(result.amountEtb).toBe(1000);
      expect(result.requestedByUserId).toBe('accountant-1');
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('strictly prohibits self-approval by the requester (SC-06, SC-29, BR-024)', async () => {
      mockPrisma.refund.findUnique.mockResolvedValue({
        id: 'ref-1',
        status: 'Pending',
        requestedByUserId: 'director-accountant-same-user',
        amountEtb: new Prisma.Decimal(1000),
        payment: { id: 'pay-1', amount: new Prisma.Decimal(1000) },
      });

      await expect(
        service.reviewRefund(
          { refundId: 'ref-1', decision: 'Approve' },
          'director-accountant-same-user', // Same user attempting self-approval
        ),
      ).rejects.toThrow(/Requester cannot approve their own refund/);
    });

    it('allows distinct authorized director to approve refund and transitions payment to Refunded (BR-024, TC-046)', async () => {
      mockPrisma.refund.findUnique.mockResolvedValue({
        id: 'ref-1',
        status: 'Pending',
        requestedByUserId: 'accountant-1',
        amountEtb: new Prisma.Decimal(1000),
        payment: { id: 'pay-1', status: 'Receipted', amount: new Prisma.Decimal(1000) },
      });

      mockPrisma.refund.update.mockResolvedValue({
        id: 'ref-1',
        paymentId: 'pay-1',
        status: 'Approved',
        amountEtb: new Prisma.Decimal(1000),
        reason: 'Student transferred',
        requestedByUserId: 'accountant-1',
        approvedByUserId: 'director-2',
        createdAt: new Date(),
      });

      const result = await service.reviewRefund(
        { refundId: 'ref-1', decision: 'Approve', reviewerComment: 'Verified school transfer documents' },
        'director-2',
      );

      expect(result.status).toBe('Approved');
      expect(result.approvedByUserId).toBe('director-2');

      // Payment updated to Refunded
      expect(mockPrisma.payment.update).toHaveBeenCalledWith({
        where: { id: 'pay-1' },
        data: { status: 'Refunded' },
      });

      expect(mockPrisma.paymentEvent.create).toHaveBeenCalled();
      expect(mockAudit.log).toHaveBeenCalled();
    });
  });

  describe('Ledger Adjustment (BR-025, SC-29)', () => {
    it('creates append-only ledger adjustment and updates obligation on Waiver', async () => {
      mockPrisma.$queryRaw = vi.fn().mockResolvedValue([]);
      mockPrisma.invoice.update = vi.fn().mockResolvedValue({});
      mockPrisma.monthlyObligation.update = mockPrisma.monthlyObligation.update ?? vi.fn();
      mockPrisma.invoice.findUnique.mockResolvedValue({
        id: 'inv-1',
        status: 'Issued',
        totalAmountEtb: new Prisma.Decimal(1000),
        adjustments: [],
        monthlyObligations: [
          { id: 'ob-1', periodNo: 1, amountDue: new Prisma.Decimal(1000), amountAllocated: new Prisma.Decimal(0), status: 'Unpaid' },
        ],
      });

      mockPrisma.adjustment.create.mockImplementation(async ({ data }: any) => ({
        id: 'adj-1',
        ...data,
        createdAt: new Date(),
      }));

      const result = await service.createAdjustment(
        {
          invoiceId: 'inv-1',
          obligationId: 'ob-1',
          adjustmentType: 'Waiver',
          amountEtb: 1000,
          reason: 'Hardship scholarship grant approved by board',
        },
        'director-2',
      );

      expect(result.adjustmentType).toBe('Waiver');
      expect(result.amountEtb).toBe(1000);
      // The waived period no longer has anything due.
      expect(mockPrisma.monthlyObligation.update).toHaveBeenCalledWith({
        where: { id: 'ob-1' },
        data: { amountDue: new Prisma.Decimal('0.00'), status: 'Adjusted' },
      });
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('refuses a discount larger than what is still outstanding', async () => {
      mockPrisma.$queryRaw = vi.fn().mockResolvedValue([]);
      mockPrisma.invoice.findUnique.mockResolvedValue({
        id: 'inv-1',
        status: 'PartiallyPaid',
        monthlyObligations: [
          { id: 'ob-1', periodNo: 1, amountDue: new Prisma.Decimal(1000), amountAllocated: new Prisma.Decimal(600), status: 'PartiallyPaid' },
        ],
      });
      await expect(
        service.createAdjustment(
          { invoiceId: 'inv-1', adjustmentType: 'Credit', amountEtb: 500, reason: 'Discount larger than the balance' },
          'director-2',
        ),
      ).rejects.toMatchObject({ subCode: 'REDUCTION_EXCEEDS_BALANCE' });
      expect(mockPrisma.adjustment.create).not.toHaveBeenCalled();
    });
  });
});
