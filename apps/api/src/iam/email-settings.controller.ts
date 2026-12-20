import { Body, Controller, Get, HttpCode, HttpStatus, Optional, Post, UseGuards } from '@nestjs/common';
import { ActorCode, Errors } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { IamMailerService, OFFICIAL_SCHOOL_EMAIL } from './iam-mailer.service.js';

/**
 * Super Admin email settings, live SMTP handshake probe (sends nothing),
 * controlled test dispatch, and safe retry of transient failures.
 * Never returns SMTP passwords or full authenticated mailbox addresses.
 */
@Controller('superadmin/email-settings')
@UseGuards(SmisAuthzGuard)
@RequireActor(ActorCode.ACT_01)
export class EmailSettingsController {
  constructor(@Optional() private readonly mailer?: IamMailerService) {}

  @Get()
  async getSettings() {
    const smtp = this.mailer?.getSmtpConfig();
    return {
      smtpConfigured: this.mailer?.isConfigured() ?? false,
      officialEmail: this.mailer?.getOfficialEmail() || OFFICIAL_SCHOOL_EMAIL,
      replyToEmail: this.mailer?.getReplyToEmail() || OFFICIAL_SCHOOL_EMAIL,
      fromName: this.mailer?.getFromName() || 'Mafed Academy',
      sendingAccount: smtp?.user ? smtp.user.replace(/^(.).*(@.*)$/, '$1***$2') : null,
      smtpHost: smtp?.host || null,
      smtpPort: smtp?.port || null,
      smtpSecure: smtp?.secure ?? null,
      linkBaseUrl: smtp?.webBaseUrl || null,
      warnings: this.mailer?.getSmtpConfigWarnings() ?? [],
      summary: this.mailer ? await this.mailer.emailDeliverySummary(7) : null,
    };
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  async verifySmtp() {
    if (!this.mailer) {
      return { ok: false, ms: 0, host: null, error: 'Mailer service unavailable.' };
    }
    return this.mailer.verifySmtpConnection();
  }

  @Post('test')
  @HttpCode(HttpStatus.OK)
  async sendTestEmail(
    @Body() body: { to?: string },
    @CurrentSession() session: SmisSession,
  ) {
    if (!this.mailer) {
      return { sent: false, status: 'SMTP_NOT_CONFIGURED', error: 'Mailer service unavailable.' };
    }
    const to = String(body?.to || this.mailer.getOfficialEmail()).trim();
    if (!this.mailer.isValidEmail(to)) {
      throw Errors.validation('Enter a valid destination email address for the test message.');
    }
    return this.mailer.sendSmtpTestEmail(to, session.userId);
  }

  @Post('retry-failed')
  @HttpCode(HttpStatus.OK)
  async retryFailed() {
    if (!this.mailer) {
      return { attempted: 0, sent: 0, failed: 0 };
    }
    return this.mailer.retryFailedEmails();
  }
}
