import { Prisma } from '@prisma/client';
import { Errors } from '@mafed/shared';
import type { AuditLogService } from '../audit/audit-log.service.js';
import {
  ADMISSION_REGISTRATION_CATEGORIES,
  createInvoiceWithObligations,
  loadEffectiveFeeVersion,
  invoiceFigures,
  PAYMENT_FIGURE_SELECT,
  isApplicantFeeCategory,
  lockInvoicing,
  refreshInvoiceStatusTx,
  lockInvoicesTx,
  saveObligationsTx,
  resolveApplicationFee,
  round2,
  type ApplicationFee,
} from './invoice-builder.js';

/**
 * Admission (application) fee, shared by Finance's manual verification and Chapa online payment.
 *
 * - The amount comes from the Registration (and, on older tariffs, Application) fee items of the approved tariff in force for the admission's
 *   academic year on the day the application was submitted. There is no built-in default amount.
 * - Each application has at most one live application invoice (created under the invoicing lock), so the
 *   applicant, Finance and Chapa all settle the same obligation and nothing can be billed twice.
 * - The application moves to PaymentVerified only once, by a conditional update.
 */

type Tx = Prisma.TransactionClient;

/** Application statuses in which the admission fee can be paid: approved by Admissions, not yet verified. */
export const APPLICATION_PAYABLE_STATUSES = ['ApprovedByAdmissions', 'FinancePending', 'FinanceRejected'];

/**
 * Before the Admissions decision the application fee may already be paid (C-21 gate 1: the Application fee is
 * paid before the decision). Paying records the fee as verified but leaves the application with Admissions.
 */
export const PRE_DECISION_FEE_STATUSES = ['Draft', 'Submitted', 'UnderReview', 'NeedsCorrection'];

/** Every status in which the application fee can be paid: from submission until Finance has verified it. */
export const APPLICATION_FEE_PAYABLE_STATUSES = [...PRE_DECISION_FEE_STATUSES, ...APPLICATION_PAYABLE_STATUSES];

export interface FeeApplication {
  id: string;
  applicationNumber: string;
  campaignId: string | null;
  targetGradeId: string | null;
  submittedAt: Date | null;
  createdAt: Date;
  studentName?: string | null;
  paymentInfoJson?: Prisma.JsonValue | null;
}

/** The application fee one application owes, or null when no approved tariff has an Application fee. */
export async function applicationFeeFor(
  db: Pick<Tx, 'feeVersion' | 'academicYear' | 'admissionCampaign'>,
  app: Pick<FeeApplication, 'campaignId' | 'targetGradeId' | 'submittedAt' | 'createdAt'>,
): Promise<ApplicationFee | null> {
  const campaign = app.campaignId
    ? await db.admissionCampaign.findUnique({ where: { id: app.campaignId }, select: { academicYearId: true } })
    : null;
  return resolveApplicationFee(db, {
    academicYearId: campaign?.academicYearId ?? null,
    gradeId: app.targetGradeId,
    asOf: app.submittedAt ?? app.createdAt,
  });
}

/** An invoice line of the applicant's registration fee (category Registration, or Application on older tariffs). */
const APPLICATION_ITEM = {
  feeItem: {
    OR: [
      { category: { equals: 'Application', mode: 'insensitive' as const } },
      { category: { equals: 'Registration', mode: 'insensitive' as const } },
    ],
  },
};

/** The live (not cancelled) application-fee invoice, if one exists. */
export function findApplicationInvoice(db: Pick<Tx, 'invoice'>, applicationId: string) {
  return db.invoice.findFirst({
    where: { applicationId, status: { not: 'Cancelled' }, invoiceItems: { some: APPLICATION_ITEM } },
    select: { id: true, invoiceNumber: true, totalAmountEtb: true, status: true },
    orderBy: { issuedAt: 'asc' },
  });
}

/**
 * Returns the application's invoice, creating it from the approved tariff when it does not exist yet.
 * Must run inside a transaction; takes the invoicing lock, so two requests cannot create two invoices.
 */
