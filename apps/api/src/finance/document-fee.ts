import type { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import type { PrismaService } from '../database/prisma.service.js';
import type { RealtimeService } from '../events/realtime.service.js';
import { notify } from '../student-records/student-record-policy.js';
import type { PaymentOutcome } from './payment-outcomes.js';
import { createInvoiceWithObligations, invoiceFigures, lockInvoicing, PAYMENT_FIGURE_SELECT } from './invoice-builder.js';

/**
 * The document-processing fee of an official transfer transcript. It is an ordinary invoice, so Chapa, bank payments,
 * receipts and refunds work as for any other, but it comes from its own fee schedule and carries the transfer request:
 * it is never part of a tariff, of tuition figures or of fee reminders.
 */
export const DOCUMENT_FEE_CATEGORY = 'DocumentProcessing';
export const TRANSFER_TRANSCRIPT_FEE_ETB = 100;
/** fee_version.status of the schedule. No tariff query asks for it, and version 0 never takes a tariff's number. */
export const DOCUMENT_FEE_SCHEDULE = 'DocumentFees';
/** Tariffs only. */
export const NOT_DOCUMENT_FEES = { status: { not: DOCUMENT_FEE_SCHEDULE } } as const;

type Tx = Prisma.TransactionClient;

/** The live invoice of a transfer request, created when there is none. The invoicing lock makes a second one impossible. */
export async function ensureTransferFeeInvoiceTx(tx: Tx, input: { transferRequestId: string; studentEnrollmentId: string; userId: string }) {
  await lockInvoicing(tx);
  const existing = await tx.invoice.findFirst({
    where: { transferRequestId: input.transferRequestId, status: { not: 'Cancelled' } },
    select: { id: true, invoiceNumber: true },
  });
  if (existing) return existing;
  const { academicYearId } = await tx.studentEnrollment.findUniqueOrThrow({ where: { id: input.studentEnrollmentId }, select: { academicYearId: true } });
  const schedule =
    (await tx.feeVersion.findFirst({ where: { academicYearId, status: DOCUMENT_FEE_SCHEDULE }, include: { feeItems: true } })) ??
    (await tx.feeVersion.create({
      data: {
        academicYearId,
        versionNo: 0,
        name: 'Document processing fees',
        periodCount: 1,
        status: DOCUMENT_FEE_SCHEDULE,
        effectiveFrom: new Date(),
        proposedByUserId: input.userId,
        feeItems: { create: { category: DOCUMENT_FEE_CATEGORY, description: 'Official transfer transcript', amountEtb: TRANSFER_TRANSCRIPT_FEE_ETB, isRecurringPeriodized: false } },
      },
      include: { feeItems: true },
    }));
  const item = schedule.feeItems.find((i) => i.category === DOCUMENT_FEE_CATEGORY);
  if (!item || Number(item.amountEtb) !== TRANSFER_TRANSCRIPT_FEE_ETB) throw Errors.conflict('The document fee is not set up correctly. Contact the Finance Office.', 'DOCUMENT_FEE_SCHEDULE');
  const invoice = await createInvoiceWithObligations(tx, {
    feeVersion: { id: schedule.id, periodCount: 1, effectiveFrom: schedule.effectiveFrom },
    studentEnrollmentId: input.studentEnrollmentId,
    transferRequestId: input.transferRequestId,
    periodLabel: 'Document fee',
    items: [item],
  });
  return { id: invoice.id, invoiceNumber: invoice.invoiceNumber };
}

/** The document fee is always the same amount and lives with its transfer request: no discounts and no cancelling on their own. */
export async function assertNotDocumentFee(tx: Pick<Tx, 'invoice'>, invoiceId: string) {
  if (await tx.invoice.findFirst({ where: { id: invoiceId, transferRequestId: { not: null } }, select: { id: true } })) {
    throw Errors.conflict('This is the fixed document fee of a transfer request. It closes when the request is rejected or cancelled.', 'DOCUMENT_FEE_FIXED');
  }
}

/** Is the fee of this transfer request paid in full, by the invoice's own figures? */
export async function isTransferFeePaid(db: Pick<Tx, 'invoice'>, transferRequestId: string): Promise<boolean> {
  const invoice = await db.invoice.findFirst({
    where: { transferRequestId, status: { not: 'Cancelled' } },
    select: {
      status: true,
      totalAmountEtb: true,
      monthlyObligations: { select: { amountDue: true, amountAllocated: true, status: true } },
      adjustments: { select: { adjustmentType: true, amountEtb: true } },
      payments: { select: PAYMENT_FIGURE_SELECT },
    },
  });
  if (!invoice) return false;
  const f = invoiceFigures(invoice);
  return f.paid > 0 && f.outstanding <= 0.009;
}

/** After the payment is saved, never inside it: a missing notice cannot undo a payment. */
export async function announceTransferFeePaid(prisma: PrismaService, realtime: RealtimeService | undefined, outcomes: PaymentOutcome[]): Promise<void> {
  for (const o of outcomes) {
    if (o.kind !== 'TRANSFER_FEE_PAID') continue;
    for (const domain of ['registrar', 'students', 'parents'] as const) realtime?.publish({ domain, action: 'TRANSFER_REQUEST_UPDATED', targetStudentId: o.studentId });
    await notify(prisma, realtime, { actor: ActorCode.ACT_04 }, 'Transfer transcript fee paid', `The document fee of transfer request ${o.requestNumber} is paid and verified. It can go on in Transfers.`, o.studentId);
  }
}

/** The request ended without payment: its invoice is cancelled (kept, never deleted). Money received stays with Finance. */
export async function closeUnpaidTransferFeeTx(tx: Tx, transferRequestId: string): Promise<'None' | 'Cancelled' | 'Paid'> {
  const [invoice] = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM invoice WHERE transfer_request_id = ${transferRequestId}::uuid AND status <> 'Cancelled' FOR UPDATE`;
  if (!invoice) return 'None';
  const payments = await tx.payment.findMany({ where: { invoiceId: invoice.id }, select: { status: true }, take: 50 });
  if (payments.some((p) => ['Initiated', 'Pending'].includes(p.status))) {
    throw Errors.conflict('An online payment of the document fee is still open. Wait until it is confirmed or fails, then try again.', 'CHECKOUT_IN_PROGRESS');
  }
  if (payments.some((p) => ['Verified', 'Allocated', 'Receipted', 'Refunded'].includes(p.status))) return 'Paid';
  await tx.invoice.update({ where: { id: invoice.id }, data: { status: 'Cancelled' } });
  return 'Cancelled';
}
