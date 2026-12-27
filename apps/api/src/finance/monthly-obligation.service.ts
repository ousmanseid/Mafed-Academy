import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { FeeVersionService } from './fee-version.service.js';
import { FeeItemService } from './fee-item.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { Errors } from '@mafed/shared';
import { Prisma } from '@prisma/client';
import {
  ADMISSION_ONLY_CATEGORIES,
  createInvoiceWithObligations,
  feeItemLabel,
  dedupeFeeItems,
  feeKey,
  lockInvoicing,
} from './invoice-builder.js';

export interface GenerateEnrollmentInvoiceDto {
  studentEnrollmentId: string;
}

export interface AssignFeesDto {
  studentEnrollmentId: string;
  /**
   * Internal callers only (the billing desk API never forwards it): restrict billing to these fee items of the
   * published tariff. Omitted: every applicable fee not yet billed.
   */
  feeItemIds?: string[];
}

/** Enrollment statuses that may receive invoices. */
export const BILLABLE_ENROLLMENT_STATUSES = ['Pending', 'Active', 'Repeating'];


export interface GenerateObligationsDto {
  studentEnrollmentId?: string;
  studentId?: string;
  academicYearId?: string;
  feeVersionId?: string;
  annualTuitionEtb?: number;
  academicYearStartMonth?: number;
}

export interface StudentFinancialSummary {
  studentEnrollmentId: string;
  invoiceId: string;
  invoiceNumber: string;
  totalInvoiceAmountEtb: number;
  totalAllocatedEtb: number;
  remainingBalanceEtb: number;
  currency: string;
  unpaidObligationsCount: number;
  partiallyPaidObligationsCount: number;
  paidObligationsCount: number;
  obligations: Array<{
    id: string;
    periodNo: number;
    periodLabel: string;
    dueDate: Date;
    amountDue: number;
    amountAllocated: number;
    remainingAmount: number;
    status: string;
  }>;
}

/**
 * Enterprise Monthly Obligation & Prospective Invoice Generation Service
 * Source Authority: MOD-10, IC-12, BR-012, TC-041, TC-042
 *
 * Rules:
 * - IC-12: Exactly one MonthlyObligation per (invoiceId, periodNo), periodNo > 0
 * - Periodized fees are split evenly across the 10 annual academic periods (Meskerem..Sene)
 * - Invoice generation is idempotent for a student enrollment
 * - Initial obligation amountAllocated is strictly 0.00 ETB
 */
@Injectable()
export class MonthlyObligationService {
  private readonly logger = new Logger(MonthlyObligationService.name);

  // Ethiopian school calendar standard period labels (Meskerem - Sene)
  public static readonly PERIOD_LABELS: string[] = [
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

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly feeVersionService: FeeVersionService,
    private readonly feeItemService: FeeItemService,
    @Optional() private readonly mailer?: IamMailerService,
  ) { }

  /**
   * Bills an enrolled student for the fees of the approved tariff of their academic year and grade
   * (IC-12, TC-041). Without feeItemIds every applicable fee not yet billed to the enrollment is invoiced;
   * if all of them are already billed, the latest invoice is returned unchanged (idempotent).
   */
  async generateEnrollmentInvoice(
    dto: GenerateEnrollmentInvoiceDto,
    generatedByUserId: string,
  ) {
    const out = await this.billEnrollment(dto, generatedByUserId, { strict: false });
    return out.invoice;
  }

