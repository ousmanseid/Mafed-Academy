import type { Prisma } from '@prisma/client';
import { OutboxEventType } from '@mafed/shared';

/**
 * A receipt was issued for money the school has. Saved in the same transaction as the receipt, so there is never an event
 * without a receipt or a receipt without its event. The worker sends the notices later.
 */
export async function emitReceiptIssuedTx(
  tx: Prisma.TransactionClient,
  receipt: {
    paymentId: string;
    receiptId: string;
    receiptNumber: string;
    amountEtb: number;
    coveredObligationIds: string[];
    issuedAt: Date;
    /** The caller already sends the email itself. */
    smsOnly?: boolean;
  },
): Promise<void> {
  const { issuedAt, smsOnly, ...payload } = receipt;
  await tx.outboxEvent.create({
    data: {
      eventType: OutboxEventType.EV_08_PAYMENT_ALLOCATED_AND_RECEIPTED,
      aggregateType: 'Payment',
      aggregateId: receipt.paymentId,
      payload: { ...payload, timestamp: issuedAt.toISOString(), ...(smsOnly ? { smsOnly: true } : {}) },
      status: 'Pending',
      attempts: 0,
    },
  });
}
