import { Prisma } from '@prisma/client';
import type { AuditLogService } from '../audit/audit-log.service.js';
import {
  admissionStageOf,
  ensureRegistrationInvoiceTx,
  invoiceOutstandingTx,
  markApplicationPaymentVerifiedTx,
} from './admission-fee.js';
import { returningClearance } from './enrollment-billing.js';
import { documentFeeState, documentRequestReference, isTransferFeePaid } from './document-fee.js';
import { round2 } from './invoice-builder.js';

/**
 * What a settled payment unlocks in the school's workflows. One place for every payment channel (Chapa,
 * Finance-verified bank or mobile-money payments), so each module reacts the same way however it was paid.
 *
 * Financial status only: a payment never approves an application, registers a student or confirms a
 * re-enrollment. It records that the money requirement of that step is met; the responsible office decides.
 *   - Application fee paid    → application PaymentVerified (finance gate 1), forwarded to the Registrar,
 *                               and the registration-fees invoice is issued from the tariff.
 *   - Registration fees paid  → recorded on the application; the Registrar may register (finance gate 2).
 *   - Returning first period  → returning case finance-cleared; the Registrar may confirm re-enrollment.
 *   - Transfer transcript fee → the transfer request is PAYMENT_VERIFIED; the Registrar approves and issues.
 *   - Transcript fee          → recorded on the request; the Registrar may process and issue it.
 *   - Tuition and other fees  → the invoice balance only.
 * Every step is conditional and idempotent: calling it again for the same payment changes nothing.
 */

type Tx = Prisma.TransactionClient;

export const SETTLED_PAYMENT_STATUSES = ['Verified', 'Allocated', 'Receipted'];

export interface OutcomeContext {
  actorUserId: string | null;
  actorCode: string;
  verifiedBy: 'Finance' | 'Chapa';
  ipAddress?: string;
  notes?: string | null;
}

export type PaymentOutcome =
  | { kind: 'APPLICATION_FEE_VERIFIED'; applicationId: string; applicationNumber: string; registrationInvoiceNumber: string | null }
  | { kind: 'REGISTRATION_FEES_PAID'; applicationId: string; applicationNumber: string }
  | { kind: 'TRANSFER_FEE_PAID'; transferRequestId: string; requestNumber: string; studentId: string }
  | { kind: 'TRANSCRIPT_FEE_PAID'; documentRequestId: string; studentId: string }
  | { kind: 'RETURNING_CASE_CLEARED'; returningCaseId: string; caseCode: string; studentId: string };

export async function applyPaymentOutcomesTx(
  tx: Tx,
  audit: AuditLogService,
  paymentId: string,
  ctx: OutcomeContext,
): Promise<PaymentOutcome[]> {
  const pay = await tx.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true,
      status: true,
      amount: true,
      provider: true,
      providerReference: true,
      receipt: { select: { receiptNumber: true } },
      invoice: {
        select: {
          id: true,
          invoiceNumber: true,
          applicationId: true,
          returningCaseId: true,
          transferRequestId: true,
          documentRequestId: true,
          invoiceItems: { select: { feeItem: { select: { category: true } } } },
        },
      },
    },
  });
  if (!pay?.invoice || !pay.receipt || !SETTLED_PAYMENT_STATUSES.includes(pay.status)) return [];
  const invoice = pay.invoice;
  const outcomes: PaymentOutcome[] = [];

  if (invoice.applicationId) {
    // Only an admission stage depends on the balance; ordinary school fees have no workflow to update.
    const figures = await invoiceOutstandingTx(tx, invoice.id);
    const stage = admissionStageOf(invoice.invoiceItems);
    if (stage === 'Application' && figures && figures.outstanding <= 0.009) {
      const moved = await markApplicationPaymentVerifiedTx(tx, audit, {
        applicationId: invoice.applicationId,
        paymentId: pay.id,
        receiptNumber: pay.receipt.receiptNumber,
        amountEtb: round2(Number(pay.amount)),
        provider: pay.provider,
        providerReference: pay.providerReference ?? '',
        actorUserId: ctx.actorUserId,
        actorCode: ctx.actorCode,
        ipAddress: ctx.ipAddress,
        notes: ctx.notes ?? null,
        verifiedBy: ctx.verifiedBy,
      });
      if (moved) {
        // Registration fees are invoiced once Admissions has approved (paid before the decision: on approval).
        const reg = moved.preDecision ? null : await issueRegistrationInvoiceTx(tx, invoice.applicationId);
        outcomes.push({
          kind: 'APPLICATION_FEE_VERIFIED',
          applicationId: invoice.applicationId,
          applicationNumber: moved.applicationNumber,
          registrationInvoiceNumber: reg?.invoiceNumber ?? null,
        });
      }
    }
    if (stage === 'Registration' && figures && figures.outstanding <= 0.009) {
      const done = await markRegistrationFeesPaidTx(tx, audit, invoice.applicationId, {
        invoiceNumber: invoice.invoiceNumber,
        receiptNumber: pay.receipt.receiptNumber,
        paymentId: pay.id,
        provider: pay.provider,
        providerReference: pay.providerReference ?? '',
        ctx,
      });
      if (done) outcomes.push({ kind: 'REGISTRATION_FEES_PAID', applicationId: invoice.applicationId, applicationNumber: done });
    }
  }

  if (invoice.transferRequestId && (await isTransferFeePaid(tx, invoice.transferRequestId))) {
    const paid = await markTransferFeePaidTx(tx, audit, invoice.transferRequestId, { invoiceNumber: invoice.invoiceNumber, receiptNumber: pay.receipt.receiptNumber, ctx });
    if (paid) outcomes.push(paid);
  }

  if (invoice.documentRequestId && (await documentFeeState(tx, { documentRequestId: invoice.documentRequestId })) === 'Paid') {
    const paid = await markTranscriptFeePaidTx(tx, audit, invoice.documentRequestId, { invoiceNumber: invoice.invoiceNumber, receiptNumber: pay.receipt.receiptNumber, ctx });
    if (paid) outcomes.push(paid);
  }

  if (invoice.returningCaseId) {
    const cleared = await clearReturningCaseTx(tx, audit, invoice.returningCaseId, {
      receiptNumber: pay.receipt.receiptNumber,
      providerReference: pay.providerReference ?? '',
      paymentId: pay.id,
      ctx,
    });
    if (cleared) outcomes.push(cleared);
  }
  return outcomes;
}

