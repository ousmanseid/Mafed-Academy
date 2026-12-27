import { Prisma } from '@prisma/client';
import { Errors } from '@mafed/shared';

/**
 * Invoice construction shared by every path that bills a student (MOD-10, IC-12).
 *
 * - All invoice creation runs inside one transaction that first takes a transaction-scoped advisory lock,
 *   so invoice numbers are sequential and two concurrent requests cannot bill the same fee item twice.
 * - Amounts always come from the fee items of an approved tariff, never from the caller.
 */

/** Advisory-lock key reserved for invoice creation ("INV" in ASCII + 1). */
const INVOICE_LOCK_KEY = 4_804_169_001;

/**
 * Fee stages (BR-006, C-21):
 * - Registration fee (tariff categories Registration, and Application on older tariffs): paid by a NEW APPLICANT
 *   before the application can be submitted, on the application-fee invoice. Non-refundable, also when the
 *   application is rejected. Never billed to an enrolled student.
 * - Enrollment: paid by the admitted applicant before the Registrar registers them (gate 2), on the registration
 *   invoice of the application. It is also a yearly fee of the school year: every enrolled student of the year is
 *   billed it from the published tariff. A newly admitted student is not billed it twice: the admission invoices
 *   are linked to the new enrollment before the year's fees are billed, and a fee already invoiced to the
 *   enrollment is never billed again.
 * - Everything else (tuition/educational, reinforcement, ...): education fees billed to the student's enrollment.
 */
export const APPLICATION_FEE_CATEGORY = 'application';
/** Tariff categories an applicant pays before submitting the application (the registration fee). */
export const APPLICANT_FEE_CATEGORIES: ReadonlySet<string> = new Set(['application', 'registration']);
export const isApplicantFeeCategory = (category: string | null | undefined) =>
  APPLICANT_FEE_CATEGORIES.has(String(category ?? '').toLowerCase());
/** Tariff categories an admitted applicant pays before registration (gate 2). */
export const ADMISSION_REGISTRATION_CATEGORIES: ReadonlySet<string> = new Set(['enrollment']);
/** Fee categories that only applicants pay, never billed on an enrolled student's invoice. */
export const ADMISSION_ONLY_CATEGORIES: ReadonlySet<string> = APPLICANT_FEE_CATEGORIES;

/**
 * The identity of a fee, the same in every tariff version: its category and the grade it applies to (all grades
 * when none). A tariff holds at most one fee per identity, so changing a fee's amount, name, deadline or billing
 * revises that fee instead of adding a second charge. Only category Other is told apart by its name ("Uniform",
 * "Field trip"), because it groups unrelated fees.
 */
export const feeKey = (i: { category: string; description?: string | null; gradeId?: string | null }) => {
  const category = String(i.category).trim().toLowerCase();
  const name = category === 'other' ? (i.description ?? '').trim().toLowerCase() : '';
  return `${category}|${name}|${i.gradeId ?? ''}`;
};

type FeeLine = { id: string; category: string; description?: string | null; gradeId?: string | null; dueDate?: Date | null; createdAt?: Date };

/**
 * One fee per identity (feeKey). A tariff published before this rule may hold two lines for one fee (for example
 * two "Registration" lines after a fee was renamed by posting it again); only one of them is a real charge.
 * The kept line is the one Finance edited last: the named one, else the one with a deadline, else the newest.
 */
export function dedupeFeeItems<T extends FeeLine>(items: T[]): { items: T[]; duplicates: T[] } {
  const rank = (i: T) => [i.description?.trim() ? 1 : 0, i.dueDate ? 1 : 0, i.createdAt ? new Date(i.createdAt).getTime() : 0];
  const better = (a: T, b: T) => {
    const ra = rank(a);
    const rb = rank(b);
    for (let k = 0; k < ra.length; k++) if (ra[k] !== rb[k]) return ra[k]! > rb[k]!;
    return a.id > b.id;
  };
  const kept = new Map<string, T>();
  const duplicates: T[] = [];
  for (const item of items) {
    const key = feeKey(item);
    const current = kept.get(key);
    if (!current) kept.set(key, item);
    else if (better(item, current)) {
      duplicates.push(current);
      kept.set(key, item);
    } else duplicates.push(item);
  }
  // Keep the tariff's order.
  const keep = new Set([...kept.values()].map((i) => i.id));
  return { items: items.filter((i) => keep.has(i.id)), duplicates };
}

