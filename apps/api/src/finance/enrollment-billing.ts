import { Prisma } from '@prisma/client';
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

type TariffItem = { id: string; category: string; description: string | null; gradeId: string | null; amountEtb: Prisma.Decimal; isRecurringPeriodized: boolean };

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