/**
 * True when the person on this application is already a Mafed Academy student: a student record with an
 * enrollment whose person has the same name and date of birth (an application always creates a new person, so
 * the match is on identity, not on a login account). Such a student is not a new applicant: they continue
 * through the returning-student enrollment and never pay the registration fee.
 */
export async function applicantIsExistingStudent(db: Pick<Tx, '$queryRaw'>, applicationId: string): Promise<boolean> {
  // One statement (was three sequential reads): same rule, the applicant's trimmed first and last name compared
  // case-insensitively and the same date of birth, against another person who is a student with an enrollment.
  const rows = await db.$queryRaw<Array<{ found: boolean }>>`
    SELECT EXISTS (
      SELECT 1
      FROM application a
      JOIN person ap ON ap.id = a.applicant_person_id
      JOIN person sp ON lower(sp.first_name) = lower(btrim(ap.first_name))
                    AND lower(sp.last_name) = lower(btrim(ap.last_name))
                    AND sp.date_of_birth = ap.date_of_birth
      JOIN student s ON s.person_id = sp.id
      WHERE a.id = ${applicationId}::uuid
        AND btrim(ap.first_name) <> '' AND btrim(ap.last_name) <> '' AND ap.date_of_birth IS NOT NULL
        AND sp.id <> a.applicant_person_id
        AND (a.enrolled_student_id IS NULL OR s.id <> a.enrolled_student_id)
        AND EXISTS (SELECT 1 FROM student_enrollment se WHERE se.student_id = s.id)
    ) AS found`;
  return rows[0]?.found === true;
}

export const EXISTING_STUDENT_MESSAGE =
  'Our records show this student is already registered at Mafed Academy. The registration fee is for new applicants only: returning students re-enroll through the Registrar and are not charged it.';

export async function ensureApplicationInvoiceTx(
  tx: Tx,
  app: FeeApplication,
  /**
   * For callers that already read these just before the transaction (the checkout, which reads them together
   * with its other checks): the approved fee, and that the applicant is not an existing student.
   */
  known: { fee?: ApplicationFee | null; notExistingStudent?: boolean } = {},
) {
  await lockInvoicing(tx);
  const existing = await findApplicationInvoice(tx, app.id);
  if (existing) return { ...existing, created: false };
  // New applicants only: an enrolled or previously enrolled student is never billed the registration fee.
  if (!known.notExistingStudent && (await applicantIsExistingStudent(tx, app.id))) {
    throw Errors.conflict(EXISTING_STUDENT_MESSAGE, 'REGISTRATION_FEE_NOT_FOR_STUDENTS');
  }
  const fee = known.fee !== undefined ? known.fee : await applicationFeeFor(tx, app);
  if (!fee) {
    throw Errors.illegalState(
      'The registration fee is not set: no approved tariff for this admission year has a Registration fee. Finance must add it and the School Director approve the tariff.',
      'APPLICATION_FEE_NOT_CONFIGURED',
    );
  }
  const invoice = await createInvoiceWithObligations(tx, {
    feeVersion: { id: fee.feeVersionId, periodCount: fee.periodCount, effectiveFrom: fee.effectiveFrom },
    applicationId: app.id,
    items: fee.items.map((l) => ({
      id: l.feeItemId,
      category: l.category,
      description: l.description,
      amountEtb: l.amountEtb,
      isRecurringPeriodized: false,
      dueDate: l.dueDate,
    })),
  });
  // Every screen shows the amount of the invoice from now on.
  const info = (app.paymentInfoJson && typeof app.paymentInfoJson === 'object' ? app.paymentInfoJson : {}) as Record<string, unknown>;
  await tx.application.update({
    where: { id: app.id },
    data: {
      paymentInfoJson: {
        ...info,
        requiredAmountEtb: fee.amountEtb,
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        feeVersionId: fee.feeVersionId,
      } as Prisma.InputJsonValue,
    },
  });
  return {
    id: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    totalAmountEtb: invoice.totalAmountEtb,
    status: invoice.status,
    created: true,
  };
}

