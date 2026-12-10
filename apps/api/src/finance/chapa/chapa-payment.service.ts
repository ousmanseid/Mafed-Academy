import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../../audit/audit-log.service.js';
import { RealtimeService } from '../../events/realtime.service.js';
import type { SmisSession } from '../../auth/session.service.js';
import { PaymentAllocationService } from '../payment-allocation.service.js';
import { ReceiptService } from '../receipt.service.js';
import * as crypto from 'crypto';
import { ChapaClient, generateMerchantReference, type ChapaVerification } from './chapa.client.js';
import { ADMISSION_ONLY_CATEGORIES, derivedInvoiceStatus, invoiceFigures } from '../invoice-builder.js';
import {
  APPLICATION_FEE_PAYABLE_STATUSES,
  applicationFeeFor,
  ensureApplicationInvoiceTx,
  findApplicationInvoice,
  invoiceOutstandingTx,
  REGISTRATION_FEE_PAYABLE_STATUSES,
  ensureRegistrationInvoiceTx,
  findRegistrationInvoice,
  registrationFeeItemsFor,
} from '../admission-fee.js';
import { applyPaymentOutcomesTx, type PaymentOutcome } from '../payment-outcomes.js';

export const CHAPA_PROVIDER = 'chapa';
/** A checkout link is reused (instead of opening a second, double-chargeable transaction) for this long. */
const CHECKOUT_REUSE_MS = 30 * 60 * 1000;
/** How long a concurrent request waits for an attempt that is still being opened at Chapa. */
const CHECKOUT_START_WAIT_MS = 20_000;
/** An attempt Chapa still does not know after this long is closed as Timeout (it can still be verified later). */
const ATTEMPT_TIMEOUT_MS = 24 * 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 5 * 60 * 1000;
const OPEN_STATUSES = ['Initiated', 'Pending', 'Timeout'];
const SETTLED_STATUSES = ['Verified', 'Allocated', 'Receipted'];
const FINANCE_STAFF: ReadonlySet<string> = new Set([ActorCode.ACT_07, ActorCode.ACT_01, ActorCode.ACT_03, ActorCode.ACT_02]);

const round2 = (n: number) => Math.round(n * 100) / 100;

const sameEmail = (onFile: string | null | undefined, supplied: string | null | undefined) => {
  const a = String(onFile ?? '').trim().toLowerCase();
  const b = String(supplied ?? '').trim().toLowerCase();
  return a.length > 0 && a === b;
};

/** The application fields the applicant payment flow reads. */
const APPLICANT_APP_SELECT = {
  id: true,
  applicationNumber: true,
  status: true,
  financeStatus: true,
  studentName: true,
  applicantEmail: true,
  applicantPhone: true,
  applicantUserId: true,
  campaignId: true,
  targetGradeId: true,
  submittedAt: true,
  createdAt: true,
  paymentInfoJson: true,
  registrarStatus: true,
  enrolledStudentId: true,
} satisfies Prisma.ApplicationSelect;

/** Admission payment stages an applicant can pay online. */
export type ApplicantStage = 'application' | 'registration';

export type ApplicantApplication = Prisma.ApplicationGetPayload<{ select: typeof APPLICANT_APP_SELECT }>;

interface CheckoutRequest {
  invoiceId: string;
  payerUserId: string | null;
  studentId: string | null;
  applicationId: string | null;
  periods?: number;
  method: string | null;
  payer: { email: string | null; firstName: string | null; lastName: string | null; phone: string | null };
  title: string;
  returnParams?: Record<string, string>;
  actorCode: string;
}

export interface PayableInvoice {
  invoiceId: string;
  invoiceNumber: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  academicYear: string | null;
  description: string;
  originalAmountEtb: number;
  /** Authorized discounts and exemptions (Credit/Waiver adjustments). */
  discountEtb: number;
  /** Extra charges (Debit adjustments). */
  chargesEtb: number;
  amountPaidEtb: number;
  remainingEtb: number;
  status: string;
  issuedAt: string;
  /** Each fee on the invoice: name, category and payment deadline from the published tariff. */
  lines: Array<{ description: string; amountEtb: number; category: string | null; dueDate: string | null }>;
  /** Unpaid periods in the order they are settled; a payer may pay the first N of them. */
  openPeriods: Array<{ periodNo: number; label: string; dueDate: string; remainingEtb: number }>;
  openAttempt: { txRef: string; status: string; createdAt: string; amountEtb: number } | null;
}

export interface ChapaAttemptView {
  txRef: string;
  paymentId: string;
  status: string;
  verified: boolean;
  amountEtb: number;
  currency: string;
  invoiceNumber: string | null;
  paymentMethod: string | null;
  receiptId: string | null;
  receiptNumber: string | null;
  receiptIssuedAt?: string | null;
  issuedToName?: string | null;
  applicationNumber?: string | null;
  message: string;
}

