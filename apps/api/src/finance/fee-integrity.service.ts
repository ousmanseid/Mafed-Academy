import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { ChapaPaymentService } from './chapa/chapa-payment.service.js';
import {
  ADMISSION_ONLY_CATEGORIES,
  BILLABLE_FEE_VERSION_STATUSES,
  dedupeFeeItems,
  feeItemLabel,
  feeKey,
  invoiceFigures,
  PAYMENT_FIGURE_SELECT,
  round2,
} from './invoice-builder.js';
import { ensureApplicationInvoiceTx } from './admission-fee.js';

type Tx = Prisma.TransactionClient;

/** Online attempts that may still be paid at Chapa: checked with Chapa before an invoice is touched. */
const OPEN_ONLINE = ['Initiated', 'Pending'];
const MONEY_STATUSES = ['Verified', 'Allocated', 'Receipted'];

export type IntegrityIssueKind = 'DuplicateFeeLine' | 'RegistrationFeeOnStudent';

export interface IntegrityInvoiceIssue {
  kind: IntegrityIssueKind;
  invoiceId: string;
  invoiceNumber: string;
  status: string;
  payer: string;
  applicationNumber: string | null;
  totalEtb: number;
  /** What the invoice should have been: one line per fee (0 for a student's registration-only invoice). */
  correctEtb: number;
  paidEtb: number;
  outstandingEtb: number;
  openOnlinePayments: number;
  lines: Array<{ label: string; amountEtb: number; duplicate: boolean }>;
  /** What Finance can do: cancel (and reissue for an applicant), or refund/adjust because money was received. */
  resolution: 'CancelAndReissue' | 'Cancel' | 'RefundOrAdjust';
}

/**
 * Finds and repairs fee records that break the billing rules:
 * - a published tariff with two lines for one fee (older data, before one fee per identity was enforced);
 * - a live invoice that bills one fee twice (made from such a tariff);
 * - an enrolled student's invoice carrying the applicant registration fee.
 *
 * The report is read-only. Resolving is a Finance action with a reason and an audit record: open online
 * payments are first verified with Chapa; an invoice with money on it is never cancelled (it needs a refund or an
 * adjustment); otherwise it is cancelled (kept, never deleted) and an applicant gets a new invoice with the
 * correct single fee.
 */
@Injectable()
export class FeeIntegrityService {
  private readonly logger = new Logger(FeeIntegrityService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly chapa: ChapaPaymentService,
  ) { }

  async report() {
    const [versions, invoices] = await Promise.all([
      this.prisma.feeVersion.findMany({
        where: { status: { in: BILLABLE_FEE_VERSION_STATUSES } },
        select: {
          id: true,
          name: true,
          versionNo: true,
          status: true,
          academicYearId: true,
          feeItems: { select: { id: true, category: true, description: true, gradeId: true, amountEtb: true, dueDate: true, createdAt: true, isRecurringPeriodized: true } },
        },
        take: 200,
      }),
      this.findInvoiceIssues(),
    ]);
    const tariffs = versions
      .map((v) => {
        const { items, duplicates } = dedupeFeeItems(v.feeItems);
        return {
          feeVersionId: v.id,
          name: v.name,
          versionNo: v.versionNo,
          status: v.status,
          duplicates: duplicates.map((d) => ({
            feeItemId: d.id,
            label: feeItemLabel(d),
            amountEtb: round2(Number(d.amountEtb)),
            keptFeeItemId: items.find((i) => feeKey(i) === feeKey(d))?.id ?? null,
          })),
        };
      })
      .filter((t) => t.duplicates.length > 0);

    return {
      tariffs,
      invoices,
      totals: {
        tariffsWithDuplicates: tariffs.length,
        invoices: invoices.length,
        overchargedEtb: round2(invoices.reduce((s, i) => s + Math.max(0, i.totalEtb - i.correctEtb), 0)),
        needRefundOrAdjustment: invoices.filter((i) => i.resolution === 'RefundOrAdjust').length,
      },
    };
  }

