/**
 * Browser client for the Finance billing desk (/api/v1/finance/billing/*). Every call goes to the
 * server with `no-store`. `billingShow` additionally keeps the last answer in this tab's memory (dropped at
 * sign-out and after every finance change) to fill a reopened list at once, and always asks the server again.
 */

import { cachedJsonFetch, showThenRefresh } from '@/lib/client-cache';
import { plainMessage } from '@/lib/display-text';

export const ETB = (n: number | null | undefined) =>
  `ETB ${Number(n ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export class BillingError extends Error {
  constructor(message: string, readonly status: number, readonly subCode?: string) {
    super(message);
  }
}

export function unwrap<T>(body: any): T {
  return (body && typeof body === 'object' && 'data' in body ? body.data : body) as T;
}

function errorMessage(body: any, status: number): { message: string; subCode?: string } {
  const e = body?.error ?? body;
  const message =
    (typeof e?.message === 'string' && e.message) ||
    (status === 403 ? 'You do not have permission for this action.' : `Request failed (${status}).`);
  return { message: plainMessage(message), subCode: e?.subCode ?? e?.details?.subCode };
}

type BillingQuery = Record<string, string | number | undefined | null>;

export function billingUrl(path: string, query?: BillingQuery): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  return `/api/v1/finance/billing/${path}${qs.size ? `?${qs}` : ''}`;
}

/** Shows the list as last seen in this tab, then the server's current answer. Rejects when the server refuses. */
export async function billingShow<T>(path: string, query: BillingQuery, show: (data: T) => void): Promise<void> {
  const res = await showThenRefresh<any>(billingUrl(path, query), (body) => show(unwrap<T>(body)), { fresh: true });
  if (!res.ok) throw new BillingError(plainMessage(res.error), res.status ?? 0);
}

export async function billingGet<T>(path: string, query?: BillingQuery): Promise<T> {
  const res = await fetch(billingUrl(path, query), {
    credentials: 'include',
    cache: 'no-store',
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const { message, subCode } = errorMessage(body, res.status);
    throw new BillingError(message, res.status, subCode);
  }
  return unwrap<T>(body);
}

/** Years, grades and fee categories: reused for a minute, so a finance page starts its own reads at once. */
export async function billingReference(): Promise<BillingReference> {
  const res = await cachedJsonFetch<any>('/api/v1/finance/billing/reference', { ttlMs: 60_000 });
  if (!res.ok) throw new BillingError(res.error, 0);
  return unwrap<BillingReference>(res.data);
}

export async function billingPost<T>(path: string, payload: unknown = {}): Promise<T> {
  const res = await fetch(`/api/v1/finance/billing/${path}`, {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const { message, subCode } = errorMessage(body, res.status);
    throw new BillingError(message, res.status, subCode);
  }
  return unwrap<T>(body);
}

export interface BillingReference {
  academicYears: Array<{ id: string; code: string; name: string; isCurrent: boolean; startDate: string; endDate: string }>;
  grades: Array<{ id: string; name: string; gradeNumber: number }>;
  categories: string[];
}

export interface TariffItem {
  id: string;
  category: string;
  description: string | null;
  label: string;
  gradeId: string | null;
  grade: string | null;
  amountEtb: number;
  isRecurringPeriodized: boolean;
  annualAmountEtb: number;
  admissionOnly: boolean;
  /** Payment deadline (YYYY-MM-DD) shown to payers, or null. */
  dueDate?: string | null;
}

export interface Tariff {
  id: string;
  name: string;
  versionNo: number;
  status: string;
  billable: boolean;
  editable: boolean;
  /** Approved by the School Director: the school-wide tariff billed to every eligible payer. */
  published?: boolean;
  deactivatable?: boolean;
  deactivatedAt?: string | null;
  deactivatedBy?: string | null;
  deactivationReason?: string | null;
  academicYearId: string;
  academicYear: string | null;
  periodCount: number;
  effectiveFrom: string;
  proposedBy: string | null;
  proposedByUserId: string;
  approvedBy: string | null;
  approvedAt?: string | null;
  submittedBy?: string | null;
  submittedAt?: string | null;
  rejectedBy?: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  /** Approved versions: InForce (bills today), Scheduled (starts later) or Ended (replaced by a newer one). */
  effectiveState?: 'InForce' | 'Scheduled' | 'Ended' | null;
  effectiveTo?: string | null;
  createdAt: string;
  invoiceCount: number;
  /** Never used for an invoice and not billing now: Finance may delete it permanently. */
  deletable?: boolean;
  /** Why it cannot be deleted (invoices issued, or billing now). */
  deleteBlockedReason?: string | null;
  /** Superseded or Deactivated: listed under Archive. */
  archived?: boolean;
  /** Money on the tariff's live invoices. */
  money?: { liveInvoices: number; billedEtb: number; paidEtb: number; outstandingEtb: number };
  /** Lines repeating another fee of this tariff (older data): never billed; a revision merges them. */
  duplicateFeeItemIds?: string[];
  feeItems: TariffItem[];
}

export interface IntegrityInvoiceIssue {
  kind: 'DuplicateFeeLine' | 'RegistrationFeeOnStudent';
  invoiceId: string;
  invoiceNumber: string;
  status: string;
  payer: string;
  applicationNumber: string | null;
  totalEtb: number;
  correctEtb: number;
  paidEtb: number;
  outstandingEtb: number;
  openOnlinePayments: number;
  lines: Array<{ label: string; amountEtb: number; duplicate: boolean }>;
  resolution: 'CancelAndReissue' | 'Cancel' | 'RefundOrAdjust';
}

export interface IntegrityReport {
  tariffs: Array<{ feeVersionId: string; name: string; versionNo: number; status: string; duplicates: Array<{ feeItemId: string; label: string; amountEtb: number }> }>;
  invoices: IntegrityInvoiceIssue[];
  totals: { tariffsWithDuplicates: number; invoices: number; overchargedEtb: number; needRefundOrAdjustment: number };
}

export interface TariffHistoryEntry {
  id: string;
  action: string;
  at: string;
  by: string | null;
  reason: string | null;
  fee: { category: string; description: string | null; amountEtb: number | null; dueDate?: string | null } | null;
}

export interface InvoiceRow {
  invoiceId: string;
  invoiceNumber: string;
  /**
   * Student: an enrolled student's fees. Admission: an applicant's application fee. Registration: an admitted
   * applicant's registration fees. Re-enrollment: a returning student's fees before the Registrar confirms.
   */
  kind?: 'Student' | 'Admission' | 'Registration' | 'Re-enrollment';
  category?: string;
  applicationNumber?: string | null;
  applicationStatus?: string | null;
  returningCaseCode?: string | null;
  studentId: string | null;
  studentCode: string;
  studentName: string;
  grade: string | null;
  academicYear: string | null;
  tariff: string;
  description: string;
  originalAmountEtb: number;
  discountEtb: number;
  chargesEtb: number;
  amountPaidEtb: number;
  outstandingEtb: number;
  status: string;
  issuedAt: string;
  pendingOnlinePayments: number;
}

export interface InvoiceDetail extends InvoiceRow {
  /** The fixed fee of a transfer request: no discount and no cancelling here. */
  documentFee?: boolean;
  lines: Array<{ description: string; amountEtb: number }>;
  obligations: Array<{ id: string; periodNo: number; label: string; dueDate: string; amountDueEtb: number; amountPaidEtb: number; remainingEtb: number; status: string }>;
  adjustments: Array<{ id: string; adjustmentType: string; amountEtb: number; reason: string; createdAt: string }>;
  payments: Array<{
    paymentId: string;
    provider: string;
    reference: string | null;
    method: string | null;
    amountEtb: number;
    status: string;
    verified: boolean;
    createdAt: string;
    verifiedAt: string | null;
    failureReason: string | null;
    receiptId: string | null;
    receiptNumber: string | null;
  }>;
}

export interface BillingSummary {
  academicYearId: string | null;
  tariffs: Record<string, number>;
  billableFeeItems: number;
  invoices: { total: number; issued: number; unpaid: number; partiallyPaid: number; paid: number; waived: number; cancelled: number; feesAssigned: number };
  amounts: { billedEtb: number; discountsEtb: number; collectedEtb: number; outstandingEtb: number };
  payments: { verifiedRevenueEtb: number; verifiedCount: number; pendingEtb: number; pendingCount: number; failedCount: number };
  chapaTest: { pendingCount: number; pendingEtb: number; verifiedCount: number; verifiedEtb: number; failedCount: number };
  receipts: number;
}

export const INVOICE_STATUS_STYLE: Record<string, string> = {
  Issued: 'bg-amber-50 text-amber-800 border-amber-200',
  PartiallyPaid: 'bg-sky-50 text-sky-800 border-sky-200',
  Paid: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Waived: 'bg-violet-50 text-violet-800 border-violet-200',
  Cancelled: 'bg-slate-100 text-slate-500 border-slate-200',
};

export const INVOICE_STATUS_LABEL: Record<string, string> = {
  Issued: 'Unpaid',
  PartiallyPaid: 'Partially paid',
  Paid: 'Paid',
  Waived: 'Exempted',
  Cancelled: 'Cancelled',
};

export interface ManualPaymentResult {
  paymentId: string;
  receiptId: string;
  receiptNumber: string;
  invoiceNumber: string;
  amountEtb: number;
  outstandingEtb: number;
  invoiceStatus: string;
  outcomes: Array<{ kind: string; applicationNumber?: string; caseCode?: string }>;
}

export interface FinanceReport {
  academicYearId: string | null;
  generatedAt: string;
  totals: {
    billedEtb: number;
    discountsEtb: number;
    collectedEtb: number;
    outstandingEtb: number;
    invoices: number;
    cancelledInvoices: number;
    verifiedRevenueEtb: number;
    refundedEtb: number;
    netRevenueEtb: number;
  };
  byKind: Array<{ key: string; invoices: number; billedEtb: number; discountsEtb: number; collectedEtb: number; outstandingEtb: number }>;
  byGrade: Array<{ key: string; invoices: number; billedEtb: number; discountsEtb: number; collectedEtb: number; outstandingEtb: number }>;
  byInvoiceStatus: Array<{ status: string; count: number }>;
  billedByCategory: Array<{ category: string; billedEtb: number }>;
  collectionsByChannel: Array<{ provider: string; count: number; amountEtb: number }>;
  collectionsByMonth: Array<{ month: string; amountEtb: number }>;
  paymentStates: Array<{ provider: string; status: string; count: number; amountEtb: number }>;
  refunds: Array<{ status: string; count: number; amountEtb: number }>;
}

/** Human labels for invoice kinds (the badge next to the payer). */
export const PROVIDER_LABEL: Record<string, string> = {
  chapa: 'Chapa',
  bank: 'Bank transfer',
  bank_transfer: 'Bank transfer',
  telebirr: 'Telebirr',
  cbebirr: 'CBE Birr',
  mpesa: 'M-Pesa',
  cash: 'Cash',
};

export const INVOICE_KIND_LABEL: Record<string, string> = {
  Student: 'Student',
  Admission: 'Applicant · application fee',
  Registration: 'Applicant · registration fees',
  'Re-enrollment': 'Returning · re-enrollment',
};