/** Tariff statuses whose fee items may be billed. Approval sets Active; Approved is accepted from older data. */
export const BILLABLE_FEE_VERSION_STATUSES = ['Active', 'Approved'];

export const PERIOD_LABELS: string[] = [
  'Period 1 (Meskerem)',
  'Period 2 (Tikimt)',
  'Period 3 (Hidar)',
  'Period 4 (Tahsas)',
  'Period 5 (Tir)',
  'Period 6 (Yakatit)',
  'Period 7 (Megabit)',
  'Period 8 (Miyazya)',
  'Period 9 (Ginbot)',
  'Period 10 (Sene)',
  'Period 11 (Hamle)',
  'Period 12 (Nehase)',
];

export const round2 = (n: number) => Math.round(n * 100) / 100;

type Tx = Prisma.TransactionClient;

export interface BillableFeeItem {
  id: string;
  category: string;
  description?: string | null;
  amountEtb: Prisma.Decimal | number;
  isRecurringPeriodized: boolean;
  /** Payment deadline set on the tariff (optional). */
  dueDate?: Date | null;
}

export function feeItemLabel(item: { category: string; description?: string | null; isRecurringPeriodized: boolean }): string {
  if (item.category === 'DocumentProcessing' || item.category === 'TranscriptProcessing') return `Document fee: ${item.description?.trim() || 'official document'}`;
  const name = item.description?.trim() ? `${item.category}: ${item.description.trim()}` : item.category;
  return `${name} (${item.isRecurringPeriodized ? 'Monthly' : 'One-time'})`;
}

/** Serialises invoice creation for the rest of the transaction. */
export async function lockInvoicing(tx: Tx): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${INVOICE_LOCK_KEY}::bigint)`;
}

/** Next INV-YYYY-NNNNNN number. Must be called after lockInvoicing in the same transaction. */
export async function nextInvoiceNumber(tx: Tx, now = new Date()): Promise<string> {
  const year = now.getFullYear().toString();
  const pattern = `^INV-${year}-([0-9]{6})$`;
  const rows = await tx.$queryRaw<Array<{ n: number | null }>>`
    SELECT MAX(CAST(substring(invoice_number from ${pattern}) AS integer)) AS n
    FROM invoice WHERE invoice_number LIKE ${`INV-${year}-%`}`;
  const next = Number(rows[0]?.n ?? 0) + 1;
  return `INV-${year}-${next.toString().padStart(6, '0')}`;
}

const RECEIPT_LOCK_KEY = 4804169002;

/**
 * Next RCT-YYYY-NNNNNN number: one past the highest number issued this year, under a transaction-scoped
 * advisory lock so two payments verified at the same moment never draw the same number.
 */
export async function nextReceiptNumber(tx: Tx, now = new Date()): Promise<string> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${RECEIPT_LOCK_KEY}::bigint)`;
  const year = now.getFullYear().toString();
  const pattern = `^RCT-${year}-([0-9]{6})$`;
  const rows = await tx.$queryRaw<Array<{ n: number | null }>>`
    SELECT MAX(CAST(substring(receipt_number from ${pattern}) AS integer)) AS n
    FROM receipt WHERE receipt_number LIKE ${`RCT-${year}-%`}`;
  const next = Number(rows[0]?.n ?? 0) + 1;
  return `RCT-${year}-${next.toString().padStart(6, '0')}`;
}

/** Fee item ids already billed to this enrollment on an invoice that is not cancelled. */
export async function invoicedFeeItemIds(tx: Tx, studentEnrollmentId: string): Promise<Set<string>> {
  const rows = await tx.invoiceItem.findMany({
    where: { invoice: { studentEnrollmentId, status: { not: 'Cancelled' } } },
    select: { feeItemId: true },
    take: 500,
  });
  return new Set(rows.map((r) => r.feeItemId));
}