/** Issues the registration-fees invoice of an application whose fee gate 1 is met (none when the tariff has none). */
export async function issueRegistrationInvoiceTx(tx: Tx, applicationId: string) {
  const app = await tx.application.findUnique({
    where: { id: applicationId },
    select: {
      id: true, applicationNumber: true, campaignId: true, targetGradeId: true, submittedAt: true, createdAt: true,
      studentName: true, paymentInfoJson: true,
    },
  });
  if (!app) return null;
  return ensureRegistrationInvoiceTx(tx, app);
}

async function markRegistrationFeesPaidTx(
  tx: Tx,
  audit: AuditLogService,
  applicationId: string,
  v: { invoiceNumber: string; receiptNumber: string; paymentId: string; provider: string; providerReference: string; ctx: OutcomeContext },
): Promise<string | null> {
  // Row lock: two settlements of the same invoice cannot both record it.
  const [app] = await tx.$queryRaw<Array<{ id: string; applicationNumber: string; status: string; paymentInfoJson: Prisma.JsonValue }>>`
    SELECT id, application_number AS "applicationNumber", status, payment_info_json AS "paymentInfoJson"
    FROM application WHERE id = ${applicationId}::uuid FOR UPDATE`;
  if (!app) return null;
  const info = (app.paymentInfoJson && typeof app.paymentInfoJson === 'object' ? app.paymentInfoJson : {}) as Record<string, any>;
  if (info.registrationFees?.status === 'Paid') return null;
  const now = new Date();
  await tx.application.update({
    where: { id: app.id },
    data: {
      paymentInfoJson: {
        ...info,
        registrationFees: {
          status: 'Paid',
          invoiceNumber: v.invoiceNumber,
          receiptNumber: v.receiptNumber,
          paymentId: v.paymentId,
          provider: v.provider,
          reference: v.providerReference,
          verifiedBy: v.ctx.verifiedBy,
          paidAt: now.toISOString(),
        },
      } as Prisma.InputJsonValue,
    },
  });
  await tx.applicationStatusHistory.create({
    data: {
      applicationId: app.id,
      fromStatus: app.status,
      toStatus: app.status,
      actorUserId: v.ctx.actorUserId,
      reason:
        v.ctx.verifiedBy === 'Chapa'
          ? `Registration fees (${v.invoiceNumber}) paid online (Chapa ${v.providerReference}) and verified with Chapa by the school's server. Receipt ${v.receiptNumber}. The Registrar may now register the student.`
          : `Registration fees (${v.invoiceNumber}) verified by Finance (${v.provider}: ${v.providerReference}). Receipt ${v.receiptNumber}. The Registrar may now register the student.`,
    },
  });
  await audit.log(
    {
      entityType: 'Application',
      entityId: app.id,
      action: 'ADMISSION_REGISTRATION_FEES_PAID',
      actorUserId: v.ctx.actorUserId ?? undefined,
      actorCode: v.ctx.actorCode,
      ipAddress: v.ctx.ipAddress,
      afterState: { applicationNumber: app.applicationNumber, invoiceNumber: v.invoiceNumber, receiptNumber: v.receiptNumber, verifiedBy: v.ctx.verifiedBy },
    },
    tx,
  );
  return app.applicationNumber;
}