/** Outstanding balance of an invoice (obligations, adjustments, settled payments). */
export async function invoiceOutstandingTx(db: Pick<Tx, 'invoice'>, invoiceId: string) {
  const inv = await db.invoice.findUnique({
    where: { id: invoiceId },
    select: {
      status: true,
      totalAmountEtb: true,
      monthlyObligations: { select: { amountDue: true, amountAllocated: true, status: true } },
      adjustments: { select: { adjustmentType: true, amountEtb: true }, take: 50 },
      payments: { select: PAYMENT_FIGURE_SELECT, take: 50 },
    },
  });
  if (!inv || inv.status === 'Cancelled') return null;
  return { ...invoiceFigures(inv), status: inv.status };
}

/**
 * Allocates a payment Finance verified by hand (bank slip, reference) to the application invoice, so the
 * invoice, the ledger and the dashboard agree with the application. Allocates at most what is still due.
 */
export async function allocateManualPaymentTx(
  tx: Tx,
  invoiceId: string,
  paymentId: string,
  amountEtb: number,
  userId: string,
  /** The payment was created with this invoice already set, by a caller that holds the invoice's lock. */
  paymentHasInvoice = false,
) {
  if (!paymentHasInvoice) await lockInvoicesTx(tx, { invoiceId });
  const obligations = await tx.monthlyObligation.findMany({
    where: { invoiceId, status: { in: ['Unpaid', 'PartiallyPaid'] } },
    orderBy: [{ dueDate: 'asc' }, { periodNo: 'asc' }],
    select: { id: true, amountDue: true, amountAllocated: true, periodNo: true, periodLabel: true },
    take: 12,
  });
  let left = round2(amountEtb);
  const allocations: Array<{ obligationId: string; amount: number; allocated: number; due: number; periodNo: number; periodLabel: string }> = [];
  for (const o of obligations) {
    if (left <= 0.009) break;
    const due = round2(Number(o.amountDue));
    const already = round2(Number(o.amountAllocated));
    const amt = round2(Math.min(due - already, left));
    if (amt <= 0) continue;
    allocations.push({ obligationId: o.id, amount: amt, allocated: round2(already + amt), due, periodNo: o.periodNo, periodLabel: o.periodLabel });
    left = round2(left - amt);
  }
  if (allocations.length) {
    await tx.paymentAllocation.createMany({
      data: allocations.map((a) => ({
        paymentId,
        obligationId: a.obligationId,
        amount: new Prisma.Decimal(a.amount.toFixed(2)),
        allocatedByUserId: userId,
      })),
    });
  }
  await saveObligationsTx(
    tx,
    'amountAllocated',
    allocations.map((a) => ({ id: a.obligationId, amount: a.allocated, status: a.allocated + 0.009 >= a.due ? 'Paid' : 'PartiallyPaid' })),
  );
  if (!paymentHasInvoice) await tx.payment.update({ where: { id: paymentId }, data: { invoiceId } });
  await refreshInvoiceStatusTx(tx, invoiceId);
  return allocations.map((a) => ({ obligationId: a.obligationId, periodNo: a.periodNo, periodLabel: a.periodLabel, amountAllocated: a.amount }));
}

export interface AdmissionPaymentVerified {
  applicationId: string;
  paymentId: string;
  receiptNumber: string;
  amountEtb: number;
  provider: string;
  providerReference: string;
  actorUserId: string | null;
  actorCode: string;
  ipAddress?: string;
  notes?: string | null;
  /** Who verified the money: Finance by hand, or the school's server with Chapa. */
  verifiedBy: 'Finance' | 'Chapa';
}

/**
 * Records the verified application fee. After the Admissions approval the application moves to PaymentVerified
 * and is forwarded to the Registrar (the existing rule). Before the decision (C-21 gate 1) the fee is recorded as
 * verified and the application stays with Admissions; approval then forwards it directly. Conditional: returns
 * null when the fee is already verified or the application is no longer payable, so two verifications can never
 * both apply.
 */
