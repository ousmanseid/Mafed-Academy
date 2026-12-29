import { EpochCache } from '../common/epoch-cache.js';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { RealtimeService } from '../events/realtime.service.js';
import { Prisma } from '@prisma/client';
import { Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { FeeVersionService, tariffDeleteBlocker } from './fee-version.service.js';
import { FeeItemService } from './fee-item.service.js';
import { BILLABLE_ENROLLMENT_STATUSES, MonthlyObligationService } from './monthly-obligation.service.js';
import {
  ADMISSION_ONLY_CATEGORIES,
  BILLABLE_FEE_VERSION_STATUSES,
  dedupeFeeItems,
  derivedInvoiceStatus,
  feeItemLabel,
  feeKey,
  invoiceFigures,
  PAYMENT_FIGURE_SELECT,
  type PaymentFigure,
  loadEffectiveFeeVersion,
  pickEffectiveFeeVersion,
  SETTLED_PAYMENT_STATUSES,
  round2,
} from './invoice-builder.js';
import { admissionStageOf } from './admission-fee.js';
import { recordManualInvoicePaymentTx } from './manual-payment.js';
import { announceDocumentFeePaid, assertNotDocumentFee, DOCUMENT_FEE_INVOICE, NOT_DOCUMENT_FEES } from './document-fee.js';

/** Every billed party: enrolled students, applicants (admission stages) and returning students before confirmation. */
const BILLED_TARGETS: Prisma.InvoiceWhereInput[] = [
  // Document fees have their own page and totals (student-exit).
  { studentEnrollmentId: { not: null }, transferRequestId: null, documentRequestId: null },
  { applicationId: { not: null } },
  { returningCaseId: { not: null } },
];

/** Payments of school fees: everything except the document fees. */
const NOT_FOR_DOCUMENTS = { NOT: { invoice: { is: DOCUMENT_FEE_INVOICE } } } satisfies Prisma.PaymentWhereInput;

/** One reporting channel per payment method: the same method was stored as e.g. "bank" and "bank_transfer". */
function channelOf(provider: string | null | undefined): string {
  const p = String(provider ?? 'unknown').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (p === 'bank' || p.startsWith('bank_')) return 'bank';
  if (p === 'cbe_birr' || p === 'cbebirr') return 'cbebirr';
  return p;
}

const SETTLED = ['Verified', 'Allocated', 'Receipted'];
const PENDING = ['Initiated', 'Pending', 'Timeout'];
const FAILED = ['Failed', 'Reversed', 'Duplicate'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface InvoiceListQuery {
  status?: string;
  /** Only invoices issued from this tariff. */
  feeVersionId?: string;
  academicYearId?: string;
  gradeId?: string;
  q?: string;
  take?: number;
  skip?: number;
}

const personName = (p?: { firstName?: string | null; middleName?: string | null; lastName?: string | null } | null) =>
  p ? [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ') : '';

/**
 * Finance billing desk (ACT-07): tariffs to invoices, invoice ledger and dashboard figures.
 * Every figure is read from the database; nothing is estimated or cached across users.
 */
@Injectable()
export class FeeBillingService {
  private readonly logger = new Logger(FeeBillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly feeVersions: FeeVersionService,
    private readonly feeItems: FeeItemService,
    private readonly obligations: MonthlyObligationService,
    @Optional() private readonly realtime?: RealtimeService,
  ) { }

  /**
   * Finance posts one fee (for example "Registration fee 800 ETB, all grades") for the School Director's
   * approval. A tariff holds all of the year's fees and publishing one replaces the one in force, so the change
   * goes into a revision that starts with every fee already published; that revision is submitted at once.
   *
   * A fee is identified by its category and grade (feeKey). When the published tariff already has that fee, the
   * revision CHANGES it (amount, name, deadline, billing) instead of adding a second charge; otherwise the fee is
   * added. Nothing is billed before the Director approves; invoices already issued keep their amounts.
   */
  async postFee(
    dto: {
      academicYearId?: string;
      category: string;
      description?: string;
      gradeId?: string;
      amountEtb: number;
      dueDate?: string | null;
      isRecurringPeriodized?: boolean;
    },
    userId: string,
  ) {
    const yearId =
      dto.academicYearId ||
      (await this.prisma.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } }))?.id;
    if (!yearId) throw Errors.validation('Choose the academic year of the fee: no current academic year is set.');
    const description = dto.description?.trim() || null;
    const fee = { category: dto.category, description, gradeId: dto.gradeId || null };
    return this.reviseTariff(yearId, userId, async (draft, published) => {
      const key = feeKey(fee);
      const current = published?.feeItems.find((i) => feeKey(i) === key);
      const target = current ? draft.feeItems.find((i) => feeKey(i) === key) : undefined;
      if (current && target) {
        const oneTime = ['application', 'registration', 'enrollment'].includes(String(dto.category).toLowerCase());
        const recurring = oneTime ? false : dto.isRecurringPeriodized === true;
        const currentDue = current.dueDate ? current.dueDate.toISOString().slice(0, 10) : null;
        // A blank name or deadline keeps the fee's current one (the Edit action can clear them).
        const name = description ?? (current.description?.trim() || null);
        const due = dto.dueDate ? dto.dueDate : currentDue;
        const unchanged =
          round2(Number(current.amountEtb)) === round2(Number(dto.amountEtb)) &&
          (current.description?.trim() || null) === name &&
          currentDue === due &&
          current.isRecurringPeriodized === recurring;
        if (unchanged) {
          throw Errors.conflict(
            `This fee is already published with these details (${feeItemLabel(current)}, ${Number(current.amountEtb).toLocaleString('en-US')} ETB).`,
            'FEE_UNCHANGED',
          );
        }
        const item = await this.feeItems.updateFeeItem(
          target.id,
          { amountEtb: Number(dto.amountEtb), description: name, dueDate: due, isRecurringPeriodized: recurring },
          userId,
        );
        return {
          action: 'revised' as const,
          feeItem: item,
          previous: {
            amountEtb: round2(Number(current.amountEtb)),
            description: current.description,
            dueDate: current.dueDate ? current.dueDate.toISOString().slice(0, 10) : null,
          },
        };
      }
      const item = await this.feeItems.createFeeItem(
        {
          feeVersionId: draft.id,
          category: dto.category as any,
          description: description ?? undefined,
          gradeId: dto.gradeId || undefined,
          amountEtb: Number(dto.amountEtb),
          dueDate: dto.dueDate ?? undefined,
          isRecurringPeriodized: dto.isRecurringPeriodized,
        },
        userId,
      );
      return { action: 'added' as const, feeItem: item, previous: null };
    });
  }

  /**
   * Finance changes (or removes) one fee of the tariff. On a Draft or Rejected tariff the fee is edited in place.
   * On a published tariff the change goes into a revision for the School Director, exactly like postFee: the
   * same fee is revised, never duplicated, and issued invoices keep their amounts.
   */
  async reviseFee(
    feeItemId: string,
    change: { amountEtb?: number; description?: string | null; dueDate?: string | null; remove?: boolean },
    userId: string,
  ) {
    const item = await this.prisma.feeItem.findUnique({
      where: { id: feeItemId },
      include: { feeVersion: { select: { id: true, status: true, academicYearId: true } } },
    });
    if (!item) throw Errors.notFound('Fee not found.');
    const status = item.feeVersion.status;
    if (['Draft', 'Rejected'].includes(status)) {
      if (change.remove) return { action: 'removed' as const, ...(await this.feeItems.deleteFeeItem(feeItemId, userId)) };
      return { action: 'edited' as const, feeItem: await this.feeItems.updateFeeItem(feeItemId, change, userId) };
    }
    if (status === 'Proposed') {
      throw Errors.conflict('This tariff is waiting for the School Director. Change it after the decision.', 'TARIFF_AWAITING_APPROVAL');
    }
    if (!BILLABLE_FEE_VERSION_STATUSES.includes(status)) {
      throw Errors.conflict(`A ${status} tariff cannot be changed.`, 'TARIFF_LOCKED');
    }
    return this.reviseTariff(item.feeVersion.academicYearId, userId, async (draft, published) => {
      if (published?.id !== item.feeVersionId) {
        throw Errors.conflict('This fee is not in the tariff in force. Refresh the page and change the current fee.', 'FEE_NOT_IN_FORCE');
      }
      const target = draft.feeItems.find((i) => feeKey(i) === feeKey(item));
      if (!target) throw Errors.notFound('Fee not found in the revision.');
      if (change.remove) {
        await this.feeItems.deleteFeeItem(target.id, userId);
        return { action: 'removed' as const, feeItem: null, previous: { amountEtb: round2(Number(item.amountEtb)), description: item.description } };
      }
      const updated = await this.feeItems.updateFeeItem(target.id, change, userId);
      return {
        action: 'revised' as const,
        feeItem: updated,
        previous: {
          amountEtb: round2(Number(item.amountEtb)),
          description: item.description,
          dueDate: item.dueDate ? item.dueDate.toISOString().slice(0, 10) : null,
        },
      };
    });
  }

  /**
   * Creates a revision of the year's tariff in force (one line per fee), applies `change` to it and submits it
   * to the School Director. Refused while another revision waits for the Director. The revision is removed again
   * when the change is refused, so a failed edit leaves nothing behind.
   */
  private async reviseTariff<R extends { action: string; feeItem: unknown; previous: unknown }>(
    yearId: string,
    userId: string,
    change: (
      draft: { id: string; feeItems: Array<{ id: string; category: string; description: string | null; gradeId: string | null }> },
      published: Awaited<ReturnType<typeof loadEffectiveFeeVersion>>,
    ) => Promise<R>,
  ) {
    const [pending, year, published] = await Promise.all([
      this.prisma.feeVersion.findFirst({
        where: { academicYearId: yearId, status: 'Proposed' },
        select: { name: true, versionNo: true },
      }),
      this.prisma.academicYear.findUnique({ where: { id: yearId }, select: { name: true } }),
      loadEffectiveFeeVersion(this.prisma, yearId),
    ]);
    if (pending) {
      throw Errors.conflict(
        `"${pending.name}" (v${pending.versionNo}) is waiting for the School Director's decision. Make this change once it is approved or rejected, so neither change replaces the other.`,
        'TARIFF_AWAITING_APPROVAL',
      );
    }
    if (!year) throw Errors.notFound('Academic year not found.');
    const draft = await this.feeVersions.proposeFeeVersion(
      {
        academicYearId: yearId,
        name: published?.name ?? `School fees ${year.name}`,
        effectiveFrom: published?.effectiveFrom ?? (undefined as unknown as string),
        periodCount: published?.periodCount ?? 10,
        copyFromFeeVersionId: published?.id,
      },
      userId,
    );
    try {
      const draftItems = await this.prisma.feeItem.findMany({
        where: { feeVersionId: draft.id },
        select: { id: true, category: true, description: true, gradeId: true },
        take: 500,
      });
      const out = await change({ id: draft.id, feeItems: draftItems }, published);
      const submitted = await this.feeVersions.submitFeeVersion(draft.id, userId);
      return {
        ...out,
        feeVersion: submitted,
        basedOn: published ? { id: published.id, name: published.name, versionNo: published.versionNo } : null,
      };
    } catch (err) {
      // The change was refused (invalid amount, duplicate, a concurrent revision...): remove the revision made for it.
      await this.prisma.feeVersion.deleteMany({ where: { id: draft.id, status: 'Draft' } });
      throw err;
    }
  }

  /** Permanently deletes a tariff no invoice uses and that is not billing now (see FeeVersionService.deleteUnusedFeeVersion). */
  deleteTariff(feeVersionId: string, userId: string) {
    return this.feeVersions.deleteUnusedFeeVersion(feeVersionId, userId);
  }

  /** Academic years and grades for the billing forms. */
  async reference() {
    const [years, grades] = await Promise.all([
      this.prisma.academicYear.findMany({
        select: { id: true, code: true, name: true, isCurrent: true, startDate: true, endDate: true },
        orderBy: { startDate: 'desc' },
        take: 20,
      }),
      this.prisma.grade.findMany({
        where: { isActive: true },
        select: { id: true, name: true, gradeNumber: true },
        orderBy: { gradeNumber: 'asc' },
        take: 50,
      }),
    ]);
    return { academicYears: years, grades, categories: [...this.feeItemsCategories()] };
  }

  private feeItemsCategories() {
    return (FeeItemService as unknown as { ALLOWED_CATEGORIES: string[] }).ALLOWED_CATEGORIES;
  }

  /** Tariffs (fee versions) with their items, academic year and how many invoices use each. */
  async listTariffs(academicYearId?: string) {
    const where: Prisma.FeeVersionWhereInput = { ...NOT_DOCUMENT_FEES, ...(academicYearId ? { academicYearId } : {}) };
    const [versions, grades, years] = await Promise.all([
      this.prisma.feeVersion.findMany({
        where,
        include: { feeItems: { orderBy: [{ category: 'asc' }, { createdAt: 'asc' }] }, _count: { select: { invoices: true } } },
        orderBy: [{ createdAt: 'desc' }],
        take: 100,
      }),
      this.prisma.grade.findMany({ select: { id: true, name: true }, take: 100 }),
      this.prisma.academicYear.findMany({ select: { id: true, name: true, code: true }, take: 100 }),
    ]);
    const gradeById = new Map(grades.map((g) => [g.id, g.name]));
    const yearById = new Map(years.map((y) => [y.id, y]));
    // The version each year bills today (effective-dated), and the workflow steps from the audit log.
    const effectiveByYear = new Map<string, string | undefined>();
    for (const yid of new Set(versions.map((v) => v.academicYearId))) {
      effectiveByYear.set(yid, pickEffectiveFeeVersion(versions.filter((v) => v.academicYearId === yid))?.id);
    }
    const versionIds = versions.map((v) => v.id);
    const stepActions = ['FEE_VERSION_SUBMITTED', 'FEE_VERSION_REJECTED', 'FEE_VERSION_APPROVED'];
    const versionUserIds = [
      ...new Set(versions.flatMap((v) => [v.proposedByUserId, v.approvedByUserId, v.deactivatedByUserId].filter(Boolean) as string[])),
    ];
    // Workflow steps, money and the people named by either are read together (names of step actors are resolved in SQL).
    const [steps, moneyRows, users] = versions.length
      ? await Promise.all([
        this.prisma.auditLog.findMany({
          where: { targetEntity: 'FeeVersion', targetId: { in: versionIds }, action: { in: stepActions } },
          select: { targetId: true, action: true, actorUserId: true, reason: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 1000,
        }),
        this.tariffMoney(versionIds),
        this.prisma.$queryRaw<Array<{ id: string; username: string; firstName: string | null; lastName: string | null }>>`
          SELECT ua.id::text AS id, ua.username, p.first_name AS "firstName", p.last_name AS "lastName"
            FROM user_account ua LEFT JOIN person p ON p.id = ua.person_id
           WHERE ua.id = ANY(${versionUserIds}::uuid[])
              OR ua.id IN (SELECT al.actor_user_id FROM audit_log al
                            WHERE al.target_entity = 'FeeVersion' AND al.target_id = ANY(${versionIds}::text[])
                              AND al.action = ANY(${stepActions}::text[]))`,
      ])
      : [[], [], []];
    const lastStep = (id: string, action: string) => steps.find((st) => st.targetId === id && st.action === action);
    // Money per tariff from its live (not cancelled) invoices, computed as the invoice screens compute it.
    const money = new Map<string, { liveInvoices: number; billedEtb: number; paidEtb: number; outstandingEtb: number }>();
    for (const r of moneyRows) {
      money.set(r.fee_version_id, {
        liveInvoices: Number(r.live),
        billedEtb: round2(Number(r.billed)),
        paidEtb: round2(Number(r.paid)),
        outstandingEtb: round2(Number(r.outstanding)),
      });
    }
    const userName = new Map(users.map((u) => [u.id, personName(u) || u.username]));
    const today = new Date();
    return versions.map((v) => {
      const submitted = lastStep(v.id, 'FEE_VERSION_SUBMITTED');
      const rejected = v.status === 'Rejected' ? lastStep(v.id, 'FEE_VERSION_REJECTED') : undefined;
      const approved = lastStep(v.id, 'FEE_VERSION_APPROVED');
      const isApproved = BILLABLE_FEE_VERSION_STATUSES.includes(v.status);
      const billable = isApproved && effectiveByYear.get(v.academicYearId) === v.id;
      const effectiveState = !isApproved
        ? null
        : billable
          ? new Date(v.effectiveFrom) > today
            ? 'Scheduled'
            : 'InForce'
          : new Date(v.effectiveFrom) > today
            ? 'Scheduled'
            : 'Ended';
      return {
        id: v.id,
        name: v.name,
        versionNo: v.versionNo,
        status: v.status,
        billable,
        effectiveState,
        editable: ['Draft', 'Rejected'].includes(v.status),
        /** Published = approved by the School Director; billed to every eligible applicant and student. */
        published: isApproved,
        deactivatable: isApproved,
        deactivatedAt: v.deactivatedAt,
        deactivatedBy: v.deactivatedByUserId ? userName.get(v.deactivatedByUserId) ?? null : null,
        deactivationReason: v.deactivationReason,
        academicYearId: v.academicYearId,
        academicYear: yearById.get(v.academicYearId)?.name ?? null,
        periodCount: v.periodCount,
        effectiveFrom: v.effectiveFrom,
        effectiveTo: v.effectiveTo,
        proposedBy: userName.get(v.proposedByUserId) ?? null,
        proposedByUserId: v.proposedByUserId,
        approvedBy: v.approvedByUserId ? userName.get(v.approvedByUserId) ?? null : null,
        approvedAt: approved?.createdAt ?? null,
        submittedBy: submitted?.actorUserId ? userName.get(submitted.actorUserId) ?? null : null,
        submittedAt: submitted?.createdAt ?? null,
        rejectedBy: rejected?.actorUserId ? userName.get(rejected.actorUserId) ?? null : null,
        rejectedAt: rejected?.createdAt ?? null,
        rejectionReason: rejected?.reason ?? null,
        createdAt: v.createdAt,
        invoiceCount: v._count.invoices,
        /** Any tariff never used for an invoice and not billing now can be deleted permanently. */
        deletable: tariffDeleteBlocker(v.status, v._count.invoices) === null,
        deleteBlockedReason: tariffDeleteBlocker(v.status, v._count.invoices),
        /** Replaced or withdrawn: shown under Archive, never billed again. */
        archived: ['Superseded', 'Deactivated'].includes(v.status),
        money: money.get(v.id) ?? { liveInvoices: 0, billedEtb: 0, paidEtb: 0, outstandingEtb: 0 },
        /** Lines that repeat another fee of this tariff (older tariffs): never billed; a revision merges them. */
        duplicateFeeItemIds: dedupeFeeItems(v.feeItems).duplicates.map((d) => d.id),
        feeItems: v.feeItems.map((i) => ({
          id: i.id,
          category: i.category,
          description: i.description,
          label: feeItemLabel(i),
          gradeId: i.gradeId,
          grade: i.gradeId ? gradeById.get(i.gradeId) ?? null : null,
          amountEtb: round2(Number(i.amountEtb)),
          isRecurringPeriodized: i.isRecurringPeriodized,
          annualAmountEtb: round2(Number(i.amountEtb) * (i.isRecurringPeriodized ? v.periodCount : 1)),
          admissionOnly: ADMISSION_ONLY_CATEGORIES.has(i.category.toLowerCase()),
          dueDate: i.dueDate ? i.dueDate.toISOString().slice(0, 10) : null,
        })),
      };
    });
  }

  /** Billed, paid and outstanding per tariff from its live (not cancelled) invoices. */
  private tariffMoney(versionIds: string[]) {
    const settled = Prisma.join([...SETTLED_PAYMENT_STATUSES]);
    return this.prisma.$queryRaw<
      Array<{ fee_version_id: string; live: number; billed: number; paid: number; outstanding: number }>
    >`
        WITH inv AS (
          SELECT i.id, i.fee_version_id, i.status, i.total_amount_etb
            FROM invoice i
           WHERE i.fee_version_id = ANY(${versionIds}::uuid[])
             AND i.status <> 'Cancelled'
        ), ob AS (
          SELECT mo.invoice_id, COUNT(*)::int AS n, SUM(mo.amount_allocated) AS paid,
                 SUM(CASE WHEN mo.status <> 'Adjusted' THEN GREATEST(0, mo.amount_due - mo.amount_allocated) ELSE 0 END) AS outst
            FROM monthly_obligation mo JOIN inv ON inv.id = mo.invoice_id
           GROUP BY mo.invoice_id
        ), pay AS (
          SELECT p.invoice_id, SUM(p.amount) AS paid
            FROM payment p JOIN inv ON inv.id = p.invoice_id
           WHERE p.status IN (${settled})
           GROUP BY p.invoice_id
        )
        SELECT inv.fee_version_id::text AS fee_version_id,
               COUNT(*)::int AS live,
               COALESCE(SUM(inv.total_amount_etb), 0)::float AS billed,
               COALESCE(SUM(CASE WHEN ob.n > 0 THEN ob.paid ELSE COALESCE(pay.paid, 0) END), 0)::float AS paid,
               COALESCE(SUM(CASE WHEN ob.n > 0 THEN ob.outst
                                 WHEN inv.status = 'Paid' THEN 0
                                 ELSE GREATEST(0, inv.total_amount_etb - COALESCE(pay.paid, 0)) END), 0)::float AS outstanding
          FROM inv LEFT JOIN ob ON ob.invoice_id = inv.id LEFT JOIN pay ON pay.invoice_id = inv.id
         GROUP BY inv.fee_version_id`;
  }

  /** Who did what to a tariff, oldest first: created, fees added/removed, submitted, approved, rejected. */
  async tariffHistory(feeVersionId: string) {
    const [version, rows] = await Promise.all([
      this.prisma.feeVersion.findUnique({ where: { id: feeVersionId }, select: { id: true } }),
      this.prisma.auditLog.findMany({
        where: {
          OR: [
            { targetEntity: 'FeeVersion', targetId: feeVersionId },
            { targetEntity: 'FeeItem', afterRedacted: { path: ['feeVersionId'], equals: feeVersionId } },
          ],
        },
        select: { id: true, action: true, actorUserId: true, reason: true, afterRedacted: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
        take: 500,
      }),
    ]);
    if (!version) throw Errors.notFound('Tariff not found.');
    const ids = [...new Set(rows.map((r) => r.actorUserId).filter(Boolean) as string[])];
    const users = ids.length
      ? await this.prisma.userAccount.findMany({
        where: { id: { in: ids } },
        select: { id: true, username: true, person: { select: { firstName: true, lastName: true } } },
        take: ids.length,
      })
      : [];
    const name = new Map(users.map((u) => [u.id, personName(u.person) || u.username]));
    return rows.map((r) => {
      const d = (r.afterRedacted ?? {}) as Record<string, unknown>;
      return {
        id: r.id,
        action: r.action,
        at: r.createdAt,
        by: r.actorUserId ? name.get(r.actorUserId) ?? null : null,
        reason: r.reason,
        fee:
          typeof d.category === 'string'
            ? { category: d.category, description: d.description ?? null, amountEtb: d.amountEtb ?? null, dueDate: d.dueDate ?? null }
            : null,
      };
    });
  }

  /** Enrollments Finance can bill, with what is already invoiced to each. */
  async listEnrollments(query: { academicYearId?: string; gradeId?: string; q?: string; take?: number }) {
    const yearId =
      query.academicYearId ?? (await this.prisma.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } }))?.id;
    if (!yearId) return { academicYearId: null, rows: [] };
    const q = (query.q ?? '').trim();
    const where: Prisma.StudentEnrollmentWhereInput = {
      academicYearId: yearId,
      ...(query.gradeId ? { gradeId: query.gradeId } : {}),
      status: { in: BILLABLE_ENROLLMENT_STATUSES },
      ...(q
        ? {
          student: {
            OR: [
              { studentCode: { contains: q, mode: 'insensitive' } },
              { person: { firstName: { contains: q, mode: 'insensitive' } } },
              { person: { lastName: { contains: q, mode: 'insensitive' } } },
            ],
          },
        }
        : {}),
    };
    const enrollments = await this.prisma.studentEnrollment.findMany({
      where,
      select: {
        id: true,
        status: true,
        gradeId: true,
        studentId: true,
        student: { select: { studentCode: true, person: { select: { firstName: true, middleName: true, lastName: true } } } },
      },
      orderBy: { enrolledAt: 'desc' },
      take: Math.min(Math.max(Number(query.take) || 50, 1), 200),
    });
    const ids = enrollments.map((e) => e.id);
    const [grades, invoices] = await Promise.all([
      this.prisma.grade.findMany({ select: { id: true, name: true }, take: 100 }),
      ids.length
        ? this.prisma.invoice.findMany({
          where: { studentEnrollmentId: { in: ids }, transferRequestId: null, documentRequestId: null, status: { not: 'Cancelled' } },
          select: {
            studentEnrollmentId: true,
            totalAmountEtb: true,
            status: true,
            monthlyObligations: { select: { amountDue: true, amountAllocated: true, status: true } },
            adjustments: { select: { adjustmentType: true, amountEtb: true } },
            payments: { where: { status: { in: SETTLED_PAYMENT_STATUSES } }, select: PAYMENT_FIGURE_SELECT, take: 200 },
          },
          take: 2000,
        })
        : Promise.resolve([]),
    ]);
    const gradeById = new Map(grades.map((g) => [g.id, g.name]));
    return {
      academicYearId: yearId,
      rows: enrollments.map((e) => {
        const mine = invoices.filter((i) => i.studentEnrollmentId === e.id);
        const outstanding = round2(mine.reduce((s, i) => s + invoiceFigures(i).outstanding, 0));
        return {
          studentEnrollmentId: e.id,
          studentId: e.studentId,
          studentCode: e.student.studentCode,
          studentName: personName(e.student.person),
          grade: gradeById.get(e.gradeId) ?? null,
          gradeId: e.gradeId,
          enrollmentStatus: e.status,
          invoiceCount: mine.length,
          outstandingEtb: outstanding,
        };
      }),
    };
  }

  /** Fees of the approved tariff that apply to an enrollment, and whether each is already billed. */
  async assignableFees(studentEnrollmentId: string) {
    if (!UUID_RE.test(studentEnrollmentId ?? '')) throw Errors.validation('studentEnrollmentId must be a UUID.');
    const [enrollment, billed] = await Promise.all([
      this.prisma.studentEnrollment.findUnique({
        where: { id: studentEnrollmentId },
        select: {
          id: true,
          academicYearId: true,
          gradeId: true,
          status: true,
          student: { select: { studentCode: true, person: { select: { firstName: true, middleName: true, lastName: true } } } },
        },
      }),
      this.prisma.invoiceItem.findMany({
        where: { invoice: { studentEnrollmentId, status: { not: 'Cancelled' } } },
        select: { feeItemId: true, invoice: { select: { invoiceNumber: true } }, feeItem: { select: { category: true, description: true, gradeId: true } } },
        take: 500,
      }),
    ]);
    if (!enrollment) throw Errors.notFound('Enrollment not found.');
    const [version, grade, year] = await Promise.all([
      loadEffectiveFeeVersion(this.prisma, enrollment.academicYearId),
      this.prisma.grade.findUnique({ where: { id: enrollment.gradeId }, select: { name: true } }),
      this.prisma.academicYear.findUnique({ where: { id: enrollment.academicYearId }, select: { name: true } }),
    ]);
    const key = (i: { category: string; description?: string | null; gradeId?: string | null }) =>
      `${i.category.toLowerCase()}|${(i.description ?? '').trim().toLowerCase()}|${i.gradeId ?? ''}`;
    const billedBy = new Map<string, string>();
    for (const b of billed) {
      billedBy.set(b.feeItemId, b.invoice.invoiceNumber);
      billedBy.set(key(b.feeItem), b.invoice.invoiceNumber);
    }
    const items = (version?.feeItems ?? []).filter(
      (i) => (!i.gradeId || i.gradeId === enrollment.gradeId) && !ADMISSION_ONLY_CATEGORIES.has(i.category.toLowerCase()),
    );
    return {
      studentEnrollmentId,
      studentCode: enrollment.student.studentCode,
      studentName: personName(enrollment.student.person),
      grade: grade?.name ?? null,
      academicYear: year?.name ?? null,
      enrollmentStatus: enrollment.status,
      billable: BILLABLE_ENROLLMENT_STATUSES.includes(enrollment.status),
      feeVersion: version ? { id: version.id, name: version.name, versionNo: version.versionNo, periodCount: version.periodCount } : null,
      fees: items.map((i) => {
        const invoiceNumber = billedBy.get(i.id) ?? billedBy.get(key(i)) ?? null;
        return {
          feeItemId: i.id,
          category: i.category,
          description: i.description,
          label: feeItemLabel(i),
          gradeSpecific: !!i.gradeId,
          amountEtb: round2(Number(i.amountEtb)),
          isRecurringPeriodized: i.isRecurringPeriodized,
          annualAmountEtb: round2(Number(i.amountEtb) * (i.isRecurringPeriodized ? version!.periodCount : 1)),
          dueDate: i.dueDate ? i.dueDate.toISOString().slice(0, 10) : null,
          alreadyInvoiced: invoiceNumber !== null,
          invoiceNumber,
        };
      }),
    };
  }

  async listInvoices(query: InvoiceListQuery) {
    const take = Math.min(Math.max(Number(query.take) || 50, 1), 200);
    const skip = Math.max(Number(query.skip) || 0, 0);
    // Student invoices, applicants' admission invoices and returning students' re-enrollment invoices.
    const where: Prisma.InvoiceWhereInput = { OR: [...BILLED_TARGETS], ...(query.feeVersionId ? { feeVersionId: query.feeVersionId } : {}) };
    const q = (query.q ?? '').trim();
    if (query.academicYearId && !query.gradeId && !q) {
      // An invoice is always built from the tariff of its enrollment's own year, so the whole year needs no id list.
      where.feeVersion = { academicYearId: query.academicYearId };
    } else if (query.academicYearId || query.gradeId || q) {
      const enrollmentsRead = this.prisma.studentEnrollment.findMany({
        where: {
          ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
          ...(query.gradeId ? { gradeId: query.gradeId } : {}),
          ...(q && !/^INV-/i.test(q)
            ? {
              student: {
                OR: [
                  { studentCode: { contains: q, mode: 'insensitive' } },
                  { person: { firstName: { contains: q, mode: 'insensitive' } } },
                  { person: { lastName: { contains: q, mode: 'insensitive' } } },
                ],
              },
            }
            : {}),
        },
        select: { id: true },
        take: 5000,
      });
      const appWhere: Prisma.InvoiceWhereInput = {
        applicationId: { not: null },
        ...(query.academicYearId ? { feeVersion: { academicYearId: query.academicYearId } } : {}),
      };
      const appsRead = query.gradeId || (q && !/^INV-/i.test(q))
        ? this.prisma.application.findMany({
          where: {
            ...(query.gradeId ? { targetGradeId: query.gradeId } : {}),
            ...(q && !/^INV-/i.test(q)
              ? {
                OR: [
                  { applicationNumber: { contains: q, mode: 'insensitive' } },
                  { studentName: { contains: q, mode: 'insensitive' } },
                ],
              }
              : {}),
          },
          select: { id: true },
          take: 5000,
        })
        : null;
      const [enrollments, apps] = await Promise.all([enrollmentsRead, appsRead]);
      if (apps) appWhere.applicationId = { in: apps.map((a) => a.id) };
      const returningWhere: Prisma.InvoiceWhereInput = {
        studentEnrollmentId: null,
        returningCaseId: { not: null },
        ...(query.academicYearId ? { feeVersion: { academicYearId: query.academicYearId } } : {}),
        ...(q && !/^INV-/i.test(q)
          ? {
            returningCase: {
              OR: [
                { caseCode: { contains: q, mode: 'insensitive' } },
                { student: { studentCode: { contains: q, mode: 'insensitive' } } },
                { student: { person: { firstName: { contains: q, mode: 'insensitive' } } } },
                { student: { person: { lastName: { contains: q, mode: 'insensitive' } } } },
              ],
            },
          }
          : {}),
      };
      where.OR = [
        { studentEnrollmentId: { in: enrollments.map((e) => e.id) }, transferRequestId: null, documentRequestId: null },
        appWhere,
        ...(query.gradeId ? [] : [returningWhere]),
      ];
      if (q && /^INV-/i.test(q)) where.invoiceNumber = { contains: q, mode: 'insensitive' };
    }
    const statusFilter = (query.status ?? '').trim();
    if (statusFilter === 'Cancelled') where.status = 'Cancelled';
    else if (statusFilter) where.status = { not: 'Cancelled' };

    // Status is derived from obligations; filter after deriving so it never disagrees with the balance.
    // Invoices of one tariff run share their time, so the id keeps the page order stable.
    const orderBy: Prisma.InvoiceOrderByWithRelationInput[] = [{ issuedAt: 'desc' }, { id: 'desc' }];
    if (!statusFilter || statusFilter === 'Cancelled') {
      const [total, page] = await Promise.all([
        this.prisma.invoice.count({ where }),
        this.prisma.invoice.findMany({ where, select: this.invoiceSelect(), orderBy, take: take, skip }),
      ]);
      return { total, rows: await this.mapInvoices(page) };
    }
    // The status of every matching invoice is worked out from its figures alone; names, items and
    // the rest are read only for the page shown.
    const BLOCK = 2000;
    const matching: string[] = [];
    const ids = (await this.prisma.invoice.findMany({ where, select: { id: true }, orderBy })).map((r) => r.id);
    const blocks: string[][] = [];
    for (let from = 0; from < ids.length; from += BLOCK) blocks.push(ids.slice(from, from + BLOCK));
    const sums = (await Promise.all(blocks.map((b) => this.invoiceSums(Prisma.sql`i.id = ANY(${b}::uuid[])`)))).flat();
    // Older invoices without period obligations: what was paid comes from their own payments.
    const older = sums.filter((r) => r.monthlyObligations.length === 0).map((r) => r.id);
    const olderPayments = new Map<string, PaymentFigure[]>();
    if (older.length > 0) {
      const rows = await this.prisma.invoice.findMany({
        where: { id: { in: older } },
        select: { id: true, payments: { select: { ...PAYMENT_FIGURE_SELECT, provider: true }, take: 50 } },
      });
      for (const r of rows) olderPayments.set(r.id, r.payments);
    }
    const byId = new Map(sums.map((r) => [r.id, r]));
    for (const id of ids) {
      const r = byId.get(id);
      if (!r) continue;
      const f = invoiceFigures({ ...r, payments: olderPayments.get(id) ?? [] });
      const status = r.monthlyObligations.length > 0 ? derivedInvoiceStatus(r.status, { paid: f.paid, outstanding: f.outstanding, reductions: f.reductions }) : r.status;
      const matches =
        statusFilter === 'Unpaid' ? status === 'Issued' : statusFilter === 'Outstanding' ? status !== 'Cancelled' && f.outstanding > 0 : status === statusFilter;
      if (matches) matching.push(id);
    }
    const pageIds = matching.slice(skip, skip + take);
    const page = pageIds.length
      ? await this.prisma.invoice.findMany({ where: { id: { in: pageIds } }, select: this.invoiceSelect(), orderBy, take: pageIds.length })
      : [];
    return { total: matching.length, rows: await this.mapInvoices(page) };
  }

  private invoiceSelect() {
    return {
      id: true,
      invoiceNumber: true,
      studentEnrollmentId: true,
      applicationId: true,
      returningCaseId: true,
      returningCase: {
        select: {
          caseCode: true,
          studentId: true,
          targetGrade: true,
          student: { select: { studentCode: true, person: { select: { firstName: true, middleName: true, lastName: true } } } },
        },
      },
      totalAmountEtb: true,
      status: true,
      issuedAt: true,
      feeVersion: { select: { name: true, academicYearId: true } },
      invoiceItems: { select: { description: true, amountEtb: true, feeItem: { select: { category: true } } } },
      monthlyObligations: { select: { amountDue: true, amountAllocated: true, status: true } },
      adjustments: { select: { adjustmentType: true, amountEtb: true } },
      payments: { select: { ...PAYMENT_FIGURE_SELECT, provider: true }, take: 50 },
    } satisfies Prisma.InvoiceSelect;
  }

  private async mapInvoices(rows: Array<Prisma.InvoiceGetPayload<{ select: ReturnType<FeeBillingService['invoiceSelect']> }>>) {
    const enrollmentIds = [...new Set(rows.map((r) => r.studentEnrollmentId!).filter(Boolean))];
    const applicationIds = [...new Set(rows.map((r) => r.applicationId).filter(Boolean) as string[])];
    const [enrollments, grades, years, applications] = await Promise.all([
      enrollmentIds.length
        ? this.prisma.studentEnrollment.findMany({
          where: { id: { in: enrollmentIds } },
          select: {
            id: true,
            studentId: true,
            gradeId: true,
            student: { select: { studentCode: true, person: { select: { firstName: true, middleName: true, lastName: true } } } },
          },
          take: enrollmentIds.length,
        })
        : Promise.resolve([]),
      this.prisma.grade.findMany({ select: { id: true, name: true }, take: 100 }),
      this.prisma.academicYear.findMany({ select: { id: true, name: true }, take: 100 }),
      applicationIds.length
        ? this.prisma.application.findMany({
          where: { id: { in: applicationIds } },
          select: { id: true, applicationNumber: true, studentName: true, targetGradeId: true, status: true },
          take: applicationIds.length,
        })
        : Promise.resolve([]),
    ]);
    const eById = new Map(enrollments.map((e) => [e.id, e]));
    const aById = new Map(applications.map((a) => [a.id, a]));
    const gradeById = new Map(grades.map((g) => [g.id, g.name]));
    const yearById = new Map(years.map((y) => [y.id, y.name]));
    return rows.map((r) => {
      const e = r.studentEnrollmentId ? eById.get(r.studentEnrollmentId) : undefined;
      const a = r.applicationId ? aById.get(r.applicationId) : undefined;
      const f = invoiceFigures(r);
      const status = r.monthlyObligations.length > 0 ? derivedInvoiceStatus(r.status, { paid: f.paid, outstanding: f.outstanding, reductions: f.reductions }) : r.status;
      const rc = r.returningCase;
      // Admission (application fee) and Registration (registration fees) are the applicant's admission stages;
      // a returning student's re-enrollment invoice keeps its kind after the Registrar links it to the enrollment.
      const kind = a
        ? admissionStageOf(r.invoiceItems) === 'Application' ? ('Admission' as const) : ('Registration' as const)
        : rc
          ? ('Re-enrollment' as const)
          : ('Student' as const);
      return {
        invoiceId: r.id,
        invoiceNumber: r.invoiceNumber,
        kind,
        category: [...new Set(r.invoiceItems.map((i) => i.feeItem?.category).filter(Boolean))].join(', '),
        applicationNumber: a?.applicationNumber ?? null,
        applicationStatus: a?.status ?? null,
        returningCaseCode: rc?.caseCode ?? null,
        studentId: e?.studentId ?? rc?.studentId ?? null,
        studentCode: e?.student.studentCode ?? rc?.student.studentCode ?? a?.applicationNumber ?? '',
        studentName: e ? personName(e.student.person) : rc ? personName(rc.student.person) : a?.studentName ?? '',
        grade: e ? gradeById.get(e.gradeId) ?? null : a?.targetGradeId ? gradeById.get(a.targetGradeId) ?? null : rc?.targetGrade ?? null,
        academicYear: yearById.get(r.feeVersion.academicYearId) ?? null,
        tariff: r.feeVersion.name,
        description: [...new Set(r.invoiceItems.map((i) => i.description))].join(', '),
        originalAmountEtb: f.original,
        discountEtb: f.reductions,
        chargesEtb: f.charges,
        amountPaidEtb: f.paid,
        outstandingEtb: status === 'Cancelled' ? 0 : f.outstanding,
        status,
        issuedAt: r.issuedAt,
        pendingOnlinePayments: r.payments.filter((p) => PENDING.includes(p.status)).length,
      };
    });
  }

  async invoiceDetail(invoiceId: string) {
    if (!UUID_RE.test(invoiceId ?? '')) throw Errors.notFound('Invoice not found.');
    // Payments recorded against the obligations by Finance (bank, cash) are linked through allocations.
    const allocations = this.prisma.paymentAllocation.findMany({
      where: { obligation: { invoiceId } },
      select: {
        amount: true,
        payment: {
          select: {
            id: true,
            provider: true,
            providerReference: true,
            paymentMethod: true,
            amount: true,
            status: true,
            createdAt: true,
            verifiedAt: true,
            rejectedReason: true,
            receipt: { select: { id: true, receiptNumber: true, issuedAt: true } },
          },
        },
      },
      take: 200,
    });
    allocations.catch(() => undefined);
    const inv = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      select: {
        ...this.invoiceSelect(),
        transferRequestId: true,
        documentRequestId: true,
        invoiceItems: { select: { id: true, description: true, amountEtb: true, feeItemId: true } },
        monthlyObligations: {
          select: { id: true, periodNo: true, periodLabel: true, dueDate: true, amountDue: true, amountAllocated: true, status: true },
          orderBy: { periodNo: 'asc' },
        },
        adjustments: { select: { id: true, adjustmentType: true, amountEtb: true, reason: true, createdAt: true }, orderBy: { createdAt: 'asc' } },
        payments: {
          select: {
            id: true,
            provider: true,
            providerReference: true,
            paymentMethod: true,
            amount: true,
            status: true,
            createdAt: true,
            verifiedAt: true,
            rejectedReason: true,
            receipt: { select: { id: true, receiptNumber: true, issuedAt: true } },
            refunds: PAYMENT_FIGURE_SELECT.refunds,
          },
          orderBy: { createdAt: 'desc' },
          take: 100,
        },
      },
    });
    if (!inv) throw Errors.notFound('Invoice not found.');
    const [[summary], allocated] = await Promise.all([this.mapInvoices([inv as any]), allocations]);
    const payments = new Map<string, any>();
    for (const p of inv.payments) payments.set(p.id, p);
    for (const a of allocated) if (!payments.has(a.payment.id)) payments.set(a.payment.id, a.payment);
    return {
      ...summary,
      documentFee: inv.transferRequestId !== null || inv.documentRequestId !== null,
      lines: inv.invoiceItems.map((i) => ({ description: i.description, amountEtb: round2(Number(i.amountEtb)) })),
      obligations: inv.monthlyObligations.map((o) => ({
        id: o.id,
        periodNo: o.periodNo,
        label: o.periodLabel,
        dueDate: o.dueDate,
        amountDueEtb: round2(Number(o.amountDue)),
        amountPaidEtb: round2(Number(o.amountAllocated)),
        remainingEtb: o.status === 'Adjusted' ? 0 : round2(Math.max(0, Number(o.amountDue) - Number(o.amountAllocated))),
        status: o.status,
      })),
      adjustments: inv.adjustments.map((a) => ({ ...a, amountEtb: round2(Number(a.amountEtb)) })),
      payments: [...payments.values()]
        .sort((x, y) => new Date(y.createdAt).getTime() - new Date(x.createdAt).getTime())
        .map((p) => ({
          paymentId: p.id,
          provider: p.provider,
          reference: p.providerReference,
          method: p.paymentMethod,
          amountEtb: round2(Number(p.amount)),
          // Approved / paid-out refunds against this payment (the money taken back from the invoice).
          refundedEtb: round2(((p.refunds ?? []) as Array<{ amountEtb: unknown }>).reduce((t, r) => t + Number(r.amountEtb), 0)),
          status: p.status,
          verified: SETTLED.includes(p.status),
          createdAt: p.createdAt,
          verifiedAt: p.verifiedAt,
          failureReason: p.rejectedReason,
          receiptId: p.receipt?.id ?? null,
          receiptNumber: p.receipt?.receiptNumber ?? null,
        })),
    };
  }

  /** Cancels a wrongly assigned invoice. Refused once money is allocated or an online payment is open. */
  async cancelInvoice(invoiceId: string, reason: string, userId: string) {
    const why = String(reason ?? '').trim();
    if (why.length < 10) throw Errors.validation('Give a reason of at least 10 characters for cancelling the invoice.');
    if (!UUID_RE.test(invoiceId ?? '')) throw Errors.notFound('Invoice not found.');
    return this.prisma.$transaction(async (tx) => {
      await assertNotDocumentFee(tx, invoiceId);
      await tx.$queryRaw`SELECT id FROM invoice WHERE id = ${invoiceId}::uuid FOR UPDATE`;
      const inv = await tx.invoice.findUnique({
        where: { id: invoiceId },
        select: {
          id: true,
          invoiceNumber: true,
          status: true,
          monthlyObligations: { select: { amountAllocated: true } },
          payments: { select: { status: true } },
        },
      });
      if (!inv) throw Errors.notFound('Invoice not found.');
      if (inv.status === 'Cancelled') throw Errors.conflict('The invoice is already cancelled.', 'INVOICE_CANCELLED');
      if (inv.monthlyObligations.some((o) => Number(o.amountAllocated) > 0) || inv.payments.some((p) => SETTLED.includes(p.status))) {
        throw Errors.conflict('Money has been received on this invoice; use a refund or an adjustment instead.', 'INVOICE_HAS_PAYMENTS');
      }
      if (inv.payments.some((p) => p.status === 'Initiated' || p.status === 'Pending')) {
        throw Errors.conflict('An online payment for this invoice is still open. Check it before cancelling.', 'CHECKOUT_IN_PROGRESS');
      }
      await tx.invoice.update({ where: { id: invoiceId }, data: { status: 'Cancelled' } });
      await this.audit.log(
        { actorUserId: userId, action: 'INVOICE_CANCELLED', entityType: 'Invoice', entityId: invoiceId, details: { invoiceNumber: inv.invoiceNumber, reason: why } },
        tx,
      );
      return { invoiceId, invoiceNumber: inv.invoiceNumber, status: 'Cancelled' };
    });
  }

  /** Dashboard figures, all from records. Pending or unverified money is reported apart from revenue. */
  /** Payments and invoices change through finance, admissions (applicant fees), parents/students (online pay) and registrar writes. */
  private readonly summaryCache = new EpochCache<Awaited<ReturnType<FeeBillingService['computeSummary']>>>(
    ['finance', 'admissions', 'parents', 'students', 'registrar'],
    20_000,
  );

  summary(academicYearId?: string) {
    return this.summaryCache.get(academicYearId ?? '', () => this.computeSummary(academicYearId));
  }

  /**
   * What invoiceFigures() needs for many invoices, summed in SQL: loading every period obligation (36k rows for
   * 3.6k invoices) took seconds. Each invoice carries one obligation holding its sums (paid = allocated,
   * outstanding = sum of unpaid parts) and one adjustment per direction, so the figures come out the same.
   */
  private async invoiceSums(filter: Prisma.Sql) {
    const rows = await this.prisma.$queryRaw<Array<{
      id: string; status: string; total: string; obligations: number; allocated: string | null; outstanding: string | null;
      reductions: string | null; charges: string | null; items: number;
    }>>`
      SELECT i.id::text, i.status, i.total_amount_etb::text AS total,
             COALESCE(o.cnt, 0)::int AS obligations, o.allocated::text, o.outstanding::text,
             a.reductions::text, a.charges::text, COALESCE(it.cnt, 0)::int AS items
      FROM invoice i
      JOIN fee_version fv ON fv.id = i.fee_version_id
      LEFT JOIN LATERAL (
        SELECT COUNT(*) AS cnt, SUM(mo.amount_allocated) AS allocated,
               COALESCE(SUM(GREATEST(0, mo.amount_due - mo.amount_allocated)) FILTER (WHERE mo.status <> 'Adjusted'), 0) AS outstanding
        FROM monthly_obligation mo WHERE mo.invoice_id = i.id) o ON TRUE
      LEFT JOIN LATERAL (
        SELECT SUM(ad.amount_etb) FILTER (WHERE ad.adjustment_type <> 'Debit') AS reductions,
               SUM(ad.amount_etb) FILTER (WHERE ad.adjustment_type = 'Debit') AS charges
        FROM adjustment ad WHERE ad.invoice_id = i.id) a ON TRUE
      LEFT JOIN LATERAL (SELECT COUNT(*) AS cnt FROM invoice_item ii WHERE ii.invoice_id = i.id) it ON TRUE
      WHERE (i.student_enrollment_id IS NOT NULL OR i.application_id IS NOT NULL OR i.returning_case_id IS NOT NULL)
        AND i.transfer_request_id IS NULL AND i.document_request_id IS NULL
        AND ${filter}
      LIMIT 20000`;
    return rows.map((r) => ({
      id: r.id,
      status: r.status,
      totalAmountEtb: Number(r.total),
      monthlyObligations:
        r.obligations > 0
          ? [{ amountDue: Number(r.allocated ?? 0) + Number(r.outstanding ?? 0), amountAllocated: Number(r.allocated ?? 0), status: 'Unpaid' }]
          : [],
      adjustments: [
        ...(r.reductions ? [{ adjustmentType: 'Credit', amountEtb: Number(r.reductions) }] : []),
        ...(r.charges ? [{ adjustmentType: 'Debit', amountEtb: Number(r.charges) }] : []),
      ],
      _count: { invoiceItems: r.items },
    }));
  }

  private async computeSummary(academicYearId?: string) {
    const yearId =
      academicYearId ?? (await this.prisma.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } }))?.id ?? null;
    // Invoices without period obligations (older ones) also need their payments.
    const [versions, feeItemCount, invoiceRows, payments, receiptCount, chapaGroups, refunded, directPayments] = await Promise.all([
      this.prisma.feeVersion.groupBy({ by: ['status'], where: { ...NOT_DOCUMENT_FEES, ...(yearId ? { academicYearId: yearId } : {}) }, _count: { _all: true } }),
      this.prisma.feeItem.count({ where: { feeVersion: { ...(yearId ? { academicYearId: yearId } : {}), status: { in: BILLABLE_FEE_VERSION_STATUSES } } } }),
      this.invoiceSums(Prisma.sql`(${yearId}::uuid IS NULL OR fv.academic_year_id = ${yearId}::uuid)`),
      this.prisma.payment.groupBy({ by: ['status'], where: NOT_FOR_DOCUMENTS, _sum: { amount: true }, _count: { _all: true } }),
      this.prisma.receipt.count(),
      this.prisma.payment.groupBy({ by: ['status'], where: { provider: 'chapa', ...NOT_FOR_DOCUMENTS }, _sum: { amount: true }, _count: { _all: true } }),
      this.prisma.refund.aggregate({ where: { status: { in: ['Approved', 'Processed'] }, payment: NOT_FOR_DOCUMENTS }, _sum: { amountEtb: true } }),
      // Settled payments of the invoices without period obligations (older ones): what was paid on them.
      this.prisma.payment.findMany({
        where: {
          status: { in: SETTLED_PAYMENT_STATUSES },
          invoice: {
            is: {
              status: { not: 'Cancelled' },
              monthlyObligations: { none: {} },
              OR: [...BILLED_TARGETS],
              ...(yearId ? { feeVersion: { academicYearId: yearId } } : {}),
            },
          },
        },
        select: { invoiceId: true, ...PAYMENT_FIGURE_SELECT },
        take: 50_000,
      }),
    ]);
    const refundedEtb = round2(Number(refunded._sum.amountEtb ?? 0));
    const paymentsByInvoice = new Map<string, PaymentFigure[]>();
    for (const { invoiceId, ...p } of directPayments) {
      if (!invoiceId) continue;
      if (!paymentsByInvoice.has(invoiceId)) paymentsByInvoice.set(invoiceId, []);
      paymentsByInvoice.get(invoiceId)!.push(p as PaymentFigure);
    }
    const invoices = invoiceRows.map((r) => ({ ...r, payments: paymentsByInvoice.get(r.id) ?? [] }));

    const inv = { total: 0, issued: 0, partiallyPaid: 0, paid: 0, waived: 0, cancelled: 0, feesAssigned: 0 };
    let billed = 0, collected = 0, outstanding = 0, discounts = 0;
    for (const i of invoices) {
      inv.total++;
      if (i.status === 'Cancelled') { inv.cancelled++; continue; }
      inv.feesAssigned += i._count.invoiceItems;
      const f = invoiceFigures(i);
      const st = i.monthlyObligations.length ? derivedInvoiceStatus(i.status, { paid: f.paid, outstanding: f.outstanding, reductions: f.reductions }) : i.status;
      if (st === 'Paid') inv.paid++;
      else if (st === 'PartiallyPaid') inv.partiallyPaid++;
      else if (st === 'Waived') inv.waived++;
      else inv.issued++;
      billed += f.original + f.charges;
      discounts += f.reductions;
      collected += f.paid;
      outstanding += f.outstanding;
    }
    const sumOf = (groups: typeof payments, statuses: string[]) =>
      round2(groups.filter((g) => statuses.includes(g.status)).reduce((s, g) => s + Number(g._sum.amount ?? 0), 0));
    const countOf = (groups: typeof payments, statuses: string[]) =>
      groups.filter((g) => statuses.includes(g.status)).reduce((s, g) => s + g._count._all, 0);
    return {
      academicYearId: yearId,
      tariffs: Object.fromEntries(versions.map((v) => [v.status, v._count._all])),
      billableFeeItems: feeItemCount,
      invoices: { ...inv, unpaid: inv.issued },
      amounts: {
        billedEtb: round2(billed),
        discountsEtb: round2(discounts),
        collectedEtb: round2(collected),
        outstandingEtb: round2(outstanding),
      },
      // Revenue is verified money only. Pending online payments are listed apart and are not revenue.
      // Verified revenue is gross (it includes payments later refunded in full, status 'Refunded'); approved refunds
      // are subtracted once, in net revenue.
      payments: {
        verifiedRevenueEtb: sumOf(payments, [...SETTLED, 'Refunded']),
        verifiedCount: countOf(payments, [...SETTLED, 'Refunded']),
        // Approved refunds leave the ledger (allocations reversed); net revenue is verified money less refunds.
        refundedEtb,
        netRevenueEtb: round2(sumOf(payments, [...SETTLED, 'Refunded']) - refundedEtb),
        pendingEtb: sumOf(payments, PENDING),
        pendingCount: countOf(payments, PENDING),
        failedCount: countOf(payments, FAILED),
      },
      chapaTest: {
        pendingCount: countOf(chapaGroups, PENDING),
        pendingEtb: sumOf(chapaGroups, PENDING),
        verifiedCount: countOf(chapaGroups, SETTLED),
        verifiedEtb: sumOf(chapaGroups, SETTLED),
        failedCount: countOf(chapaGroups, FAILED),
      },
      receipts: receiptCount,
    };
  }

  /**
   * Finance records a payment it verified by hand (bank transfer, deposit slip, mobile money) against any live
   * invoice: allocation, receipt and the workflow outcomes shared with online payments. Never Chapa.
   */
  async recordManualPayment(
    invoiceId: string,
    body: { provider?: string; providerReference?: string; amountEtb?: number; notes?: string },
    actor: { userId: string; actorCode: string; ipAddress?: string },
  ) {
    if (!UUID_RE.test(invoiceId ?? '')) throw Errors.notFound('Invoice not found.');
    const notes = typeof body?.notes === 'string' ? body.notes.trim().slice(0, 500) || null : null;
    const result = await this.prisma.$transaction(
      (tx) =>
        recordManualInvoicePaymentTx(tx, this.audit, {
          invoiceId,
          provider: String(body?.provider ?? ''),
          providerReference: String(body?.providerReference ?? ''),
          amountEtb: Number(body?.amountEtb),
          notes,
          actorUserId: actor.userId,
          actorCode: actor.actorCode,
          ipAddress: actor.ipAddress,
        }),
      { timeout: 20000 },
    );
    void announceDocumentFeePaid(this.prisma, this.realtime, result.outcomes);
    return result;
  }

  private readonly reportCache = new EpochCache<Awaited<ReturnType<FeeBillingService['computeReport']>>>(
    ['finance', 'admissions', 'parents', 'students', 'registrar', 'director'],
    15_000,
    16,
  );

  /**
   * Financial report for one academic year, from the ledger: billed, discounts, collected and outstanding by
   * invoice kind, fee category and grade; verified collections by channel and month; online payment states;
   * refunds. Revenue is verified money only.
   */
  report(academicYearId?: string) {
    return this.reportCache.get(academicYearId ?? '', () => this.computeReport(academicYearId));
  }

  private async computeReport(academicYearId?: string) {
    const yearId =
      academicYearId ?? (await this.prisma.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } }))?.id ?? null;

    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const admissionCats = [...ADMISSION_ONLY_CATEGORIES];
      const settledStatuses = [...SETTLED_PAYMENT_STATUSES];
      const settledWithRefunded = [...SETTLED_PAYMENT_STATUSES, 'Refunded'];

      const [invSummaryRows, categoryRows, channelRows, monthRows, states, refunds] = await Promise.all([
        this.prisma.$queryRaw<
          Array<{
            kind: string;
            grade: string;
            status: string;
            invoices: number;
            billed_etb: number;
            discounts_etb: number;
            collected_etb: number;
            outstanding_etb: number;
          }>
        >`
          WITH scoped AS (
            SELECT
              inv.id,
              inv.status AS raw_status,
              inv.total_amount_etb::double precision AS original,
              inv.application_id,
              inv.student_enrollment_id,
              inv.returning_case_id,
              COALESCE(mo.cnt, 0)::int AS mo_cnt,
              COALESCE(mo.allocated, 0)::double precision AS mo_allocated,
              COALESCE(mo.outstanding, 0)::double precision AS mo_outstanding,
              COALESCE(adj.reductions, 0)::double precision AS reductions,
              COALESCE(adj.charges, 0)::double precision AS charges,
              COALESCE(pay.paid_net, 0)::double precision AS pay_paid,
              CASE
                WHEN inv.application_id IS NOT NULL THEN
                  CASE WHEN EXISTS (
                    SELECT 1 FROM invoice_item ii
                    LEFT JOIN fee_item fi ON fi.id = ii.fee_item_id
                    WHERE ii.invoice_id = inv.id
                      AND LOWER(COALESCE(fi.category, '')) = ANY(${admissionCats}::text[])
                      AND LOWER(COALESCE(fi.category, '')) = 'application'
                  ) THEN 'Admission' ELSE 'Registration' END
                WHEN inv.returning_case_id IS NOT NULL THEN 'Re-enrollment'
                ELSE 'Student'
              END AS kind,
              COALESCE(ge.name, ga.name, rc.target_grade, 'Unassigned') AS grade
            FROM invoice inv
            JOIN fee_version fv ON fv.id = inv.fee_version_id
            LEFT JOIN student_enrollment se ON se.id = inv.student_enrollment_id
            LEFT JOIN grade ge ON ge.id = se.grade_id
            LEFT JOIN application a ON a.id = inv.application_id
            LEFT JOIN grade ga ON ga.id = a.target_grade_id
            LEFT JOIN returning_reenrollment_case rc ON rc.id = inv.returning_case_id
            LEFT JOIN LATERAL (
              SELECT COUNT(*) AS cnt,
                     SUM(m.amount_allocated) AS allocated,
                     COALESCE(SUM(GREATEST(0, m.amount_due - m.amount_allocated)) FILTER (WHERE m.status <> 'Adjusted'), 0) AS outstanding
              FROM monthly_obligation m WHERE m.invoice_id = inv.id
            ) mo ON TRUE
            LEFT JOIN LATERAL (
              SELECT SUM(ad.amount_etb) FILTER (WHERE ad.adjustment_type <> 'Debit') AS reductions,
                     SUM(ad.amount_etb) FILTER (WHERE ad.adjustment_type = 'Debit') AS charges
              FROM adjustment ad WHERE ad.invoice_id = inv.id
            ) adj ON TRUE
            LEFT JOIN LATERAL (
              SELECT COALESCE(SUM(
                GREATEST(0, p.amount - COALESCE((
                  SELECT SUM(r.amount_etb) FROM refund r
                  WHERE r.payment_id = p.id AND r.status IN ('Approved', 'Processed')
                ), 0))
              ), 0) AS paid_net
              FROM payment p
              WHERE p.invoice_id = inv.id AND p.status = ANY(${settledStatuses}::text[])
            ) pay ON mo.cnt = 0
            WHERE (${yearId}::uuid IS NULL OR fv.academic_year_id = ${yearId}::uuid)
              AND (inv.student_enrollment_id IS NOT NULL OR inv.application_id IS NOT NULL OR inv.returning_case_id IS NOT NULL) AND inv.transfer_request_id IS NULL AND inv.document_request_id IS NULL
          ),
          computed AS (
            SELECT
              kind,
              grade,
              raw_status,
              original,
              reductions,
              charges,
              CASE WHEN mo_cnt > 0 THEN mo_allocated ELSE LEAST(GREATEST(0, original + charges - reductions), pay_paid) END AS paid,
              CASE WHEN mo_cnt > 0 THEN mo_outstanding ELSE GREATEST(0, original + charges - reductions - pay_paid) END AS raw_outstanding,
              CASE
                WHEN raw_status = 'Cancelled' THEN 'Cancelled'
                WHEN mo_cnt = 0 THEN raw_status
                WHEN mo_outstanding <= 0 THEN
                  CASE WHEN mo_allocated > 0 THEN 'Paid' WHEN reductions > 0 THEN 'Waived' ELSE 'Paid' END
                WHEN mo_allocated > 0 THEN 'PartiallyPaid'
                ELSE 'Issued'
              END AS derived_status
            FROM scoped
          )
          SELECT
            kind,
            grade,
            derived_status AS status,
            COUNT(*)::int AS invoices,
            COALESCE(SUM(CASE WHEN derived_status = 'Cancelled' THEN 0 ELSE original + charges END), 0)::double precision AS billed_etb,
            COALESCE(SUM(CASE WHEN derived_status = 'Cancelled' THEN 0 ELSE reductions END), 0)::double precision AS discounts_etb,
            COALESCE(SUM(CASE WHEN derived_status = 'Cancelled' THEN 0 ELSE paid END), 0)::double precision AS collected_etb,
            COALESCE(SUM(CASE WHEN derived_status = 'Cancelled' THEN 0 ELSE raw_outstanding END), 0)::double precision AS outstanding_etb
          FROM computed
          GROUP BY kind, grade, derived_status
        `,
        this.prisma.$queryRaw<Array<{ category: string; billed_etb: number }>>`
          SELECT
            COALESCE(NULLIF(fi.category, ''), 'Other') AS category,
            COALESCE(SUM(
              ii.amount_etb::double precision *
              CASE WHEN fi.is_recurring_periodized THEN GREATEST(1, COALESCE(mo.cnt, 1)) ELSE 1 END
            ), 0)::double precision AS billed_etb
          FROM invoice_item ii
          JOIN invoice inv ON inv.id = ii.invoice_id
          JOIN fee_version fv ON fv.id = inv.fee_version_id
          JOIN fee_item fi ON fi.id = ii.fee_item_id
          LEFT JOIN LATERAL (
            SELECT COUNT(*)::int AS cnt FROM monthly_obligation m WHERE m.invoice_id = inv.id
          ) mo ON fi.is_recurring_periodized
          WHERE inv.status <> 'Cancelled'
            AND (${yearId}::uuid IS NULL OR fv.academic_year_id = ${yearId}::uuid)
            AND (inv.student_enrollment_id IS NOT NULL OR inv.application_id IS NOT NULL OR inv.returning_case_id IS NOT NULL) AND inv.transfer_request_id IS NULL AND inv.document_request_id IS NULL
          GROUP BY COALESCE(NULLIF(fi.category, ''), 'Other')
          ORDER BY category ASC
        `,
        this.prisma.$queryRaw<Array<{ channel: string; cnt: number; amount_etb: number }>>`
          SELECT
            CASE
              WHEN LOWER(REPLACE(REPLACE(TRIM(COALESCE(p.provider, 'unknown')), ' ', '_'), '-', '_')) = 'bank'
                OR LOWER(REPLACE(REPLACE(TRIM(COALESCE(p.provider, 'unknown')), ' ', '_'), '-', '_')) LIKE 'bank_%' THEN 'bank'
              WHEN LOWER(REPLACE(REPLACE(TRIM(COALESCE(p.provider, 'unknown')), ' ', '_'), '-', '_')) IN ('cbe_birr', 'cbebirr') THEN 'cbebirr'
              ELSE LOWER(REPLACE(REPLACE(TRIM(COALESCE(p.provider, 'unknown')), ' ', '_'), '-', '_'))
            END AS channel,
            COUNT(*)::int AS cnt,
            COALESCE(SUM(p.amount::double precision), 0)::double precision AS amount_etb
          FROM payment p
          JOIN invoice inv ON inv.id = p.invoice_id
          JOIN fee_version fv ON fv.id = inv.fee_version_id
          WHERE p.status = ANY(${settledWithRefunded}::text[])
            AND (${yearId}::uuid IS NULL OR fv.academic_year_id = ${yearId}::uuid)
            AND (inv.student_enrollment_id IS NOT NULL OR inv.application_id IS NOT NULL OR inv.returning_case_id IS NOT NULL) AND inv.transfer_request_id IS NULL AND inv.document_request_id IS NULL
          GROUP BY 1
        `,
        this.prisma.$queryRaw<Array<{ month: string; amount_etb: number }>>`
          SELECT
            TO_CHAR(COALESCE(p.verified_at, p.created_at) AT TIME ZONE 'UTC', 'YYYY-MM') AS month,
            COALESCE(SUM(p.amount::double precision), 0)::double precision AS amount_etb
          FROM payment p
          JOIN invoice inv ON inv.id = p.invoice_id
          JOIN fee_version fv ON fv.id = inv.fee_version_id
          WHERE p.status = ANY(${settledWithRefunded}::text[])
            AND (${yearId}::uuid IS NULL OR fv.academic_year_id = ${yearId}::uuid)
            AND (inv.student_enrollment_id IS NOT NULL OR inv.application_id IS NOT NULL OR inv.returning_case_id IS NOT NULL) AND inv.transfer_request_id IS NULL AND inv.document_request_id IS NULL
          GROUP BY 1
          ORDER BY 1 ASC
        `,
        this.prisma.payment.groupBy({
          by: ['provider', 'status'],
          where: { invoice: { ...(yearId ? { feeVersion: { academicYearId: yearId } } : {}), OR: [...BILLED_TARGETS] } },
          _sum: { amount: true },
          _count: { _all: true },
        }),
        this.prisma.refund.groupBy({
          by: ['status'],
          where: { payment: { invoice: { ...(yearId ? { feeVersion: { academicYearId: yearId } } : {}), OR: [...BILLED_TARGETS] } } },
          _sum: { amountEtb: true },
          _count: { _all: true },
        }),
      ]);

      const bucket = () => ({ invoices: 0, billedEtb: 0, discountsEtb: 0, collectedEtb: 0, outstandingEtb: 0 });
      const byKind = new Map<string, ReturnType<typeof bucket>>();
      const byGrade = new Map<string, ReturnType<typeof bucket>>();
      const byStatus = new Map<string, number>();
      let liveCount = 0;
      let cancelledCount = 0;
      let billedEtb = 0;
      let discountsEtb = 0;
      let collectedEtb = 0;
      let outstandingEtb = 0;

      for (const r of invSummaryRows) {
        if (r.status === 'Cancelled') {
          cancelledCount += r.invoices;
          continue;
        }
        liveCount += r.invoices;
        billedEtb = round2(billedEtb + Number(r.billed_etb));
        discountsEtb = round2(discountsEtb + Number(r.discounts_etb));
        collectedEtb = round2(collectedEtb + Number(r.collected_etb));
        outstandingEtb = round2(outstandingEtb + Number(r.outstanding_etb));
        byStatus.set(r.status, (byStatus.get(r.status) ?? 0) + r.invoices);

        const kb = byKind.get(r.kind) ?? bucket();
        kb.invoices += r.invoices;
        kb.billedEtb = round2(kb.billedEtb + Number(r.billed_etb));
        kb.discountsEtb = round2(kb.discountsEtb + Number(r.discounts_etb));
        kb.collectedEtb = round2(kb.collectedEtb + Number(r.collected_etb));
        kb.outstandingEtb = round2(kb.outstandingEtb + Number(r.outstanding_etb));
        byKind.set(r.kind, kb);

        const gb = byGrade.get(r.grade) ?? bucket();
        gb.invoices += r.invoices;
        gb.billedEtb = round2(gb.billedEtb + Number(r.billed_etb));
        gb.discountsEtb = round2(gb.discountsEtb + Number(r.discounts_etb));
        gb.collectedEtb = round2(gb.collectedEtb + Number(r.collected_etb));
        gb.outstandingEtb = round2(gb.outstandingEtb + Number(r.outstanding_etb));
        byGrade.set(r.grade, gb);
      }

      const verifiedEtb = round2(channelRows.reduce((s, r) => s + Number(r.amount_etb), 0));
      const refundedEtb = round2(
        refunds.filter((r) => r.status === 'Approved' || r.status === 'Processed').reduce((sum, r) => sum + Number(r._sum.amountEtb ?? 0), 0),
      );
      const toRows = (m: Map<string, ReturnType<typeof bucket>>) =>
        [...m.entries()].map(([key, v]) => ({ key, ...v })).sort((x, y) => x.key.localeCompare(y.key));

      return {
        academicYearId: yearId,
        generatedAt: new Date().toISOString(),
        totals: {
          billedEtb,
          discountsEtb,
          collectedEtb,
          outstandingEtb,
          invoices: liveCount,
          cancelledInvoices: cancelledCount,
          verifiedRevenueEtb: verifiedEtb,
          refundedEtb,
          netRevenueEtb: round2(verifiedEtb - refundedEtb),
        },
        byKind: toRows(byKind),
        byGrade: toRows(byGrade),
        byInvoiceStatus: [...byStatus.entries()].map(([status, count]) => ({ status, count })),
        billedByCategory: categoryRows.map((c) => ({ category: c.category, billedEtb: round2(Number(c.billed_etb)) })),
        collectionsByChannel: channelRows.map((c) => ({ provider: c.channel, count: c.cnt, amountEtb: round2(Number(c.amount_etb)) })),
        collectionsByMonth: monthRows.map((m) => ({ month: m.month, amountEtb: round2(Number(m.amount_etb)) })),
        paymentStates: states.map((g) => ({ provider: g.provider, status: g.status, count: g._count._all, amountEtb: round2(Number(g._sum.amount ?? 0)) })),
        refunds: refunds.map((r) => ({ status: r.status, count: r._count._all, amountEtb: round2(Number(r._sum.amountEtb ?? 0)) })),
      };
    }

    const yearFilter: Prisma.InvoiceWhereInput = yearId ? { feeVersion: { academicYearId: yearId } } : {};
    const rows = await this.prisma.invoice.findMany({
      where: { ...yearFilter, OR: [...BILLED_TARGETS] },
      select: this.invoiceSelect(),
      orderBy: { issuedAt: 'desc' },
      take: 20000,
    });
    const mapped = await this.mapInvoices(rows);
    const live = mapped.filter((r) => r.status !== 'Cancelled');
    const bucket = () => ({ invoices: 0, billedEtb: 0, discountsEtb: 0, collectedEtb: 0, outstandingEtb: 0 });
    const add = (m: Map<string, ReturnType<typeof bucket>>, key: string, r: (typeof live)[number]) => {
      const b = m.get(key) ?? bucket();
      b.invoices++;
      b.billedEtb = round2(b.billedEtb + r.originalAmountEtb + r.chargesEtb);
      b.discountsEtb = round2(b.discountsEtb + r.discountEtb);
      b.collectedEtb = round2(b.collectedEtb + r.amountPaidEtb);
      b.outstandingEtb = round2(b.outstandingEtb + r.outstandingEtb);
      m.set(key, b);
    };
    const byKind = new Map<string, ReturnType<typeof bucket>>();
    const byGrade = new Map<string, ReturnType<typeof bucket>>();
    const byStatus = new Map<string, number>();
    for (const r of live) {
      add(byKind, r.kind, r);
      add(byGrade, r.grade ?? 'Unassigned', r);
      byStatus.set(r.status, (byStatus.get(r.status) ?? 0) + 1);
    }
    // Billed by fee category from the invoice lines (recurring lines are billed once per period).
    const lines = await this.prisma.invoiceItem.findMany({
      where: { invoice: { ...yearFilter, status: { not: 'Cancelled' }, OR: [...BILLED_TARGETS] } },
      select: {
        amountEtb: true,
        feeItem: { select: { category: true, isRecurringPeriodized: true } },
        invoice: { select: { _count: { select: { monthlyObligations: true } } } },
      },
      take: 50000,
    });
    const byCategory = new Map<string, number>();
    for (const l of lines) {
      const periods = l.feeItem.isRecurringPeriodized ? Math.max(1, l.invoice._count.monthlyObligations) : 1;
      const cat = l.feeItem.category || 'Other';
      byCategory.set(cat, round2((byCategory.get(cat) ?? 0) + Number(l.amountEtb) * periods));
    }
    const paymentInvoiceScope: Prisma.PaymentWhereInput = {
      invoice: { ...yearFilter, OR: [...BILLED_TARGETS] },
    };
    const [settled, states, refunds] = await Promise.all([
      // Verified money received, including payments later refunded in full ('Refunded'): approved refunds are
      // subtracted once, in net revenue. Leaving 'Refunded' payments out here subtracted a full refund twice.
      this.prisma.payment.findMany({
        where: { ...paymentInvoiceScope, status: { in: [...SETTLED_PAYMENT_STATUSES, 'Refunded'] } },
        select: { provider: true, amount: true, verifiedAt: true, createdAt: true },
        take: 50000,
      }),
      this.prisma.payment.groupBy({
        by: ['provider', 'status'],
        where: paymentInvoiceScope,
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.refund.groupBy({
        by: ['status'],
        where: { payment: paymentInvoiceScope },
        _sum: { amountEtb: true },
        _count: { _all: true },
      }),
    ]);
    const byChannel = new Map<string, { count: number; amountEtb: number }>();
    const byMonth = new Map<string, number>();
    for (const p of settled) {
      const c = byChannel.get(channelOf(p.provider)) ?? { count: 0, amountEtb: 0 };
      c.count++;
      c.amountEtb = round2(c.amountEtb + Number(p.amount));
      byChannel.set(channelOf(p.provider), c);
      const month = (p.verifiedAt ?? p.createdAt).toISOString().slice(0, 7);
      byMonth.set(month, round2((byMonth.get(month) ?? 0) + Number(p.amount)));
    }
    const refundedEtb = round2(
      refunds.filter((r) => r.status === 'Approved' || r.status === 'Processed').reduce((sum, r) => sum + Number(r._sum.amountEtb ?? 0), 0),
    );
    const totals = live.reduce(
      (t, r) => ({
        billedEtb: round2(t.billedEtb + r.originalAmountEtb + r.chargesEtb),
        discountsEtb: round2(t.discountsEtb + r.discountEtb),
        collectedEtb: round2(t.collectedEtb + r.amountPaidEtb),
        outstandingEtb: round2(t.outstandingEtb + r.outstandingEtb),
      }),
      { billedEtb: 0, discountsEtb: 0, collectedEtb: 0, outstandingEtb: 0 },
    );
    const verifiedEtb = round2(settled.reduce((sum, p) => sum + Number(p.amount), 0));
    const toRows = (m: Map<string, ReturnType<typeof bucket>>) => [...m.entries()].map(([key, v]) => ({ key, ...v })).sort((x, y) => x.key.localeCompare(y.key));
    return {
      academicYearId: yearId,
      generatedAt: new Date().toISOString(),
      totals: { ...totals, invoices: live.length, cancelledInvoices: mapped.length - live.length, verifiedRevenueEtb: verifiedEtb, refundedEtb, netRevenueEtb: round2(verifiedEtb - refundedEtb) },
      byKind: toRows(byKind),
      byGrade: toRows(byGrade),
      byInvoiceStatus: [...byStatus.entries()].map(([status, count]) => ({ status, count })),
      billedByCategory: [...byCategory.entries()].map(([category, billedEtb]) => ({ category, billedEtb })).sort((x, y) => x.category.localeCompare(y.category)),
      collectionsByChannel: [...byChannel.entries()].map(([provider, v]) => ({ provider, ...v })),
      collectionsByMonth: [...byMonth.entries()].map(([month, amountEtb]) => ({ month, amountEtb })).sort((x, y) => x.month.localeCompare(y.month)),
      paymentStates: states.map((g) => ({ provider: g.provider, status: g.status, count: g._count._all, amountEtb: round2(Number(g._sum.amount ?? 0)) })),
      refunds: refunds.map((r) => ({ status: r.status, count: r._count._all, amountEtb: round2(Number(r._sum.amountEtb ?? 0)) })),
    };
  }

  /** Thin pass-throughs so the billing desk has one controller. */
  assign = (dto: Parameters<MonthlyObligationService['billEnrollment']>[0], userId: string) =>
    this.obligations.billEnrollment(dto, userId, { strict: true });

  bulk = (dto: { academicYearId: string; gradeId?: string }, userId: string) => this.obligations.billAcademicYear(dto, userId);

  deleteFeeItem = (feeItemId: string, userId: string) => this.feeItems.deleteFeeItem(feeItemId, userId);

  updateFeeItem = (feeItemId: string, dto: Parameters<FeeItemService['updateFeeItem']>[1], userId: string) =>
    this.feeItems.updateFeeItem(feeItemId, dto, userId);

  deactivateTariff = (feeVersionId: string, reason: string, userId: string) =>
    this.feeVersions.deactivateFeeVersion(feeVersionId, userId, reason);

  activeTariff = (academicYearId: string) => this.feeVersions.getActiveFeeVersion(academicYearId);
}
