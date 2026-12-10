import { Prisma } from '@prisma/client';
import { Errors } from '@mafed/shared';
import { registrationFeeStatus } from './admission-fee.js';
import {
  ADMISSION_ONLY_CATEGORIES,
  createInvoiceWithObligations,
  feeKey,
  invoiceFigures,
  loadEffectiveFeeVersion,
  lockInvoicing,
  round2,
} from './invoice-builder.js';

/**
 * Billing of enrolled and returning students, shared by registration (new and transfer students),
 * returning re-enrollment and Finance's billing desk.
 *
 * - Fees come from the approved tariff in force for the academic year (effective-dated).
 * - Application and Registration fees are admission fees: never billed to an enrollment or a returning case.
 * - A fee already invoiced to the same enrollment (or returning case) on a live invoice is never billed again,
 *   also when a later tariff version re-creates it (same category, label and grade).
 */

type Tx = Prisma.TransactionClient;

type TariffItem = {
  id: string;
  category: string;
  description: string | null;
  gradeId: string | null;
  amountEtb: Prisma.Decimal;
  isRecurringPeriodized: boolean;
  dueDate?: Date | null;
};

function enrollmentItems(items: TariffItem[], gradeId: string) {
  return items.filter(
    (i) => (!i.gradeId || i.gradeId === gradeId) && !ADMISSION_ONLY_CATEGORIES.has(i.category.toLowerCase()) && Number(i.amountEtb) > 0,
  );
}

async function alreadyBilled(tx: Tx, where: Prisma.InvoiceWhereInput) {
  const billed = await tx.invoiceItem.findMany({
    where: { invoice: { ...where, status: { not: 'Cancelled' } } },
    select: { feeItemId: true, feeItem: { select: { category: true, description: true, gradeId: true } } },
    take: 500,
  });
  const ids = new Set(billed.map((b) => b.feeItemId));
  const keys = new Set(billed.map((b) => feeKey(b.feeItem)));
  return (i: TariffItem) => ids.has(i.id) || keys.has(feeKey(i));
}

/**
 * Bills an enrollment for every fee of the tariff in force not yet invoiced to it. Returns null when there is
 * no approved tariff for the year or nothing is left to bill. The caller decides whether that is an error.
 */
export async function billEnrollmentFeesTx(tx: Tx, studentEnrollmentId: string, asOf: Date = new Date()) {
  await lockInvoicing(tx);
  const enrollment = await tx.studentEnrollment.findUnique({
    where: { id: studentEnrollmentId },
    select: { id: true, academicYearId: true, gradeId: true },
  });
  if (!enrollment) return null;
  const version = await loadEffectiveFeeVersion(tx, enrollment.academicYearId, asOf);
  if (!version) return null;
  const isBilled = await alreadyBilled(tx, { studentEnrollmentId: enrollment.id });
  const toBill = enrollmentItems(version.feeItems, enrollment.gradeId).filter((i) => !isBilled(i));
  if (toBill.length === 0) return null;
  const invoice = await createInvoiceWithObligations(tx, {
    feeVersion: { id: version.id, periodCount: version.periodCount, effectiveFrom: version.effectiveFrom },
    studentEnrollmentId: enrollment.id,
    items: toBill,
  });
  return { invoice, feeVersionId: version.id, feeItemIds: toBill.map((i) => i.id) };
}

/**
 * Bills an enrollment that has just been committed (its own transaction, after the enrollment exists), for
 * the enrollment paths that do not bill inside their own flow (reactivation, Excel import). Never throws:
 * a billing problem never undoes the enrollment, and the fee distribution sweep retries it.
 */
export async function billEnrollmentAfterCommit(
  db: { $transaction: <T>(fn: (tx: Tx) => Promise<T>, options?: { timeout?: number }) => Promise<T> },
  studentEnrollmentId: string,
  onError?: (message: string) => void,
) {
  try {
    return await db.$transaction((tx) => billEnrollmentFeesTx(tx, studentEnrollmentId), { timeout: 30000 });
  } catch (err: any) {
    onError?.(String(err?.message ?? err).slice(0, 200));
    return null;
  }
}

/**
 * After registration, the applicant's admission invoices (application fee, registration fees) and their
 * payments belong to the new student: linked to the enrollment so the student and guardian see them, and so
 * the Enrollment fee paid at admission is not billed again for that year.
 */
export async function linkAdmissionInvoicesTx(tx: Tx, applicationId: string, studentEnrollmentId: string, studentId: string) {
  const linked = await tx.invoice.updateMany({
    where: { applicationId, studentEnrollmentId: null },
    data: { studentEnrollmentId },
  });
  await tx.payment.updateMany({ where: { applicationId, studentId: null }, data: { studentId } });
  return linked.count;
}

// ---------------------------------------------------------------------------------------------------
// Returning students (WF-03): re-enrollment fees are paid before the Registrar confirms.
// ---------------------------------------------------------------------------------------------------