/** The document fee is paid: the Registrar may go on. The payment itself never approves or completes a transfer. */
async function markTransferFeePaidTx(
  tx: Tx,
  audit: AuditLogService,
  transferRequestId: string,
  v: { invoiceNumber: string; receiptNumber: string; ctx: OutcomeContext },
): Promise<PaymentOutcome | null> {
  const now = new Date();
  // A transcript asked for after the approval or the leaving: only the payment is recorded.
  const recorded = await tx.studentTransferRequest.updateMany({ where: { id: transferRequestId, paidAt: null }, data: { paidAt: now } });
  if (recorded.count !== 1) return null;
  const moved = await tx.studentTransferRequest.updateMany({ where: { id: transferRequestId, status: 'PAYMENT_PENDING' }, data: { status: 'PAYMENT_VERIFIED' } });
  const request = await tx.studentTransferRequest.findUniqueOrThrow({ where: { id: transferRequestId }, select: { requestNumber: true, studentId: true, status: true } });
  await audit.log(
    {
      entityType: 'StudentTransferRequest',
      entityId: transferRequestId,
      action: 'TRANSFER_FEE_PAID',
      actorUserId: v.ctx.actorUserId ?? undefined,
      actorCode: v.ctx.actorCode,
      ipAddress: v.ctx.ipAddress,
      beforeState: moved.count ? { status: 'PAYMENT_PENDING' } : undefined,
      afterState: { status: request.status, requestNumber: request.requestNumber, invoiceNumber: v.invoiceNumber, receiptNumber: v.receiptNumber, verifiedBy: v.ctx.verifiedBy },
    },
    tx,
  );
  return { kind: 'TRANSFER_FEE_PAID', transferRequestId, requestNumber: request.requestNumber, studentId: request.studentId };
}

/** The transcript fee is paid: the request is now for the Registrar. The payment itself never issues a document. */
async function markTranscriptFeePaidTx(
  tx: Tx,
  audit: AuditLogService,
  documentRequestId: string,
  v: { invoiceNumber: string; receiptNumber: string; ctx: OutcomeContext },
): Promise<PaymentOutcome | null> {
  const recorded = await tx.documentRequest.updateMany({ where: { id: documentRequestId, feePaidAt: null }, data: { feePaidAt: new Date() } });
  if (recorded.count !== 1) return null;
  const request = await tx.documentRequest.findUniqueOrThrow({ where: { id: documentRequestId }, select: { studentId: true, status: true } });
  await audit.log(
    {
      entityType: 'DocumentRequest',
      entityId: documentRequestId,
      action: 'DOCUMENT_FEE_PAID',
      actorUserId: v.ctx.actorUserId ?? undefined,
      actorCode: v.ctx.actorCode,
      ipAddress: v.ctx.ipAddress,
      afterState: { status: request.status, reference: documentRequestReference(documentRequestId), invoiceNumber: v.invoiceNumber, receiptNumber: v.receiptNumber, verifiedBy: v.ctx.verifiedBy },
    },
    tx,
  );
  return { kind: 'TRANSCRIPT_FEE_PAID', documentRequestId, studentId: request.studentId };
}

async function clearReturningCaseTx(
  tx: Tx,
  audit: AuditLogService,
  returningCaseId: string,
  v: { receiptNumber: string; providerReference: string; paymentId: string; ctx: OutcomeContext },
): Promise<PaymentOutcome | null> {
  const clearance = await returningClearance(tx, returningCaseId);
  if (!clearance.cleared) return null;
  const moved = await tx.returningCase.updateMany({
    where: { id: returningCaseId, financeCleared: false },
    data: {
      financeCleared: true,
      financeStatus: 'Verified',
      paymentReference: v.providerReference.slice(0, 120) || null,
      registrarStatus: 'ReadyForConfirmation',
      status: 'Awaiting Registrar Confirmation',
    },
  });
  if (moved.count !== 1) return null;
  const c = await tx.returningCase.findUnique({ where: { id: returningCaseId }, select: { caseCode: true, studentId: true } });
  await audit.log(
    {
      entityType: 'ReturningCase',
      entityId: returningCaseId,
      action: 'RETURNING_CASE_PAID',
      actorUserId: v.ctx.actorUserId ?? undefined,
      actorCode: v.ctx.actorCode,
      ipAddress: v.ctx.ipAddress,
      afterState: {
        caseCode: c?.caseCode,
        invoiceNumber: clearance.invoiceNumber,
        receiptNumber: v.receiptNumber,
        paymentId: v.paymentId,
        verifiedBy: v.ctx.verifiedBy,
      },
    },
    tx,
  );
  return { kind: 'RETURNING_CASE_CLEARED', returningCaseId, caseCode: c?.caseCode ?? '', studentId: c?.studentId ?? '' };
}

/** Finance clearance after a waiver or discount (no payment): re-evaluates a returning case. */
export async function reevaluateReturningCaseTx(tx: Tx, audit: AuditLogService, returningCaseId: string, ctx: OutcomeContext) {
  return clearReturningCaseTx(tx, audit, returningCaseId, { receiptNumber: '', providerReference: '', paymentId: '', ctx });
}
