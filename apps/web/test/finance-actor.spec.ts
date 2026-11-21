import { describe, it, expect } from 'vitest';
import {
  INITIAL_ACCOUNTANT_PROFILE,
  INITIAL_FEE_STRUCTURES,
  INITIAL_STUDENT_INVOICES,
  INITIAL_PAYMENT_TRANSACTIONS,
  INITIAL_REFUND_ADJUSTMENTS,
  INITIAL_FINANCE_METRICS,
} from '../src/lib/finance-data';
import { FINANCE_NAV_ITEMS } from '../src/components/layout/authenticated-layout';
import { GET as getPaymentsRoute, POST as postPaymentVerifyRoute } from '../src/app/api/v1/finance/payments/verify/route';
import { GET as getInvoicesRoute, POST as postInvoiceRoute } from '../src/app/api/v1/finance/invoices/route';
import { GET as getRefundsRoute, POST as postRefundRoute } from '../src/app/api/v1/finance/refunds/route';

describe('ACT-07: Accountant / Finance Officer Specification & Fiduciary Ledger', () => {
  it('defines the official 10 dedicated Finance navigation items', () => {
    expect(FINANCE_NAV_ITEMS).toHaveLength(10);

    const labels = FINANCE_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Overview Console');
    expect(labels).toContain('Fee Tariffs & Schedules');
    expect(labels).toContain('Student Invoices');
    expect(labels).toContain('Payment Verification');
    expect(labels).toContain('Official Receipts');
    expect(labels).toContain('Refunds & Adjustments');
    expect(labels).toContain('Obligation Ledgers');
    expect(labels).toContain('Financial Reports');
    expect(labels).toContain('Keleme Finance Advisor');
    expect(labels).toContain('Accountant Profile');

    // All routes must point under /finance
    FINANCE_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/finance(\/|$)/);
    });
  });

  it('verifies Accountant Yared Shimelis Fekadu credentials and fiduciary boundary', () => {
    expect(INITIAL_ACCOUNTANT_PROFILE.fullName).toBe('Yared Shimelis Fekadu');
    expect(INITIAL_ACCOUNTANT_PROFILE.staffId).toBe('STF-FIN-0071');
    expect(INITIAL_ACCOUNTANT_PROFILE.email).toBe('accountant@mafed.edu.et');
    expect(INITIAL_ACCOUNTANT_PROFILE.roleTitle).toContain('Chief Accountant');
    expect(INITIAL_ACCOUNTANT_PROFILE.officeLocation).toContain('Bole HQ');
    expect(INITIAL_ACCOUNTANT_PROFILE.authorityStatement).toContain('Director approval');
  });

  it('enforces fee tariff structure with 10-installment monthly division and Director sign-off (WF-14, BR-023, BR-026)', () => {
    expect(INITIAL_FEE_STRUCTURES.length).toBeGreaterThanOrEqual(3);

    INITIAL_FEE_STRUCTURES.forEach((fee) => {
      expect(fee.feeVersionCode).toMatch(/^FEE-202\d-/);
      expect(fee.annualTuitionEtb).toBeGreaterThan(0);
      // BR-026: 10 equal monthly periods
      expect(fee.monthlyInstallmentEtb).toBe(Math.round(fee.annualTuitionEtb / 10));
      expect(fee.registrationFeeEtb).toBeGreaterThan(0);
      expect(fee.labAndTechFeeEtb).toBeGreaterThan(0);
      expect(['Active', 'Pending_Director_Approval', 'Draft', 'Archived']).toContain(fee.status);

      // Active fee schedules must have School Director approval
      if (fee.status === 'Active') {
        expect(fee.directorApprovedBy).toBeDefined();
        expect(fee.directorApprovedBy).toContain('Girma Haile Mekonnen');
      }
    });

    // Check pending proposal
    const pending = INITIAL_FEE_STRUCTURES.find((f) => f.status === 'Pending_Director_Approval');
    expect(pending).toBeDefined();
  });

  it('validates payment verification desk and strict deposit slip audit constraint (WF-07, BR-007, P-6)', () => {
    expect(INITIAL_PAYMENT_TRANSACTIONS.length).toBeGreaterThanOrEqual(3);

    INITIAL_PAYMENT_TRANSACTIONS.forEach((txn) => {
      expect(txn.receiptNumber).toMatch(/^RCT-2026-\d{6}$/);
      expect(txn.studentCode).toMatch(/^STD-2026-\d{4}$/);
      expect(txn.amountEtb).toBeGreaterThan(0);
      expect(['TELEBIRR', 'CBE_BIRR', 'BANK_DEPOSIT', 'AWASH_BANK']).toContain(txn.channel);
      expect(['VERIFIED', 'PENDING_SLIP_VERIFICATION', 'ALLOCATED', 'REJECTED']).toContain(txn.status);

      // Under P-6 & BR-007, pending slip verification cannot be marked as verified without human check or webhook
      if (txn.status === 'PENDING_SLIP_VERIFICATION') {
        expect(txn.providerCallbackVerified).toBe(false);
        expect(txn.paymentProofDoc).toBeDefined();
      }
      if (txn.status === 'VERIFIED') {
        expect(txn.providerCallbackVerified).toBe(true);
        expect(txn.verifiedBy).toContain('ACT-07');
      }
    });
  });

  it('enforces student billing invoice integrity and 10-period obligation records (UC-30, IC-12, BR-024)', () => {
    expect(INITIAL_STUDENT_INVOICES.length).toBeGreaterThanOrEqual(4);

    INITIAL_STUDENT_INVOICES.forEach((inv) => {
      expect(inv.invoiceNumber).toMatch(/^INV-2026-\d{6}$/);
      expect(inv.studentCode).toMatch(/^STD-2026-\d{4}$/);
      expect(inv.guardianPhone).toMatch(/^\+251/);
      expect(inv.totalDueEtb).toBeGreaterThan(0);
      expect(inv.outstandingBalanceEtb).toBe(inv.totalDueEtb - inv.paidAmountEtb);
      expect(['PAID', 'PARTIAL', 'UNPAID', 'OVERDUE']).toContain(inv.status);
    });
  });

  it('enforces dual-authorization threshold on refunds and credit adjustments > ETB 500 (UC-33, D-55, BR-025)', () => {
    expect(INITIAL_REFUND_ADJUSTMENTS.length).toBeGreaterThanOrEqual(2);

    INITIAL_REFUND_ADJUSTMENTS.forEach((adj) => {
      expect(adj.adjustmentRef).toMatch(/^ADJ-2026-\d{4}$/);
      expect(adj.amountEtb).toBeGreaterThan(0);
      expect(['REFUND', 'CREDIT_ADJUSTMENT', 'SCHOLARSHIP_CREDIT']).toContain(adj.type);

      // D-55: Adjustments > 500 require Director co-approval
      if (adj.amountEtb > 500 && adj.status === 'APPROVED') {
        expect(adj.directorCoApprovedBy).toBeDefined();
      }
    });

    const pendingCoApproval = INITIAL_REFUND_ADJUSTMENTS.find(
      (a) => a.status === 'PENDING_DIRECTOR_COAPPROVAL'
    );
    expect(pendingCoApproval).toBeDefined();
  });

  it('validates financial telemetry metrics consistency (MOD-10, REP-FIN-01)', () => {
    expect(INITIAL_FINANCE_METRICS.totalFiscalTargetEtb).toBe(16000000);
    expect(INITIAL_FINANCE_METRICS.totalCollectedEtb).toBe(14840000);
    expect(INITIAL_FINANCE_METRICS.collectionRatePct).toBe(92.8);
    expect(
      INITIAL_FINANCE_METRICS.telebirrTotalEtb +
        INITIAL_FINANCE_METRICS.cbeTotalEtb +
        INITIAL_FINANCE_METRICS.bankDepositTotalEtb
    ).toBe(INITIAL_FINANCE_METRICS.totalCollectedEtb);
    expect(INITIAL_FINANCE_METRICS.reconciledReceiptsCount).toBeGreaterThanOrEqual(3000);
  });

  it('validates Payment Verification API endpoint (POST /api/v1/finance/payments/verify)', async () => {
    // 1. GET returns all transactions
    const getRes = await getPaymentsRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.total).toBe(INITIAL_PAYMENT_TRANSACTIONS.length);

    // 2. POST verify updates transaction and ledger
    const verifyReq = new Request('http://localhost:3000/api/v1/finance/payments/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transactionId: 'v-03',
        action: 'VERIFY',
        auditNotes: 'Slip serial matched CBE core deposit statement.',
        verifiedBy: 'Yared Shimelis Fekadu (ACT-07)',
      }),
    });

    const verifyRes = await postPaymentVerifyRoute(verifyReq);
    const verifyData = await verifyRes.json();
    expect(verifyData.success).toBe(true);
    expect(verifyData.data.status).toBe('VERIFIED');
    expect(verifyData.data.providerCallbackVerified).toBe(true);

    // 3. Validation failure
    const badReq = new Request('http://localhost:3000/api/v1/finance/payments/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const badRes = await postPaymentVerifyRoute(badReq);
    expect(badRes.status).toBe(400);
  });

  it('validates Student Invoices API endpoint (POST /api/v1/finance/invoices)', async () => {
    // 1. GET returns initial invoices
    const getRes = await getInvoicesRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.total).toBe(INITIAL_STUDENT_INVOICES.length);

    // 2. POST create invoice
    const createReq = new Request('http://localhost:3000/api/v1/finance/invoices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentCode: 'STD-2026-0045',
        studentName: 'Tewodros Bekele',
        gradeLevel: 'Grade 12-STEM',
        guardianName: 'Bekele Assefa',
        guardianPhone: '+251 91 765 4321',
        totalDueEtb: 5200,
        periodMonth: 'Tahsas 2017 / Jan 2027',
        dueDate: '2027-01-10',
      }),
    });

    const createRes = await postInvoiceRoute(createReq);
    const createData = await createRes.json();
    expect(createData.success).toBe(true);
    expect(createData.data.invoiceNumber).toMatch(/^INV-2026-\d{6}$/);
    expect(createData.data.totalDueEtb).toBe(5200);
    expect(createData.data.status).toBe('UNPAID');
  });

  it('validates Refunds & Adjustments API endpoint (POST /api/v1/finance/refunds)', async () => {
    // 1. GET returns initial refunds
    const getRes = await getRefundsRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.total).toBe(INITIAL_REFUND_ADJUSTMENTS.length);

    // 2. POST create refund > 500 triggers PENDING_DIRECTOR_COAPPROVAL
    const refundReq = new Request('http://localhost:3000/api/v1/finance/refunds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        invoiceNumber: 'INV-2026-000101',
        studentCode: 'STD-2026-0019',
        studentName: 'Dawit Alemu Haile',
        amountEtb: 1200,
        type: 'REFUND',
        reason: 'Overpayment on CBE-Birr gateway account.',
      }),
    });

    const refundRes = await postRefundRoute(refundReq);
    const refundData = await refundRes.json();
    expect(refundData.success).toBe(true);
    expect(refundData.data.adjustmentRef).toMatch(/^ADJ-2026-\d{4}$/);
    expect(refundData.data.status).toBe('PENDING_DIRECTOR_COAPPROVAL');
  });
});