export function findReturningInvoice(db: Pick<Tx, 'invoice'>, returningCaseId: string) {
  return db.invoice.findFirst({
    where: { returningCaseId, status: { not: 'Cancelled' } },
    select: { id: true, invoiceNumber: true, totalAmountEtb: true, status: true, feeVersionId: true },
    orderBy: { issuedAt: 'asc' },
  });
}

/**
 * The returning case's invoice, created from the tariff in force for the case's academic year and target
 * grade when it does not exist yet: the year's Enrollment fee and the recurring fees, never the Application
 * or Registration fee. Null when the tariff has nothing to bill. Takes the invoicing lock.
 */
export async function ensureReturningInvoiceTx(
  tx: Tx,
  input: { returningCaseId: string; studentId: string; academicYearId: string; gradeId: string },
) {
  await lockInvoicing(tx);
  const existing = await findReturningInvoice(tx, input.returningCaseId);
  if (existing) return { ...existing, created: false };
  const version = await loadEffectiveFeeVersion(tx, input.academicYearId);
  if (!version) return null;
  // Fees already invoiced for this student in this year (an enrollment that exists already) are not billed twice.
  const yearEnrollment = await tx.studentEnrollment.findUnique({
    where: { ic_02_unique_student_year: { studentId: input.studentId, academicYearId: input.academicYearId } },
    select: { id: true },
  });
  const isBilled = yearEnrollment ? await alreadyBilled(tx, { studentEnrollmentId: yearEnrollment.id }) : () => false;
  const toBill = enrollmentItems(version.feeItems, input.gradeId).filter((i) => !isBilled(i));
  if (toBill.length === 0) return null;
  const invoice = await createInvoiceWithObligations(tx, {
    feeVersion: { id: version.id, periodCount: version.periodCount, effectiveFrom: version.effectiveFrom },
    returningCaseId: input.returningCaseId,
    items: toBill,
  });
  return {
    id: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    totalAmountEtb: invoice.totalAmountEtb,
    status: invoice.status,
    feeVersionId: version.id,
    created: true,
  };
}

export interface ReturningClearance {
  invoiceId: string | null;
  invoiceNumber: string | null;
  totalEtb: number;
  paidEtb: number;
  outstandingEtb: number;
  /** What must be settled before the Registrar confirms: the first period (Enrollment fee + first month). */
  requiredNowEtb: number;
  cleared: boolean;
}

/**
 * Finance clearance of a returning student (the school's existing rule: the first tuition period is paid
 * before re-enrollment is confirmed). The first period carries the one-time Enrollment fee too.
 */
export async function returningClearance(db: Pick<Tx, 'invoice'>, returningCaseId: string): Promise<ReturningClearance> {
  const inv = await db.invoice.findFirst({
    where: { returningCaseId, status: { not: 'Cancelled' } },
    select: {
      id: true,
      invoiceNumber: true,
      status: true,
      totalAmountEtb: true,
      monthlyObligations: { select: { periodNo: true, amountDue: true, amountAllocated: true, status: true }, orderBy: { periodNo: 'asc' } },
      adjustments: { select: { adjustmentType: true, amountEtb: true }, take: 50 },
    },
    orderBy: { issuedAt: 'asc' },
  });
  if (!inv) return { invoiceId: null, invoiceNumber: null, totalEtb: 0, paidEtb: 0, outstandingEtb: 0, requiredNowEtb: 0, cleared: false };
  const f = invoiceFigures(inv);
  const first = inv.monthlyObligations[0];
  const firstLeft = first && first.status !== 'Adjusted' ? round2(Math.max(0, Number(first.amountDue) - Number(first.amountAllocated))) : 0;
  return {
    invoiceId: inv.id,
    invoiceNumber: inv.invoiceNumber,
    totalEtb: f.original,
    paidEtb: f.paid,
    outstandingEtb: f.outstanding,
    requiredNowEtb: Math.min(firstLeft, f.outstanding),
    cleared: firstLeft <= 0.009 || f.outstanding <= 0.009,
  };
}

/** On confirmation the returning invoice also belongs to the new enrollment (portal, billing de-duplication). */
export async function linkReturningInvoicesTx(tx: Tx, returningCaseId: string, studentEnrollmentId: string) {
  const linked = await tx.invoice.updateMany({
    where: { returningCaseId, studentEnrollmentId: null },
    data: { studentEnrollmentId },
  });
  return linked.count;
}

/** Application finance statuses that satisfy finance gate 1 (C-21): verified, or no fee charged. */
export const APPLICATION_FEE_CLEARED_STATUSES = ['Verified', 'NotRequired'];

/**
 * Finance gates 1 and 2 (C-21) for every path that turns an applicant into a student: the application fee is
 * verified (or not charged) and the registration fees of the approved tariff are paid or waived. Throws 409.
 */
