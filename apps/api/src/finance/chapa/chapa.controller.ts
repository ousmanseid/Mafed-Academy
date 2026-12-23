import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ActorCode, Errors } from '@mafed/shared';
import { SmisAuthzGuard } from '../../auth/guards/smis-authz.guard.js';
import { CurrentSession, PublicRoute, RequireActor } from '../../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../../auth/session.service.js';
import { ChapaClient } from './chapa.client.js';
import { ChapaPaymentService } from './chapa-payment.service.js';

const TX_REF_RE = /^[A-Za-z0-9._-]{6,100}$/;

function requireTxRef(value: unknown): string {
  const v = typeof value === 'string' ? value.trim() : '';
  if (!TX_REF_RE.test(v)) throw Errors.notFound('Payment not found.');
  return v;
}

/** Chapa → MAFED. Public, but nothing here is trusted: every outcome is re-verified with Chapa. */
@Controller('finance/webhooks/chapa')
@UseGuards(SmisAuthzGuard)
export class ChapaWebhookController {
  constructor(private readonly chapa: ChapaPaymentService) {}

  @Post()
  @PublicRoute()
  async webhook(@Req() req: Request & { rawBody?: Buffer }, @Res() res: Response) {
    const raw = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body ?? {});
    try {
      const { httpStatus, outcome } = await this.chapa.handleWebhook(raw, req.headers as Record<string, unknown>);
      res.status(httpStatus).json({ received: httpStatus === 200, outcome });
    } catch {
      // Gateway unreachable during verification: ask Chapa to retry later.
      res.status(HttpStatus.SERVICE_UNAVAILABLE).json({ received: false });
    }
  }

  /** callback_url: Chapa calls it after checkout. The status it carries is ignored; we verify. */
  @Get('callback')
  @PublicRoute()
  @HttpCode(HttpStatus.OK)
  async callback(
    @Query('merchant_reference') merchantReference?: string,
    @Query('ref') ref0?: string,
    @Query('trx_ref') trxRef?: string,
    @Query('tx_ref') txRef?: string,
  ) {
    const ref = merchantReference ?? ref0 ?? trxRef ?? txRef;
    if (ref && TX_REF_RE.test(ref)) await this.chapa.reconcile(ref, 'callback').catch(() => undefined);
    return { received: true };
  }
}

@Controller('finance/chapa')
@UseGuards(SmisAuthzGuard)
export class ChapaController {
  constructor(
    private readonly chapa: ChapaPaymentService,
    private readonly client: ChapaClient,
  ) {}