@Injectable()
export class ChapaPaymentService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChapaPaymentService.name);
  private sweepTimer: NodeJS.Timeout | null = null;
  private sweeping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly client: ChapaClient,
    private readonly allocation: PaymentAllocationService,
    private readonly receipts: ReceiptService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  onModuleInit() {
    // Delayed or lost webhooks: periodically re-verify open attempts with Chapa.
    if (process.env.NODE_ENV === 'test' || process.env.CHAPA_RECONCILE_SWEEP === 'false') return;
    this.sweepTimer = setInterval(() => {
      if (!this.client.status().configured) return;
      void this.reconcileOpenAttempts().catch((err) => this.logger.warn(`Chapa sweep failed: ${err?.message ?? err}`));
    }, SWEEP_INTERVAL_MS);
    this.sweepTimer.unref?.();
  }

  onModuleDestroy() {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
  }

  // ------------------------------------------------------------------
  // Who may pay for which student
  // ------------------------------------------------------------------

  /** Students the caller may view and pay invoices for. Uniform 404 for anything else. */
  async resolvePayableStudentIds(session: SmisSession, requestedStudentId?: string): Promise<string[]> {
    if (session.actorCode === ActorCode.ACT_11) {
      const own = await this.prisma.student.findFirst({
        where: { person: { userAccount: { is: { id: session.userId } } } },
        select: { id: true, studentCode: true },
      });
      if (!own) throw Errors.notFound('Student record not found.');
      if (requestedStudentId && requestedStudentId !== own.id && requestedStudentId !== own.studentCode) {
        throw Errors.notFound('Student record not found.');
      }
      return [own.id];
    }
    if (session.actorCode === ActorCode.ACT_12) {
      const links = await this.prisma.parentStudentLink.findMany({
        where: {
          verificationStatus: 'Verified',
          isActive: true,
          financialAccess: true,
          guardian: { person: { userAccount: { is: { id: session.userId } } } },
        },
        select: { studentId: true },
        take: 20,
      });
      const ids = links.map((l) => l.studentId);
      if (requestedStudentId) {
        if (!ids.includes(requestedStudentId)) throw Errors.notFound('Student record not found.');
        return [requestedStudentId];
      }
      return ids;
    }
    if (FINANCE_STAFF.has(session.actorCode)) {
      if (!requestedStudentId) throw Errors.validation('studentId is required.');
      return [requestedStudentId];
    }
    throw Errors.forbidden('Only students, verified guardians with financial access, and finance staff may view fee invoices.');
  }

  // ------------------------------------------------------------------
  // Invoices and balances (always computed on the server)
  // ------------------------------------------------------------------

  private computeBalance(invoice: {
    status?: string;
    totalAmountEtb: Prisma.Decimal | number;
    monthlyObligations: Array<{ amountDue: Prisma.Decimal | number; amountAllocated: Prisma.Decimal | number; status: string }>;
    adjustments?: Array<{ adjustmentType: string; amountEtb: Prisma.Decimal | number }>;
    payments: Array<{ amount: Prisma.Decimal | number; status: string }>;
  }) {
    // Invoices without obligations fall back to verified payments linked to the invoice (see invoiceFigures).
    const f = invoiceFigures(invoice);
    return { total: f.original, paid: f.paid, remaining: f.outstanding, discount: f.reductions, charges: f.charges };
  }

  /** Unpaid obligations in settlement order (due date, then period). */
  private openPeriods(invoice: {
    monthlyObligations: Array<{ id: string; periodNo: number; periodLabel?: string | null; dueDate: Date; amountDue: Prisma.Decimal | number; amountAllocated: Prisma.Decimal | number; status: string }>;
  }) {
    return invoice.monthlyObligations
      .filter((o) => o.status !== 'Adjusted')
      .map((o) => ({
        periodNo: o.periodNo,
        label: o.periodLabel ?? `Period ${o.periodNo}`,
        dueDate: o.dueDate,
        remainingEtb: round2(Math.max(0, Number(o.amountDue) - Number(o.amountAllocated))),
      }))
      .filter((o) => o.remainingEtb > 0)
      .sort((x, y) => x.dueDate.getTime() - y.dueDate.getTime() || x.periodNo - y.periodNo);
  }

  private invoiceSelect() {
    return {
      id: true,
      invoiceNumber: true,
      totalAmountEtb: true,
      status: true,
      issuedAt: true,
      studentEnrollmentId: true,
      returningCaseId: true,
      returningCase: { select: { studentId: true, caseCode: true } },
      feeVersion: { select: { academicYearId: true, name: true } },
      invoiceItems: { select: { description: true, amountEtb: true, feeItem: { select: { category: true, dueDate: true } } }, take: 20 },
      monthlyObligations: {
        select: { id: true, amountDue: true, amountAllocated: true, status: true, dueDate: true, periodNo: true, periodLabel: true },
      },
      adjustments: { select: { adjustmentType: true, amountEtb: true }, take: 50 },
      payments: {
        where: { provider: CHAPA_PROVIDER },
        select: { amount: true, status: true, providerReference: true, createdAt: true, checkoutUrl: true },
        orderBy: { createdAt: 'desc' as const },
        take: 20,
      },
    } satisfies Prisma.InvoiceSelect;
  }

  async listInvoicesForStudents(studentIds: string[]): Promise<PayableInvoice[]> {
    if (studentIds.length === 0) return [];
    const enrollments = await this.prisma.studentEnrollment.findMany({
      where: { studentId: { in: studentIds } },
      select: { id: true, studentId: true, academicYearId: true },
      take: 200,
    });
    const enrollmentById = new Map(enrollments.map((e) => [e.id, e]));
    const [invoices, students, years] = await Promise.all([
      this.prisma.invoice.findMany({
        // Enrollment invoices, plus re-enrollment invoices of returning students issued before the new
        // enrollment exists (linked to it once the Registrar confirms).
        where: {
          status: { not: 'Cancelled' },
          OR: [
            { studentEnrollmentId: { in: enrollments.map((e) => e.id) } },
            { studentEnrollmentId: null, returningCase: { studentId: { in: studentIds } } },
          ],
        },
        select: this.invoiceSelect(),
        orderBy: { issuedAt: 'desc' },
        take: 200,
      }),
      this.prisma.student.findMany({
        where: { id: { in: studentIds } },
        select: { id: true, studentCode: true, person: { select: { firstName: true, middleName: true, lastName: true } } },
        take: studentIds.length,
      }),
      this.prisma.academicYear.findMany({
        where: { id: { in: [...new Set(enrollments.map((e) => e.academicYearId))] } },
        select: { id: true, name: true },
        take: 50,
      }),
    ]);
    const studentById = new Map(students.map((s) => [s.id, s]));
    const yearById = new Map(years.map((y) => [y.id, y.name]));
    const yearIds = new Set(years.map((y) => y.id));
    const missingYears = [...new Set(invoices.map((i) => i.feeVersion.academicYearId))].filter((id) => !yearIds.has(id));
    if (missingYears.length) {
      const more = await this.prisma.academicYear.findMany({ where: { id: { in: missingYears } }, select: { id: true, name: true }, take: 50 });
      for (const y of more) yearById.set(y.id, y.name);
    }
    return invoices.map((inv) => {
      const enrollment = inv.studentEnrollmentId ? enrollmentById.get(inv.studentEnrollmentId) : undefined;
      const ownerId = enrollment?.studentId ?? inv.returningCase?.studentId ?? '';
      const student = studentById.get(ownerId);
      const { total, paid, remaining, discount, charges } = this.computeBalance(inv);
      const open = inv.payments.find((p) => OPEN_STATUSES.includes(p.status) && p.status !== 'Timeout');
      const items = [...new Set(inv.invoiceItems.map((i) => i.description))];
      const status =
        inv.monthlyObligations.length > 0
          ? derivedInvoiceStatus(inv.status, { paid, outstanding: remaining, reductions: discount })
          : remaining <= 0 ? 'Paid' : paid > 0 ? 'PartiallyPaid' : inv.status;
      return {
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        studentId: ownerId,
        purpose: inv.returningCaseId ? 'Re-enrollment' : null,
        studentName: student?.person
          ? [student.person.firstName, student.person.middleName, student.person.lastName].filter(Boolean).join(' ')
          : '',
        studentCode: student?.studentCode ?? '',
        academicYear: yearById.get(inv.feeVersion.academicYearId) ?? null,
        description: items.length > 0 ? items.join(', ') : inv.feeVersion.name,
        originalAmountEtb: total,
        discountEtb: discount,
        chargesEtb: charges,
        amountPaidEtb: paid,
        remainingEtb: remaining,
        status,
        issuedAt: inv.issuedAt.toISOString(),
        lines: inv.invoiceItems.map((i) => ({
          description: i.description,
          amountEtb: round2(Number(i.amountEtb)),
          category: i.feeItem?.category ?? null,
          dueDate: i.feeItem?.dueDate ? i.feeItem.dueDate.toISOString().slice(0, 10) : null,
        })),
        openPeriods: this.openPeriods(inv).map((o) => ({ ...o, dueDate: o.dueDate.toISOString().slice(0, 10) })),
        openAttempt: open
          ? { txRef: open.providerReference ?? '', status: open.status, createdAt: open.createdAt.toISOString(), amountEtb: round2(Number(open.amount)) }
          : null,
      };
    });
  }

  async listPaymentHistory(studentIds: string[]) {
    if (studentIds.length === 0) return [];
    const rows = await this.prisma.payment.findMany({
      where: { studentId: { in: studentIds } },
      select: {
        id: true,
        studentId: true,
        provider: true,
        providerReference: true,
        paymentMethod: true,
        amount: true,
        currency: true,
        status: true,
        createdAt: true,
        verifiedAt: true,
        invoice: { select: { invoiceNumber: true } },
        receipt: { select: { id: true, receiptNumber: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((p) => ({
      paymentId: p.id,
      studentId: p.studentId,
      provider: p.provider,
      transactionReference: p.providerReference,
      paymentMethod: p.paymentMethod,
      amountEtb: Number(p.amount),
      currency: p.currency,
      status: p.status,
      verified: SETTLED_STATUSES.includes(p.status),
      createdAt: p.createdAt.toISOString(),
      verifiedAt: p.verifiedAt?.toISOString() ?? null,
      invoiceNumber: p.invoice?.invoiceNumber ?? null,
      receiptId: p.receipt?.id ?? null,
      receiptNumber: p.receipt?.receiptNumber ?? null,
    }));
  }

  // ------------------------------------------------------------------
  // Checkout
  // ------------------------------------------------------------------

  async startCheckout(
    session: SmisSession,
    invoiceId: string,
    preferredMethod?: string,
    periods?: number,
  ): Promise<{ txRef: string; checkoutUrl: string; amountEtb: number; reused: boolean }> {
    if (session.actorCode !== ActorCode.ACT_11 && session.actorCode !== ActorCode.ACT_12) {
      throw Errors.forbidden('Online fee payment is available to students and verified guardians.');
    }
    if (!invoiceId || typeof invoiceId !== 'string') throw Errors.validation('invoiceId is required.');
    if (periods !== undefined && (!Number.isInteger(periods) || periods < 1 || periods > 12)) {
      throw Errors.validation('periods must be a whole number between 1 and 12.', undefined, 'INVALID_PERIODS');
    }
    const allowed = await this.resolvePayableStudentIds(session);
    const invoice = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      select: { id: true, studentEnrollmentId: true, returningCase: { select: { studentId: true } } },
    });
    // The invoice's student: its enrollment's, or the returning case's before the new enrollment exists.
    const enrollment = invoice?.studentEnrollmentId
      ? await this.prisma.studentEnrollment.findUnique({ where: { id: invoice.studentEnrollmentId }, select: { studentId: true } })
      : invoice?.returningCase
        ? { studentId: invoice.returningCase.studentId }
        : null;
    if (!invoice || !enrollment || !allowed.includes(enrollment.studentId)) throw Errors.notFound('Invoice not found.');
    if (!this.client.status().configured) throw Errors.featureDisabled('chapa_payments');
    const method = await this.resolveMethod(preferredMethod);
    const student = await this.prisma.student.findUnique({
      where: { id: enrollment.studentId },
      select: { person: { select: { firstName: true, lastName: true, primaryPhone: true, primaryEmail: true } } },
    });
    return this.openCheckout({
      invoiceId,
      payerUserId: session.userId,
      studentId: enrollment.studentId,
      applicationId: null,
      periods,
      method,
      payer: {
        email: session.email ?? student?.person.primaryEmail ?? null,
        firstName: student?.person.firstName ?? null,
        lastName: student?.person.lastName ?? null,
        phone: student?.person.primaryPhone ?? session.phone ?? null,
      },
      title: 'MAFED Academy Fees',
      actorCode: session.actorCode,
    });
  }

  private async resolveMethod(preferredMethod?: string): Promise<string | null> {
    if (!preferredMethod) return null;
    const enabled = await this.client.enabledMethods();
    const method = enabled.find((m) => m.slug === preferredMethod.toLowerCase())?.slug ?? null;
    if (!method) throw Errors.validation('That payment method is not enabled for online payment.', undefined, 'METHOD_NOT_ENABLED');
    return method;
  }

  /**
   * One checkout attempt for an invoice. The amount is computed here from the invoice under a row lock;
   * an open attempt is reused instead of opening a second, double-chargeable one.
   */
  /** Waits for a concurrent request to finish opening its checkout, then returns that same attempt. */
  private async awaitStartingCheckout(txRef: string): Promise<{ txRef: string; checkoutUrl: string; amountEtb: number; reused: boolean }> {
    const deadline = Date.now() + CHECKOUT_START_WAIT_MS;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 400));
      // One row, polled for a bounded time (not one query per item).
      const p = await this.readAttempt(txRef);
      if (!p) break;
      if (p.checkoutUrl && (p.status === 'Pending' || p.status === 'Initiated')) {
        return { txRef, checkoutUrl: p.checkoutUrl, amountEtb: Number(p.amount), reused: true };
      }
      if (p.status !== 'Initiated') break;
    }
    throw Errors.conflict('A checkout for this invoice is being opened. Try again in a moment.', 'CHECKOUT_IN_PROGRESS');
  }

  private readAttempt(txRef: string) {
    return this.prisma.payment.findFirst({
      where: { provider: CHAPA_PROVIDER, providerReference: txRef },
      select: { status: true, checkoutUrl: true, amount: true },
    });
  }

  private async openCheckout(req: CheckoutRequest): Promise<{ txRef: string; checkoutUrl: string; amountEtb: number; reused: boolean }> {
    const { invoiceId, periods, method } = req;
    // Settle anything Chapa has already processed for this invoice before opening a new attempt.
    const stale = await this.prisma.payment.findMany({
      where: { invoiceId, provider: CHAPA_PROVIDER, status: { in: ['Initiated', 'Pending'] } },
      select: { providerReference: true, createdAt: true },
      take: 10,
    });
    for (const s of stale) {
      if (s.providerReference && Date.now() - s.createdAt.getTime() >= CHECKOUT_REUSE_MS) {
        await this.reconcile(s.providerReference, 'checkout').catch(() => undefined);
      }
    }

    const prepared = await this.prisma.$transaction(async (tx) => {
      // Serialise concurrent checkouts for the same invoice.
      await tx.$queryRaw`SELECT id FROM invoice WHERE id = ${invoiceId}::uuid FOR UPDATE`;
      const fresh = await tx.invoice.findUnique({ where: { id: invoiceId }, select: { ...this.invoiceSelect(), status: true } });
      if (!fresh || fresh.status === 'Cancelled') throw Errors.notFound('Invoice not found.');
      // The registration fee is for new applicants (paid on the application); an enrolled student is never
      // asked to pay it.
      const target = await tx.invoice.findUnique({ where: { id: invoiceId }, select: { applicationId: true } });
      if (
        !target?.applicationId &&
        fresh.invoiceItems.length > 0 &&
        fresh.invoiceItems.every((i) => ADMISSION_ONLY_CATEGORIES.has(String(i.feeItem?.category ?? '').toLowerCase()))
      ) {
        throw Errors.conflict('The registration fee is for new applicants only; it is not charged to enrolled students.', 'REGISTRATION_FEE_NOT_FOR_STUDENTS');
      }
      const { remaining: outstanding } = this.computeBalance(fresh);
      if (outstanding <= 0) throw Errors.conflict('This invoice has no outstanding balance.', 'INVOICE_ALREADY_PAID');
      // The amount is computed here from the invoice: the whole outstanding balance, or the first N unpaid
      // periods when the payer pays part of a monthly invoice.
      let remaining = outstanding;
      if (periods !== undefined) {
        const open = this.openPeriods(fresh);
        if (open.length > 0 && periods < open.length) {
          remaining = round2(open.slice(0, periods).reduce((sum, o) => sum + o.remainingEtb, 0));
        }
      }
      const reusable = fresh.payments.find(
        (p) => (p.status === 'Pending' || p.status === 'Initiated') && p.checkoutUrl && Date.now() - p.createdAt.getTime() < CHECKOUT_REUSE_MS,
      );
      if (reusable) {
        if (round2(Number(reusable.amount)) !== remaining) {
          // Opening a second checkout while one is still payable could charge the payer twice.
          throw Errors.conflict(
            `A checkout for ${round2(Number(reusable.amount)).toFixed(2)} ETB is already open for this invoice. Finish or check it before starting another.`,
            'CHECKOUT_IN_PROGRESS',
          );
        }
        return { reused: true as const, txRef: reusable.providerReference!, checkoutUrl: reusable.checkoutUrl!, amountEtb: Number(reusable.amount) };
      }
      // Another request created an attempt and is still asking Chapa for its checkout link: wait for that
      // one rather than opening a second, double-chargeable transaction.
      const starting = fresh.payments.find(
        (p) => p.status === 'Initiated' && !p.checkoutUrl && p.providerReference && Date.now() - p.createdAt.getTime() < CHECKOUT_START_WAIT_MS,
      );
      if (starting) return { reused: 'wait' as const, waitFor: starting.providerReference! };

      const txRef = generateMerchantReference();
      const payment = await tx.payment.create({
        data: {
          payerUserId: req.payerUserId,
          studentId: req.studentId,
          applicationId: req.applicationId,
          invoiceId,
          provider: CHAPA_PROVIDER,
          providerReference: txRef,
          amount: new Prisma.Decimal(remaining.toFixed(2)),
          currency: 'ETB',
          status: 'Initiated',
        },
      });
      await tx.paymentEvent.create({
        data: {
          paymentId: payment.id,
          fromStatus: null,
          toStatus: 'Initiated',
          actorUserId: req.payerUserId,
          metadataJson: { provider: CHAPA_PROVIDER, txRef, amount: remaining, outstanding, periods: periods ?? null, currency: 'ETB', invoiceNumber: fresh.invoiceNumber },
        },
      });
      await this.audit.log(
        {
          actorUserId: req.payerUserId ?? undefined,
          actorCode: req.actorCode,
          action: 'CHAPA_CHECKOUT_INITIATED',
          entityType: 'Payment',
          entityId: payment.id,
          details: {
            txRef,
            invoiceId,
            invoiceNumber: fresh.invoiceNumber,
            applicationId: req.applicationId,
            amountEtb: remaining,
            outstandingEtb: outstanding,
            periods: periods ?? null,
          },
        },
        tx,
      );
      return { reused: false as const, txRef, paymentId: payment.id, amountEtb: remaining, invoiceNumber: fresh.invoiceNumber };
    });

    if (prepared.reused === 'wait') return this.awaitStartingCheckout(prepared.waitFor);
    if (prepared.reused) return prepared;

    try {
      const { checkoutUrl, chapaReference } = await this.client.initialize({
        merchantReference: prepared.txRef,
        // Same key on a retry of this attempt; a new attempt gets a new payment id.
        idempotencyKey: prepared.paymentId,
        amountEtb: prepared.amountEtb,
        preferredMethod: method,
        email: req.payer.email,
        firstName: req.payer.firstName,
        lastName: req.payer.lastName,
        phoneNumber: req.payer.phone,
        callbackUrl: this.client.callbackUrl(),
        returnUrl: this.client.returnUrl(prepared.txRef, req.returnParams),
        title: req.title,
        description: `Invoice ${prepared.invoiceNumber}`,
        invoiceNumber: prepared.invoiceNumber,
      });
      await this.prisma.$transaction([
        this.prisma.payment.update({ where: { id: prepared.paymentId }, data: { status: 'Pending', checkoutUrl } }),
        this.prisma.paymentEvent.create({
          data: {
            paymentId: prepared.paymentId,
            fromStatus: 'Initiated',
            toStatus: 'Pending',
            actorUserId: req.payerUserId,
            metadataJson: { provider: CHAPA_PROVIDER, txRef: prepared.txRef, chapaReference, preferredMethod: method, step: 'checkout_created' },
          },
        }),
      ]);
      this.realtime?.publish({ domain: 'finance', action: 'CHAPA_CHECKOUT_STARTED', actorCode: req.actorCode } as any);
      return { txRef: prepared.txRef, checkoutUrl, amountEtb: prepared.amountEtb, reused: false };
    } catch (err: any) {
      await this.prisma.$transaction([
        this.prisma.payment.update({ where: { id: prepared.paymentId }, data: { status: 'Failed', rejectedReason: String(err?.message ?? 'Gateway error').slice(0, 500) } }),
        this.prisma.paymentEvent.create({
          data: {
            paymentId: prepared.paymentId,
            fromStatus: 'Initiated',
            toStatus: 'Failed',
            actorUserId: req.payerUserId,
            metadataJson: { provider: CHAPA_PROVIDER, txRef: prepared.txRef, step: 'checkout_rejected', subCode: err?.subCode ?? null },
          },
        }),
      ]);
      throw err;
    }
  }

  // ------------------------------------------------------------------
  // Applicants: admission (application) fee
  // ------------------------------------------------------------------

  /**
   * The application a caller may pay for: the signed-in applicant who owns it, or anyone who gives its
   * number together with the applicant email on file (the same proof the public status page uses).
   * Finance staff may view it. Uniform 404 otherwise, so numbers cannot be probed.
   */
  async resolveApplicantApplication(
    applicationNumber: string,
    session: SmisSession | undefined,
    email: string | undefined,
    opts: { allowStaff?: boolean } = {},
  ): Promise<ApplicantApplication> {
    const number = String(applicationNumber ?? '').trim();
    if (!/^[A-Za-z0-9-]{4,40}$/.test(number)) throw Errors.notFound('Application not found.');
    const app = await this.prisma.application.findFirst({
      where: { applicationNumber: { equals: number, mode: 'insensitive' } },
      select: APPLICANT_APP_SELECT,
    });
    if (!app) throw Errors.notFound('Application not found.');
    const owner =
      session?.actorCode === ActorCode.ACT_13 &&
      (app.applicantUserId === session.userId || (!app.applicantUserId && sameEmail(app.applicantEmail, session.email)));
    const staff = !!opts.allowStaff && !!session && FINANCE_STAFF.has(session.actorCode);
    if (!owner && !staff && !sameEmail(app.applicantEmail, email)) throw Errors.notFound('Application not found.');
    return app;
  }

  /** Why a stage cannot be paid online now, or null when it can. */
  private async applicantBlocker(app: ApplicantApplication, stage: ApplicantStage): Promise<string | null> {
    if (stage === 'application') {
      if (app.financeStatus === 'Verified' || ['PaymentVerified', 'RegistrationProcessing', 'Enrolled'].includes(app.status)) {
        return 'The registration fee is already paid.';
      }
      if (!APPLICATION_FEE_PAYABLE_STATUSES.includes(app.status)) {
        return 'The registration fee cannot be paid for this application (it was rejected or withdrawn).';
      }
    } else {
      if (app.enrolledStudentId || ['RegistrationProcessing', 'Enrolled'].includes(app.status)) {
        return 'The student is registered; remaining fees are paid from the student portal.';
      }
      if (!REGISTRATION_FEE_PAYABLE_STATUSES.includes(app.status)) {
        return app.financeStatus === 'Verified'
          ? 'The enrollment fees are payable once the Admissions Office has approved the application.'
          : 'The enrollment fees are payable once the registration fee is verified.';
      }
    }
    // A bank or mobile-money reference the applicant submitted is waiting for Finance: paying again online
    // could charge twice. Finance verifies or rejects it first.
    const manual = await this.prisma.payment.findFirst({
      where: { applicationId: app.id, provider: { not: CHAPA_PROVIDER }, status: 'Pending' },
      select: { id: true },
    });
    if (manual) return 'A payment reference you submitted is waiting for the Finance Office to verify it.';
    return null;
  }

  /** One admission stage: what is owed, paid and payable. Amounts come from the approved tariff. */
  private async applicantStage(
    app: ApplicantApplication,
    stage: ApplicantStage,
    payments: Array<{ status: string; amount: Prisma.Decimal; createdAt: Date; checkoutUrl: string | null; providerReference: string | null; invoiceId: string | null }>,
  ) {
    const invoice = stage === 'application' ? await findApplicationInvoice(this.prisma, app.id) : await findRegistrationInvoice(this.prisma, app.id);
    const figures = invoice ? await invoiceOutstandingTx(this.prisma, invoice.id) : null;
    let expected: number | null = null;
    let lines: Array<{ description: string; amountEtb: number }> = [];
    // Payment deadline: the invoice's first unpaid due date, or the deadline Finance set on the tariff fee.
    let dueDate: Date | null = null;
    if (!invoice) {
      if (stage === 'application') {
        const fee = await applicationFeeFor(this.prisma, app);
        expected = fee?.amountEtb ?? null;
        if (fee) {
          lines = fee.items.map((l) => ({
            description: l.description ? `${l.category} — ${l.description}` : `${l.category} fee`,
            amountEtb: l.amountEtb,
          }));
        }
        dueDate = fee?.dueDate ?? null;
      } else {
        const fees = await registrationFeeItemsFor(this.prisma, app);
        const items = fees?.items ?? [];
        expected = round2(items.reduce((sum, i) => sum + Number(i.amountEtb), 0));
        lines = items.map((i) => ({ description: i.description ? `${i.category} — ${i.description}` : `${i.category} fee`, amountEtb: round2(Number(i.amountEtb)) }));
        const deadlines = items.map((i) => i.dueDate).filter((d): d is Date => !!d).map((d) => d.getTime());
        dueDate = deadlines.length ? new Date(Math.min(...deadlines)) : null;
      }
    } else {
      const [items, nextDue] = await Promise.all([
        this.prisma.invoiceItem.findMany({ where: { invoiceId: invoice.id }, select: { description: true, amountEtb: true }, take: 20 }),
        this.prisma.monthlyObligation.findFirst({
          where: { invoiceId: invoice.id, status: { in: ['Unpaid', 'PartiallyPaid'] } },
          select: { dueDate: true },
          orderBy: [{ dueDate: 'asc' }, { periodNo: 'asc' }],
        }),
      ]);
      lines = items.map((i) => ({ description: i.description, amountEtb: round2(Number(i.amountEtb)) }));
      dueDate = nextDue?.dueDate ?? null;
    }
    const blocker = await this.applicantBlocker(app, stage);
    const amountDueEtb = figures ? figures.outstanding : expected;
    const open = payments.find(
      (p) =>
        (p.status === 'Pending' || p.status === 'Initiated') &&
        !!p.checkoutUrl &&
        !!invoice &&
        p.invoiceId === invoice.id &&
        Date.now() - p.createdAt.getTime() < CHECKOUT_REUSE_MS,
    );
    const configured = !!invoice || expected !== null;
    const notCharged = stage === 'application' && app.financeStatus === 'NotRequired' && !invoice;
    const required = stage === 'application' ? configured && !notCharged : !!invoice || (expected ?? 0) > 0;
    const paid = !!figures && figures.outstanding <= 0.009;
    const reason = paid
      ? 'Paid.'
      : !required
        ? stage === 'application'
          ? notCharged
            ? 'This admission charges no registration fee.'
            : 'The Finance Office has not published the registration fee yet.'
          : 'No enrollment fees apply.'
        : (blocker ?? (amountDueEtb !== null && amountDueEtb <= 0 ? 'Nothing is outstanding.' : null));
    return {
      stage,
      label: stage === 'application' ? 'Registration fee (non-refundable)' : 'Enrollment fees (after admission)',
      required,
      configured,
      paid,
      amountDueEtb,
      lines,
      invoice: invoice
        ? {
            invoiceNumber: invoice.invoiceNumber,
            totalEtb: round2(Number(invoice.totalAmountEtb)),
            paidEtb: figures?.paid ?? 0,
            outstandingEtb: figures?.outstanding ?? 0,
            status: invoice.status,
          }
        : null,
      canPayOnline: reason === null && this.client.status().configured,
      dueDate: !paid && dueDate ? dueDate.toISOString().slice(0, 10) : null,
      reason,
      openAttempt: open ? { txRef: open.providerReference, amountEtb: round2(Number(open.amount)), checkoutUrl: open.checkoutUrl } : null,
    };
  }

  /** What the applicant owes at each admission stage and the state of their payments. */
  async applicantSummary(app: ApplicantApplication) {
    const payments = await this.prisma.payment.findMany({
      where: { applicationId: app.id },
      select: {
        providerReference: true,
        status: true,
        amount: true,
        createdAt: true,
        checkoutUrl: true,
        paymentMethod: true,
        provider: true,
        invoiceId: true,
        invoice: { select: { invoiceNumber: true } },
        receipt: { select: { id: true, receiptNumber: true, issuedAt: true, issuedToName: true, amountEtb: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    const chapa = payments.filter((p) => p.provider === CHAPA_PROVIDER);
    const application = await this.applicantStage(app, 'application', chapa);
    const registration = await this.applicantStage(app, 'registration', chapa);
    // The stage to pay next: the application fee first, then the registration fees.
    const current = application.required && !application.paid ? application : registration;
    return {
      applicationNumber: app.applicationNumber,
      studentName: app.studentName,
      applicationStatus: app.status,
      financeStatus: app.financeStatus,
      mode: 'test' as const,
      gatewayConfigured: this.client.status().configured,
      // Top-level fields describe the stage payable now (kept for existing screens).
      stage: current.stage,
      feeConfigured: current.configured,
      amountDueEtb: current.amountDueEtb,
      currency: 'ETB',
      invoice: current.invoice,
      canPayOnline: current.canPayOnline,
      reason: current.reason,
      openAttempt: current.openAttempt,
      stages: [application, registration],
      payments: payments.map((p) => ({
        txRef: p.providerReference,
        provider: p.provider,
        status: p.status,
        verified: SETTLED_STATUSES.includes(p.status),
        amountEtb: round2(Number(p.amount)),
        paymentMethod: p.paymentMethod,
        invoiceNumber: p.invoice?.invoiceNumber ?? null,
        createdAt: p.createdAt.toISOString(),
        receipt: p.receipt
          ? {
              receiptId: p.receipt.id,
              receiptNumber: p.receipt.receiptNumber,
              issuedAt: p.receipt.issuedAt.toISOString(),
              issuedToName: p.receipt.issuedToName,
              amountEtb: round2(Number(p.receipt.amountEtb)),
            }
          : null,
      })),
    };
  }

  /**
   * Opens (or reuses) a Chapa TEST checkout for an admission stage: the application fee once Admissions has
   * approved, then the registration fees once the application fee is verified. The amount is the invoice balance.
   */
  async startApplicationCheckout(app: ApplicantApplication, session: SmisSession | undefined, preferredMethod?: string, requested?: string) {
    const stage: ApplicantStage =
      requested === 'registration' || requested === 'application'
        ? requested
        : APPLICATION_FEE_PAYABLE_STATUSES.includes(app.status) && app.financeStatus !== 'Verified'
          ? 'application'
          : 'registration';
    const blocker = await this.applicantBlocker(app, stage);
    if (blocker) throw Errors.conflict(blocker, 'APPLICATION_NOT_PAYABLE');
    if (!this.client.status().configured) throw Errors.featureDisabled('chapa_payments');
    const method = await this.resolveMethod(preferredMethod);
    const invoice = await this.prisma.$transaction((tx) =>
      stage === 'application' ? ensureApplicationInvoiceTx(tx, app) : ensureRegistrationInvoiceTx(tx, app),
    );
    if (!invoice) throw Errors.conflict('No registration fees apply to this application.', 'NOTHING_TO_PAY');
    const [firstName, ...rest] = String(app.studentName ?? '').trim().split(/\s+/);
    const out = await this.openCheckout({
      invoiceId: invoice.id,
      payerUserId: session?.actorCode === ActorCode.ACT_13 ? session.userId : null,
      studentId: null,
      applicationId: app.id,
      method,
      payer: {
        email: app.applicantEmail ?? null,
        firstName: firstName || null,
        lastName: rest.join(' ') || null,
        phone: app.applicantPhone ?? null,
      },
      title: stage === 'application' ? 'MAFED Admission Fee' : 'MAFED Registration Fees',
      returnParams: { application: app.applicationNumber },
      actorCode: session?.actorCode ?? ActorCode.ACT_13,
    });
    return { ...out, invoiceNumber: invoice.invoiceNumber, stage };
  }

  /** Status of one of the application's attempts; re-verifies with Chapa while it is still open. */
  async getApplicationAttempt(app: ApplicantApplication, txRef: string): Promise<ChapaAttemptView> {
    const payment = await this.prisma.payment.findFirst({
      where: { provider: CHAPA_PROVIDER, providerReference: txRef, applicationId: app.id },
      select: { id: true },
    });
    if (!payment) throw Errors.notFound('Payment not found.');
    await this.reconcile(txRef, 'return').catch((err) => this.logger.warn(`Return-page verification deferred for ${txRef}: ${err?.message ?? err}`));
    return this.view(txRef);
  }

  // ------------------------------------------------------------------
  // Verification, settlement, reconciliation
  // ------------------------------------------------------------------

  /** Status of one attempt for its payer; re-verifies with Chapa while it is still open. */
  async getAttemptForSession(session: SmisSession, txRef: string): Promise<ChapaAttemptView> {
    const payment = await this.prisma.payment.findFirst({
      where: { provider: CHAPA_PROVIDER, providerReference: txRef },
      select: { id: true, studentId: true, payerUserId: true },
    });
    if (!payment) throw Errors.notFound('Payment not found.');
    if (!FINANCE_STAFF.has(session.actorCode)) {
      const allowed = payment.payerUserId === session.userId
        || (payment.studentId ? (await this.resolvePayableStudentIds(session).catch(() => [] as string[])).includes(payment.studentId) : false);
      if (!allowed) throw Errors.notFound('Payment not found.');
    }
    await this.reconcile(txRef, 'return').catch((err) => this.logger.warn(`Return-page verification deferred for ${txRef}: ${err?.message ?? err}`));
    return this.view(txRef);
  }

  private async view(txRef: string): Promise<ChapaAttemptView> {
    const p = await this.prisma.payment.findFirst({
      where: { provider: CHAPA_PROVIDER, providerReference: txRef },
      select: {
        id: true, status: true, amount: true, currency: true, paymentMethod: true,
        invoice: { select: { invoiceNumber: true, applicationId: true } },
        receipt: { select: { id: true, receiptNumber: true, issuedAt: true, issuedToName: true } },
      },
    });
    if (!p) throw Errors.notFound('Payment not found.');
    const application = p.invoice?.applicationId
      ? await this.prisma.application.findUnique({ where: { id: p.invoice.applicationId }, select: { applicationNumber: true } })
      : null;
    const verified = SETTLED_STATUSES.includes(p.status);
    const message = verified
      ? 'Payment verified with Chapa and recorded.'
      : p.status === 'Failed'
        ? 'The payment was not completed. No money was recorded against the invoice.'
        : p.status === 'Timeout'
          ? 'Chapa has not confirmed this payment. If you were charged, contact the Finance Office with the transaction reference.'
          : 'Waiting for Chapa to confirm the payment. This page updates automatically.';
    return {
      txRef,
      paymentId: p.id,
      status: p.status,
      verified,
      amountEtb: Number(p.amount),
      currency: p.currency,
      invoiceNumber: p.invoice?.invoiceNumber ?? null,
      paymentMethod: p.paymentMethod,
      receiptId: p.receipt?.id ?? null,
      receiptNumber: p.receipt?.receiptNumber ?? null,
      receiptIssuedAt: p.receipt?.issuedAt?.toISOString() ?? null,
      issuedToName: p.receipt?.issuedToName ?? null,
      applicationNumber: application?.applicationNumber ?? null,
      message,
    };
  }

  /**
   * Independently verifies one attempt with Chapa and records the outcome. Idempotent: safe to
   * call from the webhook, the callback, the return page and the sweep, in any order or repeatedly.
   */
  async reconcile(txRef: string, trigger: string): Promise<{ status: string } | null> {
    const payment = await this.prisma.payment.findFirst({
      where: { provider: CHAPA_PROVIDER, providerReference: txRef },
      select: { id: true, status: true, amount: true, currency: true, createdAt: true },
    });
    if (!payment) return null;
    if (SETTLED_STATUSES.includes(payment.status)) {
      await this.settle(payment.id);
      return { status: payment.status };
    }
    if (!OPEN_STATUSES.includes(payment.status)) return { status: payment.status };

    const v = await this.client.verify(txRef);

    if (v.found && v.status === 'success') {
      const problem = this.mismatch(v, txRef, Number(payment.amount));
      if (problem) {
        await this.quarantine(payment.id, problem, v, trigger);
        return { status: payment.status };
      }
      const changed = await this.transition(payment.id, OPEN_STATUSES, 'Verified', v, trigger);
      if (changed) {
        this.logger.log(`Chapa payment ${txRef} verified (${trigger})`);
      }
      await this.settle(payment.id);
      return { status: 'Verified' };
    }

    // incomplete / auth_needed / pending stay open; these outcomes are final for the attempt.
    if (v.found && ['failed', 'cancelled', 'canceled', 'blocked'].includes(v.status)) {
      await this.transition(payment.id, OPEN_STATUSES, 'Failed', v, trigger);
      return { status: 'Failed' };
    }

    if (!v.found && payment.status !== 'Timeout' && Date.now() - payment.createdAt.getTime() > ATTEMPT_TIMEOUT_MS) {
      await this.transition(payment.id, ['Initiated', 'Pending'], 'Timeout', v, trigger);
      return { status: 'Timeout' };
    }
    return { status: payment.status };
  }

  private mismatch(v: ChapaVerification, txRef: string, expectedAmount: number): string | null {
    if (v.merchantReference && v.merchantReference !== txRef) return `Reference mismatch: Chapa returned ${v.merchantReference}.`;
    if (v.currency !== 'ETB') return `Currency mismatch: expected ETB, Chapa returned ${v.currency ?? 'none'}.`;
    // When the payer bears Chapa's fee, `amount` is the gross collected (order amount + service_fee).
    // Accept only an exact match of the order amount, either gross or net of the fee Chapa reports.
    const same = (a: number) => Math.abs(a - expectedAmount) <= 0.009;
    const net = v.amountEtb !== null && v.serviceFeeEtb !== null ? v.amountEtb - v.serviceFeeEtb : null;
    if (v.amountEtb === null || !(same(v.amountEtb) || (net !== null && same(net)))) {
      return `Amount mismatch: expected ${expectedAmount.toFixed(2)} ETB, Chapa returned ${v.amountEtb ?? 'none'}${
        v.serviceFeeEtb !== null ? ` (service fee ${v.serviceFeeEtb})` : ''
      }.`;
    }
    return null;
  }

  private async quarantine(paymentId: string, notes: string, v: ChapaVerification, trigger: string) {
    const existing = await this.prisma.reconciliationRecord.findFirst({
      where: { paymentId, status: 'Quarantined', notes },
      select: { id: true },
    });
    if (existing) return;
    await this.prisma.reconciliationRecord.create({
      data: { paymentId, discrepancyType: notes.startsWith('Amount') ? 'AmountMismatch' : 'UnmatchedReference', status: 'Quarantined', notes },
    });
    await this.audit.log({
      actorUserId: 'CHAPA_GATEWAY',
      action: 'CHAPA_PAYMENT_QUARANTINED',
      entityType: 'Payment',
      entityId: paymentId,
      details: { notes, trigger, gatewayStatus: v.status, gatewayReference: v.chapaReference },
    });
    this.logger.warn(`Chapa payment ${paymentId} quarantined: ${notes}`);
  }

  /** Conditional, row-locked status change; returns false when another worker already moved it. */
  private async transition(paymentId: string, from: string[], to: string, v: ChapaVerification, trigger: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ status: string }>>`SELECT status FROM payment WHERE id = ${paymentId}::uuid FOR UPDATE`;
      const current = rows[0]?.status;
      if (!current || !from.includes(current)) return false;
      await tx.payment.update({
        where: { id: paymentId },
        data: {
          status: to,
          ...(to === 'Verified' ? { verifiedAt: new Date(), paymentMethod: v.method ?? undefined } : {}),
          ...(to === 'Failed' ? { rejectedReason: `Chapa reported ${v.status}.` } : {}),
        },
      });
      await tx.paymentEvent.create({
        data: {
          paymentId,
          fromStatus: current,
          toStatus: to,
          actorUserId: null,
          metadataJson: {
            provider: CHAPA_PROVIDER,
            trigger,
            gatewayStatus: v.status,
            gatewayReference: v.chapaReference,
            method: v.method,
            amount: v.amountEtb,
            currency: v.currency,
          },
        },
      });
      await this.audit.log(
        {
          actorUserId: 'CHAPA_GATEWAY',
          action: `CHAPA_PAYMENT_${to.toUpperCase()}`,
          entityType: 'Payment',
          entityId: paymentId,
          details: { trigger, gatewayStatus: v.status, gatewayReference: v.chapaReference, method: v.method },
        },
        tx,
      );
      return true;
    });
  }

  /**
   * After verification: allocate to the invoice's open months (FIFO), refresh the invoice status,
   * and issue the receipt. Each step is retry-safe; the sweep finishes anything interrupted.
   */
  async settle(paymentId: string): Promise<void> {
    const p = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      select: {
        id: true, status: true, amount: true, invoiceId: true, studentId: true, applicationId: true,
        receipt: { select: { id: true } },
        paymentAllocations: { select: { amount: true } },
      },
    });
    if (!p || !SETTLED_STATUSES.includes(p.status)) return;

    if (p.invoiceId && p.paymentAllocations.length === 0 && p.status !== 'Receipted') {
      try {
        const obligations = await this.prisma.monthlyObligation.findMany({
          where: { invoiceId: p.invoiceId, status: { in: ['Unpaid', 'PartiallyPaid'] } },
          orderBy: [{ dueDate: 'asc' }, { periodNo: 'asc' }],
          select: { id: true, amountDue: true, amountAllocated: true },
          take: 60,
        });
        let left = Number(p.amount);
        const items: Array<{ obligationId: string; amountEtb: number }> = [];
        for (const o of obligations) {
          if (left <= 0.009) break;
          const due = round2(Number(o.amountDue) - Number(o.amountAllocated));
          if (due <= 0) continue;
          const amt = round2(Math.min(due, left));
          items.push({ obligationId: o.id, amountEtb: amt });
          left = round2(left - amt);
        }
        if (items.length > 0) await this.allocation.allocatePayment(p.id, items);
      } catch (err: any) {
        this.logger.warn(`Allocation of Chapa payment ${p.id} deferred: ${err?.message ?? err}`);
      }
    }

    if (p.invoiceId) await this.refreshInvoiceStatus(p.invoiceId).catch(() => undefined);

    if (!p.receipt) {
      try {
        // An applicant has no student record yet: the receipt is issued to the applicant named on the application.
        const applicant = p.applicationId
          ? await this.prisma.application.findUnique({ where: { id: p.applicationId }, select: { studentName: true } })
          : null;
        await this.receipts.issueReceipt({ paymentId: p.id, ...(applicant?.studentName ? { issuedToName: applicant.studentName.slice(0, 160) } : {}) });
      } catch (err: any) {
        if (err?.subCode !== 'RECEIPT_ALREADY_ISSUED') this.logger.warn(`Receipt for Chapa payment ${p.id} deferred: ${err?.message ?? err}`);
      }
    }

    await this.completeOutcomes(p.id).catch((err) => this.logger.warn(`Workflow update for Chapa payment ${p.id} deferred: ${err?.message ?? err}`));

    this.realtime?.publish({ domain: 'finance', action: 'PAYMENT_VERIFIED', targetStudentId: p.studentId ?? undefined } as any);
  }

  /**
   * The workflow effects of a verified, receipted Chapa payment (application fee → PaymentVerified, registration
   * fees → registration may proceed, returning first period → finance clearance). Shared with Finance's manual
   * verification through applyPaymentOutcomesTx. Idempotent.
   */
  private async completeOutcomes(paymentId: string): Promise<PaymentOutcome[]> {
    const outcomes = await this.prisma.$transaction((tx) =>
      applyPaymentOutcomesTx(tx, this.audit, paymentId, {
        actorUserId: null,
        actorCode: 'CHAPA_GATEWAY',
        verifiedBy: 'Chapa',
        notes: 'Paid online with Chapa; verified with Chapa by the server.',
      }),
    );
    for (const o of outcomes) {
      if (o.kind === 'APPLICATION_FEE_VERIFIED') {
        this.logger.log(`Application ${o.applicationNumber} fee paid with Chapa; forwarded to Registrar`);
        this.realtime?.publish({ domain: 'finance', action: 'PAYMENT_VERIFIED', targetApplicationId: o.applicationId } as any);
        this.realtime?.publish({ domain: 'registrar', action: 'READY_FOR_ENROLLMENT', targetApplicationId: o.applicationId } as any);
        this.realtime?.publish({ domain: 'admissions', action: 'PAYMENT_VERIFIED', targetApplicationId: o.applicationId } as any);
      } else if (o.kind === 'REGISTRATION_FEES_PAID') {
        this.realtime?.publish({ domain: 'registrar', action: 'REGISTRATION_FEES_PAID', targetApplicationId: o.applicationId } as any);
      } else if (o.kind === 'RETURNING_CASE_CLEARED') {
        this.realtime?.publish({ domain: 'registrar', action: 'RETURNING_CASE_READY', targetStudentId: o.studentId } as any);
      }
    }
    return outcomes;
  }

  private async refreshInvoiceStatus(invoiceId: string) {
    const inv = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      select: {
        status: true,
        totalAmountEtb: true,
        monthlyObligations: { select: { amountDue: true, amountAllocated: true, status: true } },
        adjustments: { select: { adjustmentType: true, amountEtb: true }, take: 50 },
        payments: { select: { amount: true, status: true }, take: 50 },
      },
    });
    if (!inv || inv.status === 'Cancelled') return;
    const { paid, remaining, discount } = this.computeBalance(inv);
    const next = derivedInvoiceStatus(inv.status, { paid, outstanding: remaining, reductions: discount });
    if (next !== inv.status) await this.prisma.invoice.update({ where: { id: invoiceId }, data: { status: next } });
  }

  /** Re-verify open attempts and finish interrupted settlements. Used by the sweep and Finance. */
  async reconcileOpenAttempts(limit = 50): Promise<{ checked: number; verified: number; failed: number; settled: number }> {
    if (this.sweeping) return { checked: 0, verified: 0, failed: 0, settled: 0 };
    this.sweeping = true;
    try {
      const minAge = new Date(Date.now() - 60_000);
      const open = await this.prisma.payment.findMany({
        where: { provider: CHAPA_PROVIDER, status: { in: ['Initiated', 'Pending'] }, createdAt: { lt: minAge } },
        select: { providerReference: true },
        orderBy: { createdAt: 'asc' },
        take: limit,
      });
      let verified = 0;
      let failed = 0;
      for (const o of open) {
        if (!o.providerReference) continue;
        const r = await this.reconcile(o.providerReference, 'sweep').catch(() => null);
        if (r?.status === 'Verified') verified++;
        if (r?.status === 'Failed') failed++;
      }
      const unfinished = await this.prisma.payment.findMany({
        where: { provider: CHAPA_PROVIDER, status: { in: ['Verified', 'Allocated'] }, receipt: { is: null } },
        select: { id: true },
        take: limit,
      });
      for (const u of unfinished) await this.settle(u.id).catch(() => undefined);
      // Workflow effects interrupted after the receipt (admission stages, returning clearance). Idempotent.
      const toFinish = await this.prisma.payment.findMany({
        where: {
          provider: CHAPA_PROVIDER,
          status: { in: SETTLED_STATUSES },
          receipt: { isNot: null },
          createdAt: { gte: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000) },
          invoice: { OR: [{ applicationId: { not: null } }, { returningCaseId: { not: null } }] },
        },
        select: { id: true },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
      for (const a of toFinish) await this.completeOutcomes(a.id).catch(() => undefined);
      return { checked: open.length, verified, failed, settled: unfinished.length + toFinish.length };
    } finally {
      this.sweeping = false;
    }
  }

  // ------------------------------------------------------------------
  // Webhook
  // ------------------------------------------------------------------

  async handleWebhook(rawBody: string, headers: Record<string, unknown>): Promise<{ httpStatus: number; outcome: string }> {
    let payload: any = null;
    try {
      payload = JSON.parse(rawBody || '{}');
    } catch {
      payload = null;
    }
    const txRef = typeof payload?.merchant_reference === 'string' ? payload.merchant_reference : null;
    // Chapa may redeliver: the same authenticated body is the same event.
    const eventId = `sha256:${crypto.createHash('sha256').update(rawBody, 'utf8').digest('hex')}`;
    const signatureValid = this.client.verifyWebhookSignature(rawBody, headers);

    // TEST MODE ONLY: Chapa marks every webhook with its mode; a live-mode event is never processed.
    const liveEvent = typeof payload?.mode === 'string' && payload.mode.toLowerCase() !== 'test';
    if (!signatureValid || !txRef || liveEvent) {
      await this.prisma.providerCallback.create({
        data: {
          provider: CHAPA_PROVIDER,
          providerEventId: eventId,
          rawPayload: rawBody.slice(0, 20_000),
          signatureValid,
          timestampValid: true,
          processingOutcome: 'Quarantined',
        },
      });
      if (liveEvent && signatureValid) this.logger.warn('Chapa webhook in non-test mode refused (test mode only).');
      return { httpStatus: signatureValid ? 400 : 401, outcome: 'rejected' };
    }

    const duplicate = await this.prisma.providerCallback.findFirst({
      where: { provider: CHAPA_PROVIDER, providerEventId: eventId, processingOutcome: 'Processed' },
      select: { id: true },
    });
    const callback = await this.prisma.providerCallback.create({
      data: {
        provider: CHAPA_PROVIDER,
        providerEventId: eventId,
        rawPayload: rawBody.slice(0, 20_000),
        signatureValid: true,
        timestampValid: true,
        processingOutcome: duplicate ? 'Duplicate' : 'Received',
      },
    });
    if (duplicate) return { httpStatus: 200, outcome: 'duplicate' };

    // The webhook only tells us *which* transaction changed; the outcome comes from Chapa's verify API.
    const result = await this.reconcile(txRef, 'webhook');
    await this.prisma.providerCallback.update({
      where: { id: callback.id },
      data: { processingOutcome: result ? 'Processed' : 'UnmatchedReference' },
    });
    return { httpStatus: 200, outcome: result ? result.status : 'unmatched' };
  }
}
