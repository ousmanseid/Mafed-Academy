import { Prisma } from '@prisma/client';
import { Errors } from '@mafed/shared';
import type { AuditLogService } from '../audit/audit-log.service.js';
import { allocateManualPaymentTx, invoiceOutstandingTx } from './admission-fee.js';
import { nextReceiptNumber, round2 } from './invoice-builder.js';
import { emitReceiptIssuedTx } from './receipt-event.js';
import { applyPaymentOutcomesTx, type PaymentOutcome } from './payment-outcomes.js';

/**
 * A payment the Finance Office verified by hand (bank transfer, deposit slip, mobile-money reference) and
 * records against one invoice: one payment, allocation to the open periods in due order, one receipt, and the
 * same workflow outcomes as an online payment. Works for every invoice: application fee, registration fees,
 * returning re-enrollment, tuition and other fees.
 *
 * Chapa payments are never recorded here: they are settled only after the server verifies them with Chapa.
 */

type Tx = Prisma.TransactionClient;

export const MANUAL_PROVIDERS = ['bank', 'telebirr', 'cbebirr', 'mpesa', 'cash'] as const;

export interface ManualPaymentInput {
  invoiceId: string;
  provider: string;
  providerReference: string;
  amountEtb: number;
  notes?: string | null;
  actorUserId: string;
  actorCode: string;
  ipAddress?: string;
}

export interface ManualPaymentResult {
  paymentId: string;
  receiptId: string;
  receiptNumber: string;
  invoiceNumber: string;
  amountEtb: number;
  outstandingEtb: number;
  invoiceStatus: string;
  outcomes: PaymentOutcome[];
}

export function validateManualPayment(body: { provider?: unknown; providerReference?: unknown; amountEtb?: unknown }) {
  const provider = String(body.provider ?? '').trim().toLowerCase();
  if (provider === 'chapa') {
    throw Errors.forbidden('Chapa payments are confirmed only by the server verifying them with Chapa; they cannot be recorded by hand.');
  }
  if (!(MANUAL_PROVIDERS as readonly string[]).includes(provider)) {
    throw Errors.validation(`provider must be one of ${MANUAL_PROVIDERS.join(', ')}.`, undefined, 'INVALID_PROVIDER');
  }
  const providerReference = String(body.providerReference ?? '').trim();
  if (providerReference.length < 3 || providerReference.length > 120) {
    throw Errors.validation('Give the bank or mobile-money transaction reference (3–120 characters).', undefined, 'REFERENCE_REQUIRED');
  }
  const amountEtb = round2(Number(body.amountEtb));
  if (!Number.isFinite(amountEtb) || amountEtb <= 0) {
    throw Errors.validation('amountEtb must be a positive amount.', undefined, 'INVALID_AMOUNT');
  }
  return { provider, providerReference, amountEtb };
}

