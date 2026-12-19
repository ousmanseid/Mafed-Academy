import { Prisma } from '@prisma/client';

/**
 * An invoice with everything needed to compute its balance and open periods, read in ONE query.
 *
 * Prisma loads each nested relation of a select with its own query, one after the other (fee version,
 * returning case, items, fee items, periods, adjustments, payments: seven round trips). Against a remote
 * database every round trip costs real time, and the payer waits for all of them on the invoice list and
 * inside the locked checkout transaction. This reads the same data with JSON sub-selects in a single
 * statement. The shape matches what the Chapa service selected before (same per-invoice limits, Chapa
 * payments only), so balances are computed by the same code.
 */
export interface InvoiceSnapshot {
  id: string;
  invoiceNumber: string;
  totalAmountEtb: number;
  status: string;
  issuedAt: Date;
  studentEnrollmentId: string | null;
  returningCaseId: string | null;
  applicationId: string | null;
  returningCase: { studentId: string; caseCode: string } | null;
  feeVersion: { academicYearId: string; name: string };
  invoiceItems: Array<{ description: string; amountEtb: number; feeItem: { category: string; dueDate: Date | null } | null }>;
  monthlyObligations: Array<{
    id: string;
    amountDue: number;
    amountAllocated: number;
    status: string;
    dueDate: Date;
    periodNo: number;
    periodLabel: string | null;
  }>;
  adjustments: Array<{ adjustmentType: string; amountEtb: number }>;
  payments: Array<{ amount: number; status: string; providerReference: string | null; createdAt: Date; checkoutUrl: string | null; refundedEtb: number }>;
}

type RawDb = { $queryRaw<T = unknown>(query: Prisma.Sql): Prisma.PrismaPromise<T> };

export interface SnapshotFilter {
  /** Exactly these invoices. */
  invoiceIds?: string[];
  /** Invoices of these enrollments, plus returning-case invoices of these students not yet linked to an enrollment. */
  enrollmentIds?: string[];
  returningStudentIds?: string[];
  excludeCancelled?: boolean;
  limit?: number;
  /** Payments read per invoice (newest first); default 20. */
  paymentLimit?: number;
}