  /** Configuration state without any secret value. */
  @Get('status')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_01, ActorCode.ACT_03)
  status() {
    const s = this.client.status();
    return { ...s, callbackUrl: this.client.callbackUrl() };
  }

  /** Confirms Chapa accepts the configured secret key (no money moves). */
  @Post('auth-check')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_01)
  @HttpCode(HttpStatus.OK)
  authCheck() {
    return this.client.checkAuthentication();
  }

  /** What payers see: whether online payment is open and which methods the school accepts through Chapa. */
  @Get('methods')
  @RequireActor(ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_07, ActorCode.ACT_01)
  async methods() {
    return this.onlinePayment();
  }

  private async onlinePayment() {
    const s = this.client.status();
    // Only methods Chapa reports as enabled for this merchant are offered.
    const methods = s.configured ? await this.client.enabledMethods().catch(() => []) : [];
    return { available: s.configured && methods.length > 0, mode: s.mode, methods };
  }

  @Get('invoices')
  @RequireActor(ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_07, ActorCode.ACT_01, ActorCode.ACT_03, ActorCode.ACT_02)
  async invoices(@CurrentSession() session: SmisSession, @Query('studentId') studentId?: string) {
    const ids = await this.chapa.resolvePayableStudentIds(session, studentId || undefined);
    const [invoices, payments, onlinePayment] = await Promise.all([
      this.chapa.listInvoicesForStudents(ids),
      this.chapa.listPaymentHistory(ids),
      this.onlinePayment(),
    ]);
    return { onlinePayment, invoices, payments };
  }

  @Post('checkout')
  @RequireActor(ActorCode.ACT_11, ActorCode.ACT_12)
  @HttpCode(HttpStatus.OK)
  async checkout(@CurrentSession() session: SmisSession, @Body() body: { invoiceId?: string; method?: string; periods?: number }) {
    // The amount is never taken from the client; the server charges the invoice's remaining balance, or the
    // sum of its first N unpaid periods when `periods` is given.
    const method = typeof body?.method === 'string' && /^[a-z0-9_-]{2,40}$/i.test(body.method) ? body.method : undefined;
    const periods = body?.periods === undefined || body?.periods === null ? undefined : Number(body.periods);
    const out = await this.chapa.startCheckout(session, String(body?.invoiceId ?? ''), method, periods);
    // Chapa only redirects payers back to an HTTPS return URL. Without one (local development) the
    // web app opens the TEST checkout in a new tab and keeps the status page open here.
    return { ...out, mode: 'test' as const, returnsToSite: this.client.returnUrl(out.txRef) !== null };
  }

  @Get('transactions/:txRef')
  @RequireActor(ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_07, ActorCode.ACT_01, ActorCode.ACT_03)
  transaction(@CurrentSession() session: SmisSession, @Param('txRef') txRef: string) {
    return this.chapa.getAttemptForSession(session, requireTxRef(txRef));
  }

  @Post('reconcile')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_01)
  @HttpCode(HttpStatus.OK)
  reconcile() {
    return this.chapa.reconcileOpenAttempts();
  }
}

/**
 * Applicants pay the admission (application) fee online. Public routes: the caller proves the application
 * is theirs with its number and the applicant email on file (header x-applicant-email), the same proof as
 * the public status page; a signed-in applicant's own application needs no email. The amount is the
 * application invoice balance computed on the server from the approved tariff.
 */
@Controller('finance/chapa/applications')
@UseGuards(SmisAuthzGuard)
export class ApplicantChapaController {
  constructor(
    private readonly chapa: ChapaPaymentService,
    private readonly client: ChapaClient,
  ) {}

  @Get(':applicationNumber')
  @PublicRoute()
  async summary(
    @Param('applicationNumber') applicationNumber: string,
    @CurrentSession() session?: SmisSession,
    @Headers('x-applicant-email') email?: string,
  ) {
    const app = await this.chapa.resolveApplicantApplication(applicationNumber, session, email, { allowStaff: true });
    return this.chapa.applicantSummary(app);
  }

  @Post(':applicationNumber/checkout')
  @PublicRoute()
  @HttpCode(HttpStatus.OK)
  async checkout(
    @Param('applicationNumber') applicationNumber: string,
    @Body() body: { method?: string; stage?: string },
    @CurrentSession() session?: SmisSession,
    @Headers('x-applicant-email') email?: string,
  ) {
    // Only the applicant pays: staff record manual payments through Finance verification instead.
    const app = await this.chapa.resolveApplicantApplication(applicationNumber, session, email);
    const method = typeof body?.method === 'string' && /^[a-z0-9_-]{2,40}$/i.test(body.method) ? body.method : undefined;
    const stage = body?.stage === 'registration' || body?.stage === 'application' ? body.stage : undefined;
    const out = await this.chapa.startApplicationCheckout(app, session, method, stage);
    return { ...out, mode: 'test' as const, returnsToSite: this.client.returnUrl(out.txRef) !== null };
  }

  @Get(':applicationNumber/transactions/:txRef')
  @PublicRoute()
  async transaction(
    @Param('applicationNumber') applicationNumber: string,
    @Param('txRef') txRef: string,
    @CurrentSession() session?: SmisSession,
    @Headers('x-applicant-email') email?: string,
  ) {
    const app = await this.chapa.resolveApplicantApplication(applicationNumber, session, email, { allowStaff: true });
    return this.chapa.getApplicationAttempt(app, requireTxRef(txRef));
  }
}
