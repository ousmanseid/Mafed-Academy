import { describe, it, expect, beforeEach, vi } from 'vitest';
import { FinanceController } from '../../src/finance/finance.controller.js';
import type { SmisSession } from '../../src/auth/session.service.js';

describe('FinanceController (MOD-10, UC-29..UC-34)', () => {
  let controller: FinanceController;
  let mockFeeVersionService: any;
  let mockFeeItemService: any;
  let mockMonthlyObligationService: any;
  let mockPaymentInitiationService: any;
  let mockBankTransferAdapter: any;
  let mockPaymentAllocationService: any;
  let mockReceiptService: any;
  let mockRefundAdjustmentService: any;

  const mockSession: SmisSession = {
    sessionId: 'sess-1',
    userId: 'user-accountant-1',
    primaryActor: 'ACT-07',
    activeActors: ['ACT-07'],
    roles: ['Accountant'],
    permissions: ['finance:manage'],
    impersonatorUserId: null,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 3600000),
  };

  beforeEach(() => {
    mockFeeVersionService = {
      proposeFeeVersion: vi.fn().mockResolvedValue({ id: 'fv-1', status: 'Proposed' }),
      approveFeeVersion: vi.fn().mockResolvedValue({ id: 'fv-1', status: 'Approved' }),
      getActiveFeeVersion: vi.fn().mockResolvedValue({ id: 'fv-1', name: '2026/27 Approved' }),
    };

    mockFeeItemService = {
      createFeeItem: vi.fn().mockResolvedValue({ id: 'fi-1', category: 'Tuition' }),
      getFeeSchedule: vi.fn().mockResolvedValue([{ id: 'fi-1', amountEtb: 1500 }]),
      freezeFeeSchedule: vi.fn().mockResolvedValue({ id: 'fv-1', isScheduleFrozen: true }),
    };

    mockMonthlyObligationService = {
      generateProspectiveObligations: vi.fn().mockResolvedValue({
        invoiceId: 'inv-1',
        obligationsCount: 10,
        totalObligationAmount: 15000,
      }),
      getStudentObligations: vi.fn().mockResolvedValue([
        { id: 'ob-1', periodNo: 1, amountDue: 1500, status: 'Unpaid' },
      ]),
      getUnpaidObligations: vi.fn().mockResolvedValue([]),
    };

    mockPaymentInitiationService = {
      initiatePayment: vi.fn().mockResolvedValue({
        paymentId: 'pay-1',
        status: 'Initiated',
        provider: 'telebirr',
        amountEtb: 1500,
      }),
    };

    mockBankTransferAdapter = {
      verifyDepositSlip: vi.fn().mockResolvedValue({
        paymentId: 'pay-1',
        status: 'Verified',
        verifiedByUserId: 'user-accountant-1',
      }),
    };

    mockPaymentAllocationService = {
      allocatePayment: vi.fn().mockResolvedValue({
        paymentId: 'pay-1',
        totalAllocated: 1500,
        paymentStatus: 'Allocated',
      }),
      autoAllocatePayment: vi.fn().mockResolvedValue({
        paymentId: 'pay-1',
        totalAllocated: 1500,
        paymentStatus: 'Allocated',
      }),
    };

    mockReceiptService = {
      issueReceipt: vi.fn().mockResolvedValue({
        receiptId: 'rct-1',
        receiptNumber: 'RCT-2026-000001',
        amountEtb: 1500,
      }),
      getReceiptById: vi.fn().mockResolvedValue({ id: 'rct-1' }),
      verifyReceipt: vi.fn().mockResolvedValue({ valid: true, receiptNumber: 'RCT-2026-000001' }),
    };

    mockRefundAdjustmentService = {
      requestRefund: vi.fn().mockResolvedValue({
        refundId: 'ref-1',
        status: 'Pending',
        amountEtb: 1500,
      }),
      reviewRefund: vi.fn().mockResolvedValue({
        refundId: 'ref-1',
        status: 'Approved',
        amountEtb: 1500,
      }),
      createAdjustment: vi.fn().mockResolvedValue({
        adjustmentId: 'adj-1',
        adjustmentType: 'Waiver',
        amountEtb: 1500,
      }),
    };

    controller = new FinanceController(
      mockFeeVersionService,
      mockFeeItemService,
      mockMonthlyObligationService,
      mockPaymentInitiationService,
      mockBankTransferAdapter,
      mockPaymentAllocationService,
      mockReceiptService,
      mockRefundAdjustmentService,
    );
  });

  it('delegates propose and approve fee versions (WF-14, TC-040)', async () => {
    const res1 = await controller.proposeFeeVersion(
      {
        academicYearId: 'ay-2026',
        name: 'Standard Fee 2026/27',
      },
      mockSession,
    );
    expect(res1.status).toBe('Proposed');
    expect(mockFeeVersionService.proposeFeeVersion).toHaveBeenCalled();

    const res2 = await controller.approveFeeVersion(
      '00000000-0000-0000-0000-000000000001',
      '2026-09-01T00:00:00Z',
      mockSession,
    );
    expect(res2.status).toBe('Approved');
    expect(mockFeeVersionService.approveFeeVersion).toHaveBeenCalled();
  });

  it('delegates payment initiation and manual bank transfer verification (TC-043, TC-048)', async () => {
    const res1 = await controller.initiatePayment(
      {
        studentId: 'stud-1',
        provider: 'telebirr',
        amountEtb: 1500,
      },
      mockSession,
    );
    expect(res1.paymentId).toBe('pay-1');
    expect(mockPaymentInitiationService.initiatePayment).toHaveBeenCalled();

    const res2 = await controller.verifyBankTransfer(
      '00000000-0000-0000-0000-000000000001',
      { isVerified: true, notes: 'Bank statement matched' },
      mockSession,
    );
    expect(res2.status).toBe('Verified');
    expect(mockBankTransferAdapter.verifyDepositSlip).toHaveBeenCalled();
  });

  it('delegates payment allocation and receipt issuance (IC-08, IC-09, IC-13, TC-045)', async () => {
    const allocRes = await controller.allocatePayment(
      '00000000-0000-0000-0000-000000000001',
      [{ obligationId: 'ob-1', amountEtb: 1500 }],
      mockSession,
    );
    expect(allocRes.paymentStatus).toBe('Allocated');

    const receiptRes = await controller.issueReceipt(
      { paymentId: '00000000-0000-0000-0000-000000000001' },
      mockSession,
    );
    expect(receiptRes.receiptNumber).toBe('RCT-2026-000001');
  });

  it('delegates refunds and ledger adjustments (BR-024, BR-025, TC-046)', async () => {
    const refundRes = await controller.requestRefund(
      {
        paymentId: 'pay-1',
        amountEtb: 1500,
        reason: 'Student left school before term start',
      },
      mockSession,
    );
    expect(refundRes.status).toBe('Pending');

    const reviewRes = await controller.reviewRefund(
      { refundId: 'ref-1', decision: 'Approve' },
      mockSession,
    );
    expect(reviewRes.status).toBe('Approved');

    const adjRes = await controller.createAdjustment(
      {
        invoiceId: 'inv-1',
        adjustmentType: 'Waiver',
        amountEtb: 1500,
        reason: 'Full board scholarship discount',
      },
      mockSession,
    );
    expect(adjRes.adjustmentType).toBe('Waiver');
  });
});