export interface CreateInvoiceInput {
  feeVersion: { id: string; periodCount: number | null; effectiveFrom: Date };
  /** Exactly one of studentEnrollmentId (an enrolled student) or applicationId (an applicant's admission fee). */
  studentEnrollmentId?: string | null;
  applicationId?: string | null;
  /** A returning student's re-enrollment invoice before the new enrollment exists. */
  returningCaseId?: string | null;
  /** The transfer request whose document fee this is (billed to the enrollment). */
  transferRequestId?: string | null;
  /** The transcript request whose document fee this is (billed to the enrollment). */
  documentRequestId?: string | null;
  items: BillableFeeItem[];
  issuedAt?: Date;
  /** Label of a one-time invoice's single obligation (default: "Application fee" / "One-time fees"). */
  periodLabel?: string;
}

type EffectiveDated = { versionNo: number; status: string; effectiveFrom: Date; effectiveTo: Date | null };

const utcDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/**
 * The tariff in force on `asOf` among one academic year's versions (PR-04: effective-dated).
 * - In force: approved, effectiveFrom <= asOf and not ended; the newest version wins.
 * - Nothing in force yet (a tariff approved ahead of its start date): the one that takes effect first,
 *   so a coming year can be billed in advance.
 * - Every approved version has ended: the newest one, so late billing still uses the last approved fees.
 * Draft, Proposed, Rejected and Superseded versions are never selected.
 */
export function pickEffectiveFeeVersion<T extends EffectiveDated>(versions: T[], asOf: Date = new Date()): T | null {
  const approved = versions.filter((v) => BILLABLE_FEE_VERSION_STATUSES.includes(v.status));
  if (approved.length === 0) return null;
  const day = utcDay(asOf).getTime();
  const newest = (a: T, b: T) => b.versionNo - a.versionNo;
  const inForce = approved.filter(
    (v) => utcDay(new Date(v.effectiveFrom)).getTime() <= day && (!v.effectiveTo || utcDay(new Date(v.effectiveTo)).getTime() >= day),
  );
  if (inForce.length) return inForce.sort(newest)[0]!;
  const upcoming = approved
    .filter((v) => utcDay(new Date(v.effectiveFrom)).getTime() > day)
    .sort((a, b) => new Date(a.effectiveFrom).getTime() - new Date(b.effectiveFrom).getTime() || newest(a, b));
  if (upcoming.length) return upcoming[0]!;
  return approved.sort(newest)[0]!;
}

/** Loads the effective tariff (with its fee items) of an academic year. */
export async function loadEffectiveFeeVersion(
  db: Pick<Tx, 'feeVersion'>,
  academicYearId: string,
  asOf: Date = new Date(),
) {
  const versions = await db.feeVersion.findMany({
    where: { academicYearId, status: { in: BILLABLE_FEE_VERSION_STATUSES } },
    include: { feeItems: true },
    orderBy: { versionNo: 'desc' },
    take: 50,
  });
  const version = pickEffectiveFeeVersion(versions, asOf);
  if (!version) return null;
  // Every billing path reads the tariff here: a duplicated line of an older tariff is never billed twice.
  const { items, duplicates } = dedupeFeeItems(version.feeItems);
  return { ...version, feeItems: items, duplicateFeeItemIds: duplicates.map((d) => d.id) };
}

export interface ApplicationFeeLine {
  feeItemId: string;
  category: string;
  description: string | null;
  amountEtb: number;
  dueDate: Date | null;
}

export interface ApplicationFee {
  /** Total the applicant pays before submitting (every applicant-fee line). */
  amountEtb: number;
  feeVersionId: string;
  feeVersionNo: number;
  feeVersionName: string;
  /** First line's fee item (kept for callers that show one line). */
  feeItemId: string;
  /** Every applicant-fee line: per category, the grade's own line, else the school-wide line. */
  items: ApplicationFeeLine[];
  academicYearId: string;
  periodCount: number;
  effectiveFrom: Date;
  gradeSpecific: boolean;
  /** Payment deadline set on the tariff, if any. */
  dueDate: Date | null;
}

/**
 * The registration fee an applicant pays before submitting: from the approved tariff in force for the admission
 * year, every Registration line for the grade (school-wide and the grade's own), plus the Application line of
 * older tariffs (the grade's own, else the school-wide one). Null when the tariff has none.
 */