  /**
   * Fee assignment (Finance, ACT-07): creates one invoice for the selected fees of an enrollment.
   *
   * - Fees come only from the approved (Active) tariff of the enrollment's academic year, for its grade or
   *   school-wide; amounts are the tariff amounts. Application fees are never billed to enrolled students.
   * - A fee already billed to the enrollment on an invoice that is not cancelled is never billed again,
   *   also when a later tariff version re-creates the same fee (same category, label and grade).
   * - Everything runs in one transaction under the invoicing lock. Discounts and exemptions are recorded
   *   afterwards on the invoice as audited adjustments.
   */
  async billEnrollment(
    dto: AssignFeesDto,
    generatedByUserId: string,
    opts: { strict: boolean; notify?: boolean } = { strict: true },
  ): Promise<{ created: boolean; invoice: any; billedFeeItemIds: string[]; skippedFeeItemIds: string[] }> {
    if (!dto?.studentEnrollmentId || typeof dto.studentEnrollmentId !== 'string') {
      throw Errors.validation('studentEnrollmentId is required.');
    }
    const enrollment = await this.prisma.studentEnrollment.findUnique({
      where: { id: dto.studentEnrollmentId },
      include: { student: true },
    });
    if (!enrollment) {
      throw Errors.notFound(`Student enrollment ${dto.studentEnrollmentId} not found.`);
    }
    if (enrollment.status && !BILLABLE_ENROLLMENT_STATUSES.includes(enrollment.status)) {
      throw Errors.illegalState(
        `Enrollment status '${enrollment.status}' cannot be billed. Only pending or active enrollments receive invoices.`,
        'ENROLLMENT_NOT_BILLABLE',
      );
    }

    const feeVersion = await this.feeVersionService.getActiveFeeVersion(enrollment.academicYearId);
    // One line per fee: a duplicated line of an older tariff is not billed twice.
    const applicable = dedupeFeeItems(await this.feeItemService.getFeeItemsByVersion(feeVersion.id, enrollment.gradeId)).items.filter(
      (item) => !ADMISSION_ONLY_CATEGORIES.has(String(item.category).toLowerCase()),
    );
    if (applicable.length === 0) {
      throw Errors.validation(
        `The approved tariff "${feeVersion.name ?? ''}" has no fees for this student's grade.`,
        undefined,
        'NO_APPLICABLE_FEES',
      );
    }

    let requested = applicable;
    if (Array.isArray(dto.feeItemIds) && dto.feeItemIds.length > 0) {
      const ids = [...new Set(dto.feeItemIds.map(String))];
      const byId = new Map(applicable.map((i) => [i.id, i]));
      const wrong = ids.filter((id) => !byId.has(id));
      if (wrong.length > 0) {
        throw Errors.validation(
          "One or more selected fees are not part of the approved tariff for this student's academic year and grade.",
          undefined,
          'FEE_ITEM_NOT_APPLICABLE',
        );
      }
      requested = ids.map((id) => byId.get(id)!);
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await lockInvoicing(tx);
      const billed = await tx.invoiceItem.findMany({
        where: { invoice: { studentEnrollmentId: enrollment.id, status: { not: 'Cancelled' } } },
        select: { feeItemId: true, feeItem: { select: { category: true, description: true, gradeId: true } } },
      });
      const billedIds = new Set(billed.map((b) => b.feeItemId));
      const billedKeys = new Set(billed.map((b) => feeKey(b.feeItem)));
      const isBilled = (i: { id: string; category: string; description?: string | null; gradeId?: string | null }) =>
        billedIds.has(i.id) || billedKeys.has(feeKey(i));

      const already = requested.filter(isBilled);
      const toBill = requested.filter((i) => !isBilled(i));
      if (opts.strict && already.length > 0 && Array.isArray(dto.feeItemIds) && dto.feeItemIds.length > 0) {
        throw Errors.conflict(
          `Already invoiced for this student this year: ${already.map((i) => feeItemLabel(i)).join(', ')}.`,
          'FEE_ALREADY_INVOICED',
        );
      }
      if (toBill.length === 0) {
        if (opts.strict) {
          throw Errors.conflict('Every applicable fee is already invoiced for this student this year.', 'NOTHING_TO_INVOICE');
        }
        const latest = await tx.invoice.findFirst({
          where: { studentEnrollmentId: enrollment.id, transferRequestId: null, documentRequestId: null, status: { not: 'Cancelled' } },
          include: { monthlyObligations: { orderBy: { periodNo: 'asc' } }, invoiceItems: true },
          orderBy: { issuedAt: 'desc' },
        });
        return { created: false, invoice: latest, billed: [] as string[], skipped: already.map((i) => i.id) };
      }

      const invoice = await createInvoiceWithObligations(tx, {
        feeVersion: { id: feeVersion.id, periodCount: feeVersion.periodCount, effectiveFrom: feeVersion.effectiveFrom },
        studentEnrollmentId: enrollment.id,
        items: toBill,
      });

      await this.audit.log(
        {
          actorUserId: generatedByUserId || undefined,
          action: 'ENROLLMENT_INVOICE_GENERATED',
          entityType: 'Invoice',
          entityId: invoice.id,
          details: {
            invoiceNumber: invoice.invoiceNumber,
            studentEnrollmentId: enrollment.id,
            studentId: enrollment.studentId,
            academicYearId: enrollment.academicYearId,
            gradeId: enrollment.gradeId,
            feeVersionId: feeVersion.id,
            feeItemIds: toBill.map((i) => i.id),
            totalAmountEtb: invoice.totalAmountEtbNumber,
            periodCount: invoice.monthlyObligations.length,
          },
        },
        tx,
      );

      const fresh = await tx.invoice.findUnique({
        where: { id: invoice.id },
        include: { monthlyObligations: { orderBy: { periodNo: 'asc' } }, invoiceItems: true },
      });
      return { created: true, invoice: fresh, billed: toBill.map((i) => i.id), skipped: already.map((i) => i.id) };
    });

