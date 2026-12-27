import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { filterRecipientsByPreference } from '../../notification-preferences/notification-preference.policy.js';
import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../../audit/audit-log.service.js';
import { RealtimeService } from '../../events/realtime.service.js';
import type { SmisSession } from '../../auth/session.service.js';
import { MAX_PLAN_ATTEMPTS, PaymentAllocationService } from '../payment-allocation.service.js';
import { ReceiptService } from '../receipt.service.js';
import * as crypto from 'crypto';
import { ChapaClient, generateMerchantReference, type ChapaVerification } from './chapa.client.js';
import { ADMISSION_ONLY_CATEGORIES, derivedInvoiceStatus, invoiceFigures, lockInvoicesTx } from '../invoice-builder.js';
import {
  applicantIsExistingStudent,
  EXISTING_STUDENT_MESSAGE,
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
import { announceDocumentFeePaid } from '../document-fee.js';
import { applyPaymentOutcomesTx, type PaymentOutcome } from '../payment-outcomes.js';
import { loadInvoiceSnapshots } from './invoice-snapshot.js';

export const CHAPA_PROVIDER = 'chapa';
/** A checkout link is reused (instead of opening a second, double-chargeable transaction) for this long. */
const CHECKOUT_REUSE_MS = 30 * 60 * 1000;
/** How long a concurrent request waits for an attempt that is still being opened at Chapa. */
const CHECKOUT_START_WAIT_MS = 20_000;
/** Longest a new checkout waits for Chapa to report on the invoice's older, expired attempts. */
const STALE_CHECK_BUDGET_MS = 6_000;
/** An attempt not completed after this long is closed as Timeout (it can still be verified later). */
const ATTEMPT_TIMEOUT_MS = 24 * 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 5 * 60 * 1000;
const OPEN_STATUSES = ['Initiated', 'Pending', 'Timeout'];

interface AttemptRow {
  id: string;
  status: string;
  amount: string;
  currency: string;
  payment_method: string | null;
  rejected_reason?: string | null;
  student_id: string | null;
  payer_user_id: string | null;
  application_id: string | null;
  invoice_application_id?: string | null;
  invoice_returning_case_id?: string | null;
  /** A document fee whose payment is not recorded on its request yet. */
  document_fee_open?: boolean | null;
  created_at: Date;
  invoice_number: string | null;
  application_number: string | null;
  application_status?: string | null;
  application_finance_status?: string | null;
  rc_finance_cleared?: boolean | null;
  receipt_id: string | null;
  receipt_number: string | null;
  receipt_issued_at: Date | null;
  issued_to_name: string | null;
}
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
  /** The payer cancelled at Chapa (the attempt is closed as Failed). */
  cancelled: boolean;
  amountEtb: number;
  currency: string;
  invoiceNumber: string | null;
  paymentMethod: string | null;
  receiptId: string | null;
  receiptNumber: string | null;
  receiptIssuedAt?: string | null;
  issuedToName?: string | null;
  applicationNumber?: string | null;
  applicationStatus?: string | null;
  applicationFinanceStatus?: string | null;
  workflowSynced?: boolean;
  message: string;
}

