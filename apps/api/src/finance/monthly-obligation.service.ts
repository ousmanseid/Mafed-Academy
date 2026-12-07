import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { FeeVersionService } from './fee-version.service.js';
import { FeeItemService } from './fee-item.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { Errors } from '@mafed/shared';
import { Prisma } from '@prisma/client';

export interface GenerateEnrollmentInvoiceDto {
  studentEnrollmentId: string;
}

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
   * Generate prospective annual invoice with 10 monthly obligations for an enrolled student (IC-12, TC-041)
   */
  async generateEnrollmentInvoice(
    dto: GenerateEnrollmentInvoiceDto,
    generatedByUserId: string,
  ) {
    const enrollment = await this.prisma.studentEnrollment.findUnique({
      where: { id: dto.studentEnrollmentId },
      include: {
        student: true,
      },
    });

    if (!enrollment) {
      throw Errors.notFound(`Student enrollment ${dto.studentEnrollmentId} not found.`);
    }

    // Check if invoice already exists for this enrollment
    const existingInvoice = await this.prisma.invoice.findFirst({
      where: { studentEnrollmentId: dto.studentEnrollmentId },
      include: {
        monthlyObligations: { orderBy: { periodNo: 'asc' } },
        invoiceItems: true,
      },
    });

    if (existingInvoice) {
      return existingInvoice;
    }

    const academicYearId = enrollment.academicYearId;
    const gradeId = enrollment.gradeId;

    // Get active fee version for the academic year
    const feeVersion = await this.feeVersionService.getActiveFeeVersion(academicYearId);

    // Get fee items applicable to this grade or school-wide
    const feeItems = await this.feeItemService.getFeeItemsByVersion(feeVersion.id, gradeId);

    if (feeItems.length === 0) {
      throw Errors.validation(`No fee items found in active fee version for grade ${gradeId}.`);
    }

    const periodCount = feeVersion.periodCount ?? 10;

    const createdInvoice = await this.prisma.$transaction(async (tx) => {
      // 1. Generate unique invoice number: INV-YYYY-SEQ
      const yearStr = new Date().getFullYear().toString();
      const invoiceCount = await tx.invoice.count();
      const invoiceNumber = `INV-${yearStr}-${(invoiceCount + 1).toString().padStart(6, '0')}`;

      // Separate one-time and recurring periodized fee items
      let oneTimeTotal = 0;
      let monthlyRecurringTotal = 0;

      for (const item of feeItems) {
        const amt = Number(item.amountEtb);
        if (item.isRecurringPeriodized) {
          monthlyRecurringTotal += amt;
        } else {
          oneTimeTotal += amt;
        }
      }

      const totalInvoiceAmount = oneTimeTotal + monthlyRecurringTotal * periodCount;

      // 2. Create Invoice header
      const invoice = await tx.invoice.create({
        data: {
          invoiceNumber,
          feeVersionId: feeVersion.id,
          studentEnrollmentId: dto.studentEnrollmentId,
          totalAmountEtb: new Prisma.Decimal(totalInvoiceAmount),
          currency: 'ETB',
          status: 'Issued',
        },
      });

      // 3. Create InvoiceItems
      if (typeof (tx.invoiceItem as any).createMany === 'function') {
        await (tx.invoiceItem as any).createMany({
          data: feeItems.map((item) => ({
            invoiceId: invoice.id,
            feeItemId: item.id,
            description: `${item.category} (${item.isRecurringPeriodized ? 'Monthly' : 'One-time'})`,
            amountEtb: item.amountEtb,
          })),
        });
      } else {
        await Promise.all(
          feeItems.map((item) =>
            tx.invoiceItem.create({
              data: {
                invoiceId: invoice.id,
                feeItemId: item.id,
                description: `${item.category} (${item.isRecurringPeriodized ? 'Monthly' : 'One-time'})`,
                amountEtb: item.amountEtb,
              },
            }),
          ),
        );
      }

      // 4. Generate IC-12 MonthlyObligations (periodNo = 1..periodCount)
      const baseDate = new Date(feeVersion.effectiveFrom);
      const obligationPayloads = Array.from({ length: periodCount }, (_, idx) => {
        const period = idx + 1;
        const dueDate = new Date(baseDate);
        dueDate.setMonth(dueDate.getMonth() + (period - 1));
        dueDate.setDate(5);
        const label = MonthlyObligationService.PERIOD_LABELS[period - 1] ?? `Period ${period}`;
        const periodAmount = period === 1 ? monthlyRecurringTotal + oneTimeTotal : monthlyRecurringTotal;
        return {
          invoiceId: invoice.id,
          periodNo: period,
          periodLabel: label,
          dueDate,
          amountDue: new Prisma.Decimal(periodAmount),
          amountAllocated: new Prisma.Decimal(0),
          status: 'Unpaid',
        };
      });

      const obligations =
        typeof (tx.monthlyObligation as any).createManyAndReturn === 'function'
          ? await (tx.monthlyObligation as any).createManyAndReturn({ data: obligationPayloads })
          : await Promise.all(
            obligationPayloads.map((data) => tx.monthlyObligation.create({ data })),
          );

      // 5. Audit log
      await this.audit.log(
        {
          actorUserId: generatedByUserId,
          action: 'ENROLLMENT_INVOICE_GENERATED',
          entityType: 'Invoice',
          entityId: invoice.id,
          details: {
            invoiceNumber,
            studentEnrollmentId: dto.studentEnrollmentId,
            totalAmountEtb: totalInvoiceAmount,
            periodCount,
          },
        },
        tx,
      );

      this.logger.log(
        `Generated prospective invoice ${invoiceNumber} (${totalInvoiceAmount} ETB) with ${periodCount} obligations for enrollment ${dto.studentEnrollmentId}`,
      );

      return {
        ...invoice,
        monthlyObligations: obligations,
      };
    });

    if (this.mailer && typeof (this.prisma as any).student?.findUnique === 'function') {
      try {
        const student = await this.prisma.student.findUnique({
          where: { id: enrollment.studentId },
          include: {
            person: { select: { firstName: true, lastName: true, primaryEmail: true } },
            parentStudentLinks: {
              where: { verificationStatus: 'Verified', notificationAccess: true },
              include: { guardian: { include: { person: { select: { primaryEmail: true, firstName: true, lastName: true } } } } },
            },
          },
        });
        const studentName =
          `${student?.person?.firstName ?? ''} ${student?.person?.lastName ?? ''}`.trim() ||
          enrollment.student.studentCode;
        const firstDue = createdInvoice.monthlyObligations?.[0]?.dueDate
          ? new Date(createdInvoice.monthlyObligations[0].dueDate).toISOString().slice(0, 10)
          : undefined;
        const emails = new Set<string>();
        if (student?.person?.primaryEmail) emails.add(student.person.primaryEmail.trim());
        for (const link of student?.parentStudentLinks || []) {
          if (link.guardian?.person?.primaryEmail) emails.add(link.guardian.person.primaryEmail.trim());
        }
        const mailer = this.mailer;
        await Promise.allSettled(
          Array.from(emails).map((toEmail) =>
            mailer.sendFeeInvoiceOrReminderEmail({
              toEmail,
              recipientName: studentName,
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

    return createdInvoice;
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
   * Prospective generation helper for enrollment or student (TC-041, TC-042)
   */
  async generateProspectiveObligations(
    dto: GenerateObligationsDto,
    userId: string,
  ) {
    if (dto.studentEnrollmentId) {
      return await this.generateEnrollmentInvoice(
        { studentEnrollmentId: dto.studentEnrollmentId },
        userId,
      );
    }

    const periodCount = 10;
    const monthlyRate = dto.annualTuitionEtb ? dto.annualTuitionEtb / periodCount : 1500;
    const total = dto.annualTuitionEtb ?? monthlyRate * periodCount;

    return await this.prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.create({
        data: {
          invoiceNumber: `INV-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`,
          studentId: dto.studentId ?? null,
          academicYearId: dto.academicYearId ?? null,
          feeVersionId: dto.feeVersionId ?? null,
          totalAmountEtb: new Prisma.Decimal(total),
          currency: 'ETB',
          status: 'Issued',
        } as unknown as Prisma.InvoiceUncheckedCreateInput,
      });

      const obligationPayloads = Array.from({ length: periodCount }, (_, idx) => {
        const p = idx + 1;
        const dueDate = new Date();
        dueDate.setMonth((dto.academicYearStartMonth ?? 9) - 1 + (p - 1));
        dueDate.setDate(5);
        return {
          invoiceId: invoice.id,
          periodNo: p,
          periodLabel: MonthlyObligationService.PERIOD_LABELS[p - 1] ?? `Period ${p}`,
          dueDate,
          amountDue: new Prisma.Decimal(monthlyRate),
          amountAllocated: new Prisma.Decimal(0),
          status: 'Unpaid',
        };
      });
      const obligations =
        typeof (tx.monthlyObligation as any).createManyAndReturn === 'function'
          ? await (tx.monthlyObligation as any).createManyAndReturn({ data: obligationPayloads })
          : await Promise.all(
            obligationPayloads.map((data) => tx.monthlyObligation.create({ data })),
          );

      await this.audit.log(
        {
          actorUserId: userId,
          action: 'PROSPECTIVE_OBLIGATIONS_GENERATED',
          entityType: 'Invoice',
          entityId: invoice.id,
          details: {
            studentId: dto.studentId,
            periodCount,
            monthlyRate,
            total,
          },
        },
        tx,
      );

      return {
        invoiceId: invoice.id,
        obligationsCount: obligations.length,
        monthlyRateEtb: monthlyRate,
        totalObligationAmount: total,
        obligations,
      };
    });
  }

  /**
   * Get all obligations for a student
   */
  async getStudentObligations(studentId: string) {
    return await this.prisma.monthlyObligation.findMany({
      where: {
        invoice: { studentId },
      } as Prisma.MonthlyObligationWhereInput,
      orderBy: { periodNo: 'asc' },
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
