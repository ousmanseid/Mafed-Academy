import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import type { PrismaService } from '../database/prisma.service.js';
import type { RealtimeService } from '../events/realtime.service.js';
import { notify } from '../student-records/student-record-policy.js';
import type { PaymentOutcome } from './payment-outcomes.js';
import { createInvoiceWithObligations, invoiceFigures, lockInvoicing, PAYMENT_FIGURE_SELECT } from './invoice-builder.js';

/**
 * The document-processing fee of an official transcript: of a transfer, or asked for by a student or guardian. It is an
 * ordinary invoice, so Chapa, bank payments, receipts and refunds work as for any other, but it comes from its own fee
 * schedule and carries the request: it is never part of a tariff, of tuition figures or of fee reminders.
 */
/** One category per document: a fee schedule holds each category once. */
const TRANSFER_TRANSCRIPT = { category: 'DocumentProcessing', description: 'Official transfer transcript' };
const TRANSCRIPT = { category: 'TranscriptProcessing', description: 'Official transcript' };
export const TRANSCRIPT_FEE_ETB = 100;
/** fee_version.status of the schedule. No tariff query asks for it, and version 0 never takes a tariff's number. */
export const DOCUMENT_FEE_SCHEDULE = 'DocumentFees';
/** Tariffs only. */
export const NOT_DOCUMENT_FEES = { status: { not: DOCUMENT_FEE_SCHEDULE } } as const;

/** What a document fee pays for. */
export type DocumentFeeTarget = { transferRequestId: string } | { documentRequestId: string };
/** Invoices of document fees. */
export const DOCUMENT_FEE_INVOICE = { OR: [{ transferRequestId: { not: null } }, { documentRequestId: { not: null } }] } satisfies Prisma.InvoiceWhereInput;
export const documentRequestReference = (id: string) => `DOC-${id.slice(0, 8).toUpperCase()}`;

type Tx = Prisma.TransactionClient;

/** The live fee invoice of a request, created when there is none. The invoicing lock makes a second one impossible. */
export async function ensureDocumentFeeInvoiceTx(tx: Tx, target: DocumentFeeTarget, input: { studentEnrollmentId: string; userId: string }) {
  await lockInvoicing(tx);
  const existing = await tx.invoice.findFirst({
    where: { ...target, status: { not: 'Cancelled' } },
    select: { id: true, invoiceNumber: true },
  });
  if (existing) return existing;
  const fee = { ...('transferRequestId' in target ? TRANSFER_TRANSCRIPT : TRANSCRIPT), amountEtb: TRANSCRIPT_FEE_ETB, isRecurringPeriodized: false };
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
        feeItems: { create: fee },
      },
      include: { feeItems: true },
    }));
  const item =
    schedule.feeItems.find((i) => i.category === fee.category) ??
    (await tx.feeItem.create({ data: { ...fee, feeVersionId: schedule.id } }));
  if (Number(item.amountEtb) !== TRANSCRIPT_FEE_ETB) throw Errors.conflict('The document fee is not set up correctly. Contact the Finance Office.', 'DOCUMENT_FEE_SCHEDULE');
  const invoice = await createInvoiceWithObligations(tx, {
    feeVersion: { id: schedule.id, periodCount: 1, effectiveFrom: schedule.effectiveFrom },
    studentEnrollmentId: input.studentEnrollmentId,
    ...target,
    periodLabel: 'Document fee',
    items: [item],
  });
  return { id: invoice.id, invoiceNumber: invoice.invoiceNumber };
}

/** The document fee is always the same amount and lives with its request: no discounts and no cancelling on their own. */
export async function assertNotDocumentFee(tx: Pick<Tx, 'invoice'>, invoiceId: string) {
  if (await tx.invoice.findFirst({ where: { id: invoiceId, ...DOCUMENT_FEE_INVOICE }, select: { id: true } })) {
    throw Errors.conflict('This is the fixed document fee of a transcript. It closes when the request is rejected or cancelled.', 'DOCUMENT_FEE_FIXED');
  }
}

/** The fee of this request by its invoice's own figures. None: nothing was billed. */
export async function documentFeeState(db: Pick<Tx, 'invoice'>, target: DocumentFeeTarget): Promise<'None' | 'Unpaid' | 'Paid'> {
  const invoice = await db.invoice.findFirst({
    where: { ...target, status: { not: 'Cancelled' } },
    select: {
      status: true,
      totalAmountEtb: true,
      monthlyObligations: { select: { amountDue: true, amountAllocated: true, status: true } },
      adjustments: { select: { adjustmentType: true, amountEtb: true } },
      payments: { select: PAYMENT_FIGURE_SELECT },
    },
  });
  if (!invoice) return 'None';
  const f = invoiceFigures(invoice);
  return f.paid > 0 && f.outstanding <= 0.009 ? 'Paid' : 'Unpaid';
}

export const isTransferFeePaid = async (db: Pick<Tx, 'invoice'>, transferRequestId: string) => (await documentFeeState(db, { transferRequestId })) === 'Paid';

/** After the payment is saved, never inside it: a missing notice cannot undo a payment. */
export async function announceDocumentFeePaid(prisma: PrismaService, realtime: RealtimeService | undefined, outcomes: PaymentOutcome[]): Promise<void> {
  for (const o of outcomes) {
    if (o.kind === 'TRANSCRIPT_FEE_PAID') {
      for (const domain of ['registrar', 'students', 'parents'] as const) realtime?.publish({ domain, action: 'DOCUMENT_REQUEST_UPDATED', targetStudentId: o.studentId });
      await notify(prisma, realtime, { actor: ActorCode.ACT_04 }, 'New official transcript request', `The document fee of request ${documentRequestReference(o.documentRequestId)} is paid and verified. It is waiting in Academic Requests.`, o.studentId);
      continue;
    }
    if (o.kind !== 'TRANSFER_FEE_PAID') continue;
    for (const domain of ['registrar', 'students', 'parents'] as const) realtime?.publish({ domain, action: 'TRANSFER_REQUEST_UPDATED', targetStudentId: o.studentId });
    await notify(prisma, realtime, { actor: ActorCode.ACT_04 }, 'Transfer transcript fee paid', `The document fee of transfer request ${o.requestNumber} is paid and verified. It can go on in Transfers.`, o.studentId);
  }
}

/** The request ended without payment: its invoice is cancelled (kept, never deleted). Money received stays with Finance. */
export async function closeUnpaidDocumentFeeTx(tx: Tx, target: DocumentFeeTarget): Promise<'None' | 'Cancelled' | 'Paid'> {
  const owner = 'transferRequestId' in target ? Prisma.sql`transfer_request_id = ${target.transferRequestId}::uuid` : Prisma.sql`document_request_id = ${target.documentRequestId}::uuid`;
  const [invoice] = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM invoice WHERE ${owner} AND status <> 'Cancelled' FOR UPDATE`;
  if (!invoice) return 'None';
  const payments = await tx.payment.findMany({ where: { invoiceId: invoice.id }, select: { status: true }, take: 50 });
  if (payments.some((p) => ['Initiated', 'Pending'].includes(p.status))) {
    throw Errors.conflict('An online payment of the document fee is still open. Wait until it is confirmed or fails, then try again.', 'CHECKOUT_IN_PROGRESS');
  }
  if (payments.some((p) => ['Verified', 'Allocated', 'Receipted', 'Refunded'].includes(p.status))) return 'Paid';
  await tx.invoice.update({ where: { id: invoice.id }, data: { status: 'Cancelled' } });
  return 'Cancelled';
}