export async function resolveApplicationFee(
  db: Pick<Tx, 'feeVersion' | 'academicYear'>,
  input: { academicYearId?: string | null; gradeId?: string | null; asOf?: Date },
): Promise<ApplicationFee | null> {
  const academicYearId =
    input.academicYearId ?? (await db.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } }))?.id ?? null;
  if (!academicYearId) return null;
  const version = await loadEffectiveFeeVersion(db, academicYearId, input.asOf);
  return version ? applicationFeeOf(version, academicYearId, input.gradeId) : null;
}

/** The registration fee of an already loaded tariff (see resolveApplicationFee). */
export function applicationFeeOf(
  version: NonNullable<Awaited<ReturnType<typeof loadEffectiveFeeVersion>>>,
  academicYearId: string,
  gradeId?: string | null,
): ApplicationFee | null {
  const lines: ApplicationFeeLine[] = [];
  let gradeSpecific = false;
  const positive = version.feeItems.filter((fi) => Number(fi.amountEtb) > 0);
  // Registration: every line that applies to the grade (school-wide lines and the grade's own lines), as billed
  // before; Application (older tariffs): the grade's own line, else the school-wide line.
  const registration = positive.filter(
    (fi) => fi.category.toLowerCase() === 'registration' && (!fi.gradeId || (!!gradeId && fi.gradeId === gradeId)),
  );
  const applicationCandidates = positive.filter((fi) => fi.category.toLowerCase() === APPLICATION_FEE_CATEGORY);
  const application =
    (gradeId ? applicationCandidates.find((fi) => fi.gradeId === gradeId) : undefined) ??
    applicationCandidates.find((fi) => !fi.gradeId);
  for (const item of [...registration, ...(application ? [application] : [])]) {
    if (item.gradeId) gradeSpecific = true;
    lines.push({
      feeItemId: item.id,
      category: item.category,
      description: item.description ?? null,
      amountEtb: round2(Number(item.amountEtb)),
      dueDate: item.dueDate ?? null,
    });
  }
  if (lines.length === 0) return null;
  return {
    amountEtb: round2(lines.reduce((sum, l) => sum + l.amountEtb, 0)),
    feeVersionId: version.id,
    feeVersionNo: version.versionNo,
    feeVersionName: version.name,
    feeItemId: lines[0]!.feeItemId,
    items: lines,
    academicYearId,
    periodCount: version.periodCount,
    effectiveFrom: version.effectiveFrom,
    gradeSpecific,
    dueDate: earliestDue(lines.map((l) => l.dueDate)),
  };
}

const earliestDue = (dates: Array<Date | null>): Date | null => {
  const valid = dates.filter((d): d is Date => !!d);
  return valid.length ? new Date(Math.min(...valid.map((d) => new Date(d).getTime()))) : null;
};

const earliest = (dates: Array<Date | null | undefined>): Date | null => {
  const valid = dates.filter((d): d is Date => !!d && !Number.isNaN(new Date(d).getTime())).map((d) => new Date(d));
  return valid.length ? new Date(Math.min(...valid.map((d) => d.getTime()))) : null;
};

/** Same day of month `offset` months later, clamped to the month's last day (31 Jan + 1 = 28/29 Feb). */
function addMonthsUtc(d: Date, offset: number): Date {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + offset;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last)));
}

/**
 * Due date of each invoice period.
 * - Payment deadlines on the tariff win: a recurring fee's deadline is the first period's due date and later
 *   periods fall due on the same day of the following months; a one-time fee's deadline is the due date of
 *   the period that carries it (period 1), never later than the recurring schedule's first date.
 * - Without deadlines: monthly fees fall due on the 5th of each month from the tariff start; a one-time-only
 *   invoice is due on the 5th of the first month that is not already past.
 */