export async function markApplicationPaymentVerifiedTx(tx: Tx, audit: AuditLogService, v: AdmissionPaymentVerified) {
  const app = await tx.application.findUnique({
    where: { id: v.applicationId },
    select: { id: true, applicationNumber: true, status: true, financeStatus: true, paymentInfoJson: true },
  });
  if (!app || !APPLICATION_FEE_PAYABLE_STATUSES.includes(app.status) || app.financeStatus === 'Verified') return null;
  const preDecision = PRE_DECISION_FEE_STATUSES.includes(app.status);
  const info = (app.paymentInfoJson && typeof app.paymentInfoJson === 'object' ? app.paymentInfoJson : {}) as Record<string, unknown>;
  const now = new Date();
  const toStatus = preDecision ? app.status : 'PaymentVerified';
  const moved = await tx.application.updateMany({
    where: {
      id: app.id,
      status: app.status,
      OR: [{ financeStatus: null }, { financeStatus: { not: 'Verified' } }],
    },
    data: {
      ...(preDecision ? {} : { status: 'PaymentVerified', registrarStatus: 'ReadyForEnrollment' }),
      financeStatus: 'Verified',
      financeNotes: v.notes ?? null,
      financeVerifiedBy: v.actorUserId,
      financeVerifiedAt: now,
      paymentInfoJson: {
        ...info,
        method: v.provider,
        reference: v.providerReference,
        amountEtb: v.amountEtb,
        receiptNumber: v.receiptNumber,
        paymentId: v.paymentId,
        verifiedAt: now.toISOString(),
        verifiedBy: v.verifiedBy,
        status: 'Verified',
      } as Prisma.InputJsonValue,
    },
  });
  if (moved.count !== 1) return null;
  const paidHow =
    v.verifiedBy === 'Chapa'
      ? `Registration fee paid online (Chapa ${v.providerReference}) and verified with Chapa by the school's server.`
      : `Payment verified (${v.provider}: ${v.providerReference}).`;
  await tx.applicationStatusHistory.create({
    data: {
      applicationId: app.id,
      fromStatus: app.status,
      toStatus,
      actorUserId: v.actorUserId,
      reason: app.status === 'Draft'
        ? `${paidHow} Receipt ${v.receiptNumber} issued. The applicant can now submit the application.`
        : preDecision
        ? `${paidHow} Receipt ${v.receiptNumber} issued. The application stays with the Admissions Office for its decision.`
        : `${paidHow} Receipt ${v.receiptNumber} issued and forwarded to Registrar.`,
    },
  });
  await audit.log(
    {
      entityType: 'Payment',
      entityId: v.paymentId,
      action: 'ADMISSION_PAYMENT_VERIFIED',
      actorUserId: v.actorUserId ?? undefined,
      actorCode: v.actorCode,
      ipAddress: v.ipAddress,
      afterState: {
        applicationNumber: app.applicationNumber,
        receiptNumber: v.receiptNumber,
        amountEtb: v.amountEtb,
        provider: v.provider,
        verifiedBy: v.verifiedBy,
        beforeDecision: preDecision,
      },
    },
    tx,
  );
  return { applicationNumber: app.applicationNumber, fromStatus: app.status, preDecision };
}

// ---------------------------------------------------------------------------------------------------
// Gate 2: registration fees (Registration and Enrollment items) of an admitted applicant
// ---------------------------------------------------------------------------------------------------

/** Application statuses in which the registration fees can be paid: application fee settled, not yet registered. */
export const REGISTRATION_FEE_PAYABLE_STATUSES = ['PaymentVerified'];

/** Which admission stage an application-linked invoice bills. */
export type AdmissionStage = 'Application' | 'Registration';

export function admissionStageOf(items: Array<{ feeItem: { category: string } | null }>): AdmissionStage {
  return items.some((i) => isApplicantFeeCategory(i.feeItem?.category)) ? 'Application' : 'Registration';
}

/** The live registration-fees invoice of an application (an application invoice without an Application fee). */
export function findRegistrationInvoice(db: Pick<Tx, 'invoice'>, applicationId: string) {
  return db.invoice.findFirst({
    where: { applicationId, status: { not: 'Cancelled' }, invoiceItems: { none: APPLICATION_ITEM } },
    select: { id: true, invoiceNumber: true, totalAmountEtb: true, status: true },
    orderBy: { issuedAt: 'asc' },
  });
}

/**
 * The Registration and Enrollment fees an admitted applicant owes before registration, from the approved
 * tariff in force today for the admission's academic year (grade-specific and school-wide items, as for
 * enrollment billing). Empty when the tariff has none: then there is nothing to pay at this stage.
 */
