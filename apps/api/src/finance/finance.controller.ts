import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import {
  CurrentSession,
  PublicRoute,
  RequireActor,
} from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { ActorCode } from '@mafed/shared';
import { FeeVersionService, ProposeFeeVersionDto } from './fee-version.service.js';
import { FeeItemService, CreateFeeItemDto } from './fee-item.service.js';
import {
  MonthlyObligationService,
  GenerateObligationsDto,
} from './monthly-obligation.service.js';
import {
  PaymentInitiationService,
  InitiatePaymentDto,
} from './payment-initiation.service.js';
import { BankDirectTransferAdapter } from './bank-transfer.adapter.js';
import {
  PaymentAllocationService,
  AllocationItem,
} from './payment-allocation.service.js';
import { ReceiptService, IssueReceiptDto } from './receipt.service.js';
import {
  RefundAdjustmentService,
  RequestRefundDto,
  ReviewRefundDto,
  CreateAdjustmentDto,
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
  ) {}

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

  @Post('fee-versions/:id/approve')
  @RequireActor(ActorCode.ACT_03)
  async approveFeeVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('effectiveFrom') effectiveFrom: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.feeVersionService.approveFeeVersion(
      id,
      session.userId,
      effectiveFrom ? new Date(effectiveFrom) : undefined,
    );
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
  async getStudentObligations(@Param('studentId', ParseUUIDPipe) studentId: string) {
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
    return await this.paymentInitiationService.initiatePayment(dto, session.userId);
  }

  @Post('payments/:id/verify-bank-transfer')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01)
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
  async getReceiptById(@Param('id', ParseUUIDPipe) id: string) {
    return await this.receiptService.getReceiptById(id);
  }

  @Get('receipts/verify/:receiptNumber')
  @PublicRoute()
  async verifyReceipt(@Param('receiptNumber') receiptNumber: string) {
    return await this.receiptService.verifyReceipt(receiptNumber);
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
