import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { FeeVersionService } from './fee-version.service.js';
import { FeeItemService } from './fee-item.service.js';
import { BILLABLE_ENROLLMENT_STATUSES, MonthlyObligationService } from './monthly-obligation.service.js';
import {
  ADMISSION_ONLY_CATEGORIES,
  BILLABLE_FEE_VERSION_STATUSES,
  derivedInvoiceStatus,
  feeItemLabel,
  invoiceFigures,
  loadEffectiveFeeVersion,
  pickEffectiveFeeVersion,
  SETTLED_PAYMENT_STATUSES,
  round2,
} from './invoice-builder.js';

const SETTLED = ['Verified', 'Allocated', 'Receipted'];
const PENDING = ['Initiated', 'Pending', 'Timeout'];
const FAILED = ['Failed', 'Reversed', 'Duplicate'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface InvoiceListQuery {
  status?: string;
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
  ) {}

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
    const where: Prisma.FeeVersionWhereInput = academicYearId ? { academicYearId } : {};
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
    const steps = versions.length
      ? await this.prisma.auditLog.findMany({
          where: {
            targetEntity: 'FeeVersion',
            targetId: { in: versions.map((v) => v.id) },
            action: { in: ['FEE_VERSION_SUBMITTED', 'FEE_VERSION_REJECTED', 'FEE_VERSION_APPROVED'] },
          },
          select: { targetId: true, action: true, actorUserId: true, reason: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 1000,
        })
      : [];
    const lastStep = (id: string, action: string) => steps.find((st) => st.targetId === id && st.action === action);
    const userIds = [
      ...new Set([
        ...versions.flatMap((v) => [v.proposedByUserId, v.approvedByUserId].filter(Boolean) as string[]),
        ...(steps.map((st) => st.actorUserId).filter(Boolean) as string[]),
      ]),
    ];
    const users = userIds.length
      ? await this.prisma.userAccount.findMany({
          where: { id: { in: userIds } },
          select: { id: true, username: true, person: { select: { firstName: true, lastName: true } } },
          take: userIds.length,
        })
      : [];
    const userName = new Map(users.map((u) => [u.id, personName(u.person) || u.username]));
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
      })),
      };
    });
  }

  /** Who did what to a tariff, oldest first: created, fees added/removed, submitted, approved, rejected. */
  async tariffHistory(feeVersionId: string) {
    const version = await this.prisma.feeVersion.findUnique({ where: { id: feeVersionId }, select: { id: true } });
    if (!version) throw Errors.notFound('Tariff not found.');
    const rows = await this.prisma.auditLog.findMany({
      where: {
        OR: [
          { targetEntity: 'FeeVersion', targetId: feeVersionId },
          { targetEntity: 'FeeItem', afterRedacted: { path: ['feeVersionId'], equals: feeVersionId } },
        ],
      },
      select: { id: true, action: true, actorUserId: true, reason: true, afterRedacted: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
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
        fee: typeof d.category === 'string' ? { category: d.category, description: d.description ?? null, amountEtb: d.amountEtb ?? null } : null,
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
            where: { studentEnrollmentId: { in: ids }, status: { not: 'Cancelled' } },
            select: {
              studentEnrollmentId: true,
              totalAmountEtb: true,
              status: true,
              monthlyObligations: { select: { amountDue: true, amountAllocated: true, status: true } },
              adjustments: { select: { adjustmentType: true, amountEtb: true } },
              payments: { where: { status: { in: SETTLED_PAYMENT_STATUSES } }, select: { amount: true, status: true }, take: 200 },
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
    const enrollment = await this.prisma.studentEnrollment.findUnique({
      where: { id: studentEnrollmentId },
      select: {
        id: true,
        academicYearId: true,
        gradeId: true,
        status: true,
        student: { select: { studentCode: true, person: { select: { firstName: true, middleName: true, lastName: true } } } },
      },
    });
    if (!enrollment) throw Errors.notFound('Enrollment not found.');
    const version = await loadEffectiveFeeVersion(this.prisma, enrollment.academicYearId);
    const billed = await this.prisma.invoiceItem.findMany({
      where: { invoice: { studentEnrollmentId, status: { not: 'Cancelled' } } },
      select: { feeItemId: true, invoice: { select: { invoiceNumber: true } }, feeItem: { select: { category: true, description: true, gradeId: true } } },
      take: 500,
    });
    const key = (i: { category: string; description?: string | null; gradeId?: string | null }) =>
      `${i.category.toLowerCase()}|${(i.description ?? '').trim().toLowerCase()}|${i.gradeId ?? ''}`;
    const billedBy = new Map<string, string>();
    for (const b of billed) {
      billedBy.set(b.feeItemId, b.invoice.invoiceNumber);
      billedBy.set(key(b.feeItem), b.invoice.invoiceNumber);
    }
    const [grade, year] = await Promise.all([
      this.prisma.grade.findUnique({ where: { id: enrollment.gradeId }, select: { name: true } }),
      this.prisma.academicYear.findUnique({ where: { id: enrollment.academicYearId }, select: { name: true } }),
    ]);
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
          alreadyInvoiced: invoiceNumber !== null,
          invoiceNumber,
        };
      }),
    };
  }

  async listInvoices(query: InvoiceListQuery) {
    const take = Math.min(Math.max(Number(query.take) || 50, 1), 200);
    const skip = Math.max(Number(query.skip) || 0, 0);
    // Student invoices and applicants' admission-fee invoices.
    const where: Prisma.InvoiceWhereInput = { OR: [{ studentEnrollmentId: { not: null } }, { applicationId: { not: null } }] };
    const q = (query.q ?? '').trim();
    if (query.academicYearId || query.gradeId || q) {
      const enrollments = await this.prisma.studentEnrollment.findMany({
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
      if (query.gradeId || (q && !/^INV-/i.test(q))) {
        const apps = await this.prisma.application.findMany({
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
        });
        appWhere.applicationId = { in: apps.map((a) => a.id) };
      }
      where.OR = [{ studentEnrollmentId: { in: enrollments.map((e) => e.id) } }, appWhere];
      if (q && /^INV-/i.test(q)) where.invoiceNumber = { contains: q, mode: 'insensitive' };
    }
    const statusFilter = (query.status ?? '').trim();
    if (statusFilter === 'Cancelled') where.status = 'Cancelled';
    else if (statusFilter) where.status = { not: 'Cancelled' };

    // Status is derived from obligations; filter after deriving so it never disagrees with the balance.
    const rows = await this.prisma.invoice.findMany({
      where,
      select: this.invoiceSelect(),
      orderBy: { issuedAt: 'desc' },
      take: statusFilter && statusFilter !== 'Cancelled' ? 2000 : take + skip,
    });
    const mapped = await this.mapInvoices(rows);
    const filtered = statusFilter && statusFilter !== 'Cancelled'
      ? mapped.filter((r) => (statusFilter === 'Unpaid' ? r.status === 'Issued' : statusFilter === 'Outstanding' ? r.outstandingEtb > 0 : r.status === statusFilter))
      : mapped;
    return { total: filtered.length, rows: filtered.slice(skip, skip + take) };
  }

  private invoiceSelect() {
    return {
      id: true,
      invoiceNumber: true,
      studentEnrollmentId: true,
      applicationId: true,
      totalAmountEtb: true,
      status: true,
      issuedAt: true,
      feeVersion: { select: { name: true, academicYearId: true } },
      invoiceItems: { select: { description: true, amountEtb: true } },
      monthlyObligations: { select: { amountDue: true, amountAllocated: true, status: true } },
      adjustments: { select: { adjustmentType: true, amountEtb: true } },
      payments: { select: { status: true, provider: true, amount: true }, take: 50 },
    } satisfies Prisma.InvoiceSelect;
  }

  private async mapInvoices(rows: Array<Prisma.InvoiceGetPayload<{ select: ReturnType<FeeBillingService['invoiceSelect']> }>>) {
    const enrollmentIds = [...new Set(rows.map((r) => r.studentEnrollmentId!).filter(Boolean))];
    const enrollments = enrollmentIds.length
      ? await this.prisma.studentEnrollment.findMany({
          where: { id: { in: enrollmentIds } },
          select: {
            id: true,
            studentId: true,
            gradeId: true,
            student: { select: { studentCode: true, person: { select: { firstName: true, middleName: true, lastName: true } } } },
          },
          take: enrollmentIds.length,
        })
      : [];
    const applicationIds = [...new Set(rows.map((r) => r.applicationId).filter(Boolean) as string[])];
    const [grades, years, applications] = await Promise.all([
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
      return {
        invoiceId: r.id,
        invoiceNumber: r.invoiceNumber,
        kind: a ? ('Admission' as const) : ('Student' as const),
        applicationNumber: a?.applicationNumber ?? null,
        applicationStatus: a?.status ?? null,
        studentId: e?.studentId ?? null,
        studentCode: e?.student.studentCode ?? a?.applicationNumber ?? '',
        studentName: e ? personName(e.student.person) : a?.studentName ?? '',
        grade: e ? gradeById.get(e.gradeId) ?? null : a?.targetGradeId ? gradeById.get(a.targetGradeId) ?? null : null,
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
    const inv = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      select: {
        ...this.invoiceSelect(),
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
          },
          orderBy: { createdAt: 'desc' },
          take: 100,
        },
      },
    });
    if (!inv) throw Errors.notFound('Invoice not found.');
    const [summary] = await this.mapInvoices([inv as any]);
    // Payments recorded against the obligations by Finance (bank, cash) are linked through allocations.
    const allocated = await this.prisma.paymentAllocation.findMany({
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
    const payments = new Map<string, any>();
    for (const p of inv.payments) payments.set(p.id, p);
    for (const a of allocated) if (!payments.has(a.payment.id)) payments.set(a.payment.id, a.payment);
    return {
      ...summary,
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
          testMode: p.provider === 'chapa',
          reference: p.providerReference,
          method: p.paymentMethod,
          amountEtb: round2(Number(p.amount)),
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
  async summary(academicYearId?: string) {
    const yearId =
      academicYearId ?? (await this.prisma.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } }))?.id ?? null;
    const enrollmentFilter: Prisma.InvoiceWhereInput = yearId ? { feeVersion: { academicYearId: yearId } } : {};
    const [versions, feeItemCount, invoices, payments, receiptCount, chapaGroups] = await Promise.all([
      this.prisma.feeVersion.groupBy({ by: ['status'], where: yearId ? { academicYearId: yearId } : {}, _count: { _all: true } }),
      this.prisma.feeItem.count({ where: { feeVersion: { ...(yearId ? { academicYearId: yearId } : {}), status: { in: BILLABLE_FEE_VERSION_STATUSES } } } }),
      this.prisma.invoice.findMany({
        where: { ...enrollmentFilter, OR: [{ studentEnrollmentId: { not: null } }, { applicationId: { not: null } }] },
        select: {
          status: true,
          totalAmountEtb: true,
          monthlyObligations: { select: { amountDue: true, amountAllocated: true, status: true } },
          adjustments: { select: { adjustmentType: true, amountEtb: true } },
          payments: { where: { status: { in: SETTLED_PAYMENT_STATUSES } }, select: { amount: true, status: true }, take: 200 },
          _count: { select: { invoiceItems: true } },
        },
        take: 20000,
      }),
      this.prisma.payment.groupBy({ by: ['status'], _sum: { amount: true }, _count: { _all: true } }),
      this.prisma.receipt.count(),
      this.prisma.payment.groupBy({ by: ['status'], where: { provider: 'chapa' }, _sum: { amount: true }, _count: { _all: true } }),
    ]);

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
      payments: {
        verifiedRevenueEtb: sumOf(payments, SETTLED),
        verifiedCount: countOf(payments, SETTLED),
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

  /** Thin pass-throughs so the billing desk has one controller. */
  assign = (dto: Parameters<MonthlyObligationService['billEnrollment']>[0], userId: string) =>
    this.obligations.billEnrollment(dto, userId, { strict: true });

  bulk = (dto: { academicYearId: string; gradeId?: string }, userId: string) => this.obligations.billAcademicYear(dto, userId);

  deleteFeeItem = (feeItemId: string, userId: string) => this.feeItems.deleteFeeItem(feeItemId, userId);

  activeTariff = (academicYearId: string) => this.feeVersions.getActiveFeeVersion(academicYearId);
}
