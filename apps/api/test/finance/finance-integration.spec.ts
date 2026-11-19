import { describe, it, expect, beforeEach, vi } from 'vitest';
import { FeeVersionService } from '../../src/finance/fee-version.service.js';
import { FeeItemService } from '../../src/finance/fee-item.service.js';
import { MonthlyObligationService } from '../../src/finance/monthly-obligation.service.js';
import { PaymentInitiationService } from '../../src/finance/payment-initiation.service.js';
import { TelebirrAdapter } from '../../src/finance/telebirr.adapter.js';
import { PaymentAllocationService } from '../../src/finance/payment-allocation.service.js';
import { ReceiptService } from '../../src/finance/receipt.service.js';
import { RefundAdjustmentService } from '../../src/finance/refund-adjustment.service.js';
import { Prisma } from '@prisma/client';
import { OutboxEventType } from '@mafed/shared';
import * as crypto from 'crypto';

describe('MOD-10 Finance & Student Billing Integration Suite (WF-14, IC-07..IC-13, TC-040..TC-049)', () => {
  let feeVersionService: FeeVersionService;
  let feeItemService: FeeItemService;
  let monthlyObligationService: MonthlyObligationService;
  let paymentInitiationService: PaymentInitiationService;
  let telebirrAdapter: TelebirrAdapter;
  let paymentAllocationService: PaymentAllocationService;
  let receiptService: ReceiptService;
  let refundAdjustmentService: RefundAdjustmentService;

  let mockPrisma: any;
  let mockAudit: any;
  let mockOutbox: any;

  beforeEach(() => {
    mockPrisma = {
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
      academicYear: {
        findUnique: vi.fn().mockResolvedValue({ id: 'ay-2026', code: '2026/27', name: '2026/27 Academic Year' }),
      },
      feeVersion: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      feeItem: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
      },
      invoice: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      invoiceItem: {
        create: vi.fn(),
      },
      monthlyObligation: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      payment: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      paymentEvent: {
        create: vi.fn(),
      },
      providerCallback: {
        create: vi.fn(),
      },
      paymentAllocation: {
        findMany: vi.fn(),
        create: vi.fn(),
      },
      receipt: {
        findUnique: vi.fn(),
        count: vi.fn(),
        create: vi.fn(),
      },
      refund: {
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      adjustment: {
        create: vi.fn(),
      },
      student: {
        findUnique: vi.fn(),
      },
    };

    mockAudit = {
      log: vi.fn().mockResolvedValue({ id: 'aud-1' }),
    };

    mockOutbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    };

    feeVersionService = new FeeVersionService(mockPrisma, mockAudit, mockOutbox);
    feeItemService = new FeeItemService(mockPrisma, mockAudit);
    monthlyObligationService = new MonthlyObligationService(mockPrisma, mockAudit);
    paymentInitiationService = new PaymentInitiationService(mockPrisma, mockAudit);
    telebirrAdapter = new TelebirrAdapter(mockPrisma, mockAudit);
    paymentAllocationService = new PaymentAllocationService(mockPrisma, mockAudit);
    receiptService = new ReceiptService(mockPrisma, mockAudit, mockOutbox);
    refundAdjustmentService = new RefundAdjustmentService(mockPrisma, mockAudit);
  });

  it('executes full end-to-end institutional finance lifecycle without invariant breach', async () => {
    // -------------------------------------------------------------
    // Stage 1: Propose Fee Version & Approve (WF-14, BR-023, TC-040)
    // -------------------------------------------------------------
    mockPrisma.feeVersion.findFirst.mockResolvedValue(null);
    mockPrisma.feeVersion.create.mockResolvedValue({
      id: 'fv-2026',
      academicYearId: 'ay-2026',
      versionNo: 1,
      name: 'Standard Tuition 2026/27',
      status: 'Proposed',
    });

    const proposed = await feeVersionService.proposeFeeVersion(
      {
        academicYearId: 'ay-2026',
        name: 'Standard Tuition 2026/27',
      },
      'accountant-1',
    );
    expect(proposed.status).toBe('Proposed');

    // -------------------------------------------------------------
    // Stage 2: Create Fee Item & Freeze Schedule on Proposed Version (BR-006, TC-041)
    // -------------------------------------------------------------
    mockPrisma.feeVersion.findUnique.mockResolvedValue({
      id: 'fv-2026',
      status: 'Proposed',
      isScheduleFrozen: false,
    });
    mockPrisma.feeItem.findFirst.mockResolvedValue(null);
    mockPrisma.feeItem.create.mockResolvedValue({
      id: 'fi-tuition',
      feeVersionId: 'fv-2026',
      name: 'Grade 9 Monthly Tuition',
      category: 'Tuition',
      amountEtb: new Prisma.Decimal(1500),
      currency: 'ETB',
    });

    const feeItem = await feeItemService.createFeeItem(
      {
        feeVersionId: 'fv-2026',
        name: 'Grade 9 Monthly Tuition',
        category: 'Tuition',
        amountEtb: 1500,
      },
      'accountant-1',
    );
    expect(Number(feeItem.amountEtb)).toBe(1500);

    // Freeze fee schedule
    mockPrisma.feeVersion.update.mockResolvedValue({
      id: 'fv-2026',
      isScheduleFrozen: true,
    });
    const frozen = await feeItemService.freezeFeeSchedule('fv-2026', 'director-1');
    expect(frozen.isScheduleFrozen).toBe(true);

    // -------------------------------------------------------------
    // Stage 3: Approve Fee Version (WF-14, BR-023, TC-040)
    // -------------------------------------------------------------
    mockPrisma.feeVersion.findUnique.mockResolvedValue({
      id: 'fv-2026',
      academicYearId: 'ay-2026',
      versionNo: 1,
      name: 'Standard Tuition 2026/27',
      status: 'Proposed',
      feeItems: [feeItem],
    });
    mockPrisma.feeVersion.update.mockResolvedValue({
      id: 'fv-2026',
      status: 'Approved',
      approvedByUserId: 'director-1',
    });

    const approved = await feeVersionService.approveFeeVersion(
      'fv-2026',
      'director-1',
      new Date('2026-09-01'),
    );
    expect(approved.status).toBe('Approved');
    expect(mockOutbox.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: OutboxEventType.EV_09_FEE_VERSION_APPROVED,
      }),
      expect.anything(),
    );

    // -------------------------------------------------------------
    // Stage 3: Generate Prospective Obligations (IC-12, BR-012, TC-042)
    // -------------------------------------------------------------
    mockPrisma.invoice.create.mockResolvedValue({
      id: 'inv-100',
      studentId: 'student-99',
      academicYearId: 'ay-2026',
      totalAmountEtb: new Prisma.Decimal(15000),
      status: 'Issued',
    });

    const createdObligations: any[] = [];
    mockPrisma.monthlyObligation.create.mockImplementation(async ({ data }: any) => {
      const ob = { id: `ob-${data.periodNo}`, ...data };
      createdObligations.push(ob);
      return ob;
    });

    const obligationGenResult = await monthlyObligationService.generateProspectiveObligations(
      {
        studentId: 'student-99',
        academicYearId: 'ay-2026',
        feeVersionId: 'fv-2026',
        annualTuitionEtb: 15000,
        academicYearStartMonth: 9, // September (Meskerem)
      },
      'accountant-1',
    );

    expect(obligationGenResult.obligationsCount).toBe(10); // Exactly 10 academic months (BR-012)
    expect(obligationGenResult.monthlyRateEtb).toBe(1500);
    expect(obligationGenResult.totalObligationAmount).toBe(15000);

    // -------------------------------------------------------------
    // Stage 4: Initiate Payment (P-6, BR-007, TC-043)
    // -------------------------------------------------------------
    mockPrisma.payment.create.mockResolvedValue({
      id: 'pay-500',
      studentId: 'student-99',
      provider: 'telebirr',
      amount: new Prisma.Decimal(2500), // Covers 1st month (1500) and partial 2nd month (1000)
      currency: 'ETB',
      status: 'Initiated',
      providerReference: null,
    });

    const initResult = await paymentInitiationService.initiatePayment(
      {
        studentId: 'student-99',
        provider: 'telebirr',
        amountEtb: 2500,
      },
      'parent-1',
    );

    expect(initResult.paymentId).toBe('pay-500');
    expect(initResult.status).toBe('Initiated'); // P-6: zero balance impact

    // -------------------------------------------------------------
    // Stage 5: Telebirr Webhook Verification (INT-04, SC-14, SC-15, TC-044)
    // -------------------------------------------------------------
    const timestamp = new Date().toISOString();
    const appSecret = 'telebirr-enterprise-secret-key-prod-2026';
    const callbackPayload = {
      outTradeNo: 'pay-500',
      totalAmount: '2500',
      tradeDate: timestamp,
      tradeNo: 'TLB-777123',
      tradeStatus: 'Completed',
    };
    const signature = telebirrAdapter.generateSignature(callbackPayload, appSecret);

    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'pay-500',
      studentId: 'student-99',
      provider: 'telebirr',
      amount: new Prisma.Decimal(2500),
      status: 'Initiated',
    });

    mockPrisma.payment.findFirst.mockResolvedValue(null); // No replay attack
    mockPrisma.payment.update.mockResolvedValue({
      id: 'pay-500',
      status: 'Verified',
      providerReference: 'TLB-777123',
    });

    const verifyCallbackResult = telebirrAdapter.verifyCallback(
      {
        ...callbackPayload,
        sign: signature,
      },
      appSecret,
    );

    expect(verifyCallbackResult.isValid).toBe(true);
    expect(verifyCallbackResult.isSuccessful).toBe(true);
    expect(verifyCallbackResult.providerReference).toBe('TLB-777123');

    // -------------------------------------------------------------
    // Stage 6: Allocate Payment Across Obligations (IC-08, IC-09, P-7, TC-045)
    // -------------------------------------------------------------
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'pay-500',
      status: 'Verified',
      amount: new Prisma.Decimal(2500),
      paymentAllocations: [],
    });

    mockPrisma.monthlyObligation.findUnique
      .mockResolvedValueOnce({
        id: 'ob-1',
        periodNo: 1,
        periodLabel: 'Meskerem (Month 1)',
        amountDue: new Prisma.Decimal(1500),
        amountAllocated: new Prisma.Decimal(0),
      })
      .mockResolvedValueOnce({
        id: 'ob-2',
        periodNo: 2,
        periodLabel: 'Tikimt (Month 2)',
        amountDue: new Prisma.Decimal(1500),
        amountAllocated: new Prisma.Decimal(0),
      });

    mockPrisma.paymentAllocation.create
      .mockResolvedValueOnce({ id: 'alloc-1' })
      .mockResolvedValueOnce({ id: 'alloc-2' });

    const allocResult = await paymentAllocationService.allocatePayment(
      'pay-500',
      [
        { obligationId: 'ob-1', amountEtb: 1500 }, // Full allocation -> Paid
        { obligationId: 'ob-2', amountEtb: 1000 }, // Partial allocation -> PartiallyPaid
      ],
      'accountant-1',
    );

    expect(allocResult.totalAllocated).toBe(2500);
    expect(allocResult.remainingUnallocated).toBe(0);
    expect(allocResult.paymentStatus).toBe('Allocated');
    expect(allocResult.allocations[0].obligationStatus).toBe('Paid');
    expect(allocResult.allocations[1].obligationStatus).toBe('PartiallyPaid');

    // -------------------------------------------------------------
    // Stage 7: Official ETB Receipt Issuance (IC-13, EV-08, TC-045)
    // -------------------------------------------------------------
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'pay-500',
      studentId: 'student-99',
      status: 'Allocated',
      amount: new Prisma.Decimal(2500),
      receipt: null,
      paymentAllocations: [
        {
          obligationId: 'ob-1',
          amount: new Prisma.Decimal(1500),
          obligation: { periodNo: 1, periodLabel: 'Meskerem' },
        },
        {
          obligationId: 'ob-2',
          amount: new Prisma.Decimal(1000),
          obligation: { periodNo: 2, periodLabel: 'Tikimt' },
        },
      ],
    });

    mockPrisma.student.findUnique.mockResolvedValue({
      id: 'student-99',
      person: { firstName: 'Bilen', fatherName: 'Tadesse' },
    });

    mockPrisma.receipt.count.mockResolvedValue(10);
    mockPrisma.receipt.create.mockImplementation(async ({ data }: any) => ({
      id: 'rct-999',
      ...data,
    }));

    const receipt = await receiptService.issueReceipt({ paymentId: 'pay-500' }, 'accountant-1');

    expect(receipt.receiptNumber).toMatch(/^RCT-\d{4}-000011$/);
    expect(receipt.amountEtb).toBe(2500);
    expect(receipt.issuedToName).toBe('Bilen Tadesse');
    expect(receipt.coveredPeriods).toHaveLength(2);
    expect(mockOutbox.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: OutboxEventType.EV_08_PAYMENT_ALLOCATED_AND_RECEIPTED,
      }),
      expect.anything(),
    );

    // -------------------------------------------------------------
    // Stage 8: Dual-Control Refund Review (BR-024, SC-06, SC-29, TC-046)
    // -------------------------------------------------------------
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'pay-500',
      status: 'Receipted',
      amount: new Prisma.Decimal(2500),
      refunds: [],
    });

    mockPrisma.refund.create.mockImplementation(async ({ data }: any) => ({
      id: 'ref-1',
      ...data,
      createdAt: new Date(),
    }));

    const refundReq = await refundAdjustmentService.requestRefund(
      {
        paymentId: 'pay-500',
        amountEtb: 1000,
        reason: 'Overpayment adjustment requested for Tikimt fee',
      },
      'accountant-1',
    );

    expect(refundReq.status).toBe('Pending');

    // Separation of duties: requester cannot approve
    mockPrisma.refund.findUnique.mockResolvedValue({
      id: 'ref-1',
      status: 'Pending',
      requestedByUserId: 'accountant-1',
      amountEtb: new Prisma.Decimal(1000),
      payment: { id: 'pay-500', amount: new Prisma.Decimal(2500) },
    });

    await expect(
      refundAdjustmentService.reviewRefund(
        { refundId: 'ref-1', decision: 'Approve' },
        'accountant-1', // Attempted self-approval
      ),
    ).rejects.toThrow(/Requester cannot approve their own refund/);

    // Approved by Director
    mockPrisma.refund.update.mockResolvedValue({
      id: 'ref-1',
      paymentId: 'pay-500',
      status: 'Approved',
      amountEtb: new Prisma.Decimal(1000),
      reason: 'Overpayment adjustment requested',
      requestedByUserId: 'accountant-1',
      approvedByUserId: 'director-1',
      createdAt: new Date(),
    });

    const refundApproved = await refundAdjustmentService.reviewRefund(
      { refundId: 'ref-1', decision: 'Approve' },
      'director-1',
    );
    expect(refundApproved.status).toBe('Approved');
    expect(refundApproved.approvedByUserId).toBe('director-1');

    // -------------------------------------------------------------
    // Stage 9: Ledger Adjustment Waiver (BR-025, SC-29)
    // -------------------------------------------------------------
    mockPrisma.invoice.findUnique.mockResolvedValue({ id: 'inv-100' });
    mockPrisma.monthlyObligation.findUnique.mockResolvedValue({
      id: 'ob-2',
      invoiceId: 'inv-100',
      amountDue: new Prisma.Decimal(1500),
      amountAllocated: new Prisma.Decimal(1000),
      status: 'PartiallyPaid',
    });

    mockPrisma.adjustment.create.mockImplementation(async ({ data }: any) => ({
      id: 'adj-55',
      ...data,
      createdAt: new Date(),
    }));

    const adjustment = await refundAdjustmentService.createAdjustment(
      {
        invoiceId: 'inv-100',
        obligationId: 'ob-2',
        adjustmentType: 'Waiver',
        amountEtb: 500,
        reason: 'Board scholarship fee waiver granted for outstanding balance',
      },
      'director-1',
    );

    expect(adjustment.adjustmentType).toBe('Waiver');
    expect(adjustment.amountEtb).toBe(500);
    expect(mockPrisma.monthlyObligation.update).toHaveBeenCalledWith({
      where: { id: 'ob-2' },
      data: { status: 'Adjusted' },
    });
  });
});
