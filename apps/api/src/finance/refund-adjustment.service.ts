import { assertNotDocumentFee } from './document-fee.js';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { filterRecipientsByPreference } from '../notification-preferences/notification-preference.policy.js';
import { Errors } from '@mafed/shared';
import { schoolDayRange } from '../common/day-range.js';
import { Prisma } from '@prisma/client';
import { applyReduction, lockInvoicesTx, refreshInvoiceStatusTx, refreshRefundedInvoiceTx, round2, saveObligationsTx } from './invoice-builder.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A rejection must say why (server-enforced; the browser check is only a convenience). */
export const MIN_REJECT_COMMENT = 5;
export const MAX_REVIEW_COMMENT = 1000;
export const REFUND_STATUSES = ['Pending', 'Approved', 'Processed', 'Rejected'] as const;
export const ADJUSTMENT_TYPES = ['Credit', 'Waiver', 'Debit'] as const;

export interface ProcessRefundDto {
  refundId: string;
  /** How / where the money was paid out (cash voucher, bank transfer reference, ...). */
  note?: string;
}

export interface RefundListQuery {
  status?: string;
  q?: string;
  /** Requested on or after / on or before this school day (YYYY-MM-DD). */
  from?: string;
  to?: string;
  limit?: number | string;
  offset?: number | string;
}

export interface AdjustmentListQuery {
  type?: string;
  q?: string;
  from?: string;
  to?: string;
  limit?: number | string;
  offset?: number | string;
}

/** Page size 1..100 (default 25) and offset 0..100000. */
export function pageOf(q: { limit?: number | string; offset?: number | string }) {
  const limit = Math.min(100, Math.max(1, Math.trunc(Number(q.limit)) || 25));
  const offset = Math.min(100_000, Math.max(0, Math.trunc(Number(q.offset)) || 0));
  return { limit, offset };
}