export function planDueDates(input: {
  periods: number;
  hasRecurring: boolean;
  effectiveFrom: Date;
  issuedAt: Date;
  recurringDeadline?: Date | null;
  oneTimeDeadline?: Date | null;
}): Date[] {
  const { periods, hasRecurring, effectiveFrom: start, issuedAt: today } = input;
  if (!hasRecurring && input.oneTimeDeadline) return [utcDay(input.oneTimeDeadline)];
  const base = hasRecurring || start > today ? start : today;
  const dates = Array.from({ length: periods }, (_, idx) => {
    if (hasRecurring && input.recurringDeadline) return addMonthsUtc(utcDay(input.recurringDeadline), idx);
    const dueDate = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + idx, 5));
    if (!hasRecurring && dueDate < today) dueDate.setUTCMonth(dueDate.getUTCMonth() + 1);
    return dueDate;
  });
  if (hasRecurring && input.oneTimeDeadline && utcDay(input.oneTimeDeadline) < dates[0]!) dates[0] = utcDay(input.oneTimeDeadline);
  return dates;
}

/**
 * Creates the invoice, its lines and its obligations. Recurring items are billed once per period;
 * one-time items fall due in the first period. An invoice with only one-time items has one obligation.
 * The caller must hold the invoicing lock and must have checked for duplicates.
 */
export async function createInvoiceWithObligations(tx: Tx, input: CreateInvoiceInput) {
  if (input.items.length === 0) throw Errors.validation('Select at least one fee to invoice.', undefined, 'NO_FEE_ITEMS');
  if ([input.studentEnrollmentId, input.applicationId, input.returningCaseId].filter(Boolean).length !== 1) {
    throw Errors.validation('An invoice is billed to exactly one enrollment, application or returning case.', undefined, 'INVOICE_TARGET');
  }
  const periodCount = Math.min(Math.max(input.feeVersion.periodCount ?? 10, 1), 12);
  let oneTime = 0;
  let monthly = 0;
  for (const item of input.items) {
    const amt = Number(item.amountEtb);
    if (!(amt > 0)) throw Errors.validation(`Fee item ${item.category} has no positive amount.`, undefined, 'INVALID_FEE_AMOUNT');
    if (item.isRecurringPeriodized) monthly += amt;
    else oneTime += amt;
  }
  oneTime = round2(oneTime);
  monthly = round2(monthly);
  const periods = monthly > 0 ? periodCount : 1;
  const total = round2(oneTime + monthly * (monthly > 0 ? periodCount : 0));

  const invoiceNumber = await nextInvoiceNumber(tx, input.issuedAt);
  const invoice = await tx.invoice.create({
    data: {
      invoiceNumber,
      feeVersionId: input.feeVersion.id,
      studentEnrollmentId: input.studentEnrollmentId ?? null,
      applicationId: input.applicationId ?? null,
      returningCaseId: input.returningCaseId ?? null,
      transferRequestId: input.transferRequestId ?? null,
      documentRequestId: input.documentRequestId ?? null,
      totalAmountEtb: new Prisma.Decimal(total.toFixed(2)),
      currency: 'ETB',
      status: 'Issued',
    },
  });

  await tx.invoiceItem.createMany({
    data: input.items.map((item) => ({
      invoiceId: invoice.id,
      feeItemId: item.id,
      description: feeItemLabel(item),
      amountEtb: new Prisma.Decimal(Number(item.amountEtb).toFixed(2)),
    })),
  });

  const dueDates = planDueDates({
    periods,
    hasRecurring: monthly > 0,
    effectiveFrom: new Date(input.feeVersion.effectiveFrom),
    issuedAt: input.issuedAt ?? new Date(),
    recurringDeadline: earliest(input.items.filter((i) => i.isRecurringPeriodized).map((i) => i.dueDate)),
    oneTimeDeadline: earliest(input.items.filter((i) => !i.isRecurringPeriodized).map((i) => i.dueDate)),
  });
  await tx.monthlyObligation.createMany({
    data: Array.from({ length: periods }, (_, idx) => {
      const period = idx + 1;
      const dueDate = dueDates[idx]!;
      const amount = period === 1 ? round2(monthly + oneTime) : monthly;
      return {
        invoiceId: invoice.id,
        periodNo: period,
        periodLabel: input.periodLabel && monthly === 0
          ? input.periodLabel
          : input.applicationId
          ? 'Application fee'
          : monthly > 0
            ? (PERIOD_LABELS[period - 1] ?? `Period ${period}`)
            : 'One-time fees',
        dueDate,
        amountDue: new Prisma.Decimal(amount.toFixed(2)),
        amountAllocated: new Prisma.Decimal(0),
        status: 'Unpaid',
      };
    }),
  });
  const obligations = await tx.monthlyObligation.findMany({
    where: { invoiceId: invoice.id },
    orderBy: { periodNo: 'asc' },
    take: 12,
  });
  return { ...invoice, monthlyObligations: obligations, totalAmountEtbNumber: total };
}

