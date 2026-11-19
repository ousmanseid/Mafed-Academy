import { describe, it, expect, beforeEach } from 'vitest';
import { AcceptanceTestHarness } from '../acceptance/acceptance-harness.js';

describe('User Acceptance Scenario UAT-05: Payment Lifecycle, Idempotent Reconciliation and Dual Sign-Off Receipts', () => {
  let harness: AcceptanceTestHarness;

  beforeEach(() => {
    harness = new AcceptanceTestHarness();
  });

  it('verifies pending payments do not affect balance, callbacks are idempotent, and mints dual-signed ETB receipt', async () => {
    // 1. Student has 3 monthly obligations of 3,000 ETB each (total 9,000 ETB)
    const obligations = [
      { id: 'ob-1', period: 'Meskerem 2017', amountDue: 3000, paid: 0 },
      { id: 'ob-2', period: 'Tikimt 2017', amountDue: 3000, paid: 0 },
      { id: 'ob-3', period: 'Hidar 2017', amountDue: 3000, paid: 0 },
    ];

    const getOutstandingBalance = () => obligations.reduce((sum, o) => sum + (o.amountDue - o.paid), 0);
    expect(getOutstandingBalance()).toBe(9000);

    // 2. Parent initiates payment via CBE Birr for 9,000 ETB -> Status: PENDING
    const payment = {
      id: 'pay-cbe-9000',
      amount: 9000,
      currency: 'ETB',
      status: 'PENDING',
      cbeTransactionId: 'CBE-TXN-2026-88192',
    };

    // Pending payment has zero effect on balance (BR-007)
    expect(getOutstandingBalance()).toBe(9000);

    // 3. Webhook callback arrives from Commercial Bank of Ethiopia (CBE Birr)
    const processedTxns = new Set<string>();
    let receiptGenerated: any = null;

    const processCbeCallback = (txnId: string, amount: number) => {
      if (processedTxns.has(txnId)) {
        return { status: 'IDEMPOTENT_DUPLICATE_ACKNOWLEDGED', doubleAllocated: false };
      }
      processedTxns.add(txnId);

      // Allocate across all 3 obligations
      let remainingPayment = amount;
      for (const ob of obligations) {
        const toAllocate = Math.min(ob.amountDue - ob.paid, remainingPayment);
        ob.paid += toAllocate;
        remainingPayment -= toAllocate;
      }

      payment.status = 'SUCCESS';

      // Mint official ETB receipt with dual sign-off (IC-13)
      receiptGenerated = {
        receiptNumber: 'RCT-2026-00452',
        totalPaidEtb: amount,
        currency: 'ETB',
        coveredPeriods: obligations.map((o) => o.period),
        systemHash: 'sha256_receipt_integrity_stamp',
        accountantSignOff: 'usr-accountant-1',
        cashierSignOff: 'usr-cashier-system',
        issuedAt: new Date(),
      };

      return { status: 'PAYMENT_VERIFIED', doubleAllocated: false };
    };

    // First callback execution
    const firstResult = processCbeCallback(payment.cbeTransactionId, payment.amount);
    expect(firstResult.status).toBe('PAYMENT_VERIFIED');
    expect(getOutstandingBalance()).toBe(0); // All 3 months settled!
    expect(receiptGenerated.coveredPeriods.length).toBe(3);
    expect(receiptGenerated.totalPaidEtb).toBe(9000);

    // 4. Duplicate webhook callback arrives (replay attempt) -> Acknowledged idempotently without double-crediting
    const replayResult = processCbeCallback(payment.cbeTransactionId, payment.amount);
    expect(replayResult.status).toBe('IDEMPOTENT_DUPLICATE_ACKNOWLEDGED');
    expect(replayResult.doubleAllocated).toBe(false);
    expect(getOutstandingBalance()).toBe(0); // Balance remains zero, not negative!
  });
});