/** `provider` limits the payments read to that gateway; null reads payments of every provider. */
export async function loadInvoiceSnapshots(db: RawDb, provider: string | null, filter: SnapshotFilter): Promise<InvoiceSnapshot[]> {
  const conditions: Prisma.Sql[] = [];
  if (filter.invoiceIds) conditions.push(Prisma.sql`i.id = ANY(${filter.invoiceIds}::uuid[])`);
  if (filter.enrollmentIds || filter.returningStudentIds) {
    conditions.push(Prisma.sql`(i.student_enrollment_id = ANY(${filter.enrollmentIds ?? []}::uuid[])
      OR (i.student_enrollment_id IS NULL AND rc.student_id = ANY(${filter.returningStudentIds ?? []}::uuid[])))`);
  }
  if (filter.excludeCancelled) conditions.push(Prisma.sql`i.status <> 'Cancelled'`);
  if (conditions.length === 0) return [];
  const limit = Math.max(1, Math.min(filter.limit ?? 200, 500));
  const paymentLimit = Math.max(1, Math.min(filter.paymentLimit ?? 20, 200));

  const rows = await db.$queryRaw<any[]>(Prisma.sql`
    SELECT
      i.id, i.invoice_number, i.total_amount_etb::text AS total_amount_etb, i.status, i.issued_at,
      i.student_enrollment_id, i.returning_case_id, i.application_id,
      fv.academic_year_id AS fv_academic_year_id, fv.name AS fv_name,
      rc.student_id AS rc_student_id, rc.case_code AS rc_case_code,
      COALESCE((
        SELECT json_agg(json_build_object(
          'description', ii.description, 'amountEtb', ii.amount_etb::text,
          'category', fi.category, 'dueDate', fi.due_date, 'hasFeeItem', fi.id IS NOT NULL) ORDER BY ii.id)
        FROM (SELECT id, description, amount_etb, fee_item_id FROM invoice_item WHERE invoice_id = i.id ORDER BY id LIMIT 20) ii
        LEFT JOIN fee_item fi ON fi.id = ii.fee_item_id
      ), '[]'::json) AS items,
      COALESCE((
        SELECT json_agg(json_build_object(
          'id', o.id, 'amountDue', o.amount_due::text, 'amountAllocated', o.amount_allocated::text, 'status', o.status,
          'dueDate', o.due_date, 'periodNo', o.period_no, 'periodLabel', o.period_label))
        FROM monthly_obligation o WHERE o.invoice_id = i.id
      ), '[]'::json) AS obligations,
      COALESCE((
        SELECT json_agg(json_build_object('adjustmentType', a.adjustment_type, 'amountEtb', a.amount_etb::text))
        FROM (SELECT adjustment_type, amount_etb FROM adjustment WHERE invoice_id = i.id ORDER BY id LIMIT 50) a
      ), '[]'::json) AS adjustments,
      COALESCE((
        SELECT json_agg(json_build_object(
          'amount', p.amount::text, 'status', p.status, 'providerReference', p.provider_reference,
          'createdAt', p.created_at, 'checkoutUrl', p.checkout_url,
          'refundedEtb', (SELECT COALESCE(SUM(rf.amount_etb), 0)::text FROM refund rf
                          WHERE rf.payment_id = p.id AND rf.status IN ('Approved', 'Processed'))) ORDER BY p.created_at DESC)
        FROM (SELECT id, amount, status, provider_reference, created_at, checkout_url FROM payment
              WHERE invoice_id = i.id AND (${provider}::text IS NULL OR provider = ${provider}::text)
              ORDER BY created_at DESC LIMIT ${paymentLimit}) p
      ), '[]'::json) AS payments
    FROM invoice i
    JOIN fee_version fv ON fv.id = i.fee_version_id
    LEFT JOIN returning_reenrollment_case rc ON rc.id = i.returning_case_id
    WHERE ${Prisma.join(conditions, ' AND ')}
    ORDER BY i.issued_at DESC
    LIMIT ${limit}
  `);

  return rows.map((r) => ({
    id: r.id,
    invoiceNumber: r.invoice_number,
    totalAmountEtb: Number(r.total_amount_etb),
    status: r.status,
    issuedAt: new Date(r.issued_at),
    studentEnrollmentId: r.student_enrollment_id ?? null,
    returningCaseId: r.returning_case_id ?? null,
    applicationId: r.application_id ?? null,
    returningCase: r.rc_student_id ? { studentId: r.rc_student_id, caseCode: r.rc_case_code } : null,
    feeVersion: { academicYearId: r.fv_academic_year_id, name: r.fv_name },
    invoiceItems: (r.items as any[]).map((x) => ({
      description: x.description,
      amountEtb: Number(x.amountEtb),
      feeItem: x.hasFeeItem ? { category: x.category, dueDate: x.dueDate ? new Date(x.dueDate) : null } : null,
    })),
    monthlyObligations: (r.obligations as any[]).map((o) => ({
      id: o.id,
      amountDue: Number(o.amountDue),
      amountAllocated: Number(o.amountAllocated),
      status: o.status,
      dueDate: new Date(o.dueDate),
      periodNo: Number(o.periodNo),
      periodLabel: o.periodLabel ?? null,
    })),
    adjustments: (r.adjustments as any[]).map((a) => ({ adjustmentType: a.adjustmentType, amountEtb: Number(a.amountEtb) })),
    payments: (r.payments as any[]).map((p) => ({
      amount: Number(p.amount),
      status: p.status,
      providerReference: p.providerReference ?? null,
      createdAt: new Date(p.createdAt),
      checkoutUrl: p.checkoutUrl ?? null,
      refundedEtb: Number(p.refundedEtb ?? 0),
    })),
  }));
}