/**
 * Row-locks invoices until the transaction ends. Everything that changes a period's amounts holds the lock of its
 * invoice BEFORE reading them; otherwise two payments (or a payment and a refund or discount) both start from the
 * old balance and one is lost. Order: payment first, then invoices, always by id, so two writers never block
 * each other.
 */
export async function lockInvoicesTx(tx: Tx, which: { invoiceId: string } | { obligationIds: string[] } | { paymentId: string }) {
  if (typeof (tx as any).$queryRaw !== 'function') return;
  const match =
    'invoiceId' in which
      ? Prisma.sql`i.id = ${which.invoiceId}::uuid`
      : 'obligationIds' in which
        ? Prisma.sql`i.id IN (SELECT mo.invoice_id FROM monthly_obligation mo WHERE mo.id = ANY(${which.obligationIds}::uuid[]))`
        : Prisma.sql`(i.id IN (SELECT mo.invoice_id FROM payment_allocation pa JOIN monthly_obligation mo ON mo.id = pa.obligation_id
                               WHERE pa.payment_id = ${which.paymentId}::uuid)
                      OR i.id = (SELECT p.invoice_id FROM payment p WHERE p.id = ${which.paymentId}::uuid))`;
  await tx.$queryRaw(Prisma.sql`SELECT i.id FROM invoice i WHERE ${match} ORDER BY i.id FOR UPDATE`);
}

/**
 * Saves the amount (due or allocated) and status of the periods a payment, discount or refund touches. Several
 * periods are written with one statement, all or none.
 */
export async function saveObligationsTx(
  tx: Tx,
  field: 'amountDue' | 'amountAllocated',
  rows: Array<{ id: string; amount: number; status: string }>,
) {
  if (rows.length === 0) return;
  if (rows.length === 1) {
    const [r] = rows;
    await tx.monthlyObligation.update({ where: { id: r!.id }, data: { [field]: new Prisma.Decimal(r!.amount.toFixed(2)), status: r!.status } });
    return;
  }
  const column = field === 'amountDue' ? Prisma.sql`amount_due` : Prisma.sql`amount_allocated`;
  const values = Prisma.join(rows.map((r) => Prisma.sql`(${r.id}::uuid, ${r.amount.toFixed(2)}::numeric, ${r.status}::text)`));
  const saved = await tx.$executeRaw(Prisma.sql`
    UPDATE monthly_obligation mo SET ${column} = v.amount, status = v.status
    FROM (VALUES ${values}) AS v(id, amount, status)
    WHERE mo.id = v.id`);
  if (saved !== rows.length) throw Errors.conflict('A period of this invoice no longer exists. Reload and try again.', 'OBLIGATION_MISSING');
}

export type ReductionKind = 'Credit' | 'Waiver';

/**
 * Lowers what is still owed on an invoice (discount = Credit, exemption = Waiver) by reducing the unpaid
 * part of its obligations, latest period first. Money already allocated is never touched. Records an
 * append-only Adjustment row. Returns the amount actually applied.
 */