export async function registrationFeeItemsFor(
  db: Pick<Tx, 'feeVersion' | 'academicYear' | 'admissionCampaign'>,
  app: Pick<FeeApplication, 'campaignId' | 'targetGradeId'>,
  asOf: Date = new Date(),
) {
  const campaign = app.campaignId
    ? await db.admissionCampaign.findUnique({ where: { id: app.campaignId }, select: { academicYearId: true } })
    : null;
  const academicYearId =
    campaign?.academicYearId ?? (await db.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } }))?.id ?? null;
  if (!academicYearId) return null;
  const version = await loadEffectiveFeeVersion(db, academicYearId, asOf);
  if (!version) return null;
  const items = version.feeItems.filter(
    (fi) =>
      ADMISSION_REGISTRATION_CATEGORIES.has(fi.category.toLowerCase()) &&
      (!fi.gradeId || fi.gradeId === app.targetGradeId) &&
      Number(fi.amountEtb) > 0,
  );
  return { version, items };
}

/**
 * Returns the application's registration-fees invoice, creating it from the approved tariff when it does
 * not exist yet; null when the tariff has no Registration or Enrollment fee. Takes the invoicing lock.
 */
export async function ensureRegistrationInvoiceTx(tx: Tx, app: FeeApplication) {
  await lockInvoicing(tx);
  const existing = await findRegistrationInvoice(tx, app.id);
  if (existing) return { ...existing, created: false };
  const fees = await registrationFeeItemsFor(tx, app);
  if (!fees || fees.items.length === 0) return null;
  const invoice = await createInvoiceWithObligations(tx, {
    feeVersion: { id: fees.version.id, periodCount: fees.version.periodCount, effectiveFrom: fees.version.effectiveFrom },
    applicationId: app.id,
    periodLabel: 'Registration fees',
    // Registration and Enrollment are one-time fees whatever the tariff flag says.
    items: fees.items.map((fi) => ({
      id: fi.id,
      category: fi.category,
      description: fi.description,
      amountEtb: fi.amountEtb,
      isRecurringPeriodized: false,
      dueDate: fi.dueDate,
    })),
  });
  return {
    id: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    totalAmountEtb: invoice.totalAmountEtb,
    status: invoice.status,
    created: true,
  };
}

export interface RegistrationFeeStatus {
  /** True when the tariff has registration fees or an invoice was issued for them. */
  required: boolean;
  /** True when nothing is left to pay (paid, waived, or nothing required). */
  cleared: boolean;
  invoiceId: string | null;
  invoiceNumber: string | null;
  totalEtb: number;
  paidEtb: number;
  outstandingEtb: number;
  status: string;
}

/** Where an application stands on its registration fees, from the database. */
export async function registrationFeeStatus(
  db: Pick<Tx, 'invoice' | 'feeVersion' | 'academicYear' | 'admissionCampaign'>,
  app: Pick<FeeApplication, 'id' | 'campaignId' | 'targetGradeId'>,
): Promise<RegistrationFeeStatus> {
  const invoice = await findRegistrationInvoice(db, app.id);
  if (invoice) {
    const f = await invoiceOutstandingTx(db, invoice.id);
    const outstanding = f?.outstanding ?? 0;
    return {
      required: true,
      cleared: outstanding <= 0.009,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      totalEtb: round2(Number(invoice.totalAmountEtb)),
      paidEtb: f?.paid ?? 0,
      outstandingEtb: outstanding,
      status: outstanding <= 0.009 ? 'Paid' : (f?.paid ?? 0) > 0 ? 'PartiallyPaid' : 'Unpaid',
    };
  }
  const fees = await registrationFeeItemsFor(db, app);
  const total = round2((fees?.items ?? []).reduce((sum, fi) => sum + Number(fi.amountEtb), 0));
  return {
    required: total > 0,
    cleared: total <= 0,
    invoiceId: null,
    invoiceNumber: null,
    totalEtb: total,
    paidEtb: 0,
    outstandingEtb: total,
    status: total > 0 ? 'NotInvoiced' : 'NotRequired',
  };
}
