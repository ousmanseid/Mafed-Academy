import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { Errors } from '@mafed/shared';
import { Prisma } from '@prisma/client';
import { lockInvoicesTx, saveObligationsTx } from './invoice-builder.js';

/** How often an automatic allocation is planned again when other payments change the balances meanwhile. */
export const MAX_PLAN_ATTEMPTS = 5;

export interface AllocationItem {
  obligationId: string;
  amountEtb: number;
}

export interface AllocationDetail {
  allocationId: string;
  obligationId: string;
  periodNo: number;
  periodLabel: string;
  amountAllocated: number;
  obligationStatus: string;
}

export interface PaymentAllocationResult {
  paymentId: string;
  totalAllocated: number;
  remainingUnallocated: number;
  paymentStatus: string;
  allocations: AllocationDetail[];
}

/**
 * Enterprise Payment Allocation Service
 * Source Authority: MOD-10, IC-08, IC-09, P-7, TC-045, TC-049
 *
 * Rules:
 * - P-7: Decoupled multi-period allocations. Payments are not 1:1 bound to a single month.
 * - IC-08: sum(payment_allocation.amount) <= payment.amount. Never allocate more than verified payment amount.
 * - IC-09: obligation.amount_allocated <= obligation.amount_due. Never over-allocate an obligation.
 * - Payment MUST be in 'Verified' status before allocation is permitted.
 * - Updates obligation status: Unpaid -> PartiallyPaid -> Paid
 * - Emits immutable PaymentEvent transition to 'Allocated' upon full allocation
 * - Row-level transactional integrity with audit logging
 */