/** Escapes LIKE wildcards in a user search term. */
function likeTerm(q: string | undefined): string | null {
  const t = (q ?? '').trim().slice(0, 80);
  return t ? `%${t.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
}

function isoDay(v: string | undefined, name: string): Date | null {
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) {
    throw Errors.validation(`'${name}' must be a date (YYYY-MM-DD).`);
  }
  return new Date(`${v}T00:00:00Z`);
}

export interface RequestRefundDto {
  paymentId: string;
  amountEtb: number;
  reason: string;
}

export interface ReviewRefundDto {
  refundId: string;
  decision: 'Approve' | 'Reject';
  reviewerComment?: string;
}

export interface CreateAdjustmentDto {
  invoiceId: string;
  obligationId?: string;
  /** Credit (discount) or Waiver (exemption). Debit is refused: every charge comes from the published tariff. */
  adjustmentType: 'Credit' | 'Waiver' | 'Debit';
  amountEtb: number;
  reason: string;
}

export interface RefundResult {
  refundId: string;
  paymentId: string;
  amountEtb: number;
  status: string;
  reason: string;
  requestedByUserId: string;
  approvedByUserId?: string | null;
  createdAt: Date;
  reviewComment?: string | null;
  reviewedAt?: Date | null;
  processedAt?: Date | null;
}

export interface AdjustmentResult {
  adjustmentId: string;
  invoiceId: string;
  obligationId?: string | null;
  adjustmentType: string;
  amountEtb: number;
  reason: string;
  approvedByUserId: string;
  createdAt: Date;
}

/**
 * Enterprise Refund and Ledger Adjustment Service
 * Source Authority: MOD-10, BR-024, BR-025, SC-06, SC-29, TC-046
 *
 * Rules:
 * - BR-024: Dual-control refund workflow. Requester cannot approve their own refund (SC-06 / SC-29).
 * - Refund amount cannot exceed original payment amount or remaining refundable balance.
 * - BR-025: Ledger adjustments (Credit, Debit, Waiver) are strictly append-only; historical records are NEVER deleted.
 * - Mandatory justification (min 10 characters) required for both refunds and adjustments.
 * - Every state change emits an audit log and PR-02 PaymentEvent.
 */
@Injectable()
export class RefundAdjustmentService {
  private readonly logger = new Logger(RefundAdjustmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly mailer?: IamMailerService,
    @Optional() private readonly realtime?: RealtimeService,
  ) { }

  /**
   * Step 1: Request a refund (BR-024, TC-046)
   * Places refund request in 'Pending' state awaiting School Director / Authorized approval.
   */
  async requestRefund(
    dto: RequestRefundDto,
    requesterUserId: string,
  ): Promise<RefundResult> {
    if (!requesterUserId) {
      throw Errors.unauthorized('Authenticated requester user ID required.');
    }

    if (typeof dto?.paymentId !== 'string' || !UUID_RE.test(dto.paymentId)) {
      throw Errors.validation('Choose the payment to refund.');
    }
    const amountEtb = Number(dto.amountEtb);
    if (!Number.isFinite(amountEtb) || amountEtb <= 0) {
      throw Errors.validation('Refund amount must be greater than zero ETB.');
    }
    if (Math.abs(round2(amountEtb) - amountEtb) > 1e-9) {
      throw Errors.validation('Refund amount can have at most two decimal places.');
    }

    if (typeof dto.reason !== 'string' || dto.reason.trim().length < 10) {
      throw Errors.validation('Mandatory refund justification reason must be at least 10 characters.');
    }
    if (dto.reason.trim().length > MAX_REVIEW_COMMENT) {
      throw Errors.validation(`Refund reason can be at most ${MAX_REVIEW_COMMENT} characters.`);
    }
    dto = { ...dto, amountEtb };

    const created = await this.prisma.$transaction(async (tx) => {
      // Row lock on the payment: two requests at once cannot both pass the refundable-balance check.
      await tx.$queryRaw`SELECT id FROM payment WHERE id = ${dto.paymentId}::uuid FOR UPDATE`;
      const payment = await tx.payment.findUnique({
        where: { id: dto.paymentId },
        include: {
          refunds: true,
        },
      });

      if (!payment) {
        throw Errors.notFound(`Payment ${dto.paymentId} not found.`);
      }

      if (!['Verified', 'Allocated', 'Receipted'].includes(payment.status)) {
        throw Errors.illegalState(
          `Cannot refund payment in status '${payment.status}'. Only Verified, Allocated, or Receipted payments can be refunded.`,
          'INVALID_REFUND_PAYMENT_STATUS',
        );
      }

      // Check cumulative refunds against original payment amount
      const previouslyApprovedOrPending = payment.refunds
        .filter((r) => r.status === 'Approved' || r.status === 'Pending' || r.status === 'Processed')
        .reduce((sum, r) => sum + Number(r.amountEtb), 0);

      const paymentAmount = Number(payment.amount);
      if (previouslyApprovedOrPending + dto.amountEtb > paymentAmount + 0.001) {
        throw Errors.illegalState(
          `Refund amount (${dto.amountEtb} ETB) exceeds available refundable balance (${paymentAmount - previouslyApprovedOrPending} ETB).`,
          'REFUND_EXCEEDS_PAYMENT_BALANCE',
        );
      }

      const refund = await tx.refund.create({
        data: {
          paymentId: payment.id,
          amountEtb: new Prisma.Decimal(dto.amountEtb),
          reason: dto.reason.trim(),
          status: 'Pending',
          requestedByUserId: requesterUserId,
        },
      });

      await this.audit.log(
        {
          actorUserId: requesterUserId,
          action: 'REFUND_REQUESTED',
          entityType: 'refund',
          entityId: refund.id,
          details: {
            paymentId: payment.id,
            amountEtb: dto.amountEtb,
            reason: dto.reason,
          },
        },
        tx,
      );

      return {
        refundId: refund.id,
        paymentId: refund.paymentId,
        amountEtb: Number(refund.amountEtb),
        status: refund.status,
        reason: refund.reason,
        requestedByUserId: refund.requestedByUserId,
        approvedByUserId: refund.approvedByUserId,
        createdAt: refund.createdAt,
        _studentId: (payment as { studentId?: string | null }).studentId ?? null,
      };
    });

    const { _studentId, ...result } = created;
    this.publishChange('REFUND_REQUESTED', _studentId);
    // Best effort: the requester does not wait for the directors' notifications.
    void this.safely('refund request notification', () => this.notifyDirectorsOfRequest(result));
    return result;
  }

  /**
   * Reverses up to `amountEtb` of a payment's allocations, latest period first, with negative (compensating)
   * allocation rows, and reopens the periods. Returns the amount reversed. Never deletes history.
   */
  private async reverseAllocationsTx(tx: Prisma.TransactionClient, paymentId: string, amountEtb: number, userId: string, refundId: string) {
    await lockInvoicesTx(tx, { paymentId });
    const allocations = await tx.paymentAllocation.findMany({
      where: { paymentId },
      select: { obligationId: true, amount: true, obligation: { select: { periodNo: true, amountDue: true, amountAllocated: true, invoiceId: true } } },
      take: 200,
    });
    const net = new Map<string, { amount: number; periodNo: number; due: number; allocated: number; invoiceId: string }>();
    for (const a of allocations) {
      const cur = net.get(a.obligationId) ?? {
        amount: 0,
        periodNo: a.obligation.periodNo,
        due: Number(a.obligation.amountDue),
        allocated: Number(a.obligation.amountAllocated),
        invoiceId: a.obligation.invoiceId,
      };
      cur.amount = round2(cur.amount + Number(a.amount));
      net.set(a.obligationId, cur);
    }
    let left = round2(amountEtb);
    let reversed = 0;
    const invoices = new Set<string>();
    const steps: Array<{ obligationId: string; take: number; allocated: number; due: number }> = [];
    for (const [obligationId, o] of [...net.entries()].sort((x, y) => y[1].periodNo - x[1].periodNo)) {
      if (left <= 0.009) break;
      const take = round2(Math.min(left, o.amount, o.allocated));
      if (take <= 0) continue;
      steps.push({ obligationId, take, allocated: round2(o.allocated - take), due: o.due });
      invoices.add(o.invoiceId);
      left = round2(left - take);
      reversed = round2(reversed + take);
    }
    if (steps.length) {
      await tx.paymentAllocation.createMany({
        data: steps.map((st) => ({
          paymentId,
          obligationId: st.obligationId,
          amount: new Prisma.Decimal((-st.take).toFixed(2)),
          allocatedByUserId: userId,
        })),
      });
      await saveObligationsTx(
        tx,
        'amountAllocated',
        steps.map((st) => ({
          id: st.obligationId,
          amount: st.allocated,
          status: st.allocated <= 0.009 ? 'Unpaid' : st.allocated + 0.009 >= st.due ? 'Paid' : 'PartiallyPaid',
        })),
      );
    }
    await Promise.all([...invoices].map((id) => this.reopenInvoiceTx(tx, id)));
    this.logger.log(`Refund ${refundId}: reversed ${reversed.toFixed(2)} ETB of payment ${paymentId}`);
    return reversed;
  }

  /** A refunded invoice that was Paid goes back to its derived status (PartiallyPaid / Issued). */
  private async reopenInvoiceTx(tx: Prisma.TransactionClient, invoiceId: string) {
    const inv = await tx.invoice.findUnique({ where: { id: invoiceId }, select: { status: true } });
    if (inv && inv.status === 'Paid') await tx.invoice.update({ where: { id: invoiceId }, data: { status: 'PartiallyPaid' } });
    await refreshInvoiceStatusTx(tx, invoiceId);
  }

  /**
   * Step 2: Review and approve/reject refund (BR-024, SC-06, SC-29, TC-046)
   * Strictly enforces separation of duties: requester CANNOT approve their own refund.
   */
  async reviewRefund(
    dto: ReviewRefundDto,
    approverUserId: string,
  ): Promise<RefundResult> {
    if (!approverUserId) {
      throw Errors.unauthorized('Authenticated reviewer user ID required.');
    }
    if (typeof dto?.refundId !== 'string' || !UUID_RE.test(dto.refundId)) {
      throw Errors.validation('Choose the refund to review.');
    }
    if (dto.decision !== 'Approve' && dto.decision !== 'Reject') {
      throw Errors.validation("Decision must be 'Approve' or 'Reject'.");
    }
    if (dto.reviewerComment != null && typeof dto.reviewerComment !== 'string') {
      throw Errors.validation('The review comment must be text.');
    }
    const comment = (dto.reviewerComment ?? '').trim();
    if (dto.decision === 'Reject' && comment.length < MIN_REJECT_COMMENT) {
      throw Errors.validation(
        `Give a reason of at least ${MIN_REJECT_COMMENT} characters when rejecting a refund.`,
        undefined,
        'REJECT_COMMENT_REQUIRED',
      );
    }
    if (comment.length > MAX_REVIEW_COMMENT) {
      throw Errors.validation(`The review comment can be at most ${MAX_REVIEW_COMMENT} characters.`);
    }

    const reviewed = await this.prisma.$transaction(async (tx) => {
      // Row lock: a second reviewer waits here and then sees the decided status, so a refund is never reviewed
      // (and its allocations never reversed) twice. The payment is locked with it: a second refund of the same
      // payment, or an allocation of it, waits too.
      await tx.$queryRaw`SELECT r.id FROM refund r JOIN payment p ON p.id = r.payment_id WHERE r.id = ${dto.refundId}::uuid FOR UPDATE OF r, p`;
      const refund = await tx.refund.findUnique({
        where: { id: dto.refundId },
        include: { payment: true },
      });

      if (!refund) {
        throw Errors.notFound(`Refund ${dto.refundId} not found.`);
      }

      if (refund.status !== 'Pending') {
        throw Errors.illegalState(
          `Refund ${dto.refundId} is already in '${refund.status}' status. Only Pending refunds can be reviewed.`,
          'REFUND_NOT_PENDING',
        );
      }

      // SC-06 / SC-29: Separation of duties check
      if (refund.requestedByUserId === approverUserId) {
        throw Errors.separationOfDuties(
          'Separation of Duties Violation: Requester cannot approve their own refund (SC-06, BR-024).',
          'SELF_APPROVAL_PROHIBITED',
        );
      }

      const targetStatus = dto.decision === 'Approve' ? 'Approved' : 'Rejected';

      const updatedRefund = await tx.refund.update({
        where: { id: refund.id },
        data: {
          status: targetStatus,
          approvedByUserId: approverUserId,
        },
      });
      // Review trail columns (migration 000047), written with SQL so this works with the generated client as is.
      const reviewedAt = new Date();
      await tx.$executeRaw`UPDATE refund SET review_comment = ${comment || null}, reviewed_at = ${reviewedAt} WHERE id = ${refund.id}::uuid`;

      if (targetStatus === 'Approved') {
        // The refunded money leaves the ledger: the payment's allocations are reversed (latest period first) by
        // compensating entries, so balances, invoice status and revenue reflect it. Nothing is deleted.
        const reversed = await this.reverseAllocationsTx(tx, refund.payment.id, Number(refund.amountEtb), approverUserId, refund.id);
        // An invoice without period obligations has nothing to reverse: its status follows the payments net of
        // approved refunds instead (see invoiceFigures).
        const invoiceId = (refund.payment as { invoiceId?: string | null }).invoiceId;
        if (reversed <= 0 && invoiceId) await refreshRefundedInvoiceTx(tx, invoiceId);
        await tx.paymentEvent.create({
          data: {
            paymentId: refund.payment.id,
            fromStatus: refund.payment.status,
            toStatus: refund.payment.status,
            actorUserId: approverUserId,
            metadataJson: { step: 'refund_reversal', refundId: refund.id, amountEtb: Number(refund.amountEtb), reversedEtb: reversed },
          },
        });
        // Transition payment to 'Refunded' when cumulative Approved/Processed refunds cover total payment amount.
        const payment = refund.payment;
        const sumAgg = await tx.refund.aggregate({
          where: { paymentId: payment.id, status: { in: ['Approved', 'Processed'] } },
          _sum: { amountEtb: true },
        });
        const totalRefunded = Number(sumAgg._sum.amountEtb ?? refund.amountEtb);
        if (totalRefunded >= Number(payment.amount) - 0.005) {
          await tx.payment.update({
            where: { id: payment.id },
            data: { status: 'Refunded' },
          });

          if ((payment as { applicationId?: string | null }).applicationId) {
            await tx.application.update({
              where: { id: (payment as { applicationId: string }).applicationId },
              data: { financeStatus: 'Refunded' },
            }).catch(() => undefined);
          }

          await tx.paymentEvent.create({
            data: {
              paymentId: payment.id,
              fromStatus: payment.status,
              toStatus: 'Refunded',
              actorUserId: approverUserId,
              metadataJson: {
                refundId: refund.id,
                amountEtb: Number(refund.amountEtb),
                cumulativeRefundedEtb: totalRefunded,
                comment: comment || 'Approved by Director',
              },
            },
          });
        }
      }

      await this.audit.log(
        {
          actorUserId: approverUserId,
          action: targetStatus === 'Approved' ? 'REFUND_APPROVED' : 'REFUND_REJECTED',
          entityType: 'refund',
          entityId: refund.id,
          details: {
            decision: dto.decision,
            comment: comment || null,
            amountEtb: Number(refund.amountEtb),
          },
        },
        tx,
      );

      return {
        refundId: updatedRefund.id,
        paymentId: updatedRefund.paymentId,
        amountEtb: Number(updatedRefund.amountEtb),
        status: updatedRefund.status,
        reason: updatedRefund.reason,
        requestedByUserId: updatedRefund.requestedByUserId,
        approvedByUserId: updatedRefund.approvedByUserId,
        createdAt: updatedRefund.createdAt,
        reviewComment: comment || null,
        reviewedAt,
        _studentId: refund.payment.studentId || null,
        _applicationId: refund.payment.applicationId || null,
        _payerUserId: refund.payment.payerUserId || null,
      };
    });

    this.publishChange(reviewed.status === 'Approved' ? 'REFUND_APPROVED' : 'REFUND_REJECTED', reviewed._studentId);
    void this.safely('refund decision notification', () =>
      this.notifyUsers(
        [reviewed.requestedByUserId],
        `Refund ${reviewed.status.toLowerCase()}`,
        `Your refund request of ${money(reviewed.amountEtb)} ETB was ${reviewed.status.toLowerCase()} by the Director${comment ? `: ${comment}` : '.'
        }${reviewed.status === 'Approved' ? ' Pay it out to the payer, then mark it processed.' : ''}`,
      ),
    );

    if (this.mailer) {
      // Send decision emails outside the HTTP response so SMTP latency never stalls Director approval.
      void (async () => {
        try {
          const recipients = new Map<string, { toEmail: string; recipientName: string }>();
          const addRecipient = (rawEmail?: string | null, name?: string | null) => {
            const email = rawEmail?.trim();
            if (!email) return;
            const key = email.toLowerCase();
            if (!recipients.has(key)) {
              recipients.set(key, { toEmail: email, recipientName: name?.trim() || 'Parent / Guardian' });
            }
          };

          if (reviewed._studentId && typeof (this.prisma as any).student?.findUnique === 'function') {
            const student = await this.prisma.student.findUnique({
              where: { id: reviewed._studentId },
              include: {
                person: {
                  select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { email: true } } },
                },
                parentStudentLinks: {
                  where: { verificationStatus: 'Verified', notificationAccess: true, isActive: true },
                  include: {
                    guardian: {
                      include: {
                        person: {
                          select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { email: true } } },
                        },
                      },
                    },
                  },
                },
              },
            });
            const studentName = `${student?.person?.firstName ?? ''} ${student?.person?.lastName ?? ''}`.trim() || 'Student';
            addRecipient(student?.person?.primaryEmail || student?.person?.userAccount?.email, studentName);
            for (const l of student?.parentStudentLinks || []) {
              const gPerson = l.guardian?.person;
              const gName = `${gPerson?.firstName ?? ''} ${gPerson?.lastName ?? ''}`.trim() || 'Parent / Guardian';
              addRecipient(gPerson?.primaryEmail || gPerson?.userAccount?.email, gName);
            }
          } else if (reviewed._applicationId && typeof (this.prisma as any).application?.findUnique === 'function') {
            const app = await this.prisma.application.findUnique({
              where: { id: reviewed._applicationId },
              select: { applicantEmail: true, studentName: true },
            });
            addRecipient(app?.applicantEmail, app?.studentName || 'Applicant');
          }

          if (reviewed._payerUserId && typeof (this.prisma as any).userAccount?.findUnique === 'function') {
            const payer = await this.prisma.userAccount.findUnique({
              where: { id: reviewed._payerUserId },
              select: { email: true, username: true, person: { select: { firstName: true, lastName: true, primaryEmail: true } } },
            });
            const payerName = `${payer?.person?.firstName ?? ''} ${payer?.person?.lastName ?? ''}`.trim() || payer?.username || 'Payer';
            addRecipient(payer?.email || payer?.person?.primaryEmail, payerName);
          }

          if (recipients.size > 0) {
            await Promise.allSettled(
              [...recipients.values()].map(({ toEmail, recipientName }) =>
                this.mailer!.sendRefundDecisionEmail({
                  toEmail,
                  recipientName,
                  refundId: reviewed.refundId,
                  amountEtb: reviewed.amountEtb,
                  decision: reviewed.status as 'Approved' | 'Rejected',
                  reason: comment || reviewed.reason,
                }),
              ),
            );
          }
        } catch (err: any) {
          this.logger.warn(`Non-blocking refund decision email failed: ${err?.message || err}`);
        }
      })();
    }

    const { _studentId, _applicationId, _payerUserId, ...result } = reviewed;
    return result;
  }

  /**
   * Append-only ledger adjustment (BR-025, SC-29)
   * Historical ledger rows are never deleted; adjustments are recorded immutably.
   */
  async createAdjustment(
    dto: CreateAdjustmentDto,
    approverUserId: string,
  ): Promise<AdjustmentResult> {
    if (!approverUserId) {
      throw Errors.unauthorized('Authenticated approver user ID required.');
    }
    if (typeof dto?.invoiceId !== 'string' || !UUID_RE.test(dto.invoiceId)) {
      throw Errors.validation('Choose the invoice to adjust.');
    }
    if (dto.obligationId != null && (typeof dto.obligationId !== 'string' || !UUID_RE.test(dto.obligationId))) {
      throw Errors.validation('Invalid period reference.');
    }
    if (!Number.isFinite(Number(dto.amountEtb)) || Number(dto.amountEtb) <= 0) {
      throw Errors.validation('Adjustment amount must be greater than zero ETB.');
    }

    if (typeof dto.reason !== 'string' || dto.reason.trim().length < 10) {
      throw Errors.validation('Mandatory adjustment justification reason must be at least 10 characters.');
    }

    if (dto.adjustmentType === 'Debit') {
      // An extra charge typed for one student would be a private tariff. Charges come only from the published
      // school tariff (add the fee there and publish it); discounts and exemptions stay available here.
      throw Errors.validation(
        'Extra charges cannot be typed on an invoice. Add the fee to the school tariff and publish it; it is then billed to every eligible student.',
        undefined,
        'CHARGE_NOT_FROM_TARIFF',
      );
    }
    if (!['Credit', 'Waiver'].includes(dto.adjustmentType)) {
      throw Errors.validation(`Invalid adjustment type '${dto.adjustmentType}'. Allowed: Credit (discount), Waiver (exemption).`);
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await assertNotDocumentFee(tx, dto.invoiceId);
      // Credit (discount) and Waiver (exemption) lower the unpaid part of the invoice's obligations and record an
      // append-only Adjustment row; the invoice status is refreshed.
      const adjustment = await applyReduction(tx, {
        invoiceId: dto.invoiceId,
        obligationId: dto.obligationId ?? null,
        kind: dto.adjustmentType as 'Credit' | 'Waiver',
        amountEtb: Number(dto.amountEtb),
        reason: dto.reason.trim(),
        approvedByUserId: approverUserId,
      });
      const invoice = { id: adjustment.invoiceId };

      await this.audit.log(
        {
          actorUserId: approverUserId,
          action: 'LEDGER_ADJUSTMENT_CREATED',
          entityType: 'adjustment',
          entityId: adjustment.id,
          details: {
            invoiceId: invoice.id,
            obligationId: dto.obligationId,
            adjustmentType: dto.adjustmentType,
            amountEtb: dto.amountEtb,
            reason: dto.reason,
          },
        },
        tx,
      );

      return {
        adjustmentId: adjustment.id,
        invoiceId: adjustment.invoiceId,
        obligationId: adjustment.obligationId,
        adjustmentType: adjustment.adjustmentType,
        amountEtb: Number(adjustment.amountEtb),
        reason: adjustment.reason,
        approvedByUserId: adjustment.approvedByUserId,
        createdAt: adjustment.createdAt,
      };
    });
    // The student is only needed for the live update and the email, neither of which the approver waits for.
    void this.announceAdjustment(result);
    return result;
  }

  private async announceAdjustment(result: AdjustmentResult) {
    const studentId = await this.safely('adjustment student lookup', () => this.invoiceStudentId(result.invoiceId));
    this.publishChange('ADJUSTMENT_CREATED', studentId ?? null);
    if (this.mailer && studentId && typeof (this.prisma as any).student?.findUnique === 'function') {
      await this.notifyAdjustment(studentId, result).catch((err) =>
        this.logger.warn(`Non-blocking adjustment email failed: ${(err as Error)?.message || err}`),
      );
    }
  }

  private async notifyAdjustment(
    studentId: string,
    adj: { invoiceId: string; adjustmentType: string; amountEtb: number; reason: string },
  ) {
    const [inv, student] = await Promise.all([
      this.prisma.invoice.findUnique({ where: { id: adj.invoiceId }, select: { invoiceNumber: true } }),
      this.prisma.student.findUnique({
        where: { id: studentId },
        include: {
          person: { select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { email: true } } } },
          parentStudentLinks: {
            where: { verificationStatus: 'Verified', notificationAccess: true, isActive: true },
            include: {
              guardian: {
                include: {
                  person: { select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { email: true } } } },
                },
              },
            },
          },
        },
      }),
    ]);
    if (!student || !inv || !this.mailer || typeof this.mailer.sendLedgerAdjustmentEmail !== 'function') return;
    const sName = `${student.person?.firstName ?? ''} ${student.person?.lastName ?? ''}`.trim() || 'Student';
    const recipients = new Map<string, string>();
    const sEmail = (student.person?.primaryEmail || student.person?.userAccount?.email || '').trim();
    if (sEmail) recipients.set(sEmail.toLowerCase(), sName);
    for (const l of student.parentStudentLinks || []) {
      const gp = l.guardian?.person;
      const gEmail = (gp?.primaryEmail || gp?.userAccount?.email || '').trim();
      if (!gEmail) continue;
      const gName = `${gp?.firstName ?? ''} ${gp?.lastName ?? ''}`.trim() || 'Parent / Guardian';
      if (!recipients.has(gEmail.toLowerCase())) recipients.set(gEmail.toLowerCase(), gName);
    }
    await Promise.allSettled(
      [...recipients.entries()].map(([toEmail, recipientName]) =>
        this.mailer!.sendLedgerAdjustmentEmail({
          toEmail,
          recipientName,
          studentName: sName,
          invoiceNumber: inv.invoiceNumber,
          adjustmentType: adj.adjustmentType,
          amountEtb: adj.amountEtb,
          reason: adj.reason,
        }),
      ),
    );
  }


  /**
   * Step 3: the approved refund was paid out to the payer (Approved -> Processed). The ledger was already
   * corrected on approval, so this only records who paid it out and when (refund row, payment event, audit).
   */
  async processRefund(dto: ProcessRefundDto, userId: string): Promise<RefundResult> {
    if (!userId) throw Errors.unauthorized('Authenticated user ID required.');
    if (typeof dto?.refundId !== 'string' || !UUID_RE.test(dto.refundId)) {
      throw Errors.validation('Choose the refund that was paid out.');
    }
    if (dto.note != null && typeof dto.note !== 'string') throw Errors.validation('The pay-out note must be text.');
    const note = (dto.note ?? '').trim();
    if (note.length > MAX_REVIEW_COMMENT) throw Errors.validation(`The pay-out note can be at most ${MAX_REVIEW_COMMENT} characters.`);

    const done = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM refund WHERE id = ${dto.refundId}::uuid FOR UPDATE`;
      const refund = await tx.refund.findUnique({
        where: { id: dto.refundId },
        include: { payment: { select: { id: true, status: true, studentId: true, applicationId: true, payerUserId: true } } },
      });
      if (!refund) throw Errors.notFound(`Refund ${dto.refundId} not found.`);
      if (refund.status !== 'Approved') {
        throw Errors.illegalState(
          `Refund is '${refund.status}'. Only an approved refund can be marked as paid out.`,
          'REFUND_NOT_APPROVED',
        );
      }
      const processedAt = new Date();
      const updated = await tx.refund.update({ where: { id: refund.id }, data: { status: 'Processed' } });
      await tx.$executeRaw`UPDATE refund SET processed_by_user_id = ${userId}::uuid, processed_at = ${processedAt} WHERE id = ${refund.id}::uuid`;
      await tx.paymentEvent.create({
        data: {
          paymentId: refund.payment.id,
          fromStatus: refund.payment.status,
          toStatus: refund.payment.status,
          actorUserId: userId,
          metadataJson: { step: 'refund_paid_out', refundId: refund.id, amountEtb: Number(refund.amountEtb), note: note || null },
        },
      });
      await this.audit.log(
        {
          actorUserId: userId,
          action: 'REFUND_PROCESSED',
          entityType: 'refund',
          entityId: refund.id,
          details: { paymentId: refund.payment.id, amountEtb: Number(refund.amountEtb), note: note || null, processedAt: processedAt.toISOString() },
        },
        tx,
      );
      return {
        refundId: updated.id,
        paymentId: updated.paymentId,
        amountEtb: Number(updated.amountEtb),
        status: updated.status,
        reason: updated.reason,
        requestedByUserId: updated.requestedByUserId,
        approvedByUserId: updated.approvedByUserId,
        createdAt: updated.createdAt,
        processedAt,
        _studentId: refund.payment.studentId ?? null,
        _applicationId: refund.payment.applicationId ?? null,
        _payerUserId: refund.payment.payerUserId ?? null,
      };
    });
    const { _studentId, _applicationId, _payerUserId, ...result } = done;
    this.publishChange('REFUND_PROCESSED', _studentId);
    if (this.mailer && typeof this.mailer.sendRefundProcessedEmail === 'function') {
      void this.notifyRefundProcessed(result.refundId, result.amountEtb, note, {
        studentId: _studentId,
        applicationId: _applicationId,
        payerUserId: _payerUserId,
      }).catch((err) => this.logger.warn(`Non-blocking refund processed email failed: ${(err as Error)?.message || err}`));
    }
    return result;
  }

  private async notifyRefundProcessed(
    refundId: string,
    amountEtb: number,
    note: string,
    refs: { studentId: string | null; applicationId: string | null; payerUserId: string | null },
  ) {
    const recipients = new Map<string, string>();
    const add = (email?: string | null, name?: string | null) => {
      const e = email?.trim();
      if (!e) return;
      if (!recipients.has(e.toLowerCase())) recipients.set(e.toLowerCase(), name?.trim() || 'Parent / Guardian');
    };
    if (refs.studentId && typeof (this.prisma as any).student?.findUnique === 'function') {
      const student = await this.prisma.student.findUnique({
        where: { id: refs.studentId },
        include: {
          person: { select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { email: true } } } },
          parentStudentLinks: {
            where: { verificationStatus: 'Verified', notificationAccess: true, isActive: true },
            include: {
              guardian: {
                include: {
                  person: { select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { email: true } } } },
                },
              },
            },
          },
        },
      });
      const sName = `${student?.person?.firstName ?? ''} ${student?.person?.lastName ?? ''}`.trim() || 'Student';
      add(student?.person?.primaryEmail || student?.person?.userAccount?.email, sName);
      for (const l of student?.parentStudentLinks || []) {
        const gp = l.guardian?.person;
        add(gp?.primaryEmail || gp?.userAccount?.email, `${gp?.firstName ?? ''} ${gp?.lastName ?? ''}`.trim() || 'Parent / Guardian');
      }
    } else if (refs.applicationId && typeof (this.prisma as any).application?.findUnique === 'function') {
      const app = await this.prisma.application.findUnique({ where: { id: refs.applicationId }, select: { applicantEmail: true, studentName: true } });
      add(app?.applicantEmail, app?.studentName || 'Applicant');
    }
    if (refs.payerUserId && typeof (this.prisma as any).userAccount?.findUnique === 'function') {
      const payer = await this.prisma.userAccount.findUnique({
        where: { id: refs.payerUserId },
        select: { email: true, username: true, person: { select: { firstName: true, lastName: true, primaryEmail: true } } },
      });
      add(payer?.email || payer?.person?.primaryEmail, `${payer?.person?.firstName ?? ''} ${payer?.person?.lastName ?? ''}`.trim() || payer?.username || 'Payer');
    }
    if (recipients.size === 0) return;
    await Promise.allSettled(
      [...recipients.entries()].map(([toEmail, recipientName]) =>
        this.mailer!.sendRefundProcessedEmail({ toEmail, recipientName, refundId, amountEtb, note: note || undefined }),
      ),
    );
  }

  /**
   * Refund register: one query with the payer (student name / code or applicant), invoice, receipt, requester,
   * reviewer and pay-out details; status filter, search and offset paging on the server. `counts` gives the number
   * of refunds per status (for the tabs and the Director's pending badge).
   */
  async listRefunds(query: RefundListQuery = {}) {
    const status = query.status ? String(query.status) : null;
    if (status && !(REFUND_STATUSES as readonly string[]).includes(status)) {
      throw Errors.validation(`Unknown refund status '${status}'. Allowed: ${REFUND_STATUSES.join(', ')}.`);
    }
    const { limit, offset } = pageOf(query);
    const like = likeTerm(query.q);
    const requested = schoolDayRange(query.from, query.to);
    const from = requested?.gte ?? null;
    const to = requested?.lt ?? null;
    const [rows, counts] = await Promise.all([
      this.prisma.$queryRaw<Array<Record<string, any>>>`
        SELECT r.id, r.payment_id, r.amount_etb::float8 AS amount_etb, r.reason, r.status,
               r.requested_by_user_id, r.approved_by_user_id, r.created_at,
               r.review_comment, r.reviewed_at, r.processed_by_user_id, r.processed_at,
               p.provider, p.provider_reference, p.amount::float8 AS payment_amount, p.status AS payment_status,
               i.id AS invoice_id, i.invoice_number, rc.receipt_number,
               s.id AS student_id, s.student_code,
               COALESCE(NULLIF(TRIM(CONCAT_WS(' ', sp.first_name, sp.last_name)), ''), a.student_name) AS payer_name,
               a.application_number,
               NULLIF(TRIM(CONCAT_WS(' ', rqp.first_name, rqp.last_name)), '') AS requested_by_name,
               NULLIF(TRIM(CONCAT_WS(' ', rvp.first_name, rvp.last_name)), '') AS reviewed_by_name,
               NULLIF(TRIM(CONCAT_WS(' ', pcp.first_name, pcp.last_name)), '') AS processed_by_name,
               COUNT(*) OVER()::int AS total
        FROM refund r
        JOIN payment p ON p.id = r.payment_id
        LEFT JOIN invoice i ON i.id = p.invoice_id
        LEFT JOIN receipt rc ON rc.payment_id = p.id
        LEFT JOIN student_enrollment se ON se.id = i.student_enrollment_id
        LEFT JOIN student s ON s.id = COALESCE(p.student_id, se.student_id)
        LEFT JOIN person sp ON sp.id = s.person_id
        LEFT JOIN application a ON a.id = COALESCE(p.application_id, i.application_id)
        LEFT JOIN user_account rq ON rq.id = r.requested_by_user_id LEFT JOIN person rqp ON rqp.id = rq.person_id
        LEFT JOIN user_account rv ON rv.id = r.approved_by_user_id LEFT JOIN person rvp ON rvp.id = rv.person_id
        LEFT JOIN user_account pc ON pc.id = r.processed_by_user_id LEFT JOIN person pcp ON pcp.id = pc.person_id
        WHERE (${status}::text IS NULL OR r.status = ${status}::text)
          AND (${from}::timestamptz IS NULL OR r.created_at >= ${from}::timestamptz)
          AND (${to}::timestamptz IS NULL OR r.created_at < ${to}::timestamptz)
          AND (${like}::text IS NULL
               OR i.invoice_number ILIKE ${like}::text OR rc.receipt_number ILIKE ${like}::text
               OR s.student_code ILIKE ${like}::text OR a.application_number ILIKE ${like}::text
               OR CONCAT_WS(' ', sp.first_name, sp.last_name) ILIKE ${like}::text
               OR a.student_name ILIKE ${like}::text OR p.provider_reference ILIKE ${like}::text)
        ORDER BY r.created_at DESC, r.id DESC
        LIMIT ${limit} OFFSET ${offset}`,
      this.prisma.$queryRaw<Array<{ status: string; n: number }>>`SELECT status, COUNT(*)::int AS n FROM refund GROUP BY status`,
    ]);
    const total = rows.length ? Number(rows[0]!.total) : offset > 0 ? null : 0;
    return {
      items: rows.map((r) => ({
        id: r.id,
        paymentId: r.payment_id,
        amountEtb: Number(r.amount_etb),
        reason: r.reason,
        status: r.status,
        createdAt: r.created_at,
        requestedByUserId: r.requested_by_user_id,
        requestedByName: r.requested_by_name ?? null,
        approvedByUserId: r.approved_by_user_id ?? null,
        reviewedByName: r.reviewed_by_name ?? null,
        reviewComment: r.review_comment ?? null,
        reviewedAt: r.reviewed_at ?? null,
        processedByName: r.processed_by_name ?? null,
        processedAt: r.processed_at ?? null,
        studentId: r.student_id ?? null,
        studentName: r.payer_name ?? null,
        studentCode: r.student_code ?? null,
        applicationNumber: r.application_number ?? null,
        payment: {
          id: r.payment_id,
          provider: r.provider,
          providerReference: r.provider_reference ?? null,
          amount: Number(r.payment_amount),
          status: r.payment_status,
          invoice: r.invoice_number ? { id: r.invoice_id, invoiceNumber: r.invoice_number } : null,
          receipt: r.receipt_number ? { receiptNumber: r.receipt_number } : null,
        },
      })),
      total,
      limit,
      offset,
      counts: Object.fromEntries(REFUND_STATUSES.map((st) => [st, Number(counts.find((c) => c.status === st)?.n ?? 0)])),
    };
  }

  /**
   * Adjustments register (discounts / exemptions on invoices), newest first: invoice, payer, type, amount, reason,
   * who recorded it and when. Filters: type, search (invoice / student / reason), date range. One query.
   */
  async listAdjustments(query: AdjustmentListQuery = {}) {
    const type = query.type ? String(query.type) : null;
    if (type && !(ADJUSTMENT_TYPES as readonly string[]).includes(type)) {
      throw Errors.validation(`Unknown adjustment type '${type}'. Allowed: Credit, Waiver.`);
    }
    const from = isoDay(query.from, 'from');
    const toDay = isoDay(query.to, 'to');
    const to = toDay ? new Date(toDay.getTime() + 86_400_000) : null;
    if (from && to && from >= to) throw Errors.validation("'from' must be on or before 'to'.");
    const { limit, offset } = pageOf(query);
    const like = likeTerm(query.q);
    const rows = await this.prisma.$queryRaw<Array<Record<string, any>>>`
      SELECT ad.id, ad.invoice_id, ad.obligation_id, ad.adjustment_type, ad.amount_etb::float8 AS amount_etb, ad.reason,
             ad.approved_by_user_id, ad.created_at,
             i.invoice_number, i.status AS invoice_status, mo.period_label, mo.period_no,
             s.id AS student_id, s.student_code,
             COALESCE(NULLIF(TRIM(CONCAT_WS(' ', sp.first_name, sp.last_name)), ''), a.student_name) AS payer_name,
             a.application_number,
             NULLIF(TRIM(CONCAT_WS(' ', up.first_name, up.last_name)), '') AS approved_by_name,
             COUNT(*) OVER()::int AS total,
             SUM(ad.amount_etb) OVER()::float8 AS total_etb
      FROM adjustment ad
      JOIN invoice i ON i.id = ad.invoice_id
      LEFT JOIN monthly_obligation mo ON mo.id = ad.obligation_id
      LEFT JOIN student_enrollment se ON se.id = i.student_enrollment_id
      LEFT JOIN returning_reenrollment_case rcs ON rcs.id = i.returning_case_id
      LEFT JOIN student s ON s.id = COALESCE(se.student_id, rcs.student_id)
      LEFT JOIN person sp ON sp.id = s.person_id
      LEFT JOIN application a ON a.id = i.application_id
      LEFT JOIN user_account u ON u.id = ad.approved_by_user_id LEFT JOIN person up ON up.id = u.person_id
      WHERE (${type}::text IS NULL OR ad.adjustment_type = ${type}::text)
        AND (${from}::timestamptz IS NULL OR ad.created_at >= ${from}::timestamptz)
        AND (${to}::timestamptz IS NULL OR ad.created_at < ${to}::timestamptz)
        AND (${like}::text IS NULL
             OR i.invoice_number ILIKE ${like}::text OR s.student_code ILIKE ${like}::text
             OR CONCAT_WS(' ', sp.first_name, sp.last_name) ILIKE ${like}::text
             OR a.student_name ILIKE ${like}::text OR a.application_number ILIKE ${like}::text
             OR ad.reason ILIKE ${like}::text)
      ORDER BY ad.created_at DESC, ad.id DESC
      LIMIT ${limit} OFFSET ${offset}`;
    return {
      items: rows.map((r) => ({
        id: r.id,
        invoiceId: r.invoice_id,
        invoiceNumber: r.invoice_number,
        invoiceStatus: r.invoice_status,
        obligationId: r.obligation_id ?? null,
        periodLabel: r.period_label ?? (r.period_no != null ? `Period ${r.period_no}` : null),
        adjustmentType: r.adjustment_type,
        amountEtb: Number(r.amount_etb),
        reason: r.reason,
        approvedByUserId: r.approved_by_user_id,
        approvedByName: r.approved_by_name ?? null,
        createdAt: r.created_at,
        studentId: r.student_id ?? null,
        studentName: r.payer_name ?? null,
        studentCode: r.student_code ?? null,
        applicationNumber: r.application_number ?? null,
      })),
      total: rows.length ? Number(rows[0]!.total) : offset > 0 ? null : 0,
      totalEtb: rows.length ? round2(Number(rows[0]!.total_etb)) : 0,
      limit,
      offset,
    };
  }

  // ------------------------------------------------------------------
  // Notifications and live updates (best effort: the financial record is already committed)
  // ------------------------------------------------------------------

  /** Finance and Director screens refresh; the student's own finance view too when the payer is known. */
  private publishChange(action: string, studentId: string | null) {
    if (!this.realtime) return;
    this.realtime.publish(studentId ? { domain: 'finance', action, targetStudentId: studentId } : { domain: 'finance', action, broad: true });
    this.realtime.publish({ domain: 'director', action, broad: true });
  }

  private async notifyDirectorsOfRequest(r: { refundId: string; amountEtb: number; reason: string; paymentId: string }) {
    const directorsRead = this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT DISTINCT ua.id FROM user_account ua
      JOIN user_role ur ON ur.user_id = ua.id AND ur.revoked_at IS NULL
      JOIN role ro ON ro.id = ur.role_id AND ro.code = 'ACT-03'
      WHERE ua.status = 'Active'
      LIMIT 50`;
    const contextRead = this.prisma.$queryRaw<Array<{ invoice_number: string | null; payer: string | null }>>`
      SELECT i.invoice_number,
             COALESCE(NULLIF(TRIM(CONCAT_WS(' ', sp.first_name, sp.last_name)), ''), a.student_name) AS payer
      FROM payment p
      LEFT JOIN invoice i ON i.id = p.invoice_id
      LEFT JOIN student s ON s.id = p.student_id LEFT JOIN person sp ON sp.id = s.person_id
      LEFT JOIN application a ON a.id = p.application_id
      WHERE p.id = ${r.paymentId}::uuid`;
    const [directors, [ctx]] = await Promise.all([directorsRead, contextRead]);
    const about = [ctx?.payer, ctx?.invoice_number ? `invoice ${ctx.invoice_number}` : null].filter(Boolean).join(', ');
    await this.notifyUsers(
      directors.map((d) => d.id),
      'Refund awaiting your approval',
      `Finance requested a refund of ${money(r.amountEtb)} ETB${about ? ` (${about})` : ''}. Reason: ${r.reason.slice(0, 300)}`,
    );
  }

  private async notifyUsers(userIds: string[], title: string, body: string) {
    const recipients = await filterRecipientsByPreference(this.prisma, userIds, 'Finance');
    if (!recipients.length) return;
    await this.prisma.notification.createMany({
      data: recipients.map((recipientUserId) => ({ recipientUserId, category: 'Finance', title: title.slice(0, 160), body })),
    });
    this.realtime?.pushNotifications(recipients);
  }

  private async invoiceStudentId(invoiceId: string): Promise<string | null> {
    const [row] = await this.prisma.$queryRaw<Array<{ student_id: string | null }>>`
      SELECT COALESCE(se.student_id, rc.student_id) AS student_id
      FROM invoice i
      LEFT JOIN student_enrollment se ON se.id = i.student_enrollment_id
      LEFT JOIN returning_reenrollment_case rc ON rc.id = i.returning_case_id
      WHERE i.id = ${invoiceId}::uuid`;
    return row?.student_id ?? null;
  }

  private async safely<T>(what: string, fn: () => Promise<T>): Promise<T | undefined> {
    try {
      return await fn();
    } catch (err: any) {
      this.logger.warn(`Non-blocking ${what} failed: ${err?.message || err}`);
      return undefined;
    }
  }
}

function money(n: number) {
  return Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