@Injectable()
export class ChapaPaymentService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChapaPaymentService.name);
  private sweepTimer: NodeJS.Timeout | null = null;
  private sweeping = false;
  /** Status-page checks with Chapa in progress, per attempt: simultaneous polls (several tabs) share one call. */
  private readonly returnChecks = new Map<string, Promise<{ status: string } | null>>();
  private readonly settling = new Map<string, Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly client: ChapaClient,
    private readonly allocation: PaymentAllocationService,
    private readonly receipts: ReceiptService,
    @Optional() private readonly realtime?: RealtimeService,
  ) { }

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
      const where = {
        verificationStatus: 'Verified',
        isActive: true,
        financialAccess: true,
        guardian: { person: { userAccount: { is: { id: session.userId } } } },
      };
      // A requested child is checked directly (a guardian's list is not cut off before it is searched).
      if (requestedStudentId) {
        const link = await this.prisma.parentStudentLink.findFirst({
          where: { ...where, studentId: requestedStudentId },
          select: { studentId: true },
        });
        if (!link) throw Errors.notFound('Student record not found.');
        return [link.studentId];
      }
      const links = await this.prisma.parentStudentLink.findMany({
        where,
        select: { studentId: true },
        orderBy: { createdAt: 'asc' },
        take: 50,
      });
      return links.map((l) => l.studentId);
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

  async listInvoicesForStudents(studentIds: string[]): Promise<PayableInvoice[]> {
    if (studentIds.length === 0) return [];
    const [enrollments, invoices, students, years] = await Promise.all([
      this.prisma.studentEnrollment.findMany({
        where: { studentId: { in: studentIds } },
        select: { id: true, studentId: true, academicYearId: true },
        take: 200,
      }),
      // Enrollment invoices, plus re-enrollment invoices of returning students issued before the new
      // enrollment exists (linked to it once the Registrar confirms). One query (see invoice-snapshot.ts).
      loadInvoiceSnapshots(this.prisma, CHAPA_PROVIDER, {
        studentIds,
        excludeCancelled: true,
        limit: 200,
      }),
      this.prisma.student.findMany({
        where: { id: { in: studentIds } },
        select: { id: true, studentCode: true, person: { select: { firstName: true, middleName: true, lastName: true } } },
        take: studentIds.length,
      }),
      this.prisma.academicYear.findMany({ select: { id: true, name: true }, take: 100 }),
    ]);
    const enrollmentById = new Map(enrollments.map((e) => [e.id, e]));
    const studentById = new Map(students.map((s) => [s.id, s]));
    const yearById = new Map(years.map((y) => [y.id, y.name]));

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
    periods?: number,
  ): Promise<{ txRef: string; checkoutUrl: string; amountEtb: number; reused: boolean }> {
    if (session.actorCode !== ActorCode.ACT_11 && session.actorCode !== ActorCode.ACT_12) {
      throw Errors.forbidden('Online fee payment is available to students and verified guardians.');
    }
    if (!invoiceId || typeof invoiceId !== 'string') throw Errors.validation('invoiceId is required.');
    if (periods !== undefined && (!Number.isInteger(periods) || periods < 1 || periods > 12)) {
      throw Errors.validation('periods must be a whole number between 1 and 12.', undefined, 'INVALID_PERIODS');
    }
    if (!this.client.status().configured) throw Errors.featureDisabled('chapa_payments');
    const owner = await this.invoiceOwner(invoiceId);
    const allowed = owner ? await this.resolvePayableStudentIds(session, owner.studentId).catch(() => [] as string[]) : [];
    if (!owner || !allowed.includes(owner.studentId)) throw Errors.notFound('Invoice not found.');
    const enrollment = { studentId: owner.studentId };
    const student = { person: owner.person };
    return this.openCheckout({
      invoiceId,
      payerUserId: session.userId,
      studentId: enrollment.studentId,
      applicationId: null,
      periods,
      payer: {
        email: session.email ?? student.person?.primaryEmail ?? null,
        firstName: student.person?.firstName ?? null,
        lastName: student.person?.lastName ?? null,
        phone: student.person?.primaryPhone ?? session.phone ?? null,
      },
      title: 'MAFED Academy Fees',
      actorCode: session.actorCode,
    });
  }

  /** The student an invoice belongs to (its enrollment's, or the returning case's before the new enrollment exists) and their contact details, in one query. */
  private async invoiceOwner(invoiceId: string): Promise<{
    studentId: string;
    person: { firstName: string | null; lastName: string | null; primaryPhone: string | null; primaryEmail: string | null } | null;
  } | null> {
    if (!/^[0-9a-f-]{36}$/i.test(invoiceId)) return null;
    const rows = await this.prisma.$queryRaw<Array<{ student_id: string; first_name: string | null; last_name: string | null; primary_phone: string | null; primary_email: string | null }>>`
      SELECT s.id AS student_id, p.first_name, p.last_name, p.primary_phone, p.primary_email
      FROM invoice i
      LEFT JOIN student_enrollment se ON se.id = i.student_enrollment_id
      LEFT JOIN returning_reenrollment_case rc ON rc.id = i.returning_case_id
      JOIN student s ON s.id = COALESCE(se.student_id, CASE WHEN i.student_enrollment_id IS NULL THEN rc.student_id END)
      LEFT JOIN person p ON p.id = s.person_id
      WHERE i.id = ${invoiceId}::uuid`;
    const r = rows[0];
    if (!r) return null;
    return { studentId: r.student_id, person: { firstName: r.first_name, lastName: r.last_name, primaryPhone: r.primary_phone, primaryEmail: r.primary_email } };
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

  /**
   * What a checkout of this invoice charges now (the whole balance, or the first N unpaid periods) and the open
   * attempt that can be reused for it. Throws when the invoice cannot be paid.
   */
  private payable(fresh: Awaited<ReturnType<typeof loadInvoiceSnapshots>>[number] | undefined, periods: number | undefined) {
    if (!fresh || fresh.status === 'Cancelled') throw Errors.notFound('Invoice not found.');
    // The registration fee is for new applicants (paid on the application); an enrolled student is never
    // asked to pay it.
    if (
      !fresh.applicationId &&
      fresh.invoiceItems.length > 0 &&
      fresh.invoiceItems.every((i) => ADMISSION_ONLY_CATEGORIES.has(String(i.feeItem?.category ?? '').toLowerCase()))
    ) {
      throw Errors.conflict('The registration fee is for new applicants only; it is not charged to enrolled students.', 'REGISTRATION_FEE_NOT_FOR_STUDENTS');
    }
    const { remaining: outstanding } = this.computeBalance(fresh);
    if (outstanding <= 0) throw Errors.conflict('This invoice has no outstanding balance.', 'INVOICE_ALREADY_PAID');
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
    if (reusable && round2(Number(reusable.amount)) !== remaining) {
      // Opening a second checkout while one is still payable could charge the payer twice.
      throw Errors.conflict(
        `A checkout for ${round2(Number(reusable.amount)).toFixed(2)} ETB is already open for this invoice. Finish or check it before starting another.`,
        'CHECKOUT_IN_PROGRESS',
      );
    }
    return { fresh, outstanding, remaining, reusable };
  }

  private async openCheckout(req: CheckoutRequest): Promise<{ txRef: string; checkoutUrl: string; amountEtb: number; reused: boolean }> {
    const { invoiceId, periods } = req;
    // One read of the whole invoice (balance and Chapa attempts). Pay pressed again while a checkout is open
    // returns that checkout straight away: nothing is written, so no lock or transaction is needed.
    const [snapshot] = await loadInvoiceSnapshots(this.prisma, CHAPA_PROVIDER, { invoiceIds: [invoiceId] });
    const early = this.payable(snapshot, periods);
    if (early.reusable) {
      return { txRef: early.reusable.providerReference!, checkoutUrl: early.reusable.checkoutUrl!, amountEtb: Number(early.reusable.amount), reused: true };
    }
    // Settle anything Chapa has already processed for this invoice before opening a new attempt.
    const stale = early.fresh.payments.filter((p) => p.status === 'Initiated' || p.status === 'Pending');
    // Checked with Chapa together and for a bounded time: a slow gateway must not hold the payer's checkout.
    // Anything not settled in time is still caught by the row-locked checks below and by the sweep.
    const expired = stale.filter((s) => s.providerReference && Date.now() - s.createdAt.getTime() >= CHECKOUT_REUSE_MS);
    if (expired.length > 0) {
      await Promise.race([
        Promise.allSettled(expired.map((s) => this.reconcile(s.providerReference!, 'checkout'))),
        new Promise((r) => setTimeout(r, STALE_CHECK_BUDGET_MS)),
      ]);
    }

    const prepared = await this.prisma.$transaction((tx) => this.prepareAttemptTx(tx, req));
    return this.completeCheckout(prepared, req);
  }

  /** Asks Chapa for the checkout link of a prepared attempt and records it (or the refusal). */
  private async completeCheckout(
    prepared: Awaited<ReturnType<ChapaPaymentService['prepareAttemptTx']>>,
    req: CheckoutRequest,
  ): Promise<{ txRef: string; checkoutUrl: string; amountEtb: number; reused: boolean }> {
    if (prepared.reused === 'wait') return this.awaitStartingCheckout(prepared.waitFor);
    if (prepared.reused) return prepared;

    try {
      const { checkoutUrl, chapaReference } = await this.client.initialize({
        merchantReference: prepared.txRef,
        // Same key on a retry of this attempt; a new attempt gets a new payment id.
        idempotencyKey: prepared.paymentId,
        amountEtb: prepared.amountEtb,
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
      // The link and its event in one statement (one round trip, atomic): only an attempt still Initiated moves.
      const pendingMeta = JSON.stringify({ provider: CHAPA_PROVIDER, txRef: prepared.txRef, chapaReference, step: 'checkout_created' });
      await this.prisma.$executeRaw`
        WITH moved AS (
          UPDATE payment SET status = 'Pending', checkout_url = ${checkoutUrl}, updated_at = now()
          WHERE id = ${prepared.paymentId}::uuid AND status = 'Initiated'
          RETURNING id
        )
        INSERT INTO payment_event (id, payment_id, from_status, to_status, actor_user_id, metadata_json, created_at)
        SELECT gen_random_uuid(), moved.id, 'Initiated', 'Pending', ${req.payerUserId ?? null}::uuid, ${pendingMeta}::jsonb, now() FROM moved`;
      // Only the payer's own screens (and Finance) need to refresh, not every signed-in student and guardian.
      this.realtime?.publish({
        domain: 'finance',
        action: 'CHAPA_CHECKOUT_STARTED',
        actorCode: req.actorCode,
        targetStudentId: req.studentId ?? undefined,
        targetApplicationId: req.applicationId ?? undefined,
      } as any);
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

  /**
   * Creates the checkout attempt for an invoice inside the caller's transaction: locks the invoice row, re-checks
   * the amount from the invoice, and returns an open attempt to reuse, one to wait for, or the new attempt.
   */
  private async prepareAttemptTx(tx: Prisma.TransactionClient, req: CheckoutRequest) {
    const { invoiceId, periods } = req;
    // Serialise concurrent checkouts for the same invoice.
    await tx.$queryRaw`SELECT id FROM invoice WHERE id = ${invoiceId}::uuid FOR UPDATE`;
    // The whole invoice (items, periods, adjustments, payments) in one statement while the row is locked.
    // Checked again under the lock: the amount is computed here from the invoice, never taken from the caller.
    const [locked] = await loadInvoiceSnapshots(tx, CHAPA_PROVIDER, { invoiceIds: [invoiceId] });
    const { fresh, outstanding, remaining, reusable } = this.payable(locked, periods);
    if (reusable) {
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

  /**
   * The blocker for a stage plus the application's registration-fee invoice when one exists (the checkout reuses
   * it instead of opening an invoicing transaction). The database reads are independent and run together.
   */
  private async applicantChecks(
    app: ApplicantApplication,
    stage: ApplicantStage,
    /** Already read by the caller: whether a reference the applicant submitted is waiting for Finance. */
    manualPending?: Promise<boolean>,
  ): Promise<{ blocker: string | null; invoice: Awaited<ReturnType<typeof findApplicationInvoice>> }> {
    const statusBlocker = this.applicantStatusBlocker(app, stage);
    if (statusBlocker) return { blocker: statusBlocker, invoice: stage === 'application' && manualPending ? await findApplicationInvoice(this.prisma, app.id) : null };
    const [invoice, existingStudent, manual] = await Promise.all([
      stage === 'application' ? findApplicationInvoice(this.prisma, app.id) : Promise.resolve(null),
      // New applicants only: no registration fee for someone who is already a Mafed Academy student.
      stage === 'application' ? applicantIsExistingStudent(this.prisma, app.id) : Promise.resolve(false),
      // A bank or mobile-money reference the applicant submitted is waiting for Finance: paying again online
      // could charge twice. Finance verifies or rejects it first.
      manualPending ??
        this.prisma.payment.findFirst({
          where: { applicationId: app.id, provider: { not: CHAPA_PROVIDER }, status: 'Pending' },
          select: { id: true },
        }),
    ]);
    if (stage === 'application' && !invoice && existingStudent) return { blocker: EXISTING_STUDENT_MESSAGE, invoice };
    if (manual) return { blocker: 'A payment reference you submitted is waiting for the Finance Office to verify it.', invoice };
    return { blocker: null, invoice };
  }

  /** The part of the blocker decided by the application's own status (no database read). */
  private applicantStatusBlocker(app: ApplicantApplication, stage: ApplicantStage): string | null {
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
    return null;
  }

  /** One admission stage: what is owed, paid and payable. Amounts come from the approved tariff. */
  private async applicantStage(
    app: ApplicantApplication,
    stage: ApplicantStage,
    paymentsP: Promise<Array<{ status: string; amount: Prisma.Decimal; createdAt: Date; checkoutUrl: string | null; providerReference: string | null; invoiceId: string | null }>>,
    manualPending: Promise<boolean>,
  ) {
    // The checks read the registration-fee invoice too: it is used from there instead of being read twice.
    const [checks, registrationInvoice] = await Promise.all([
      this.applicantChecks(app, stage, manualPending),
      stage === 'registration' ? findRegistrationInvoice(this.prisma, app.id) : Promise.resolve(null),
    ]);
    const blocker = checks.blocker;
    const invoice = stage === 'application' ? checks.invoice : registrationInvoice;
    let figures: Awaited<ReturnType<typeof invoiceOutstandingTx>> = null;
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
      const [balance, items, nextDue] = await Promise.all([
        invoiceOutstandingTx(this.prisma, invoice.id),
        this.prisma.invoiceItem.findMany({ where: { invoiceId: invoice.id }, select: { description: true, amountEtb: true }, take: 20 }),
        this.prisma.monthlyObligation.findFirst({
          where: { invoiceId: invoice.id, status: { in: ['Unpaid', 'PartiallyPaid'] } },
          select: { dueDate: true },
          orderBy: [{ dueDate: 'asc' }, { periodNo: 'asc' }],
        }),
      ]);
      figures = balance;
      lines = items.map((i) => ({ description: i.description, amountEtb: round2(Number(i.amountEtb)) }));
      dueDate = nextDue?.dueDate ?? null;
    }
    const payments = await paymentsP;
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
    // The payment list and both fee stages are independent reads: they run together.
    const paymentsP = Promise.resolve(this.prisma.payment.findMany({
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
    }));
    const chapaP = paymentsP.then((all) => all.filter((p) => p.provider === CHAPA_PROVIDER));
    const manualP = this.prisma.payment
      .findFirst({ where: { applicationId: app.id, provider: { not: CHAPA_PROVIDER }, status: 'Pending' }, select: { id: true } })
      .then(Boolean);
    manualP.catch(() => undefined);
    const [payments, application, registration] = await Promise.all([
      paymentsP,
      this.applicantStage(app, 'application', chapaP, manualP),
      this.applicantStage(app, 'registration', chapaP, manualP),
    ]);
    // The stage to pay next: the application fee first, then the registration fees.
    const current = application.required && !application.paid ? application : registration;
    return {
      applicationNumber: app.applicationNumber,
      studentName: app.studentName,
      applicationStatus: app.status,
      financeStatus: app.financeStatus,
      gatewayConfigured: this.client.status().configured,
      returnsToSite: this.client.returnsToSite(),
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
   * Opens (or reuses) a Chapa checkout for an admission stage: the application fee once Admissions has
   * approved, then the registration fees once the application fee is verified. The amount is the invoice balance.
   */
  async startApplicationCheckout(app: ApplicantApplication, session: SmisSession | undefined, requested?: string) {
    const stage: ApplicantStage =
      requested === 'registration' || requested === 'application'
        ? requested
        : APPLICATION_FEE_PAYABLE_STATUSES.includes(app.status) && app.financeStatus !== 'Verified'
          ? 'application'
          : 'registration';
    if (!this.client.status().configured) throw Errors.featureDisabled('chapa_payments');
    // The checks and the approved fee are independent reads: they start together. The fee
    // is only needed when the invoice does not exist yet, so Pay pressed again never waits for it.
    const feeP = stage === 'application' ? applicationFeeFor(this.prisma, app) : Promise.resolve(undefined);
    feeP.catch(() => undefined);
    const checks = await this.applicantChecks(app, stage);
    if (checks.blocker) throw Errors.conflict(checks.blocker, 'APPLICATION_NOT_PAYABLE');
    const [firstName, ...rest] = String(app.studentName ?? '').trim().split(/\s+/);
    const request = (invoiceId: string): CheckoutRequest => ({
      invoiceId,
      payerUserId: session?.actorCode === ActorCode.ACT_13 ? session.userId : null,
      studentId: null,
      applicationId: app.id,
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
    if (checks.invoice) {
      // Pay again: the invoice exists, so only its checkout is opened or reused.
      const out = await this.openCheckout(request(checks.invoice.id));
      return { ...out, invoiceNumber: checks.invoice.invoiceNumber, stage };
    }
    if (stage === 'registration') {
      const invoice = await this.prisma.$transaction((tx) => ensureRegistrationInvoiceTx(tx, app));
      if (!invoice) throw Errors.conflict('No registration fees apply to this application.', 'NOTHING_TO_PAY');
      const out = await this.openCheckout(request(invoice.id));
      return { ...out, invoiceNumber: invoice.invoiceNumber, stage };
    }
    // First Pay: the invoice and its checkout attempt are created in one transaction (the invoicing lock keeps a
    // concurrent first Pay from creating a second invoice; it then reuses or waits for this attempt).
    const fee = await feeP;
    const first = await this.prisma.$transaction(async (tx) => {
      const invoice = await ensureApplicationInvoiceTx(tx, app, { fee, notExistingStudent: true });
      return { invoice, prepared: await this.prepareAttemptTx(tx, request(invoice.id)) };
    });
    const out = await this.completeCheckout(first.prepared, request(first.invoice.id));
    return { ...out, invoiceNumber: first.invoice.invoiceNumber, stage };
  }

  /** Status of one of the application's attempts; re-verifies with Chapa while it is still open. */
  async getApplicationAttempt(app: ApplicantApplication, txRef: string): Promise<ChapaAttemptView> {
    const row = await this.attemptRow(txRef);
    if (!row || row.application_id !== app.id) throw Errors.notFound('Payment not found.');
    return this.checkedView(txRef, row);
  }

  // ------------------------------------------------------------------
  // Verification, settlement, reconciliation
  // ------------------------------------------------------------------

  /** Status of one attempt for its payer; re-verifies with Chapa while it is still open. */
  async getAttemptForSession(session: SmisSession, txRef: string): Promise<ChapaAttemptView> {
    const row = await this.attemptRow(txRef);
    if (!row) throw Errors.notFound('Payment not found.');
    if (!FINANCE_STAFF.has(session.actorCode)) {
      const allowed = row.payer_user_id === session.userId
        || (row.student_id ? (await this.resolvePayableStudentIds(session, row.student_id).catch(() => [] as string[])).includes(row.student_id) : false);
      if (!allowed) throw Errors.notFound('Payment not found.');
    }
    return this.checkedView(txRef, row);
  }

  private isWorkflowSynced(row: AttemptRow): boolean {
    if (row.invoice_application_id && row.application_finance_status !== 'Verified') {
      return false;
    }
    if (row.invoice_returning_case_id && row.rc_finance_cleared !== true) {
      return false;
    }
    if (row.document_fee_open) return false;
    return true;
  }

  /**
   * The payer's status check (the return page polls it). A payment that is verified, receipted, and
   * whose linked application / returning-case workflow is synced is final and answered from one row read.
   * Anything else is checked with Chapa / re-settled immediately (self-healing after an interrupted update).
   */
  private async checkedView(txRef: string, row: AttemptRow): Promise<ChapaAttemptView> {
    if (SETTLED_STATUSES.includes(row.status) && row.receipt_id && this.isWorkflowSynced(row)) {
      return this.toView(txRef, row);
    }
    const r = await this.reconcile(txRef, 'return', row).catch((err) => {
      this.logger.warn(`Return-page verification deferred for ${txRef}: ${err?.message ?? err}`);
      return null;
    });
    // Nothing changed (still waiting for Chapa, or checked a moment ago): the row already read is current.
    if (r && r.status === row.status && !SETTLED_STATUSES.includes(row.status)) return this.toView(txRef, row);
    const fresh = await this.attemptRow(txRef);
    if (!fresh) throw Errors.notFound('Payment not found.');
    return this.toView(txRef, fresh);
  }

  /** Everything the status view needs (payment, invoice, application, returning case, receipt) in one query. */
  private async attemptRow(txRef: string): Promise<AttemptRow | null> {
    if (!txRef || txRef.length > 120) return null;
    const rows = await this.prisma.$queryRaw<AttemptRow[]>`
      SELECT p.id, p.status, p.amount::text AS amount, p.currency, p.payment_method, p.rejected_reason, p.student_id, p.payer_user_id,
             p.application_id, p.created_at, i.invoice_number,
             i.application_id AS invoice_application_id, i.returning_case_id AS invoice_returning_case_id,
             a.application_number, a.status AS application_status, a.finance_status AS application_finance_status,
             rc.finance_cleared AS rc_finance_cleared, ((tr.id IS NOT NULL AND tr.paid_at IS NULL) OR (dq.id IS NOT NULL AND dq.fee_paid_at IS NULL)) AS document_fee_open,
             r.id AS receipt_id, r.receipt_number, r.issued_at AS receipt_issued_at, r.issued_to_name
      FROM payment p
      LEFT JOIN invoice i ON i.id = p.invoice_id
      LEFT JOIN application a ON a.id = COALESCE(i.application_id, p.application_id)
      LEFT JOIN returning_reenrollment_case rc ON rc.id = i.returning_case_id
      LEFT JOIN student_transfer_request tr ON tr.id = i.transfer_request_id
      LEFT JOIN document_request dq ON dq.id = i.document_request_id
      LEFT JOIN receipt r ON r.payment_id = p.id
      WHERE p.provider = ${CHAPA_PROVIDER} AND p.provider_reference = ${txRef}
      LIMIT 1`;
    return rows[0] ?? null;
  }

  private toView(txRef: string, row: AttemptRow): ChapaAttemptView {
    const p = {
      id: row.id,
      status: row.status,
      amount: Number(row.amount),
      currency: row.currency.trim(),
      paymentMethod: row.payment_method,
      invoice: row.invoice_number ? { invoiceNumber: row.invoice_number } : null,
      receipt: row.receipt_id
        ? { id: row.receipt_id, receiptNumber: row.receipt_number!, issuedAt: row.receipt_issued_at, issuedToName: row.issued_to_name }
        : null,
    };
    const application = row.application_number ? { applicationNumber: row.application_number } : null;
    const verified = SETTLED_STATUSES.includes(p.status);
    const cancelled = p.status === 'Failed' && /reported cancell?ed/i.test(row.rejected_reason ?? '');
    const workflowSynced = !verified || this.isWorkflowSynced(row);
    const message = verified
      ? workflowSynced
        ? 'Payment verified with Chapa and recorded.'
        : 'Payment verified with Chapa. Updating your application status…'
      : cancelled
        ? 'You cancelled this payment. Nothing was recorded against the invoice.'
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
      cancelled,
      amountEtb: Number(p.amount),
      currency: p.currency,
      invoiceNumber: p.invoice?.invoiceNumber ?? null,
      paymentMethod: p.paymentMethod,
      receiptId: p.receipt?.id ?? null,
      receiptNumber: p.receipt?.receiptNumber ?? null,
      receiptIssuedAt: p.receipt?.issuedAt ? new Date(p.receipt.issuedAt).toISOString() : null,
      issuedToName: p.receipt?.issuedToName ?? null,
      applicationNumber: application?.applicationNumber ?? null,
      applicationStatus: row.application_status ?? null,
      applicationFinanceStatus: row.application_finance_status ?? null,
      workflowSynced,
      message,
    };
  }

  /**
   * Independently verifies one attempt with Chapa and records the outcome. Idempotent: safe to
   * call from the webhook, the callback, the return page and the sweep, in any order or repeatedly.
   */
  async reconcile(txRef: string, trigger: string, known?: AttemptRow): Promise<{ status: string } | null> {
    const payment = known
      ? { id: known.id, status: known.status, amount: known.amount, currency: known.currency, createdAt: new Date(known.created_at), receipt: known.receipt_id ? { id: known.receipt_id } : null }
      : await this.prisma.payment.findFirst({
        where: { provider: CHAPA_PROVIDER, providerReference: txRef },
        select: { id: true, status: true, amount: true, currency: true, createdAt: true, receipt: { select: { id: true } } },
      });
    if (!payment) return null;
    if (SETTLED_STATUSES.includes(payment.status)) {
      // Already verified and receipted: skip re-settlement only when no linked application / returning
      // workflow update is still pending. Self-heals interrupted updates on return/refresh.
      if (payment.receipt && (!known || this.isWorkflowSynced(known))) {
        if (known) return { status: payment.status };
        // Invoice has scalar applicationId (no Prisma `application` relation): join explicitly.
        const unsynced = await this.prisma.$queryRaw<Array<{ id: string }>>`
          SELECT p.id
          FROM payment p
          INNER JOIN invoice i ON i.id = p.invoice_id
          LEFT JOIN application a ON a.id = i.application_id
          LEFT JOIN returning_reenrollment_case rc ON rc.id = i.returning_case_id
          LEFT JOIN student_transfer_request tr ON tr.id = i.transfer_request_id
          LEFT JOIN document_request dq ON dq.id = i.document_request_id
          WHERE p.id = ${payment.id}::uuid
            AND (
              (a.id IS NOT NULL AND a.finance_status IS DISTINCT FROM 'Verified' AND a.finance_status IS DISTINCT FROM 'NotRequired')
              OR (tr.id IS NOT NULL AND tr.paid_at IS NULL)
              OR (dq.id IS NOT NULL AND dq.fee_paid_at IS NULL)
              OR (rc.id IS NOT NULL AND rc.finance_cleared IS DISTINCT FROM true)
            )
          LIMIT 1`;
        if (unsynced.length === 0) return { status: payment.status };
      }
      await this.settle(payment.id);
      return { status: payment.status };
    }
    if (!OPEN_STATUSES.includes(payment.status)) return { status: payment.status };

    // The payer's page polls (and may be open in several tabs): simultaneous checks of one attempt share a
    // single Chapa call. Every check that starts after it has finished asks Chapa again, so a change is seen.
    if (trigger === 'return') {
      const running = this.returnChecks.get(txRef);
      if (running) return running;
      const check = this.verifyOpen(txRef, trigger, payment).finally(() => this.returnChecks.delete(txRef));
      this.returnChecks.set(txRef, check);
      return check;
    }
    return this.verifyOpen(txRef, trigger, payment);
  }

  /** Asks Chapa about an open attempt and records the outcome. */
  private async verifyOpen(
    txRef: string,
    trigger: string,
    payment: { id: string; status: string; amount: unknown; createdAt: Date },
  ): Promise<{ status: string }> {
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
      // Only the check that moved it to Verified tells the payer, so it is said once.
      if (changed) void this.notifyVerified(payment.id, txRef).catch((err) => this.logger.warn(`Payment notification for ${txRef} skipped: ${err?.message ?? err}`));
      return { status: 'Verified' };
    }

    // incomplete / auth_needed / pending stay open; these outcomes are final for the attempt.
    if (v.found && ['failed', 'cancelled', 'canceled', 'blocked'].includes(v.status)) {
      await this.transition(payment.id, OPEN_STATUSES, 'Failed', v, trigger);
      return { status: 'Failed' };
    }

    // A checkout nobody completed: Chapa does not know it, or still reports it as pending, a day later. It is
    // closed as Timeout so it no longer holds the invoice (a new checkout or a cancellation can proceed). A
    // Timeout attempt is still verified on request, so a late success is never lost.
    if (payment.status !== 'Timeout' && Date.now() - payment.createdAt.getTime() > ATTEMPT_TIMEOUT_MS) {
      await this.transition(payment.id, ['Initiated', 'Pending'], 'Timeout', v, trigger);
      return { status: 'Timeout' };
    }
    return { status: payment.status };
  }

  /**
   * In-app notification that a payment was verified: to whoever paid, to the student, and to the student's
   * verified guardians who receive notifications. Best-effort; never affects the payment.
   */
  private async notifyVerified(paymentId: string, txRef: string): Promise<void> {
    const rows = await this.prisma.$queryRaw<Array<{ user_id: string; amount: string; invoice_number: string | null }>>`
      WITH p AS (
        SELECT p.id, p.amount, p.payer_user_id, p.student_id, i.invoice_number
        FROM payment p LEFT JOIN invoice i ON i.id = p.invoice_id WHERE p.id = ${paymentId}::uuid
      ), u AS (
        SELECT payer_user_id AS user_id FROM p WHERE payer_user_id IS NOT NULL
        UNION
        SELECT ua.id FROM p JOIN student s ON s.id = p.student_id JOIN user_account ua ON ua.person_id = s.person_id
        UNION
        SELECT ua.id FROM p
          JOIN parent_student_link l ON l.student_id = p.student_id AND l.is_active AND l.verification_status = 'Verified' AND l.notification_access
          JOIN guardian g ON g.id = l.guardian_id
          JOIN user_account ua ON ua.person_id = g.person_id
      )
      SELECT u.user_id, p.amount::text AS amount, p.invoice_number FROM u CROSS JOIN p`;
    const ids = [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
    if (!ids.length) return;
    const recipients = await filterRecipientsByPreference(this.prisma, ids, 'Finance');
    if (!recipients.length) return;
    const first = rows[0]!;
    const amount = Number(first.amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    await this.prisma.notification.createMany({
      data: recipients.map((recipientUserId) => ({
        recipientUserId,
        category: 'Finance',
        title: 'Payment received',
        body: `Chapa payment ${txRef} of ${amount} ETB${first.invoice_number ? ` for invoice ${first.invoice_number}` : ''} was verified and recorded.`,
      })),
    });
    this.realtime?.pushNotifications(recipients);
  }

  private mismatch(v: ChapaVerification, txRef: string, expectedAmount: number): string | null {
    if (v.merchantReference && v.merchantReference !== txRef) return `Reference mismatch: Chapa returned ${v.merchantReference}.`;
    if (v.currency !== 'ETB') return `Currency mismatch: expected ETB, Chapa returned ${v.currency ?? 'none'}.`;
    // When the payer bears Chapa's fee, `amount` is the gross collected (order amount + service_fee).
    // Accept only an exact match of the order amount, either gross or net of the fee Chapa reports.
    const same = (a: number) => Math.abs(a - expectedAmount) <= 0.009;
    const net = v.amountEtb !== null && v.serviceFeeEtb !== null ? v.amountEtb - v.serviceFeeEtb : null;
    if (v.amountEtb === null || !(same(v.amountEtb) || (net !== null && same(net)))) {
      return `Amount mismatch: expected ${expectedAmount.toFixed(2)} ETB, Chapa returned ${v.amountEtb ?? 'none'}${v.serviceFeeEtb !== null ? ` (service fee ${v.serviceFeeEtb})` : ''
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
  /** One settlement per payment at a time in this process (webhook, callback and status page may overlap). */
  settle(paymentId: string): Promise<void> {
    const running = this.settling.get(paymentId);
    if (running) return running;
    const run = this.settleOnce(paymentId).finally(() => this.settling.delete(paymentId));
    this.settling.set(paymentId, run);
    return run;
  }

  private async settleOnce(paymentId: string): Promise<void> {
    // The payment, whether it is allocated or receipted, and what kind of invoice it pays: one query.
    const rows = await this.prisma.$queryRaw<Array<{
      id: string; status: string; amount: string; invoice_id: string | null; student_id: string | null; application_id: string | null;
      receipt_id: string | null; allocations: number; invoice_application_id: string | null; invoice_returning_case_id: string | null;
      invoice_document_fee: boolean; applicant_name: string | null;
    }>>`
      SELECT p.id, p.status, p.amount::text AS amount, p.invoice_id, p.student_id, p.application_id,
             r.id AS receipt_id,
             (SELECT count(*)::int FROM payment_allocation pa WHERE pa.payment_id = p.id) AS allocations,
             i.application_id AS invoice_application_id, i.returning_case_id AS invoice_returning_case_id,
             (i.transfer_request_id IS NOT NULL OR i.document_request_id IS NOT NULL) AS invoice_document_fee, a.student_name AS applicant_name
      FROM payment p
      LEFT JOIN receipt r ON r.payment_id = p.id
      LEFT JOIN invoice i ON i.id = p.invoice_id
      LEFT JOIN application a ON a.id = p.application_id
      WHERE p.id = ${paymentId}::uuid`;
    const row = rows[0];
    if (!row || !SETTLED_STATUSES.includes(row.status)) return;
    const p = {
      id: row.id,
      status: row.status,
      amount: row.amount,
      invoiceId: row.invoice_id,
      studentId: row.student_id,
      applicationId: row.application_id,
      receipt: row.receipt_id ? { id: row.receipt_id } : null,
    };
    // Admission, re-enrollment and document fee invoices move a workflow on; ordinary school fees have nothing to update.
    const hasWorkflow = Boolean(row.invoice_application_id || row.invoice_returning_case_id || row.invoice_document_fee);

    if (p.invoiceId && row.allocations === 0 && p.status !== 'Receipted') {
      try {
        await this.allocateToInvoice(p.id, p.invoiceId, Number(p.amount));
      } catch (err: any) {
        this.logger.warn(`Allocation of Chapa payment ${p.id} deferred: ${err?.message ?? err}`);
      }
    }

    if (p.invoiceId) await this.refreshInvoiceStatus(p.invoiceId).catch(() => undefined);

    if (!p.receipt) {
      try {
        // An applicant has no student record yet: the receipt is issued to the applicant named on the application.
        await this.receipts.issueReceipt({ paymentId: p.id, ...(row.applicant_name ? { issuedToName: row.applicant_name.slice(0, 160) } : {}) });
      } catch (err: any) {
        if (err?.subCode !== 'RECEIPT_ALREADY_ISSUED') this.logger.warn(`Receipt for Chapa payment ${p.id} deferred: ${err?.message ?? err}`);
      }
    }

    if (hasWorkflow) {
      await this.completeOutcomes(p.id).catch((err) => this.logger.warn(`Workflow update for Chapa payment ${p.id} deferred: ${err?.message ?? err}`));
    }

    this.realtime?.publish({
      domain: 'finance',
      action: 'PAYMENT_VERIFIED',
      ...(p.studentId ? { targetStudentId: p.studentId } : {}),
      ...(p.applicationId ? { targetApplicationId: p.applicationId } : {}),
      ...(!p.studentId && !p.applicationId ? { broad: true } : {}),
    } as any);
  }

  /** Allocates a payment to the invoice's open months, earliest first. */
  private async allocateToInvoice(paymentId: string, invoiceId: string, amountEtb: number, attempt = 1): Promise<void> {
    const obligations = await this.prisma.monthlyObligation.findMany({
      where: { invoiceId, status: { in: ['Unpaid', 'PartiallyPaid'] } },
      orderBy: [{ dueDate: 'asc' }, { periodNo: 'asc' }],
      select: { id: true, amountDue: true, amountAllocated: true },
      take: 60,
    });
    let left = amountEtb;
    const items: Array<{ obligationId: string; amountEtb: number }> = [];
    for (const o of obligations) {
      if (left <= 0.009) break;
      const due = round2(Number(o.amountDue) - Number(o.amountAllocated));
      if (due <= 0) continue;
      const amt = round2(Math.min(due, left));
      items.push({ obligationId: o.id, amountEtb: amt });
      left = round2(left - amt);
    }
    if (items.length === 0) return;
    try {
      await this.allocation.allocatePayment(paymentId, items);
    } catch (err: any) {
      // Another payment covered one of these months after they were read: plan again from the new balances.
      if (err?.subCode !== 'IC_09_EXCEEDS_DUE_AMOUNT' || attempt >= MAX_PLAN_ATTEMPTS) throw err;
      await this.allocateToInvoice(paymentId, invoiceId, amountEtb, attempt + 1);
    }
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
    void announceDocumentFeePaid(this.prisma, this.realtime, outcomes);
    return outcomes;
  }

  private async refreshInvoiceStatus(invoiceId: string) {
    // One query (see invoice-snapshot.ts). Payments of every provider count here, as before.
    const change = async (db: Prisma.TransactionClient | PrismaService) => {
      const [inv] = await loadInvoiceSnapshots(db, null, { invoiceIds: [invoiceId], paymentLimit: 50 });
      if (!inv || inv.status === 'Cancelled') return null;
      const { paid, remaining, discount } = this.computeBalance(inv);
      const next = derivedInvoiceStatus(inv.status, { paid, outstanding: remaining, reductions: discount });
      return next !== inv.status ? next : null;
    };
    if (!(await change(this.prisma))) return;
    // Decided again under the invoice lock, so an older reading never replaces the status of a newer payment.
    await this.prisma.$transaction(async (tx) => {
      await lockInvoicesTx(tx, { invoiceId });
      const next = await change(tx);
      if (next) await tx.invoice.update({ where: { id: invoiceId }, data: { status: next } });
    });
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
      const refs = open.map((o) => o.providerReference).filter((ref): ref is string => Boolean(ref));
      // Verify open attempts with bounded concurrency (4) so slow gateway calls do not stall the sweep.
      const batchSize = 4;
      for (let i = 0; i < refs.length; i += batchSize) {
        const results = await Promise.all(
          refs.slice(i, i + batchSize).map((ref) => this.reconcile(ref, 'sweep').catch(() => null)),
        );
        for (const r of results) {
          if (r?.status === 'Verified') verified++;
          if (r?.status === 'Failed') failed++;
        }
      }
      const unfinished = await this.prisma.payment.findMany({
        where: { provider: CHAPA_PROVIDER, status: { in: ['Verified', 'Allocated'] }, receipt: { is: null } },
        select: { id: true },
        take: limit,
      });
      for (const u of unfinished) await this.settle(u.id).catch(() => undefined);
      // Workflow effects interrupted after the receipt (admission stages, returning clearance). Idempotent.
      // Join via raw SQL because Invoice exposes scalar applicationId without a Prisma `application` relation.
      const recentCutoff = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
      const toFinish = await this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT p.id
        FROM payment p
        INNER JOIN receipt r ON r.payment_id = p.id
        INNER JOIN invoice i ON i.id = p.invoice_id
        LEFT JOIN application a ON a.id = i.application_id
        LEFT JOIN returning_reenrollment_case rc ON rc.id = i.returning_case_id
        LEFT JOIN student_transfer_request tr ON tr.id = i.transfer_request_id
        LEFT JOIN document_request dq ON dq.id = i.document_request_id
        WHERE p.provider = ${CHAPA_PROVIDER}
          AND p.status IN ('Verified', 'Allocated', 'Receipted')
          AND (
            (a.id IS NOT NULL AND a.finance_status IS DISTINCT FROM 'Verified' AND a.finance_status IS DISTINCT FROM 'NotRequired')
            OR (rc.id IS NOT NULL AND rc.finance_cleared IS DISTINCT FROM true)
            OR (tr.id IS NOT NULL AND tr.paid_at IS NULL)
            OR (dq.id IS NOT NULL AND dq.fee_paid_at IS NULL)
            OR ((i.application_id IS NOT NULL OR i.returning_case_id IS NOT NULL) AND i.issued_at >= ${recentCutoff})
          )
        ORDER BY p.created_at DESC
        LIMIT ${limit}`;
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
