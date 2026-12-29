import { admissionFeeScheduleWithTariff } from './admission-fee-schedule.js';
import {
  Controller,
  Get,
  Logger,
  Optional,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { assertPaymentOwnership, isSelfServicePayer } from './payment-ownership.js';
import { schoolDayRange } from '../common/day-range.js';
import { PrismaService } from '../database/prisma.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import {
  CurrentSession,
  PublicRoute,
  RequireActor,
} from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { ActorCode, Errors } from '@mafed/shared';
import { Prisma } from '@prisma/client';
import { FeeVersionService, type ProposeFeeVersionDto } from './fee-version.service.js';
import { FeeItemService, type CreateFeeItemDto } from './fee-item.service.js';
import {
  MonthlyObligationService,
  type GenerateObligationsDto,
} from './monthly-obligation.service.js';
import { NOT_DOCUMENT_FEES } from './document-fee.js';
import { FeeDistributionService } from './fee-distribution.service.js';
import {
  PaymentInitiationService,
  type InitiatePaymentDto,
} from './payment-initiation.service.js';
import { BankDirectTransferAdapter } from './bank-transfer.adapter.js';
import {
  PaymentAllocationService,
  type AllocationItem,
} from './payment-allocation.service.js';
import { ReceiptService, receiptVerifyPath, type IssueReceiptDto } from './receipt.service.js';
import { applicationFeeOf, loadEffectiveFeeVersion, resolveApplicationFee, type ApplicationFee } from './invoice-builder.js';
import {
  RefundAdjustmentService,
  type RequestRefundDto,
  type ReviewRefundDto,
  type CreateAdjustmentDto,
  type ProcessRefundDto,
  type RefundListQuery,
  type AdjustmentListQuery,
} from './refund-adjustment.service.js';

/** What Finance calls a payment's state, as the stored statuses it covers. */
const PAYMENT_STATES: Record<string, string[]> = {
  verified: ['Verified', 'Allocated', 'Receipted'],
  open: ['Initiated', 'Pending'],
  failed: ['Failed'],
  timeout: ['Timeout'],
  refunded: ['Refunded'],
};

/** Optional list filter: paid online with Chapa, or recorded by the Finance office. */
function paymentChannel(channel?: string): Prisma.StringFilter | undefined {
  if (!channel) return undefined;
  if (channel === 'chapa') return { equals: 'chapa' };
  if (channel === 'office') return { not: 'chapa' };
  throw Errors.validation(`Unknown payment channel '${channel}'. Allowed: chapa, office.`);
}

/**
 * Enterprise Finance REST Controller (MOD-10, UC-29..UC-34)
 * Source Authority: ARCHITECTURE.md, BR-006, BR-007, BR-012, BR-023, BR-024, BR-025,
 * IC-07..IC-13, P-6, P-7, SC-14..SC-18, SC-29
 */
@Controller('finance')
@UseGuards(SmisAuthzGuard)
export class FinanceController {
  private readonly logger = new Logger(FinanceController.name);

  constructor(
    private readonly feeVersionService: FeeVersionService,
    private readonly feeItemService: FeeItemService,
    private readonly monthlyObligationService: MonthlyObligationService,
    private readonly paymentInitiationService: PaymentInitiationService,
    private readonly bankTransferAdapter: BankDirectTransferAdapter,
    private readonly paymentAllocationService: PaymentAllocationService,
    private readonly receiptService: ReceiptService,
    private readonly refundAdjustmentService: RefundAdjustmentService,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly feeDistribution?: FeeDistributionService,
  ) { }