export async function assertAdmissionFeesCleared(
  db: Parameters<typeof registrationFeeStatus>[0],
  app: { id: string; campaignId: string | null; targetGradeId: string | null; financeStatus: string | null },
) {
  if (!APPLICATION_FEE_CLEARED_STATUSES.includes(app.financeStatus ?? '')) {
    throw Errors.illegalState(
      'The application fee is not verified. The applicant pays it online or Finance verifies the bank payment first.',
      'APPLICATION_FEE_UNPAID',
    );
  }
  const fees = await registrationFeeStatus(db, app);
  if (!fees.cleared) {
    throw Errors.illegalState(
      `Registration fees are not paid: ${fees.outstandingEtb.toFixed(2)} ETB outstanding${fees.invoiceNumber ? ` on ${fees.invoiceNumber}` : ''}. ` +
        'Register the applicant from the Registrar desk once Finance shows them paid or waived.',
      'REGISTRATION_FEES_UNPAID',
    );
  }
  return fees;
}

/**
 * Finance clearance (WF-03) for every path that re-enrolls a returning student: a returning case for that
 * academic year whose re-enrollment invoice is cleared. Returns the case, so its invoice can be linked.
 */
export async function assertReturningCleared(
  db: Pick<Tx, 'returningCase' | 'invoice'>,
  studentId: string,
  academicYearId: string,
) {
  const retCase = await db.returningCase.findFirst({
    where: { studentId, academicYearId, status: { not: 'Enrolled' } },
    select: { id: true, caseCode: true, financeCleared: true },
    orderBy: { createdAt: 'desc' },
  });
  if (!retCase) {
    throw Errors.illegalState(
      'Open a returning case for this student and academic year first: Finance bills and clears re-enrollment there.',
      'RETURNING_CASE_REQUIRED',
    );
  }
  const clearance = await returningClearance(db, retCase.id);
  if (!retCase.financeCleared && !clearance.cleared) {
    throw Errors.illegalState(
      `Finance clearance is required before re-enrollment (${retCase.caseCode}: ${clearance.requiredNowEtb.toFixed(2)} ETB due now).`,
      'FINANCE_CLEARANCE_REQUIRED',
    );
  }
  return retCase;
}

/**
 * The registration (and application) fee is for new applicants only. Invoices issued to enrolled students under
 * the earlier yearly-registration rule that hold nothing but such fees, with no money received and no online
 * payment open, are cancelled (kept, never deleted) with an audit record; anything with money on it stays for
 * Finance to handle with a refund or an adjustment. Idempotent; returns the invoice numbers it cancelled.
 */
export async function retireApplicantFeeInvoicesOfStudents(
  prisma: Pick<Prisma.TransactionClient, 'invoice'> & { $transaction: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T> },
  audit: { log: (entry: any, tx?: Tx) => Promise<void> } | undefined,
  actorUserId: string | null = null,
): Promise<string[]> {
  const candidates = await prisma.invoice.findMany({
    where: {
      status: { in: ['Issued', 'Overdue'] },
      applicationId: null,
      OR: [{ studentEnrollmentId: { not: null } }, { returningCaseId: { not: null } }],
      // Only invoices the checks below would actually cancel, so the periodic sweep does not re-lock and
      // re-read the same ineligible invoices every time: registration/application lines only, nothing
      // allocated, no payment received or still open.
      AND: [
        { invoiceItems: { some: { feeItem: { category: { in: ['Registration', 'Application', 'registration', 'application'] } } } } },
        { invoiceItems: { none: { feeItem: { category: { notIn: ['Registration', 'Application', 'registration', 'application'] } } } } },
        { monthlyObligations: { none: { amountAllocated: { gt: 0 } } } },
        { payments: { none: { status: { in: ['Verified', 'Allocated', 'Receipted', 'Initiated', 'Pending'] } } } },
      ],
    },
    select: { id: true },
    take: 500,
  });
  const cancelled: string[] = [];
  for (const { id } of candidates) {
    const done = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM invoice WHERE id = ${id}::uuid FOR UPDATE`;
      const inv = await tx.invoice.findUnique({
        where: { id },
        select: {
          invoiceNumber: true,
          status: true,
          invoiceItems: { select: { feeItem: { select: { category: true } } } },
          monthlyObligations: { select: { amountAllocated: true } },
          payments: { select: { status: true } },
        },
      });
      if (!inv || !['Issued', 'Overdue'].includes(inv.status)) return null;
      if (!inv.invoiceItems.every((i) => ADMISSION_ONLY_CATEGORIES.has(String(i.feeItem?.category ?? '').toLowerCase()))) return null;
      if (inv.monthlyObligations.some((o) => Number(o.amountAllocated) > 0)) return null;
      if (inv.payments.some((p) => ['Verified', 'Allocated', 'Receipted', 'Initiated', 'Pending'].includes(p.status))) return null;
      await tx.invoice.update({ where: { id }, data: { status: 'Cancelled' } });
      await audit?.log(
        {
          actorUserId: actorUserId ?? undefined,
          action: 'INVOICE_CANCELLED',
          entityType: 'Invoice',
          entityId: id,
          details: {
            invoiceNumber: inv.invoiceNumber,
            reason: 'The registration fee applies to new applicants only; enrolled students are not charged it.',
            automatic: actorUserId === null,
          },
        },
        tx,
      );
      return inv.invoiceNumber;
    });
    if (done) cancelled.push(done);
  }
  return cancelled;
}