export async function applyReduction(
  tx: Tx,
  input: { invoiceId: string; obligationId?: string | null; kind: ReductionKind; amountEtb: number; reason: string; approvedByUserId: string },
) {
  await tx.$queryRaw`SELECT id FROM invoice WHERE id = ${input.invoiceId}::uuid FOR UPDATE`;
  const invoice = await tx.invoice.findUnique({
    where: { id: input.invoiceId },
    select: {
      id: true,
      status: true,
      monthlyObligations: {
        select: { id: true, periodNo: true, amountDue: true, amountAllocated: true, status: true },
        orderBy: { periodNo: 'desc' },
        take: 24,
      },
    },
  });
  if (!invoice) throw Errors.notFound(`Invoice ${input.invoiceId} not found.`);
  if (invoice.status === 'Cancelled') throw Errors.conflict('A cancelled invoice cannot be adjusted.', 'INVOICE_CANCELLED');

  let targets = invoice.monthlyObligations.filter((o) => o.status !== 'Adjusted');
  if (input.obligationId) {
    targets = targets.filter((o) => o.id === input.obligationId);
    if (targets.length === 0) throw Errors.validation('Monthly obligation does not belong to specified invoice.', undefined, 'OBLIGATION_MISMATCH');
  }
  const outstanding = round2(targets.reduce((s, o) => s + Math.max(0, Number(o.amountDue) - Number(o.amountAllocated)), 0));
  if (outstanding <= 0) throw Errors.conflict('Nothing is outstanding on this invoice.', 'NOTHING_OUTSTANDING');
  const amount = round2(input.amountEtb);
  if (amount > outstanding) {
    throw Errors.validation(
      `The ${input.kind === 'Waiver' ? 'exemption' : 'discount'} (${amount.toFixed(2)} ETB) exceeds the outstanding balance (${outstanding.toFixed(2)} ETB).`,
      undefined,
      'REDUCTION_EXCEEDS_BALANCE',
    );
  }

  // Plan the cuts first (at most 12 periods), then write them together.
  let left = amount;
  const cuts: Array<{ id: string; amountDue: number; status: string }> = [];
  for (const o of targets) {
    if (left <= 0) break;
    const due = Number(o.amountDue);
    const allocated = Number(o.amountAllocated);
    const open = round2(due - allocated);
    if (open <= 0) continue;
    const cut = round2(Math.min(open, left));
    const newDue = round2(due - cut);
    cuts.push({ id: o.id, amountDue: newDue, status: newDue <= 0 ? 'Adjusted' : allocated >= newDue ? 'Paid' : allocated > 0 ? 'PartiallyPaid' : 'Unpaid' });
    left = round2(left - cut);
  }
  await saveObligationsTx(tx, 'amountDue', cuts.map((c) => ({ id: c.id, amount: c.amountDue, status: c.status })));

  const adjustment = await tx.adjustment.create({
    data: {
      invoiceId: invoice.id,
      obligationId: input.obligationId ?? null,
      adjustmentType: input.kind,
      amountEtb: new Prisma.Decimal(amount.toFixed(2)),
      reason: input.reason,
      approvedByUserId: input.approvedByUserId,
    },
  });
  await refreshInvoiceStatusTx(tx, invoice.id);
  return adjustment;
}

/** Payment states that mean the school has verified the money. Pending, failed or quarantined money never counts. */
export const SETTLED_PAYMENT_STATUSES = ['Verified', 'Allocated', 'Receipted'];

/** Refund states whose money has left the school (approved; 'Processed' = paid out to the payer). */
export const TAKEN_BACK_REFUND_STATUSES = ['Approved', 'Processed'];

/** A payment as invoice figures need it. Refunds (or a pre-summed `refundedEtb`) matter only for obligation-less invoices. */
export interface PaymentFigure {
  amount: Prisma.Decimal | number;
  status: string;
  refundedEtb?: number | null;
  refunds?: Array<{ amountEtb: Prisma.Decimal | number; status: string }>;
}

function refundedOf(p: PaymentFigure): number {
  if (p.refundedEtb != null) return Number(p.refundedEtb);
  return (p.refunds ?? []).filter((r) => TAKEN_BACK_REFUND_STATUSES.includes(r.status)).reduce((s, r) => s + Number(r.amountEtb), 0);
}

/** Prisma select for invoice payments, carrying the refunds `invoiceFigures` subtracts. */
export const PAYMENT_FIGURE_SELECT = {
  amount: true,
  status: true,
  refunds: { where: { status: { in: TAKEN_BACK_REFUND_STATUSES } }, select: { amountEtb: true, status: true } },
} as const;

/** Invoice-level figures from its obligations and adjustments. */