  /**
   * The application fee shown to applicants: the Application fee item of the approved tariff in force for
   * the current admission year (grade-specific first). There is no built-in default amount: when no
   * approved tariff has an Application fee, `configured` is false and amountEtb is null.
   */
  @Get('application-fee')
  @PublicRoute()
  async getApplicationFee(
    @Query('gradeId') gradeId?: string,
    @Query('academicYearId') academicYearId?: string,
    @Query('gradeNumber') gradeNumberRaw?: string,
  ) {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const gradeNumber = /^\d{1,2}$/.test(String(gradeNumberRaw ?? '').trim()) ? Number(gradeNumberRaw) : null;
    // The published fees for this applicant: Application, registration-stage and after-enrollment lines, with the
    // admission year, grade and tariff they come from. Empty `fees` when nothing is published (no default amounts).
    const loaded = this.prisma
      ? await admissionFeeScheduleWithTariff(this.prisma, {
        academicYearId: academicYearId && uuid.test(academicYearId) ? academicYearId : null,
        gradeId: gradeId && uuid.test(gradeId) ? gradeId : null,
        gradeNumber,
      })
      : null;
    const schedule = loaded?.schedule ?? null;
    // The fee comes from the same tariff the schedule was built from; without an admission year, the current year's.
    let fee: ApplicationFee | null = null;
    if (schedule?.academicYear) {
      fee = loaded!.version ? applicationFeeOf(loaded!.version, schedule.academicYear.id, schedule.grade?.id) : null;
    } else if (this.prisma) {
      fee = await resolveApplicationFee(this.prisma, { academicYearId: null, gradeId: schedule?.grade?.id ?? null });
    }
    const details = {
      academicYear: schedule?.academicYear ?? null,
      grade: schedule?.grade ?? null,
      tariff: schedule?.tariff ?? null,
      fees: schedule?.fees ?? [],
      totals: schedule?.totals ?? { application: 0, registration: 0, afterEnrollmentPerPeriod: 0 },
    };
    if (!fee) {
      return {
        configured: false,
        amountEtb: null,
        currency: 'ETB',
        gradeId: schedule?.grade?.id ?? (gradeId || null),
        feeItemId: null,
        dueDate: null,
        source: null,
        ...details,
      };
    }
    return {
      configured: true,
      amountEtb: fee.amountEtb,
      currency: 'ETB',
      gradeId: schedule?.grade?.id ?? (gradeId || null),
      feeItemId: fee.feeItemId,
      feeVersionId: fee.feeVersionId,
      dueDate: fee.dueDate ? fee.dueDate.toISOString().slice(0, 10) : null,
      source: `Published tariff ${fee.feeVersionName} (v${fee.feeVersionNo}): Registration fee`,
      // Paid before the application is submitted; never refunded, also when the application is not accepted.
      nonRefundable: true,
      ...details,
    };
  }