@Injectable()
export class PaymentAllocationService {
  private readonly logger = new Logger(PaymentAllocationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Explicitly allocate a verified payment to specified monthly obligations
   */
  async allocatePayment(
    paymentId: string,
    items: AllocationItem[],
    actorUserId?: string,
  ): Promise<PaymentAllocationResult> {
    if (!items || items.length === 0) {
      throw Errors.validation('At least one obligation allocation item must be specified.');
    }

    // Validate positive allocation amounts
    for (const item of items) {
      if (item.amountEtb <= 0) {
        throw Errors.validation(`Allocation amount for obligation ${item.obligationId} must be positive.`);
      }
    }

    return await this.prisma.$transaction(async (tx) => {
      // Serialise allocations of one payment (a webhook and the payer's status page can settle it at the same
      // moment): the second waits here, then sees the first one's allocations in the IC-08 check below.
      if (typeof (tx as any).$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM payment WHERE id = ${paymentId}::uuid FOR UPDATE`;
      }
      // 1. Fetch and verify payment record
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: {
          paymentAllocations: true,
        },
      });

      if (!payment) {
        throw Errors.notFound(`Payment ${paymentId} not found.`);
      }

      if (payment.status !== 'Verified' && payment.status !== 'Allocated') {
        throw Errors.illegalState(
          `Payment ${paymentId} is in status '${payment.status}'. Only 'Verified' payments can be allocated.`,
          'PAYMENT_NOT_VERIFIED',
        );
      }

      const paymentTotal = Number(payment.amount);
      const previouslyAllocated = payment.paymentAllocations.reduce(
        (sum, a) => sum + Number(a.amount),
        0,
      );
      const requestedNewAllocated = items.reduce((sum, item) => sum + item.amountEtb, 0);

      // IC-08 Check: Total allocation across this payment cannot exceed payment amount
      if (previouslyAllocated + requestedNewAllocated > paymentTotal + 0.001) {
        throw Errors.illegalState(
          `IC-08 Violation: Total allocations (${previouslyAllocated + requestedNewAllocated} ETB) would exceed payment amount (${paymentTotal} ETB).`,
          'IC_08_EXCEEDS_PAYMENT_AMOUNT',
        );
      }

      const results: AllocationDetail[] = [];

      // 2. Fetch all referenced monthly obligations in one query when supported, validate IC-09
      const obligationIds = Array.from(new Set(items.map((i) => i.obligationId)));
      // Other payments, refunds and discounts of the same invoice wait here, so the balances read next are current.
      await lockInvoicesTx(tx, { obligationIds });
      const prefetchedObligations =
        typeof tx.monthlyObligation.findMany === 'function'
          ? await tx.monthlyObligation.findMany({ where: { id: { in: obligationIds } } })
          : null;
      const obligationById = Array.isArray(prefetchedObligations)
        ? new Map(prefetchedObligations.map((ob) => [ob.id, ob]))
        : null;

      const finalUpdates = new Map<string, { obligation: any; newAllocated: number; status: string }>();
      const allocationCreates: Array<{
        obligation: any;
        amount: number;
        status: string;
      }> = [];

      for (const item of items) {
        const obligation = obligationById
          ? obligationById.get(item.obligationId) ?? null
          : await tx.monthlyObligation.findUnique({ where: { id: item.obligationId } });

        if (!obligation) {
          throw Errors.notFound(`Monthly obligation ${item.obligationId} not found.`);
        }

        const dueAmount = Number(obligation.amountDue);
        const currentObligationAllocated = Number(obligation.amountAllocated);
        const newObligationAllocated = currentObligationAllocated + item.amountEtb;

        // IC-09 Check: Obligation cannot be over-allocated beyond due amount
        if (newObligationAllocated > dueAmount + 0.001) {
          throw Errors.illegalState(
            `IC-09 Violation: Obligation ${obligation.periodLabel} allocation (${newObligationAllocated} ETB) exceeds due amount (${dueAmount} ETB).`,
            'IC_09_EXCEEDS_DUE_AMOUNT',
          );
        }

        const isFullyPaid = Math.abs(newObligationAllocated - dueAmount) < 0.01;
        const newObligationStatus = isFullyPaid ? 'Paid' : 'PartiallyPaid';

        obligation.amountAllocated = new Prisma.Decimal(newObligationAllocated);
        finalUpdates.set(obligation.id, {
          obligation,
          newAllocated: newObligationAllocated,
          status: newObligationStatus,
        });
        allocationCreates.push({
          obligation,
          amount: item.amountEtb,
          status: newObligationStatus,
        });
      }

      await saveObligationsTx(
        tx,
        'amountAllocated',
        Array.from(finalUpdates.values()).map((u) => ({ id: u.obligation.id, amount: u.newAllocated, status: u.status })),
      );
      const allocationData = allocationCreates.map((ac) => ({
        paymentId: payment.id,
        obligationId: ac.obligation.id as string,
        amount: new Prisma.Decimal(ac.amount),
        allocatedByUserId: actorUserId || null,
      }));
      let allocationRecords: Array<{ id: string }>;
      if (allocationData.length === 1) {
        allocationRecords = [await tx.paymentAllocation.create({ data: allocationData[0]! })];
      } else {
        // The ids are chosen here so several periods are written with one statement and still reported.
        const withIds = allocationData.map((d) => ({ id: randomUUID(), ...d }));
        await tx.paymentAllocation.createMany({ data: withIds });
        allocationRecords = withIds;
      }

      for (let i = 0; i < allocationCreates.length; i++) {
        const ac = allocationCreates[i]!;
        const allocationRecord = allocationRecords[i]!;
        results.push({
          allocationId: allocationRecord.id,
          obligationId: ac.obligation.id,
          periodNo: ac.obligation.periodNo,
          periodLabel: ac.obligation.periodLabel,
          amountAllocated: ac.amount,
          obligationStatus: ac.status,
        });
      }

      // 3. Update payment status if fully allocated
      const grandTotalAllocated = previouslyAllocated + requestedNewAllocated;
      const isPaymentFullyAllocated = Math.abs(grandTotalAllocated - paymentTotal) < 0.01;
      const targetPaymentStatus = isPaymentFullyAllocated ? 'Allocated' : 'Verified';

      if (targetPaymentStatus !== payment.status) {
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: targetPaymentStatus },
        });

        await tx.paymentEvent.create({
          data: {
            paymentId: payment.id,
            fromStatus: payment.status,
            toStatus: targetPaymentStatus,
            actorUserId: actorUserId || null,
            metadataJson: {
              totalAllocated: grandTotalAllocated,
              paymentTotal,
            },
          },
        });
      }

      // 4. Audit Log
      await this.audit.log(
        {
          actorUserId: actorUserId || 'SYSTEM',
          action: 'PAYMENT_ALLOCATED',
          entityType: 'payment',
          entityId: payment.id,
          details: {
            allocatedCount: items.length,
            allocatedSumEtb: requestedNewAllocated,
            grandTotalAllocated,
            paymentStatus: targetPaymentStatus,
          },
        },
        tx,
      );

      return {
        paymentId: payment.id,
        totalAllocated: grandTotalAllocated,
        remainingUnallocated: Math.max(0, paymentTotal - grandTotalAllocated),
        paymentStatus: targetPaymentStatus,
        allocations: results,
      };
    });
  }

  /**
   * FIFO Auto-allocation of verified payment across unpaid obligations for student (P-7, TC-045)
   */
  async autoAllocatePayment(
    paymentId: string,
    actorUserId?: string,
    attempt = 1,
  ): Promise<PaymentAllocationResult> {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { paymentAllocations: true },
    });

    if (!payment) {
      throw Errors.notFound(`Payment ${paymentId} not found.`);
    }

    if (!payment.studentId) {
      throw Errors.validation('Auto-allocation is only supported for payments linked to a student.');
    }

    if (payment.status !== 'Verified' && payment.status !== 'Allocated') {
      throw Errors.illegalState(
        `Payment ${paymentId} is in status '${payment.status}'. Only 'Verified' payments can be allocated.`,
        'PAYMENT_NOT_VERIFIED',
      );
    }

    const previouslyAllocated = payment.paymentAllocations.reduce(
      (sum, a) => sum + Number(a.amount),
      0,
    );
    let remainingToAllocate = Number(payment.amount) - previouslyAllocated;

    if (remainingToAllocate <= 0.001) {
      throw Errors.illegalState('Payment has already been fully allocated.', 'PAYMENT_ALREADY_ALLOCATED');
    }

    // Find all invoices with unpaid/partially paid obligations for this student
    // Invoices are linked to the student through their enrollments (invoice has no student_id column).
    const enrollments = await this.prisma.studentEnrollment.findMany({
      where: { studentId: payment.studentId },
      select: { id: true },
      take: 50,
    });
    const obligations = await this.prisma.monthlyObligation.findMany({
      where: {
        invoice: { studentEnrollmentId: { in: enrollments.map((e) => e.id) }, status: { not: 'Cancelled' } },
        status: { in: ['Unpaid', 'PartiallyPaid'] },
      },
      orderBy: [{ dueDate: 'asc' }, { periodNo: 'asc' }],
    });

    if (obligations.length === 0) {
      throw Errors.illegalState('No unpaid monthly obligations found for student.', 'NO_OBLIGATIONS_TO_ALLOCATE');
    }

    const items: AllocationItem[] = [];

    for (const ob of obligations) {
      if (remainingToAllocate <= 0.001) break;

      const remainingDue = Number(ob.amountDue) - Number(ob.amountAllocated);
      if (remainingDue > 0) {
        const allocateAmount = Math.min(remainingDue, remainingToAllocate);
        items.push({
          obligationId: ob.id,
          amountEtb: Math.round(allocateAmount * 100) / 100,
        });
        remainingToAllocate -= allocateAmount;
      }
    }

    try {
      return await this.allocatePayment(paymentId, items, actorUserId);
    } catch (err) {
      // Another payment covered one of these periods after they were read: plan again from the new balances.
      if ((err as { subCode?: string })?.subCode !== 'IC_09_EXCEEDS_DUE_AMOUNT' || attempt >= MAX_PLAN_ATTEMPTS) throw err;
      return await this.autoAllocatePayment(paymentId, actorUserId, attempt + 1);
    }
  }
}
