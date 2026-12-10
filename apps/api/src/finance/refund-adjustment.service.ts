import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { Errors } from '@mafed/shared';
import { Prisma } from '@prisma/client';
import { applyReduction, refreshInvoiceStatusTx, round2 } from './invoice-builder.js';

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
  ) {}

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

    if (dto.amountEtb <= 0) {
      throw Errors.validation('Refund amount must be greater than zero ETB.');
    }

    if (!dto.reason || dto.reason.trim().length < 10) {
      throw Errors.validation('Mandatory refund justification reason must be at least 10 characters.');
    }

    return await this.prisma.$transaction(async (tx) => {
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
      };
    });
  }

  /**
   * Reverses up to `amountEtb` of a payment's allocations, latest period first, with negative (compensating)
   * allocation rows, and reopens the periods. Returns the amount reversed. Never deletes history.
   */
  private async reverseAllocationsTx(tx: Prisma.TransactionClient, paymentId: string, amountEtb: number, userId: string, refundId: string) {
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
      // Independent obligation rows of one payment (at most one invoice's periods).
      await Promise.all(
        steps.map((st) =>
          tx.monthlyObligation.update({
            where: { id: st.obligationId },
            data: {
              amountAllocated: new Prisma.Decimal(st.allocated.toFixed(2)),
              status: st.allocated <= 0.009 ? 'Unpaid' : st.allocated + 0.009 >= st.due ? 'Paid' : 'PartiallyPaid',
            },
          }),
        ),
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

    const reviewed = await this.prisma.$transaction(async (tx) => {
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

      if (targetStatus === 'Approved') {
        // The refunded money leaves the ledger: the payment's allocations are reversed (latest period first) by
        // compensating entries, so balances, invoice status and revenue reflect it. Nothing is deleted.
        const reversed = await this.reverseAllocationsTx(tx, refund.payment.id, Number(refund.amountEtb), approverUserId, refund.id);
        await tx.paymentEvent.create({
          data: {
            paymentId: refund.payment.id,
            fromStatus: refund.payment.status,
            toStatus: refund.payment.status,
            actorUserId: approverUserId,
            metadataJson: { step: 'refund_reversal', refundId: refund.id, amountEtb: Number(refund.amountEtb), reversedEtb: reversed },
          },
        });
        // If refund equals or covers total payment amount, transition payment to 'Refunded'
        const payment = refund.payment;
        if (Number(refund.amountEtb) >= Number(payment.amount)) {
          await tx.payment.update({
            where: { id: payment.id },
            data: { status: 'Refunded' },
          });

          await tx.paymentEvent.create({
            data: {
              paymentId: payment.id,
              fromStatus: payment.status,
              toStatus: 'Refunded',
              actorUserId: approverUserId,
              metadataJson: {
                refundId: refund.id,
                amountEtb: Number(refund.amountEtb),
                comment: dto.reviewerComment || 'Approved by Director',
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
            comment: dto.reviewerComment,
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
        _studentId: refund.payment.studentId || null,
      };
    });

    if (this.mailer && reviewed._studentId && typeof (this.prisma as any).student?.findUnique === 'function') {
      try {
        const student = await this.prisma.student.findUnique({
          where: { id: reviewed._studentId },
          include: {
            person: { select: { firstName: true, lastName: true, primaryEmail: true } },
            parentStudentLinks: {
              where: { verificationStatus: 'Verified', notificationAccess: true },
              include: { guardian: { include: { person: { select: { primaryEmail: true } } } } },
            },
          },
        });
        const recipientName =
          `${student?.person?.firstName ?? ''} ${student?.person?.lastName ?? ''}`.trim() || 'Guardian / Student';
        const emails = new Set<string>();
        if (student?.person?.primaryEmail) emails.add(student.person.primaryEmail.trim());
        for (const l of student?.parentStudentLinks || []) {
          if (l.guardian?.person?.primaryEmail) emails.add(l.guardian.person.primaryEmail.trim());
        }
        await Promise.allSettled(
          [...emails].map((toEmail) =>
            this.mailer!.sendRefundDecisionEmail({
              toEmail,
              recipientName,
              refundId: reviewed.refundId,
              amountEtb: reviewed.amountEtb,
              decision: reviewed.status as 'Approved' | 'Rejected',
              reason: dto.reviewerComment || reviewed.reason,
            }),
          ),
        );
      } catch (err: any) {
        this.logger.warn(`Non-blocking refund decision email failed: ${err?.message || err}`);
      }
    }

    const { _studentId, ...result } = reviewed;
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

    if (dto.amountEtb <= 0) {
      throw Errors.validation('Adjustment amount must be greater than zero ETB.');
    }

    if (!dto.reason || dto.reason.trim().length < 10) {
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

    return await this.prisma.$transaction(async (tx) => {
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
  }
}