    if (result.created) {
      this.logger.log(
        `Generated invoice ${result.invoice?.invoiceNumber} for enrollment ${enrollment.id} (${result.billed.length} fee item(s))`,
      );
      if (opts.notify !== false) {
        void this.notifyInvoice(enrollment, result.invoice); // best effort, logs its own failures
      }
    }
    return { created: result.created, invoice: result.invoice, billedFeeItemIds: result.billed, skippedFeeItemIds: result.skipped };
  }

  /**
   * Fee distribution: bills every pending or active enrollment of an academic year (optionally one grade) for
   * the fees of the tariff in force that are not invoiced to it yet. One tariff serves every student: the
   * fees that apply to an enrollment are the school-wide ones plus those of its grade (application and
   * registration fees are admission fees, never billed here).
   *
   * - Enrollments are read in pages of 200; per page one query finds what is already billed, so students who
   *   have every fee are skipped without opening a transaction. Each enrollment that needs billing is billed
   *   in its own transaction under the invoicing lock (safe to re-run; never a duplicate invoice line).
   * - respectCancelled (the automatic sweep): a fee on an invoice Finance cancelled is not billed again
   *   automatically; Finance re-bills it from the billing desk when it should be.
   * - Failures are reported per enrollment, never hidden.
   */
  async billAcademicYear(
    dto: { academicYearId: string; gradeId?: string },
    userId: string | null,
    opts: { respectCancelled?: boolean; auditWhenIdle?: boolean } = {},
  ) {
    if (!dto?.academicYearId) throw Errors.validation('academicYearId is required.');
    const version = await this.feeVersionService.getActiveFeeVersion(dto.academicYearId);
    const billable = version.feeItems.filter(
      (i) => !ADMISSION_ONLY_CATEGORIES.has(String(i.category).toLowerCase()) && Number(i.amountEtb) > 0,
    );
    const summary = {
      feeVersionId: version.id,
      feeVersionName: version.name,
      enrollments: 0,
      invoicesCreated: 0,
      alreadyInvoiced: 0,
      noApplicableFees: 0,
      failed: [] as Array<{ studentEnrollmentId: string; reason: string }>,
    };
    const PAGE = 200;
    let cursor: string | null = null;
    for (; ;) {
      const page: Array<{ id: string; gradeId: string }> = await this.prisma.studentEnrollment.findMany({
        where: {
          academicYearId: dto.academicYearId,
          ...(dto.gradeId ? { gradeId: dto.gradeId } : {}),
          status: { in: BILLABLE_ENROLLMENT_STATUSES },
        },
        select: { id: true, gradeId: true },
        orderBy: { id: 'asc' },
        take: PAGE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      if (page.length === 0) break;
      cursor = page[page.length - 1]!.id;
      summary.enrollments += page.length;

      const billed = await this.prisma.invoiceItem.findMany({
        where: {
          invoice: {
            studentEnrollmentId: { in: page.map((e) => e.id) },
            ...(opts.respectCancelled ? {} : { status: { not: 'Cancelled' } }),
          },
        },
        select: {
          feeItemId: true,
          invoice: { select: { studentEnrollmentId: true } },
          feeItem: { select: { category: true, description: true, gradeId: true } },
        },
        take: PAGE * 100,
      });
      const byEnrollment = new Map<string, { ids: Set<string>; keys: Set<string> }>();
      for (const b of billed) {
        const id = b.invoice.studentEnrollmentId;
        if (!id) continue;
        const entry = byEnrollment.get(id) ?? { ids: new Set<string>(), keys: new Set<string>() };
        entry.ids.add(b.feeItemId);
        entry.keys.add(feeKey(b.feeItem));
        byEnrollment.set(id, entry);
      }

      for (const e of page) {
        const forGrade = billable.filter((i) => !i.gradeId || i.gradeId === e.gradeId);
        if (forGrade.length === 0) {
          summary.noApplicableFees++;
          continue;
        }
        const had = byEnrollment.get(e.id);
        const due = forGrade.filter((i) => !had || (!had.ids.has(i.id) && !had.keys.has(feeKey(i))));
        if (due.length === 0) {
          summary.alreadyInvoiced++;
          continue;
        }
        try {
          const out = await this.billEnrollment(
            { studentEnrollmentId: e.id, feeItemIds: due.map((i) => i.id) },
            userId ?? '',
            { strict: false, notify: false },
          );
          if (out.created) summary.invoicesCreated++;
          else summary.alreadyInvoiced++;
        } catch (err: any) {
          summary.failed.push({ studentEnrollmentId: e.id, reason: String(err?.message ?? err).slice(0, 200) });
        }
      }
      if (page.length < PAGE) break;
    }
    if (opts.auditWhenIdle !== false || summary.invoicesCreated > 0 || summary.failed.length > 0) {
      await this.audit.log({
        actorUserId: userId ?? undefined,
        action: 'BULK_INVOICES_GENERATED',
        entityType: 'AcademicYear',
        entityId: dto.academicYearId,
        details: {
          gradeId: dto.gradeId ?? null,
          feeVersionId: version.id,
          trigger: userId ? 'user' : 'sweep',
          enrollments: summary.enrollments,
          invoicesCreated: summary.invoicesCreated,
          alreadyInvoiced: summary.alreadyInvoiced,
          noApplicableFees: summary.noApplicableFees,
          failed: summary.failed.length,
        },
      });
    }
    return summary;
  }

  /**
   * Sends overdue fee reminder emails for unpaid/partially-paid obligations past dueDate.
   * Bounded concurrency (3), deduped per invoice+month so repeated runs never spam families.
   */
  async sendOverdueFeeReminders(opts: { academicYearId?: string; maxInvoices?: number } = {}) {
    if (!this.mailer) return { checked: 0, sent: 0, skipped: 0, failed: 0 };
    const take = Math.min(Math.max(Number(opts.maxInvoices) || 50, 1), 200);
    const today = new Date();
    const todayStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    const monthTag = `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(2, '0')}`;

    const overdue = await this.prisma.monthlyObligation.findMany({
      where: {
        status: { in: ['Unpaid', 'PartiallyPaid'] },
        dueDate: { lt: todayStart },
        invoice: {
          status: { in: ['Issued', 'PartiallyPaid'] },
          studentEnrollmentId: { not: null },
          ...(opts.academicYearId ? { feeVersion: { academicYearId: opts.academicYearId } } : {}),
        },
      },
      orderBy: { dueDate: 'asc' },
      take: take * 4,
      select: {
        dueDate: true,
        amountDue: true,
        amountAllocated: true,
        invoice: { select: { id: true, invoiceNumber: true, studentEnrollmentId: true } },
      },
    });

    const byInvoice = new Map<string, { invoiceNumber: string; enrollmentId: string; overdueEtb: number; earliestDue: Date }>();
    for (const row of overdue) {
      const enrId = row.invoice.studentEnrollmentId;
      if (!enrId) continue;
      const due = Math.max(0, Number(row.amountDue) - Number(row.amountAllocated));
      if (due <= 0.009) continue;
      const cur = byInvoice.get(row.invoice.id);
      if (cur) {
        cur.overdueEtb += due;
        if (row.dueDate < cur.earliestDue) cur.earliestDue = row.dueDate;
      } else if (byInvoice.size < take) {
        byInvoice.set(row.invoice.id, {
          invoiceNumber: row.invoice.invoiceNumber,
          enrollmentId: enrId,
          overdueEtb: due,
          earliestDue: row.dueDate,
        });
      }
    }
    if (byInvoice.size === 0) return { checked: 0, sent: 0, skipped: 0, failed: 0 };

    const enrollments = await this.prisma.studentEnrollment.findMany({
      where: { id: { in: [...new Set([...byInvoice.values()].map((v) => v.enrollmentId))] } },
      select: {
        id: true,
        student: {
          select: {
            studentCode: true,
            person: {
              select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { email: true } } },
            },
            parentStudentLinks: {
              where: { verificationStatus: 'Verified', notificationAccess: true, isActive: true },
              select: {
                guardian: {
                  select: {
                    person: {
                      select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { email: true } } },
                    },
                  },
                },
              },
            },
          },
        },
      },
      take: take,
    });
    const enrMap = new Map(enrollments.map((e) => [e.id, e]));
    const jobs: Array<() => Promise<{ sent: boolean; skipped?: boolean }>> = [];

    for (const inv of byInvoice.values()) {
      const enr = enrMap.get(inv.enrollmentId);
      if (!enr) continue;
      const sName = `${enr.student.person?.firstName ?? ''} ${enr.student.person?.lastName ?? ''}`.trim() || enr.student.studentCode;
      const recipients = new Map<string, string>();
      const sEmail = (enr.student.person?.primaryEmail || enr.student.person?.userAccount?.email || '').trim();
      if (sEmail) recipients.set(sEmail.toLowerCase(), sName);
      for (const link of enr.student.parentStudentLinks || []) {
        const gp = link.guardian?.person;
        const gEmail = (gp?.primaryEmail || gp?.userAccount?.email || '').trim();
        if (!gEmail) continue;
        const gName = `${gp?.firstName ?? ''} ${gp?.lastName ?? ''}`.trim() || 'Parent / Guardian';
        if (!recipients.has(gEmail.toLowerCase())) recipients.set(gEmail.toLowerCase(), gName);
      }
      const dueStr = inv.earliestDue.toISOString().slice(0, 10);
      for (const [toEmail, recipientName] of recipients) {
        jobs.push(async () => {
          const r = await this.mailer!.sendFeeInvoiceOrReminderEmail({
            toEmail,
            recipientName,
            studentName: sName,
            studentCode: enr.student.studentCode,
            invoiceNumber: `${inv.invoiceNumber}`,
            amountEtb: Math.round(inv.overdueEtb * 100) / 100,
            dueDate: `${dueStr} (${monthTag})`,
            isOverdueReminder: true,
          });
          if (r.duplicatePrevented || r.status === 'SUPPRESSED_BY_PREFERENCE') return { sent: false, skipped: true };
          return { sent: Boolean(r.sent) };
        });
      }
    }

    let sent = 0;
    let skipped = 0;
    let failed = 0;
    for (let i = 0; i < jobs.length; i += 3) {
      const batch = await Promise.allSettled(jobs.slice(i, i + 3).map((fn) => fn()));
      for (const item of batch) {
        if (item.status === 'fulfilled') {
          if (item.value.sent) sent++;
          else if (item.value.skipped) skipped++;
          else failed++;
        } else {
          failed++;
        }
      }
    }
    return { checked: byInvoice.size, sent, skipped, failed };
  }

  private async notifyInvoice(
    enrollment: { studentId: string; student: { studentCode: string } },
    createdInvoice: { invoiceNumber: string; totalAmountEtb: Prisma.Decimal | number; monthlyObligations?: Array<{ dueDate: Date }> } | null,
  ) {
    if (!createdInvoice || !this.mailer || typeof (this.prisma as any).student?.findUnique !== 'function') return;
    try {
      const student = await this.prisma.student.findUnique({
        where: { id: enrollment.studentId },
        include: {
          person: {
            select: {
              firstName: true,
              lastName: true,
              primaryEmail: true,
              userAccount: { select: { email: true } },
            },
          },
          parentStudentLinks: {
            where: { verificationStatus: 'Verified', notificationAccess: true, isActive: true },
            include: {
              guardian: {
                include: {
                  person: {
                    select: {
                      primaryEmail: true,
                      firstName: true,
                      lastName: true,
                      userAccount: { select: { email: true } },
                    },
                  },
                },
              },
            },
          },
        },
      });
      const studentName =
        `${student?.person?.firstName ?? ''} ${student?.person?.lastName ?? ''}`.trim() || enrollment.student.studentCode;
      const firstDue = createdInvoice.monthlyObligations?.[0]?.dueDate
        ? new Date(createdInvoice.monthlyObligations[0].dueDate).toISOString().slice(0, 10)
        : undefined;
      const recipients = new Map<string, { toEmail: string; recipientName: string }>();
      const studentEmail = (student?.person?.primaryEmail || student?.person?.userAccount?.email || '').trim();
      if (studentEmail) {
        recipients.set(studentEmail.toLowerCase(), { toEmail: studentEmail, recipientName: studentName });
      }
      for (const link of student?.parentStudentLinks || []) {
        const gPerson = link.guardian?.person;
        const gEmail = (gPerson?.primaryEmail || gPerson?.userAccount?.email || '').trim();
        if (!gEmail) continue;
        const gName = `${gPerson?.firstName ?? ''} ${gPerson?.lastName ?? ''}`.trim() || 'Parent / Guardian';
        if (!recipients.has(gEmail.toLowerCase())) {
          recipients.set(gEmail.toLowerCase(), { toEmail: gEmail, recipientName: gName });
        }
      }
      const mailer = this.mailer;
      await Promise.allSettled(
        Array.from(recipients.values()).map(({ toEmail, recipientName }) =>
          mailer.sendFeeInvoiceOrReminderEmail({
            toEmail,
            recipientName,
            studentName,
            studentCode: enrollment.student.studentCode,
            invoiceNumber: createdInvoice.invoiceNumber,
            amountEtb: Number(createdInvoice.totalAmountEtb),
            dueDate: firstDue,
            isOverdueReminder: false,
          }),
        ),
      );
    } catch (err: any) {
      this.logger.warn(`Non-blocking invoice email failure for ${createdInvoice.invoiceNumber}: ${err?.message || err}`);
    }
  }

  /**
   * Retrieve real-time financial balance and obligation breakdown for an enrollment (TC-042)
   */
  async getStudentFinancialSummary(
    studentEnrollmentId: string,
  ): Promise<StudentFinancialSummary> {
    const invoice = await this.prisma.invoice.findFirst({
      where: { studentEnrollmentId },
      include: {
        monthlyObligations: {
          orderBy: { periodNo: 'asc' },
        },
      },
    });

    if (!invoice) {
      throw Errors.notFound(`No invoice found for student enrollment ${studentEnrollmentId}.`);
    }

    let totalAllocated = 0;
    let unpaidCount = 0;
    let partiallyPaidCount = 0;
    let paidCount = 0;

    const mappedObligations = invoice.monthlyObligations.map((ob) => {
      const due = Number(ob.amountDue);
      const allocated = Number(ob.amountAllocated);
      const remaining = Math.max(0, due - allocated);
      totalAllocated += allocated;

      if (ob.status === 'Paid') {
        paidCount++;
      } else if (ob.status === 'PartiallyPaid') {
        partiallyPaidCount++;
      } else {
        unpaidCount++;
      }

      return {
        id: ob.id,
        periodNo: ob.periodNo,
        periodLabel: ob.periodLabel,
        dueDate: ob.dueDate,
        amountDue: due,
        amountAllocated: allocated,
        remainingAmount: Math.round(remaining * 100) / 100,
        status: ob.status,
      };
    });

    const totalInvoiceAmount = Number(invoice.totalAmountEtb);
    const remainingBalance = Math.max(0, totalInvoiceAmount - totalAllocated);

    return {
      studentEnrollmentId,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      totalInvoiceAmountEtb: totalInvoiceAmount,
      totalAllocatedEtb: Math.round(totalAllocated * 100) / 100,
      remainingBalanceEtb: Math.round(remainingBalance * 100) / 100,
      currency: invoice.currency,
      unpaidObligationsCount: unpaidCount,
      partiallyPaidObligationsCount: partiallyPaidCount,
      paidObligationsCount: paidCount,
      obligations: mappedObligations,
    };
  }

  /**
   * Legacy generation entry point (POST finance/obligations/generate). Invoices are always built from the
   * approved tariff of an enrollment: callers pass studentEnrollmentId, or studentId (+ academicYearId,
   * default: the current academic year) which is resolved to that student's enrollment. Caller-supplied
   * amounts are not accepted.
   */
  async generateProspectiveObligations(
    dto: GenerateObligationsDto,
    userId: string,
  ) {
    let studentEnrollmentId = dto?.studentEnrollmentId;
    if (!studentEnrollmentId && dto?.studentId) {
      const yearId =
        dto.academicYearId ??
        (await this.prisma.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } }))?.id;
      if (!yearId) throw Errors.validation('academicYearId is required: no current academic year is set.');
      const enrollment = await this.prisma.studentEnrollment.findFirst({
        where: { studentId: dto.studentId, academicYearId: yearId },
        select: { id: true },
      });
      if (!enrollment) {
        throw Errors.notFound('The student has no enrollment in that academic year. Enroll the student before billing.');
      }
      studentEnrollmentId = enrollment.id;
    }
    if (!studentEnrollmentId) {
      throw Errors.validation('studentEnrollmentId (or studentId) is required to generate an invoice.');
    }
    return await this.generateEnrollmentInvoice({ studentEnrollmentId }, userId);
  }

  /**
   * All obligations of a student's invoices (every enrollment, cancelled invoices excluded).
   */
  async getStudentObligations(studentId: string) {
    const enrollments = await this.prisma.studentEnrollment.findMany({ where: { studentId }, select: { id: true }, take: 50 });
    if (enrollments.length === 0) return [];
    return await this.prisma.monthlyObligation.findMany({
      where: {
        invoice: { status: { not: 'Cancelled' }, studentEnrollmentId: { in: enrollments.map((e) => e.id) } },
      },
      include: { invoice: { select: { id: true, invoiceNumber: true, status: true } } },
      orderBy: [{ dueDate: 'asc' }, { periodNo: 'asc' }],
      take: 500,
    });
  }

  async listUnpaidObligationsSummaryAndRows() {
    return await this.getUnpaidObligations();
  }

  /**
   * Get unpaid or overdue obligations across the school (bounded to 250 soonest due)
   */
  async getUnpaidObligations(daysOverdue?: number) {
    const where: any = {
      status: { in: ['Unpaid', 'PartiallyPaid'] },
    };
    if (daysOverdue) {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - daysOverdue);
      where.dueDate = { lt: cutoff };
    }
    return await this.prisma.monthlyObligation.findMany({
      where,
      orderBy: { dueDate: 'asc' },
      take: 250,
    });
  }
}