export async function recordManualInvoicePaymentTx(tx: Tx, audit: AuditLogService, input: ManualPaymentInput): Promise<ManualPaymentResult> {
  const { provider, providerReference, amountEtb } = validateManualPayment(input);
  // Row lock: serialises with online checkouts and other manual payments of the same invoice.
  const [invoice] = await tx.$queryRaw<
    Array<{ id: string; invoiceNumber: string; status: string; applicationId: string | null; returningCaseId: string | null; studentEnrollmentId: string | null }>
  >`SELECT id, invoice_number AS "invoiceNumber", status, application_id AS "applicationId",
           returning_case_id AS "returningCaseId", student_enrollment_id AS "studentEnrollmentId"
    FROM invoice WHERE id = ${input.invoiceId}::uuid FOR UPDATE`;
  if (!invoice || invoice.status === 'Cancelled') throw Errors.notFound('Invoice not found.');

  // An open online checkout of this invoice, and a payment already recorded with this reference: one read.
  const blocking = await tx.payment.findMany({
    where: {
      OR: [
        { invoiceId: invoice.id, provider: 'chapa', status: { in: ['Initiated', 'Pending'] } },
        { provider, providerReference },
      ],
    },
    select: { provider: true, providerReference: true },
    take: 20,
  });
  const open = blocking.find((p) => p.provider === 'chapa');
  if (open) {
    throw Errors.conflict(
      `An online payment (${open.providerReference}) is open for this invoice. Wait for it to be confirmed or to fail, or run reconciliation, before recording another payment.`,
      'CHECKOUT_IN_PROGRESS',
    );
  }
  const figures = await invoiceOutstandingTx(tx, invoice.id);
  const outstanding = figures?.outstanding ?? 0;
  if (outstanding <= 0.009) throw Errors.conflict('This invoice has no outstanding balance.', 'INVOICE_ALREADY_PAID');
  if (amountEtb > outstanding + 0.009) {
    throw Errors.validation(
      `The amount (${amountEtb.toFixed(2)} ETB) is more than the outstanding balance (${outstanding.toFixed(2)} ETB). Record overpayments as a separate refund case.`,
      undefined,
      'AMOUNT_EXCEEDS_BALANCE',
    );
  }
  if (blocking.some((p) => p.provider !== 'chapa')) throw Errors.conflict('This transaction reference is already recorded.', 'DUPLICATE_REFERENCE');

  // Payer and recipient: the student (enrollment or returning case) or the applicant.
  let studentId: string | null = null;
  let issuedToName = '';
  const payer = { studentId: true, student: { select: { person: { select: { firstName: true, middleName: true, lastName: true } } } } } as const;
  const billed = invoice.studentEnrollmentId
    ? await tx.studentEnrollment.findUnique({ where: { id: invoice.studentEnrollmentId }, select: payer })
    : invoice.returningCaseId
      ? await tx.returningCase.findUnique({ where: { id: invoice.returningCaseId }, select: payer })
      : null;
  if (billed) {
    studentId = billed.studentId;
    const person = billed.student.person;
    issuedToName = [person.firstName, person.middleName, person.lastName].filter(Boolean).join(' ');
  }
  if (!issuedToName && invoice.applicationId) {
    const a = await tx.application.findUnique({ where: { id: invoice.applicationId }, select: { studentName: true } });
    issuedToName = a?.studentName ?? '';
  }

  const now = new Date();
  const payment = await tx.payment.create({
    data: {
      studentId,
      applicationId: invoice.applicationId,
      invoiceId: invoice.id,
      provider,
      providerReference,
      amount: new Prisma.Decimal(amountEtb.toFixed(2)),
      currency: 'ETB',
      status: 'Verified',
      verifiedByUserId: input.actorUserId,
      verifiedAt: now,
    },
  });
  await tx.paymentEvent.create({
    data: {
      paymentId: payment.id,
      fromStatus: null,
      toStatus: 'Verified',
      actorUserId: input.actorUserId,
      metadataJson: { provider, providerReference, amountEtb, invoiceNumber: invoice.invoiceNumber, step: 'finance_verified', notes: input.notes ?? null },
    },
  });
  const coveredPeriods = await allocateManualPaymentTx(tx, invoice.id, payment.id, amountEtb, input.actorUserId, true);
  const receiptNumber = await nextReceiptNumber(tx, now);
  const receipt = await tx.receipt.create({
    data: {
      receiptNumber,
      paymentId: payment.id,
      issuedToName: (issuedToName || 'MAFED Academy payer').slice(0, 160),
      amountEtb: new Prisma.Decimal(amountEtb.toFixed(2)),
      coveredPeriodsJson: coveredPeriods as unknown as Prisma.InputJsonValue,
      issuedAt: now,
    },
  });
  await tx.payment.update({ where: { id: payment.id }, data: { status: 'Receipted' } });
  await tx.paymentEvent.create({
    data: { paymentId: payment.id, fromStatus: 'Verified', toStatus: 'Receipted', actorUserId: input.actorUserId, metadataJson: { receiptId: receipt.id, receiptNumber } },
  });
  // Same event as an online payment: the worker tells the family, after this transaction and without delaying it.
  await emitReceiptIssuedTx(tx, {
    paymentId: payment.id,
    receiptId: receipt.id,
    receiptNumber,
    amountEtb,
    coveredObligationIds: coveredPeriods.map((c) => c.obligationId),
    issuedAt: now,
  });
  await audit.log(
    {
      entityType: 'Payment',
      entityId: payment.id,
      action: 'MANUAL_PAYMENT_RECORDED',
      actorUserId: input.actorUserId,
      actorCode: input.actorCode,
      ipAddress: input.ipAddress,
      afterState: { invoiceNumber: invoice.invoiceNumber, provider, providerReference, amountEtb, receiptNumber, notes: input.notes ?? null },
    },
    tx,
  );
  const outcomes = await applyPaymentOutcomesTx(tx, audit, payment.id, {
    actorUserId: input.actorUserId,
    actorCode: input.actorCode,
    verifiedBy: 'Finance',
    ipAddress: input.ipAddress,
    notes: input.notes ?? null,
  });
  const after = await invoiceOutstandingTx(tx, invoice.id);

  return {
    paymentId: payment.id,
    receiptId: receipt.id,
    receiptNumber,
    invoiceNumber: invoice.invoiceNumber,
    amountEtb,
    outstandingEtb: after?.outstanding ?? 0,
    invoiceStatus: after?.status ?? invoice.status,
    outcomes,
  };
}
