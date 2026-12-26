import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { FeeBillingService } from './fee-billing.service.js';
import { FeeIntegrityService } from './fee-integrity.service.js';
import { FeeReminderService } from './fee-reminder.service.js';
import type { AssignFeesDto } from './monthly-obligation.service.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const optUuid = (v?: string) => (v && UUID_RE.test(v) ? v : undefined);

/**
 * Finance billing desk: approved tariffs -> fee assignment -> invoices (MOD-10).
 * Staff only. Students and guardians read their own invoices through finance/chapa/invoices.
 */
@Controller('finance/billing')
@UseGuards(SmisAuthzGuard)
export class FeeBillingController {
  constructor(
    private readonly billing: FeeBillingService,
    private readonly integrityService: FeeIntegrityService,
    private readonly reminderService: FeeReminderService,
  ) {}

  @Get('reference')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01, ActorCode.ACT_02)
  reference() {
    return this.billing.reference();
  }

  @Get('tariffs')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_04, ActorCode.ACT_01, ActorCode.ACT_02)
  tariffs(@Query('academicYearId') academicYearId?: string) {
    return this.billing.listTariffs(optUuid(academicYearId));
  }

  @Get('tariffs/:id/history')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01, ActorCode.ACT_02)
  tariffHistory(@Param('id', ParseUUIDPipe) id: string) {
    return this.billing.tariffHistory(id);
  }

  /**
   * Finance posts one fee for the School Director's approval (added to a revision of the published tariff
   * and submitted). It is billed and shown to students and applicants only after the Director approves it.
   */
  @Post('fees')
  @RequireActor(ActorCode.ACT_07)
  @HttpCode(HttpStatus.OK)
  postFee(
    @Body()
    body: {
      academicYearId?: string;
      category?: string;
      description?: string;
      gradeId?: string;
      amountEtb?: number;
      dueDate?: string | null;
      isRecurringPeriodized?: boolean;
    },
    @CurrentSession() session: SmisSession,
  ) {
    return this.billing.postFee(
      {
        academicYearId: optUuid(body?.academicYearId),
        category: String(body?.category ?? ''),
        description: typeof body?.description === 'string' ? body.description : undefined,
        gradeId: optUuid(body?.gradeId),
        amountEtb: Number(body?.amountEtb),
        dueDate: typeof body?.dueDate === 'string' && body.dueDate ? body.dueDate : null,
        isRecurringPeriodized: body?.isRecurringPeriodized === true,
      },
      session.userId,
    );
  }

  /** Finance or the Director withdraws a published tariff (reason required). Issued invoices are unchanged. */
  @Post('tariffs/:id/deactivate')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01)
  @HttpCode(HttpStatus.OK)
  deactivateTariff(@Param('id', ParseUUIDPipe) id: string, @Body() body: { reason?: string }, @CurrentSession() session: SmisSession) {
    return this.billing.deactivateTariff(id, String(body?.reason ?? ''), session.userId);
  }

  /** Amount, label or payment deadline of a fee on a Draft or Rejected tariff. */
  @Post('fee-items/:id/update')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01)
  @HttpCode(HttpStatus.OK)
  updateFeeItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { amountEtb?: number; description?: string | null; dueDate?: string | null },
    @CurrentSession() session: SmisSession,
  ) {
    return this.billing.updateFeeItem(
      id,
      {
        amountEtb: body?.amountEtb === undefined || body?.amountEtb === null ? undefined : Number(body.amountEtb),
        description: body?.description === undefined ? undefined : body.description,
        dueDate: body?.dueDate === undefined ? undefined : body.dueDate,
      },
      session.userId,
    );
  }

  /**
   * Finance changes one fee. Draft/Rejected tariff: edited in place. Published tariff: a revision with this fee
   * changed (never a second fee) is submitted to the School Director; issued invoices keep their amounts.
   */
  @Post('fee-items/:id/revise')
  @RequireActor(ActorCode.ACT_07)
  @HttpCode(HttpStatus.OK)
  reviseFeeItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { amountEtb?: number; description?: string | null; dueDate?: string | null; isRecurringPeriodized?: boolean },
    @CurrentSession() session: SmisSession,
  ) {
    return this.billing.reviseFee(
      id,
      {
        amountEtb: body?.amountEtb === undefined || body?.amountEtb === null ? undefined : Number(body.amountEtb),
        description: body?.description === undefined ? undefined : body.description,
        dueDate: body?.dueDate === undefined ? undefined : body.dueDate,
        ...(typeof body?.isRecurringPeriodized === 'boolean' ? { isRecurringPeriodized: body.isRecurringPeriodized } : {}),
      },
      session.userId,
    );
  }

  /** Finance removes one fee from the published tariff through a revision for the School Director. */
  @Post('fee-items/:id/withdraw')
  @RequireActor(ActorCode.ACT_07)
  @HttpCode(HttpStatus.OK)
  withdrawFeeItem(@Param('id', ParseUUIDPipe) id: string, @CurrentSession() session: SmisSession) {
    return this.billing.reviseFee(id, { remove: true }, session.userId);
  }

  /** Fee records that break the billing rules (duplicate fee lines, registration fee on a student). Read-only. */
  @Get('integrity')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01)
  integrity() {
    return this.integrityService.report();
  }

  /** Finance resolves listed invoices: verified with Chapa first, cancelled (and reissued) only when no money was received. */
  @Post('integrity/resolve')
  @RequireActor(ActorCode.ACT_07)
  @HttpCode(HttpStatus.OK)
  resolveIntegrity(@Body() body: { invoiceIds?: string[]; reason?: string }, @CurrentSession() session: SmisSession) {
    const ids = Array.isArray(body?.invoiceIds) ? body.invoiceIds.map((x) => optUuid(x)).filter((x): x is string => !!x) : [];
    return this.integrityService.resolve(ids, String(body?.reason ?? ''), session.userId);
  }

  /** Finance deletes a Draft or Rejected tariff that no invoice uses. Published tariffs are deactivated instead. */
  @Post('tariffs/:id/delete')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_01)
  @HttpCode(HttpStatus.OK)
  deleteTariff(@Param('id', ParseUUIDPipe) id: string, @CurrentSession() session: SmisSession) {
    return this.billing.deleteTariff(id, session.userId);
  }

  @Post('fee-items/:id/delete')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01)
  @HttpCode(HttpStatus.OK)
  deleteFeeItem(@Param('id', ParseUUIDPipe) id: string, @CurrentSession() session: SmisSession) {
    return this.billing.deleteFeeItem(id, session.userId);
  }

  @Get('enrollments')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01, ActorCode.ACT_02)
  enrollments(
    @Query('academicYearId') academicYearId?: string,
    @Query('gradeId') gradeId?: string,
    @Query('q') q?: string,
    @Query('take') take?: string,
  ) {
    return this.billing.listEnrollments({
      academicYearId: optUuid(academicYearId),
      gradeId: optUuid(gradeId),
      q: typeof q === 'string' ? q.slice(0, 80) : undefined,
      take: Number(take) || undefined,
    });
  }

  @Get('enrollments/:id/fees')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01, ActorCode.ACT_02)
  assignable(@Param('id', ParseUUIDPipe) id: string) {
    return this.billing.assignableFees(id);
  }

  /**
   * Bills one enrollment for every fee of the published tariff that applies to its grade and is not billed yet.
   * The tariff is school-wide: Finance cannot pick fees or type amounts per student. Authorized discounts and
   * exemptions are recorded afterwards on the invoice (audited adjustments).
   */
  @Post('assign')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01)
  async assign(@Body() body: Pick<AssignFeesDto, 'studentEnrollmentId'>, @CurrentSession() session: SmisSession) {
    const dto: AssignFeesDto = { studentEnrollmentId: String(body?.studentEnrollmentId ?? '') };
    const out = await this.billing.assign(dto, session.userId);
    return { created: out.created, invoiceId: out.invoice?.id, invoiceNumber: out.invoice?.invoiceNumber, billedFeeItemIds: out.billedFeeItemIds };
  }

  /** Bill every pending/active enrollment of a year (optionally one grade) for fees not yet invoiced. */
  @Post('generate')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01)
  @HttpCode(HttpStatus.OK)
  generate(@Body() body: { academicYearId?: string; gradeId?: string }, @CurrentSession() session: SmisSession) {
    return this.billing.bulk({ academicYearId: optUuid(body?.academicYearId) ?? '', gradeId: optUuid(body?.gradeId) }, session.userId);
  }

  @Get('invoices')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01, ActorCode.ACT_02)
  invoices(
    @Query('status') status?: string,
    @Query('academicYearId') academicYearId?: string,
    @Query('gradeId') gradeId?: string,
    @Query('q') q?: string,
    @Query('take') take?: string,
    @Query('skip') skip?: string,
    @Query('feeVersionId') feeVersionId?: string,
  ) {
    const allowed = ['Issued', 'Unpaid', 'PartiallyPaid', 'Paid', 'Waived', 'Cancelled', 'Outstanding'];
    return this.billing.listInvoices({
      status: status && allowed.includes(status) ? status : undefined,
      feeVersionId: optUuid(feeVersionId),
      academicYearId: optUuid(academicYearId),
      gradeId: optUuid(gradeId),
      q: typeof q === 'string' ? q.slice(0, 80) : undefined,
      take: Number(take) || undefined,
      skip: Number(skip) || undefined,
    });
  }

  @Get('invoices/:id')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01, ActorCode.ACT_02)
  invoice(@Param('id', ParseUUIDPipe) id: string) {
    return this.billing.invoiceDetail(id);
  }

  @Post('invoices/:id/cancel')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01)
  @HttpCode(HttpStatus.OK)
  cancel(@Param('id', ParseUUIDPipe) id: string, @Body() body: { reason?: string }, @CurrentSession() session: SmisSession) {
    return this.billing.cancelInvoice(id, String(body?.reason ?? ''), session.userId);
  }

  /** Finance records a payment it verified by hand (bank, mobile money, cash) against an invoice. Never Chapa. */
  @Post('invoices/:id/payments')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_01)
  recordPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { provider?: string; providerReference?: string; amountEtb?: number; notes?: string },
    @CurrentSession() session: SmisSession,
    @Req() req?: Request,
  ) {
    return this.billing.recordManualPayment(id, body, { userId: session.userId, actorCode: session.actorCode, ipAddress: req?.ip });
  }

  /** Financial report for an academic year (ledger figures; verified revenue only). */
  @Get('report')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_15)
  report(@Query('academicYearId') academicYearId?: string) {
    return this.billing.report(optUuid(academicYearId));
  }

  /** The automatic fee reminders: on or off, and who would be contacted now. */
  @Get('reminders')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01)
  reminders() {
    return this.reminderService.getStatus();
  }

  @Post('reminders/switch')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01)
  @HttpCode(HttpStatus.OK)
  switchReminders(@Body() body: { enabled?: unknown }, @CurrentSession() session: SmisSession) {
    return this.reminderService.setEnabled(body?.enabled, session.userId);
  }

  @Get('summary')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_15)
  summary(@Query('academicYearId') academicYearId?: string) {
    return this.billing.summary(optUuid(academicYearId));
  }
}