  @Get('fee-versions')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_04, ActorCode.ACT_01, ActorCode.ACT_02)
  async listFeeVersions() {
    if (!this.prisma) return [];
    const [versions, grades] = await Promise.all([
      this.prisma.feeVersion.findMany({
        where: NOT_DOCUMENT_FEES,
        include: { feeItems: true },
        orderBy: [{ versionNo: 'desc' }],
        take: 200,
      }),
      this.prisma.grade.findMany({ select: { id: true, name: true }, take: 50 }),
    ]);
    const gradeMap = new Map(grades.map((g) => [g.id, g]));
    return versions.map((v) => ({
      ...v,
      feeItems: v.feeItems.map((item) => ({
        ...item,
        amount: Number(item.amountEtb),
        grade: item.gradeId ? gradeMap.get(item.gradeId) ?? null : null,
      })),
    }));
  }

  @Get('receipts')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_04, ActorCode.ACT_01, ActorCode.ACT_02)
  async listReceipts(
    @Query('limit') limit?: string,
    @Query('skip') skipRaw?: string,
    @Query('q') q?: string,
    @Query('channel') channel?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    if (!this.prisma) return [];
    const take = Math.min(Math.max(Number(limit || 50) || 50, 1), 200);
    const skip = Math.max(Number(skipRaw || 0) || 0, 0);
    const term = (typeof q === 'string' ? q : '').trim().slice(0, 80);
    const issuedAt = schoolDayRange(from, to);
    const provider = paymentChannel(channel);
    const where: Prisma.ReceiptWhereInput = {
      ...(issuedAt ? { issuedAt } : {}),
      ...(provider ? { payment: { is: { provider } } } : {}),
      ...(term
        ? {
          OR: [
            { receiptNumber: { contains: term, mode: 'insensitive' } },
            { issuedToName: { contains: term, mode: 'insensitive' } },
            { payment: { is: { providerReference: { contains: term, mode: 'insensitive' } } } },
          ],
        }
        : {}),
    };
    const receipts = await this.prisma.receipt.findMany({
      where,
      include: { payment: true },
      orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
      take,
      skip,
    });
    return receipts.map((r) => ({ ...r, verifyUrl: receiptVerifyPath(r) }));
  }

  // ==========================================
  // FEE VERSIONS (WF-14, BR-023, PR-04, TC-040)
  // ==========================================

  @Post('fee-versions/propose')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01, ActorCode.ACT_02)
  async proposeFeeVersion(
    @Body() dto: ProposeFeeVersionDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.feeVersionService.proposeFeeVersion(dto, session.userId);
  }

  /** Finance submits a Draft (or revised Rejected) tariff to the School Director. */
  @Post('fee-versions/:id/submit')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_01, ActorCode.ACT_02)
  async submitFeeVersion(@Param('id', ParseUUIDPipe) id: string, @CurrentSession() session: SmisSession) {
    const out = await this.feeVersionService.submitFeeVersion(id, session.userId);
    this.realtime?.publish({ domain: 'finance', action: 'TARIFF_SUBMITTED', actorCode: session.actorCode } as any);
    return out;
  }

  /**
   * School Director approval publishes the tariff: from now on it is the school-wide price list. Applicants are
   * charged from it at checkout, and every pending or active enrollment of the year is billed for the fees it
   * does not have yet. The response reports that distribution when it finishes within a few seconds (large
   * schools: it continues in the background and the distribution sweep completes anything interrupted).
   * Invoices already issued keep their amounts.
   */
  @Post('fee-versions/:id/approve')
  @RequireActor(ActorCode.ACT_03)
  async approveFeeVersion(@Param('id', ParseUUIDPipe) id: string, @CurrentSession() session: SmisSession) {
    const out = await this.feeVersionService.approveFeeVersion(id, session.userId);
    this.realtime?.publish({ domain: 'finance', action: 'TARIFF_APPROVED', actorCode: session.actorCode } as any);
    const distribution = this.applyPublishedTariff(out, session?.userId);
    // Keep the approval click fast (<= 300 ms); large distributions continue in the background safely.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<'running'>((resolve) => {
      timer = setTimeout(() => resolve('running'), 300);
      timer.unref?.();
    });
    const result = await Promise.race([distribution, timeout]);
    if (timer) clearTimeout(timer);
    return { ...out, distribution: result === 'running' ? { status: 'running' } : result };
  }

  /** Bills the year's enrollments from a tariff that has just been published, when it is the one in force. */
  private async applyPublishedTariff(version: { id?: string; academicYearId?: string } | null | undefined, userId?: string) {
    if (!this.prisma || !version?.id || !version.academicYearId || !userId) return { status: 'skipped' as const };
    try {
      const effective = await loadEffectiveFeeVersion(this.prisma, version.academicYearId);
      if (effective?.id !== version.id) {
        // Published with a later start date: billed by the distribution sweep once it takes effect.
        return { status: 'scheduled' as const };
      }
      if (this.feeDistribution) {
        const summary = await this.feeDistribution.distributeYear(version.academicYearId, userId, { force: true });
        return { status: 'done' as const, ...summary };
      }
      const summary = await this.monthlyObligationService.billAcademicYear({ academicYearId: version.academicYearId }, userId);
      this.realtime?.publish({ domain: 'finance', action: 'TARIFF_APPLIED', invoicesCreated: summary.invoicesCreated } as any);
      return { status: 'done' as const, ...summary, failed: summary.failed.length };
    } catch (err: any) {
      // The distribution sweep retries; Finance can also run "Apply to all students" from the billing desk.
      this.logger.warn(`Published tariff ${version.id} not applied to enrollments yet: ${err?.message ?? err}`);
      return { status: 'retrying' as const, reason: String(err?.message ?? err).slice(0, 200) };
    }
  }

  /** School Director rejects a submitted tariff; a reason is required. */
  @Post('fee-versions/:id/reject')
  @RequireActor(ActorCode.ACT_03)
  async rejectFeeVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('reason') reason: string,
    @CurrentSession() session: SmisSession,
  ) {
    const out = await this.feeVersionService.rejectFeeVersion(id, session.userId, reason);
    this.realtime?.publish({ domain: 'finance', action: 'TARIFF_REJECTED', actorCode: session.actorCode } as any);
    return out;
  }

  @Get('fee-versions/active')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_04, ActorCode.ACT_01, ActorCode.ACT_02)
  async getActiveFeeVersion(@Query('academicYearId', ParseUUIDPipe) academicYearId: string) {
    return await this.feeVersionService.getActiveFeeVersion(academicYearId);
  }

  // ==========================================
  // FEE ITEMS & SCHEDULES (BR-006, TC-041)
  // ==========================================

  @Post('fee-items')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01)
  async createFeeItem(
    @Body() dto: CreateFeeItemDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.feeItemService.createFeeItem(dto, session.userId);
  }

  @Get('fee-items/schedule')
  @RequireActor(
    ActorCode.ACT_07,
    ActorCode.ACT_03,
    ActorCode.ACT_04,
    ActorCode.ACT_12,
    ActorCode.ACT_01,
    ActorCode.ACT_02,
  )
  async getFeeSchedule(
    @Query('feeVersionId', ParseUUIDPipe) feeVersionId: string,
    @Query('gradeId') gradeId?: string,
    @Query('streamId') streamId?: string,
  ) {
    return await this.feeItemService.getFeeSchedule(feeVersionId, gradeId, streamId);
  }

  @Post('fee-items/schedule/freeze')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01)
  async freezeFeeSchedule(
    @Body('feeVersionId', ParseUUIDPipe) feeVersionId: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.feeItemService.freezeFeeSchedule(feeVersionId, session.userId);
  }

  // ==========================================
  // MONTHLY OBLIGATIONS (IC-12, BR-012, TC-041)
  // ==========================================

  @Post('obligations/generate')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_01, ActorCode.ACT_03)
  async generateObligations(
    @Body() dto: GenerateObligationsDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.monthlyObligationService.generateProspectiveObligations(
      dto,
      session.userId,
    );
  }

  @Get('obligations/student/:studentId')
  @RequireActor(
    ActorCode.ACT_07,
    ActorCode.ACT_03,
    ActorCode.ACT_04,
    ActorCode.ACT_11,
    ActorCode.ACT_12,
    ActorCode.ACT_01,
    ActorCode.ACT_02,
  )
  async getStudentObligations(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @CurrentSession() session: SmisSession,
  ) {
    // Students and guardians see only their own record / a verified, financially linked child.
    if (isSelfServicePayer(session) && this.prisma) {
      await assertPaymentOwnership(this.prisma, session, { studentId }, 'Student not found.');
    }
    return await this.monthlyObligationService.getStudentObligations(studentId);
  }

  @Get('obligations/unpaid')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01)
  async getUnpaidObligations(@Query('daysOverdue') daysOverdue?: string) {
    return await this.monthlyObligationService.getUnpaidObligations(
      daysOverdue ? parseInt(daysOverdue, 10) : undefined,
    );
  }

  // ==========================================
  // PAYMENT INITIATION & VERIFICATION (P-6, BR-007, TC-043, TC-048)
  // ==========================================

  @Get('payments')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01, ActorCode.ACT_02)
  async listPayments(
    @Query('status') status?: string,
    @Query('limit') limit?: string,
    @Query('provider') provider?: string,
    @Query('q') q?: string,
    @Query('state') state?: string,
    @Query('channel') channel?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('skip') skipRaw?: string,
  ) {
    if (!this.prisma) return [];
    const take = Math.min(Math.max(Number(limit || 100) || 100, 1), 250);
    const skip = Math.max(Number(skipRaw || 0) || 0, 0);
    const where: Prisma.PaymentWhereInput = {};
    if (state) {
      const statuses = PAYMENT_STATES[state];
      if (!statuses) throw Errors.validation(`Unknown payment state '${state}'. Allowed: ${Object.keys(PAYMENT_STATES).join(', ')}.`);
      where.status = { in: statuses };
    }
    if (status) where.status = status;
    const byChannel = paymentChannel(channel);
    if (byChannel) where.provider = byChannel;
    if (provider) where.provider = provider;
    const createdAt = schoolDayRange(from, to);
    if (createdAt) where.createdAt = createdAt;
    const term = (q ?? '').trim().slice(0, 80);
    if (term) {
      // Also by payer: applicant name / application number, student name / student ID.
      const [apps, studs] = await Promise.all([
        this.prisma.application.findMany({
          where: {
            OR: [
              { applicationNumber: { contains: term, mode: 'insensitive' } },
              { studentName: { contains: term, mode: 'insensitive' } },
            ],
          },
          select: { id: true },
          take: 200,
        }),
        this.prisma.student.findMany({
          where: {
            OR: [
              { studentCode: { contains: term, mode: 'insensitive' } },
              { person: { firstName: { contains: term, mode: 'insensitive' } } },
              { person: { lastName: { contains: term, mode: 'insensitive' } } },
            ],
          },
          select: { id: true },
          take: 200,
        }),
      ]);
      where.OR = [
        { providerReference: { contains: term, mode: 'insensitive' } },
        { invoice: { is: { invoiceNumber: { contains: term, mode: 'insensitive' } } } },
        { receipt: { is: { receiptNumber: { contains: term, mode: 'insensitive' } } } },
        ...(apps.length ? [{ applicationId: { in: apps.map((a) => a.id) } }] : []),
        ...(studs.length ? [{ studentId: { in: studs.map((x) => x.id) } }] : []),
      ];
    }
    const payments = await this.prisma.payment.findMany({
      where,
      include: {
        receipt: true,
        invoice: {
          select: {
            invoiceNumber: true,
            invoiceItems: { select: { feeItem: { select: { category: true } } }, take: 20 },
          },
        },
        paymentEvents: { orderBy: { createdAt: 'desc' }, take: 5 },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take,
    });
    if (payments.length === 0) return payments;

    const applicationIds = [
      ...new Set(payments.map((p) => p.applicationId).filter((x): x is string => Boolean(x))),
    ];
    const studentIds = [
      ...new Set(payments.map((p) => p.studentId).filter((x): x is string => Boolean(x))),
    ];

    const verifierIds = [
      ...new Set(payments.map((p) => p.verifiedByUserId).filter((x): x is string => Boolean(x))),
    ];
    // Verifiers, quarantine records, applications and students are independent: one parallel round.
    const [verifiers, quarantined, applications, students] = await Promise.all([
      verifierIds.length > 0 && typeof (this.prisma as any).userAccount?.findMany === 'function'
        ? this.prisma.userAccount.findMany({
          where: { id: { in: verifierIds } },
          select: { id: true, username: true, person: { select: { firstName: true, lastName: true } } },
          take: verifierIds.length,
        })
        : Promise.resolve([]),
      typeof (this.prisma as any).reconciliationRecord?.findMany === 'function'
        ? this.prisma.reconciliationRecord.findMany({
          where: { paymentId: { in: payments.map((p) => p.id) }, status: 'Quarantined' },
          select: { paymentId: true, discrepancyType: true, notes: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 500,
        })
        : Promise.resolve([]),
      applicationIds.length > 0 && typeof (this.prisma as any).application?.findMany === 'function'
        ? this.prisma.application.findMany({
          where: { id: { in: applicationIds } },
          select: {
            id: true,
            applicationNumber: true,
            studentName: true,
            applicantEmail: true,
            gradeLevel: true,
            paymentInfoJson: true,
          },
          take: applicationIds.length,
        })
        : Promise.resolve([]),
      studentIds.length > 0 && typeof (this.prisma as any).student?.findMany === 'function'
        ? this.prisma.student.findMany({
          where: { id: { in: studentIds } },
          select: {
            id: true,
            studentCode: true,
            person: {
              select: { firstName: true, middleName: true, lastName: true },
            },
          },
          take: studentIds.length,
        })
        : Promise.resolve([]),
    ]);
    const verifierName = new Map(
      (verifiers as any[]).map((u) => [u.id, [u.person?.firstName, u.person?.lastName].filter(Boolean).join(' ') || u.username]),
    );

    const appMap = new Map<string, any>(applications.map((a: any) => [a.id, a]));
    const studentMap = new Map<string, any>(students.map((s: any) => [s.id, s]));

    return payments.map((p) => {
      const app = p.applicationId ? appMap.get(p.applicationId) : undefined;
      const stu = p.studentId ? studentMap.get(p.studentId) : undefined;
      const appName = app?.studentName || null;
      const stuName = stu?.person
        ? [stu.person.firstName, stu.person.middleName, stu.person.lastName]
          .filter(Boolean)
          .join(' ')
        : null;
      const payInfo = (app?.paymentInfoJson || {}) as Record<string, any>;
      const requiredRaw = payInfo.amountRequiredEtb ?? payInfo.paymentRequiredEtb ?? payInfo.amount;
      const categories = [
        ...new Set((p.invoice?.invoiceItems ?? []).map((i) => i.feeItem?.category).filter((c): c is string => Boolean(c))),
      ];
      const isChapa = p.provider === 'chapa';
      // Latest gateway check recorded for this attempt (webhook, callback, return page or sweep).
      const gatewayEvent = p.paymentEvents.find((e) => (e.metadataJson as any)?.provider === 'chapa');
      const gw = (gatewayEvent?.metadataJson ?? {}) as Record<string, any>;
      const issue = (quarantined as any[]).find((q) => q.paymentId === p.id);
      return {
        ...p,
        feeCategory: categories.length ? categories.join(', ') : p.applicationId ? 'Application' : null,
        verification: {
          // Chapa payments count only after the server called Chapa's verify API; others after Finance checked them.
          method: isChapa ? 'Chapa verify API' : p.verifiedByUserId ? 'Finance desk' : null,
          verified: ['Verified', 'Allocated', 'Receipted'].includes(p.status),
          verifiedAt: p.verifiedAt,
          verifiedBy: isChapa ? (p.verifiedAt ? 'Chapa (server-verified)' : null) : p.verifiedByUserId ? verifierName.get(p.verifiedByUserId) ?? null : null,
          gatewayReference: typeof gw.gatewayReference === 'string' ? gw.gatewayReference : null,
          gatewayStatus: typeof gw.gatewayStatus === 'string' ? gw.gatewayStatus : null,
          lastCheckAt: gatewayEvent?.createdAt ?? null,
          lastCheckTrigger: typeof gw.trigger === 'string' ? gw.trigger : null,
          issue: issue ? { type: issue.discrepancyType, notes: issue.notes, at: issue.createdAt } : null,
          failureReason: p.rejectedReason ?? null,
        },
        applicationNumber: app?.applicationNumber ?? null,
        paymentRequiredEtb:
          requiredRaw !== undefined && requiredRaw !== null ? Number(requiredRaw) : Number(p.amount),
        targetGrade: app?.gradeLevel ?? null,
        applicantName: appName,
        applicantEmail: app?.applicantEmail ?? null,
        studentName: stuName ?? appName,
        studentCode: stu?.studentCode ?? null,
        invoiceNumber: p.invoice?.invoiceNumber ?? null,
        // Only gateway-verified or Finance-verified money counts as confirmed revenue.
        isConfirmedRevenue: ['Verified', 'Allocated', 'Receipted'].includes(p.status),
      };
    });
  }

  /**
   * Finance back office only. Students, guardians and applicants pay online with Chapa (finance/chapa/*); they can
   * no longer open manual telebirr / CBE Birr / bank payments or submit references for manual verification.
   */
  @Post('payments/initiate')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_01, ActorCode.ACT_02)
  async initiatePayment(
    @Body() dto: InitiatePaymentDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.paymentInitiationService.initiatePayment(dto, session.userId);
  }

  /** Finance back office only: a bank slip Finance received is attached to a payment it is verifying. */
  @Post('payments/bank-slip')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_01)
  async submitBankSlip(
    @Body()
    body: {
      paymentId: string;
      bankName: string;
      depositReference: string;
      depositDate: string;
      evidenceFileId: string;
    },
    @CurrentSession() session: SmisSession,
  ) {
    const res = await this.bankTransferAdapter.submitBankSlip(body, session.userId);
    this.realtime?.publish({ domain: 'finance', action: 'BANK_SLIP_SUBMITTED', actorCode: session.actorCode });
    return res;
  }

  @Post('payments/:id/verify-bank-transfer')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_01)
  async verifyBankTransfer(
    @Param('id', ParseUUIDPipe) paymentId: string,
    @Body() body: { isVerified: boolean; notes?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return await this.bankTransferAdapter.verifyDepositSlip(
      paymentId,
      body.isVerified,
      session.userId,
      body.notes,
    );
  }

  // ==========================================
  // PAYMENT ALLOCATION (IC-08, IC-09, P-7, TC-045)
  // ==========================================

  @Post('payments/:id/allocate')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_01)
  async allocatePayment(
    @Param('id', ParseUUIDPipe) paymentId: string,
    @Body('allocations') allocations: AllocationItem[],
    @CurrentSession() session: SmisSession,
  ) {
    return await this.paymentAllocationService.allocatePayment(
      paymentId,
      allocations,
      session.userId,
    );
  }

  @Post('payments/:id/auto-allocate')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_01)
  async autoAllocatePayment(
    @Param('id', ParseUUIDPipe) paymentId: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.paymentAllocationService.autoAllocatePayment(
      paymentId,
      session.userId,
    );
  }

  // ==========================================
  // RECEIPTS (IC-13, EV-08, TC-045)
  // ==========================================

  @Post('receipts/issue')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_01)
  async issueReceipt(
    @Body() dto: IssueReceiptDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.receiptService.issueReceipt(dto, session.userId);
  }

  @Get('receipts/:id')
  @RequireActor(
    ActorCode.ACT_07,
    ActorCode.ACT_03,
    ActorCode.ACT_11,
    ActorCode.ACT_12,
    ActorCode.ACT_01,
    ActorCode.ACT_02,
  )
  async getReceiptById(@Param('id', ParseUUIDPipe) id: string, @CurrentSession() session?: SmisSession) {
    const receipt: any = await this.receiptService.getReceiptById(id);
    if (isSelfServicePayer(session)) {
      const payment =
        receipt?.payment ??
        (receipt?.paymentId
          ? await this.requirePrisma().payment.findUnique({
            where: { id: receipt.paymentId },
            select: { payerUserId: true, studentId: true, applicationId: true },
          })
          : null);
      await assertPaymentOwnership(this.requirePrisma(), session, payment, 'Receipt not found.');
    }
    return receipt;
  }

  private requirePrisma(): PrismaService {
    if (!this.prisma) throw Errors.internal('Finance ownership checks are unavailable.');
    return this.prisma;
  }

  @Get('receipts/verify/:receiptNumber')
  @PublicRoute()
  async verifyReceipt(@Param('receiptNumber') receiptNumber: string, @Query('vfy') vfy?: string) {
    return await this.receiptService.verifyReceipt(receiptNumber, vfy);
  }

  // ==========================================
  // REFUNDS & ADJUSTMENTS (BR-024, BR-025, SC-06, SC-29, TC-046)
  // ==========================================

  /** Refund register: payer, invoice, requester / reviewer names, review comment; status filter + paging. */
  @Get('refunds')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01)
  async listRefunds(@Query() query: RefundListQuery) {
    return await this.refundAdjustmentService.listRefunds(query ?? {});
  }

  /** Adjustments register (discounts / exemptions recorded on invoices), with filters and paging. */
  @Get('adjustments')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01, ActorCode.ACT_02)
  async listAdjustments(@Query() query: AdjustmentListQuery) {
    return await this.refundAdjustmentService.listAdjustments(query ?? {});
  }

  @Post('refunds/request')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_01)
  async requestRefund(
    @Body() dto: RequestRefundDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.refundAdjustmentService.requestRefund(dto, session.userId);
  }

  @Post('refunds/review')
  @RequireActor(ActorCode.ACT_03, ActorCode.ACT_01)
  async reviewRefund(
    @Body() dto: ReviewRefundDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.refundAdjustmentService.reviewRefund(dto, session.userId);
  }

  /** Approved refund paid out to the payer (Approved -> Processed). The ledger was corrected on approval. */
  @Post('refunds/process')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_01)
  async processRefund(
    @Body() dto: ProcessRefundDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.refundAdjustmentService.processRefund(dto, session.userId);
  }

  @Post('adjustments')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01)
  async createAdjustment(
    @Body() dto: CreateAdjustmentDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.refundAdjustmentService.createAdjustment(dto, session.userId);
  }

  /** Trigger overdue fee reminder emails for unpaid past-due obligations (bounded, deduped per month). */
  @Post('reminders/overdue')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01)
  async sendOverdueReminders(@Body() body?: { academicYearId?: string; maxInvoices?: number }) {
    return await this.monthlyObligationService.sendOverdueFeeReminders(body ?? {});
  }
}