export function invoiceFigures(inv: {
  status?: string;
  totalAmountEtb: Prisma.Decimal | number;
  monthlyObligations: Array<{ amountDue: Prisma.Decimal | number; amountAllocated: Prisma.Decimal | number; status: string }>;
  adjustments?: Array<{ adjustmentType: string; amountEtb: Prisma.Decimal | number }>;
  payments?: Array<PaymentFigure>;
}) {
  const original = round2(Number(inv.totalAmountEtb));
  const reductions = round2(
    (inv.adjustments ?? []).filter((a) => a.adjustmentType !== 'Debit').reduce((s, a) => s + Number(a.amountEtb), 0),
  );
  const charges = round2(
    (inv.adjustments ?? []).filter((a) => a.adjustmentType === 'Debit').reduce((s, a) => s + Number(a.amountEtb), 0),
  );
  if (inv.monthlyObligations.length === 0) {
    // Older invoices without period obligations: verified payments linked to the invoice are what was paid.
    // An approved partial refund leaves the payment settled but takes that money back, so it is subtracted here.
    // A fully refunded payment is 'Refunded' (not settled) and is already left out: its refunds are not subtracted
    // a second time.
    const paid = round2(
      (inv.payments ?? [])
        .filter((p) => SETTLED_PAYMENT_STATUSES.includes(p.status))
        .reduce((s, p) => s + Math.max(0, Number(p.amount) - refundedOf(p)), 0),
    );
    const net = round2(original - reductions + charges);
    const outstanding = inv.status === 'Paid' || inv.status === 'Cancelled' ? 0 : round2(Math.max(0, net - paid));
    return { original, reductions, charges, paid, outstanding };
  }
  const paid = round2(inv.monthlyObligations.reduce((s, o) => s + Number(o.amountAllocated), 0));
  const outstanding = round2(
    inv.monthlyObligations.filter((o) => o.status !== 'Adjusted').reduce((s, o) => s + Math.max(0, Number(o.amountDue) - Number(o.amountAllocated)), 0),
  );
  return { original, reductions, charges, paid, outstanding };
}

export function derivedInvoiceStatus(current: string, f: { paid: number; outstanding: number; reductions: number }): string {
  if (current === 'Cancelled') return 'Cancelled';
  if (f.outstanding <= 0) return f.paid > 0 ? 'Paid' : f.reductions > 0 ? 'Waived' : 'Paid';
  return f.paid > 0 ? 'PartiallyPaid' : 'Issued';
}

export async function refreshInvoiceStatusTx(tx: Tx, invoiceId: string) {
  const inv = await tx.invoice.findUnique({
    where: { id: invoiceId },
    select: {
      status: true,
      totalAmountEtb: true,
      monthlyObligations: { select: { amountDue: true, amountAllocated: true, status: true } },
      adjustments: { select: { adjustmentType: true, amountEtb: true } },
    },
  });
  if (!inv || inv.status === 'Cancelled' || inv.monthlyObligations.length === 0) return;
  const next = derivedInvoiceStatus(inv.status, invoiceFigures(inv));
  if (next !== inv.status) await tx.invoice.update({ where: { id: invoiceId }, data: { status: next } });
}

/**
 * Status of an invoice without period obligations after a refund was approved on one of its payments. Such an
 * invoice has no allocations to reverse, so its status is derived from the settled payments net of approved
 * refunds (the stored 'Paid' status is ignored, since it is what the refund changes). Invoices with obligations
 * are left to refreshInvoiceStatusTx.
 */
export async function refreshRefundedInvoiceTx(tx: Tx, invoiceId: string) {
  const inv = await tx.invoice.findUnique({
    where: { id: invoiceId },
    select: {
      status: true,
      totalAmountEtb: true,
      monthlyObligations: { select: { amountDue: true, amountAllocated: true, status: true }, take: 1 },
      adjustments: { select: { adjustmentType: true, amountEtb: true } },
      payments: { select: PAYMENT_FIGURE_SELECT, take: 200 },
    },
  });
  if (!inv || inv.status === 'Cancelled' || inv.monthlyObligations.length > 0) return null;
  const f = invoiceFigures({ ...inv, status: undefined });
  const next = derivedInvoiceStatus(inv.status, f);
  if (next !== inv.status) await tx.invoice.update({ where: { id: invoiceId }, data: { status: next } });
  return next;
}