  private async findInvoiceIssues(onlyIds?: string[]): Promise<IntegrityInvoiceIssue[]> {
    // Fast pre-filter in PostgreSQL so a clean ledger avoids loading thousands of nested invoices into Node.
    let candidateIds = onlyIds;
    if (!candidateIds && typeof (this.prisma as any).$queryRaw === 'function') {
      const admissionCats = [...ADMISSION_ONLY_CATEGORIES];
      const flagged = await this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT DISTINCT inv.id::text AS id
          FROM invoice inv
          JOIN invoice_item ii ON ii.invoice_id = inv.id
          LEFT JOIN fee_item fi ON fi.id = ii.fee_item_id
         WHERE inv.status <> 'Cancelled'
           AND (
             (
               inv.application_id IS NULL
               AND (inv.student_enrollment_id IS NOT NULL OR inv.returning_case_id IS NOT NULL)
               AND LOWER(COALESCE(fi.category, '')) = ANY(${admissionCats}::text[])
             )
             OR EXISTS (
               SELECT 1
                 FROM invoice_item ii2
                 LEFT JOIN fee_item fi2 ON fi2.id = ii2.fee_item_id
                WHERE ii2.invoice_id = inv.id
                  AND ii2.id <> ii.id
                  AND (
                    (fi.id IS NOT NULL AND fi2.id IS NOT NULL AND (
                      fi.id = fi2.id
                      OR (
                        LOWER(COALESCE(fi.category, '')) = LOWER(COALESCE(fi2.category, ''))
                        AND COALESCE(fi.grade_id::text, '') = COALESCE(fi2.grade_id::text, '')
                        AND (LOWER(COALESCE(fi.category, '')) <> 'other' OR LOWER(TRIM(COALESCE(fi.description, ''))) = LOWER(TRIM(COALESCE(fi2.description, ''))))
                      )
                    ))
                    OR (fi.id IS NULL AND fi2.id IS NULL AND ii.description = ii2.description)
                  )
             )
           )
         LIMIT 5000`;
      candidateIds = flagged.map((r) => r.id);
      if (candidateIds.length === 0) return [];
    }

    const rows = await this.prisma.invoice.findMany({
      where: {
        status: { not: 'Cancelled' },
        ...(candidateIds ? { id: { in: candidateIds } } : {}),
      },
      select: {
        id: true,
        invoiceNumber: true,
        status: true,
        totalAmountEtb: true,
        applicationId: true,
        studentEnrollmentId: true,
        returningCaseId: true,
        invoiceItems: {
          select: {
            description: true,
            amountEtb: true,
            feeItem: { select: { id: true, category: true, description: true, gradeId: true, dueDate: true, createdAt: true, isRecurringPeriodized: true } },
          },
        },
        feeVersion: { select: { periodCount: true } },
        monthlyObligations: { select: { amountDue: true, amountAllocated: true, status: true } },
        adjustments: { select: { adjustmentType: true, amountEtb: true }, take: 50 },
        payments: { select: PAYMENT_FIGURE_SELECT, take: 50 },
      },
      take: 5000,
    });
    const issues: Array<IntegrityInvoiceIssue & { _applicationId: string | null; _enrollmentId: string | null; _returningCaseId: string | null }> = [];
    for (const inv of rows) {
      const isStudent = !inv.applicationId && (!!inv.studentEnrollmentId || !!inv.returningCaseId);
      const lines = inv.invoiceItems.map((it) => ({ ...it, key: it.feeItem ? feeKey(it.feeItem) : `line:${it.description}` }));
      const seen = new Set<string>();
      const dupFlags = lines.map((l) => {
        const dup = seen.has(l.key);
        seen.add(l.key);
        return dup;
      });
      const hasDuplicate = dupFlags.some(Boolean);
      const isAdmissionLine = (l: (typeof lines)[number]) => ADMISSION_ONLY_CATEGORIES.has(String(l.feeItem?.category ?? '').toLowerCase());
      // An enrolled student's invoice must not carry the applicant registration fee (alone or with other fees).
      const registrationOnStudent = isStudent && lines.some(isAdmissionLine);
      const registrationOnly = registrationOnStudent && lines.every(isAdmissionLine);
      if (!hasDuplicate && !registrationOnStudent) continue;
      const figures = invoiceFigures(inv);
      const openOnline = inv.payments.filter((p) => OPEN_ONLINE.includes(p.status)).length;
      const moneyReceived = figures.paid > 0 || inv.payments.some((p) => MONEY_STATUSES.includes(p.status));
      const kind: IntegrityIssueKind = registrationOnStudent ? 'RegistrationFeeOnStudent' : 'DuplicateFeeLine';
      // A per-period line (tuition) is stored as one period's amount and billed once per period: start from the
      // invoice total and take away only what is wrong, so the correct amount matches how the invoice was billed.
      const periods = Math.max(1, Number(inv.feeVersion?.periodCount ?? 1));
      const billedFor = (l: (typeof lines)[number]) => Number(l.amountEtb) * (l.feeItem?.isRecurringPeriodized ? periods : 1);
      const wrong = lines.filter((l, i) => dupFlags[i] || (registrationOnStudent && isAdmissionLine(l))).reduce((s, l) => s + billedFor(l), 0);
      const correct = round2(Math.max(0, Number(inv.totalAmountEtb) - wrong));
      issues.push({
        kind,
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        status: inv.status,
        payer: '',
        applicationNumber: null,
        totalEtb: round2(Number(inv.totalAmountEtb)),
        correctEtb: correct,
        paidEtb: figures.paid,
        outstandingEtb: figures.outstanding,
        openOnlinePayments: openOnline,
        lines: lines.map((l, i) => ({ label: l.description, amountEtb: round2(Number(l.amountEtb)), duplicate: dupFlags[i]! })),
        // Cancel only what is wholly wrong and unpaid. An invoice that also bills genuine fees (tuition...) is not
        // rebuilt (that could change its amounts): Finance removes the wrong line with an adjustment.
        resolution:
          moneyReceived || (registrationOnStudent && !registrationOnly) || (isStudent && hasDuplicate)
            ? 'RefundOrAdjust'
            : inv.applicationId && kind === 'DuplicateFeeLine'
              ? 'CancelAndReissue'
              : 'Cancel',
        _applicationId: inv.applicationId,
        _enrollmentId: inv.studentEnrollmentId,
        _returningCaseId: inv.returningCaseId,
      });
    }
    // Who each invoice is for (application number or student ID), in two queries.
    const appIds = issues.map((i) => i._applicationId).filter((x): x is string => !!x);
    const enrIds = issues.map((i) => i._enrollmentId).filter((x): x is string => !!x);
    const [apps, enrollments] = await Promise.all([
      appIds.length
        ? this.prisma.application.findMany({ where: { id: { in: appIds } }, select: { id: true, applicationNumber: true, studentName: true }, take: appIds.length })
        : [],
      enrIds.length
        ? this.prisma.studentEnrollment.findMany({
          where: { id: { in: enrIds } },
          select: { id: true, student: { select: { studentCode: true, person: { select: { firstName: true, lastName: true } } } } },
          take: enrIds.length,
        })
        : [],
    ]);
    const appById = new Map(apps.map((a) => [a.id, a]));
    const enrById = new Map(enrollments.map((e) => [e.id, e]));
    return issues.map(({ _applicationId, _enrollmentId, _returningCaseId, ...issue }) => {
      if (_applicationId) {
        const a = appById.get(_applicationId);
        return { ...issue, applicationNumber: a?.applicationNumber ?? null, payer: a?.studentName || a?.applicationNumber || 'Applicant' };
      }
      const e = _enrollmentId ? enrById.get(_enrollmentId) : undefined;
      const name = e ? [e.student.person?.firstName, e.student.person?.lastName].filter(Boolean).join(' ') : '';
      return { ...issue, payer: e ? `${name || 'Student'} (${e.student.studentCode})` : _returningCaseId ? 'Returning student' : 'Student' };
    });
  }

  /**
   * Finance resolves the listed invoices (from the report). Per invoice: open online payments are verified with
   * Chapa first; money received → left for a refund or adjustment; a payment still open at Chapa → left until it
   * completes or expires; otherwise cancelled with the reason, and an applicant receives a new invoice with the
   * correct single fee. Every step is audited. Safe to run again.
   */
  async resolve(invoiceIds: string[], reason: string, userId: string) {
    const why = String(reason ?? '').trim();
    if (why.length < 10) throw Errors.validation('Give a reason of at least 10 characters.');
    const ids = [...new Set((invoiceIds ?? []).filter((x) => typeof x === 'string'))].slice(0, 200);
    if (ids.length === 0) throw Errors.validation('Choose at least one invoice to resolve.');

    const results: Array<{ invoiceNumber: string; outcome: string; detail: string; newInvoiceNumber?: string }> = [];
    // 1. Ask Chapa about every online attempt on these invoices that may have been paid (each call is bounded by the
    //    client's own timeout), so an invoice with money on it is never cancelled.
    const open = await this.prisma.payment.findMany({
      where: { invoiceId: { in: ids }, provider: 'chapa', status: { in: [...OPEN_ONLINE, 'Timeout'] }, providerReference: { not: null } },
      select: { providerReference: true },
      take: 20 * ids.length,
    });
    for (const p of open) {
      await this.chapa.reconcile(p.providerReference!, 'integrity').catch((err) => {
        this.logger.warn(`Could not check Chapa payment ${p.providerReference}: ${err?.message ?? err}`);
      });
    }
    // 2. Re-read each invoice after those checks and act on it, one transaction per invoice.
    const invoices = new Map(
      (await this.prisma.invoice.findMany({ where: { id: { in: ids } }, select: { id: true, invoiceNumber: true, status: true }, take: ids.length })).map((i) => [
        i.id,
        i,
      ]),
    );
    for (const id of ids) {
      const [issue] = await this.findInvoiceIssues([id]);
      if (!issue) {
        const inv = invoices.get(id);
        results.push({ invoiceNumber: inv?.invoiceNumber ?? id, outcome: 'NoIssue', detail: inv ? `Nothing to fix (invoice is ${inv.status}).` : 'Invoice not found.' });
        continue;
      }
      if (issue.resolution === 'RefundOrAdjust') {
        const over = (issue.totalEtb - issue.correctEtb).toFixed(2);
        results.push({
          invoiceNumber: issue.invoiceNumber,
          outcome: 'NeedsRefundOrAdjustment',
          detail:
            issue.paidEtb > 0
              ? `${issue.paidEtb.toFixed(2)} ETB was received. Record a refund or an adjustment for the ${over} ETB overcharge.`
              : `The invoice also bills other fees. Record an adjustment for the ${over} ETB that is not owed.`,
        });
        continue;
      }
      if (issue.openOnlinePayments > 0) {
        results.push({
          invoiceNumber: issue.invoiceNumber,
          outcome: 'PaymentStillOpen',
          detail: 'An online payment is still open at Chapa. Resolve again once it completes or expires.',
        });
        continue;
      }
      const out = await this.prisma.$transaction(async (tx) => this.cancelAndReissueTx(tx, id, issue, why, userId));
      results.push(out);
    }
    return { results };
  }

  private async cancelAndReissueTx(tx: Tx, invoiceId: string, issue: IntegrityInvoiceIssue, reason: string, userId: string) {
    await tx.$queryRaw`SELECT id FROM invoice WHERE id = ${invoiceId}::uuid FOR UPDATE`;
    const inv = await tx.invoice.findUnique({
      where: { id: invoiceId },
      select: {
        invoiceNumber: true,
        status: true,
        applicationId: true,
        monthlyObligations: { select: { amountAllocated: true } },
        payments: { select: { status: true } },
      },
    });
    if (!inv || inv.status === 'Cancelled' || inv.status === 'Paid') {
      return { invoiceNumber: issue.invoiceNumber, outcome: 'NoIssue', detail: 'The invoice changed meanwhile; nothing was done.' };
    }
    if (inv.monthlyObligations.some((o) => Number(o.amountAllocated) > 0) || inv.payments.some((p) => [...MONEY_STATUSES, ...OPEN_ONLINE].includes(p.status))) {
      return { invoiceNumber: issue.invoiceNumber, outcome: 'NoIssue', detail: 'A payment arrived meanwhile; nothing was cancelled.' };
    }
    await tx.invoice.update({ where: { id: invoiceId }, data: { status: 'Cancelled' } });
    await this.audit.log(
      {
        actorUserId: userId,
        actorCode: 'ACT-07',
        action: 'INVOICE_CANCELLED',
        entityType: 'Invoice',
        entityId: invoiceId,
        details: {
          invoiceNumber: inv.invoiceNumber,
          reason,
          integrityIssue: issue.kind,
          totalEtb: issue.totalEtb,
          correctEtb: issue.correctEtb,
          lines: issue.lines,
        },
      },
      tx,
    );
    let newInvoiceNumber: string | undefined;
    if (inv.applicationId && issue.kind === 'DuplicateFeeLine') {
      const app = await tx.application.findUnique({
        where: { id: inv.applicationId },
        select: { id: true, applicationNumber: true, campaignId: true, targetGradeId: true, submittedAt: true, createdAt: true, studentName: true, paymentInfoJson: true },
      });
      if (app) {
        const fresh = await ensureApplicationInvoiceTx(tx, app);
        newInvoiceNumber = fresh.invoiceNumber;
        await this.audit.log(
          {
            actorUserId: userId,
            actorCode: 'ACT-07',
            action: 'INVOICE_REISSUED',
            entityType: 'Invoice',
            entityId: fresh.id,
            details: { invoiceNumber: fresh.invoiceNumber, replaces: inv.invoiceNumber, applicationNumber: app.applicationNumber, totalEtb: Number(fresh.totalAmountEtb), reason },
          },
          tx,
        );
      }
    }
    return {
      invoiceNumber: issue.invoiceNumber,
      outcome: newInvoiceNumber ? 'CancelledAndReissued' : 'Cancelled',
      detail: newInvoiceNumber
        ? `Cancelled; replaced by ${newInvoiceNumber} for ${issue.correctEtb.toFixed(2)} ETB.`
        : issue.kind === 'RegistrationFeeOnStudent'
          ? 'Cancelled: the registration fee is for new applicants only.'
          : 'Cancelled.',
      ...(newInvoiceNumber ? { newInvoiceNumber } : {}),
    };
  }
}
