import { Body, Controller, Get, HttpCode, HttpStatus, Optional, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ActorCode, Errors } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { IamMailerService, OFFICIAL_SCHOOL_EMAIL } from './iam-mailer.service.js';
import { ImapInboxService } from './imap-inbox.service.js';
import { ImapSyncService } from './imap-sync.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { maskEmail } from './email-privacy.js';

/**
 * Super Admin email operations: settings, connection checks, delivery status and statistics, technical errors, a
 * test message and safe retries. There is no endpoint here that returns a message: no inbox, no sent mail, no
 * subject, text, attachment or link, and recipients are masked (see email-privacy.ts). Every action is audited.
 */
@Controller('superadmin/email-settings')
@UseGuards(SmisAuthzGuard)
@RequireActor(ActorCode.ACT_01)
export class EmailSettingsController {
  constructor(
    @Optional() private readonly mailer?: IamMailerService,
    @Optional() private readonly imapInbox?: ImapInboxService,
    @Optional() private readonly imapSync?: ImapSyncService,
    @Optional() private readonly audit?: AuditLogService,
  ) { }

  /** Who did what to the email system, and how it ended. */
  private async record(session: SmisSession, action: string, entityId: string, details: Record<string, unknown> = {}) {
    await this.audit?.log({
      entityType: 'EmailAdministration',
      entityId,
      eventCategory: 'Email',
      action,
      actorUserId: session.userId,
      actorCode: ActorCode.ACT_01,
      details,
    });
  }

  @Get()
  async getSettings() {
    const smtp = this.mailer?.getSmtpConfig();
    const [summary, worker, imapSync] = await Promise.all([
      this.mailer ? this.mailer.emailDeliverySummary(7) : Promise.resolve(null),
      this.mailer ? this.mailer.getWorkerAndSyncStatus() : Promise.resolve(null),
      this.imapSync ? this.imapSync.getSyncStatus() : Promise.resolve(null),
    ]);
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
      summary,
      worker,
      imapSync,
      imap: this.imapInbox?.getPublicConfig() ?? {
        configured: false,
        host: null,
        port: null,
        secure: null,
        account: null,
      },
    };
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  async verifySmtp(@CurrentSession() session: SmisSession) {
    if (!this.mailer) {
      return { ok: false, ms: 0, host: null, error: 'Mailer service unavailable.' };
    }
    const result = await this.mailer.verifySmtpConnection();
    await this.record(session, 'EMAIL_SMTP_CHECKED', 'smtp', { ok: result.ok });
    return result;
  }

  @Post('verify-imap')
  @HttpCode(HttpStatus.OK)
  async verifyImap(@CurrentSession() session: SmisSession) {
    if (!this.imapInbox) {
      return { ok: false, ms: 0, host: null, port: null, mailbox: 'INBOX', messageCount: null, error: 'IMAP inbox service unavailable.' };
    }
    const result = await this.imapInbox.verifyImapConnection('INBOX');
    await this.record(session, 'EMAIL_IMAP_CHECKED', 'imap', { ok: result.ok });
    return result;
  }

  @Post('sync-inbox')
  @HttpCode(HttpStatus.OK)
  async syncInboxNow(@CurrentSession() session: SmisSession) {
    if (!this.imapSync) {
      return { ok: false, skipped: true, fetched: 0, imported: 0, duplicates: 0, matchedInquiries: 0, bounces: 0, error: 'IMAP sync service unavailable.' };
    }
    // Counts only: replies go to the inquiry they answer, for the admissions office.
    const result = await this.imapSync.syncNow();
    await this.record(session, 'EMAIL_SYNC_REQUESTED', 'imap', { ok: result.ok, imported: result.imported });
    return result;
  }

  @Get('deliveries')
  async listDeliveries(
    @Query('status') status?: string,
    @Query('templateType') templateType?: string,
    @Query('failureKind') failureKind?: string,
    @Query('retryingOnly') retryingOnly?: string,
    @Query('search') search?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    if (!this.mailer) {
      return { items: [], total: 0, page: 1, pageSize: 25, totalPages: 1 };
    }
    return this.mailer.listEmailDeliveryLogsPaged({
      status,
      templateType,
      failureKind,
      retryingOnly: retryingOnly === 'true',
      search,
      dateFrom,
      dateTo,
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 25,
    });
  }

  @Get('deliveries/:id')
  async getDeliveryDetail(@Param('id') id: string, @CurrentSession() session: SmisSession) {
    if (!this.mailer) {
      throw Errors.notFound('Email delivery record not found.');
    }
    const detail = await this.mailer.getEmailDeliveryById(id);
    if (!detail) {
      throw Errors.notFound('Email delivery record not found.');
    }
    await this.record(session, 'EMAIL_DELIVERY_VIEWED', id);
    return detail;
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
    const result = await this.mailer.sendSmtpTestEmail(to, session.userId);
    await this.record(session, 'EMAIL_TEST_SENT', 'smtp', { recipient: maskEmail(to), status: result.status });
    return result;
  }

  @Post('retry-failed')
  @HttpCode(HttpStatus.OK)
  async retryFailed(@CurrentSession() session: SmisSession) {
    if (!this.mailer) {
      return { attempted: 0, sent: 0, failed: 0 };
    }
    const result = await this.mailer.retryFailedEmails();
    await this.record(session, 'EMAIL_RETRY_REQUESTED', 'waiting', result);
    return result;
  }

  @Get('outbox')
  async listOutbox(
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    if (!this.mailer) {
      return { items: [], total: 0, page: 1, pageSize: 25, totalPages: 1 };
    }
    return this.mailer.listOutboxEvents({
      status,
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 25,
    });
  }

  @Post('outbox/:id/retry')
  @HttpCode(HttpStatus.OK)
  async requeueOutbox(
    @Param('id') id: string,
    @CurrentSession() session: SmisSession,
  ) {
    if (!this.mailer) {
      return { success: false, error: 'Mailer service unavailable.' };
    }
    return this.mailer.requeueOutboxEvent(id, session.userId);
  }
}
