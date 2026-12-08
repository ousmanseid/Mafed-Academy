import {
  Controller,
  Get,
  Optional,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { assertCanInitiateFor, assertPaymentOwnership, isSelfServicePayer } from './payment-ownership.js';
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
import {
  PaymentInitiationService,
  type InitiatePaymentDto,
} from './payment-initiation.service.js';
import { BankDirectTransferAdapter } from './bank-transfer.adapter.js';
import {
  PaymentAllocationService,
  type AllocationItem,
} from './payment-allocation.service.js';
import { ReceiptService, type IssueReceiptDto } from './receipt.service.js';
import { resolveApplicationFee } from './invoice-builder.js';
import {
  RefundAdjustmentService,
  type RequestRefundDto,
  type ReviewRefundDto,
  type CreateAdjustmentDto,
} from './refund-adjustment.service.js';

/**
 * Enterprise Finance REST Controller (MOD-10, UC-29..UC-34)
 * Source Authority: ARCHITECTURE.md, BR-006, BR-007, BR-012, BR-023, BR-024, BR-025,
 * IC-07..IC-13, P-6, P-7, SC-14..SC-18, SC-29
 */
@Controller('finance')
@UseGuards(SmisAuthzGuard)
export class FinanceController {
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
  ) {}

  /**
   * The application fee shown to applicants: the Application fee item of the approved tariff in force for
   * the current admission year (grade-specific first). There is no built-in default amount: when no
   * approved tariff has an Application fee, `configured` is false and amountEtb is null.
   */
  @Get('application-fee')
  @PublicRoute()
  async getApplicationFee(@Query('gradeId') gradeId?: string, @Query('academicYearId') academicYearId?: string) {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const fee = this.prisma
      ? await resolveApplicationFee(this.prisma, {
          academicYearId: academicYearId && uuid.test(academicYearId) ? academicYearId : null,
          gradeId: gradeId && uuid.test(gradeId) ? gradeId : null,
        })
      : null;
    if (!fee) {
      return { configured: false, amountEtb: null, currency: 'ETB', gradeId: gradeId || null, feeItemId: null, source: null };
    }
    return {
      configured: true,
      amountEtb: fee.amountEtb,
      currency: 'ETB',
      gradeId: gradeId || null,
      feeItemId: fee.feeItemId,
      feeVersionId: fee.feeVersionId,
      source: `Approved tariff ${fee.feeVersionName} (v${fee.feeVersionNo}): Application fee`,
    };
  }

  @Get('fee-versions')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_04, ActorCode.ACT_01, ActorCode.ACT_02)
  async listFeeVersions() {
    if (!this.prisma) return [];
    const [versions, grades] = await Promise.all([
      this.prisma.feeVersion.findMany({
        include: { feeItems: true },
        orderBy: [{ versionNo: 'desc' }],
      }),
      this.prisma.grade.findMany({ select: { id: true, name: true } }),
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
  async listReceipts(@Query('limit') limit?: string) {
    if (!this.prisma) return [];
    const take = Math.min(Math.max(Number(limit || 50), 1), 200);
    return await this.prisma.receipt.findMany({
      include: { payment: true },
      orderBy: { issuedAt: 'desc' },
      take,
    });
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

  @Post('fee-versions/:id/approve')
  @RequireActor(ActorCode.ACT_03)
  async approveFeeVersion(@Param('id', ParseUUIDPipe) id: string, @CurrentSession() session: SmisSession) {
    const out = await this.feeVersionService.approveFeeVersion(id, session.userId);
    this.realtime?.publish({ domain: 'finance', action: 'TARIFF_APPROVED', actorCode: session.actorCode } as any);
    return out;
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
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_16)
  async listPayments(
    @Query('status') status?: string,
    @Query('limit') limit?: string,
    @Query('provider') provider?: string,
    @Query('q') q?: string,
  ) {
    if (!this.prisma) return [];
    const take = Math.min(Math.max(Number(limit || 100), 1), 250);
    const where: Prisma.PaymentWhereInput = {};
    if (status) where.status = status;
    if (provider) where.provider = provider;
    const term = (q ?? '').trim().slice(0, 80);
    if (term) {
      where.OR = [
        { providerReference: { contains: term, mode: 'insensitive' } },
        { invoice: { is: { invoiceNumber: { contains: term, mode: 'insensitive' } } } },
        { receipt: { is: { receiptNumber: { contains: term, mode: 'insensitive' } } } },
      ];
    }
    const payments = await this.prisma.payment.findMany({
      where,
      include: {
        receipt: true,
        invoice: { select: { invoiceNumber: true } },
        paymentEvents: { orderBy: { createdAt: 'desc' }, take: 5 },
      },
      orderBy: { createdAt: 'desc' },
      take,
    });
    if (payments.length === 0) return payments;

    const applicationIds = [
      ...new Set(payments.map((p) => p.applicationId).filter((x): x is string => Boolean(x))),
    ];
    const studentIds = [
      ...new Set(payments.map((p) => p.studentId).filter((x): x is string => Boolean(x))),
    ];

    const [applications, students] = await Promise.all([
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
      return {
        ...p,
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

  @Post('payments/initiate')
  @RequireActor(
    ActorCode.ACT_07,
    ActorCode.ACT_12,
    ActorCode.ACT_13,
    ActorCode.ACT_11,
    ActorCode.ACT_01,
    ActorCode.ACT_02,
  )
  async initiatePayment(
    @Body() dto: InitiatePaymentDto,
    @CurrentSession() session: SmisSession,
  ) {
    if (isSelfServicePayer(session)) {
      // Students, parents and applicants pay as themselves, only for what is theirs.
      await assertCanInitiateFor(this.requirePrisma(), session, dto ?? {});
      dto = { ...dto, payerUserId: session.userId };
    }
    return await this.paymentInitiationService.initiatePayment(dto, session.userId);
  }

  @Post('payments/bank-slip')
  @RequireActor(
    ActorCode.ACT_07,
    ActorCode.ACT_13,
    ActorCode.ACT_12,
    ActorCode.ACT_11,
    ActorCode.ACT_01,
  )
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
    if (isSelfServicePayer(session)) {
      const prisma = this.requirePrisma();
      const payment = body?.paymentId
        ? await prisma.payment.findUnique({
            where: { id: body.paymentId },
            select: { payerUserId: true, studentId: true, applicationId: true },
          })
        : null;
      await assertPaymentOwnership(prisma, session, payment);
      if (body?.evidenceFileId) {
        const file = await prisma.documentFile.findUnique({
          where: { id: body.evidenceFileId },
          select: { uploadedByUserId: true },
        });
        if (!file || file.uploadedByUserId !== session.userId) {
          throw Errors.notFound('Evidence file not found.');
        }
      }
    }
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

  @Post('adjustments')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01)
  async createAdjustment(
    @Body() dto: CreateAdjustmentDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.refundAdjustmentService.createAdjustment(dto, session.userId);
  }
}
