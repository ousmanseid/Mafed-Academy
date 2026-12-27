import { maskEmail, safeDiagnostic } from './email-privacy.js';
import { createHash } from 'node:crypto';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { Prisma } from '@prisma/client';
import { AuditLogService } from '../audit/audit-log.service.js';
import { isLoopbackUrl, isProductionSafeHttpsUrl, resolvePublicWebBaseUrl } from '../common/public-web-url.js';
import { queueAccountReadySms } from '../communications/account-ready-sms.js';
import { PrismaService } from '../database/prisma.service.js';
import { shouldSuppressEmailByPreference } from '../notification-preferences/notification-preference.policy.js';

export const OFFICIAL_SCHOOL_EMAIL = 'mafedacademyteam@gmail.com';
export const OFFICIAL_SCHOOL_NAME = 'Mafed Academy';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEDUPE_WINDOW_MS = 5 * 60 * 1000;

export type EmailFailureKind = 'transient' | 'permanent' | 'uncertain';

const MAX_AUTO_RETRY_ATTEMPTS = 4;
const AUTO_RETRY_WINDOW_MS = 24 * 60 * 60 * 1000;
const AUTO_RETRY_BACKOFF_MIN = [2, 4, 8, 16];
const CONTENT_DEDUPE_WINDOW_MS = 2 * 60 * 1000;

export interface EmailDispatchResult {
  sent: boolean;
  /** SUPPRESSED_BY_PREFERENCE: the recipient switched this email's notification category off. */
  status: 'SENT' | 'SMTP_NOT_CONFIGURED' | 'SEND_FAILED' | 'SUPPRESSED_BY_PREFERENCE';
  messageId?: string;
  error?: string;
  senderEmail?: string;
  replyToEmail?: string;
  subject?: string;
  bodyPreview?: string;
  logId?: string;
  duplicatePrevented?: boolean;
  failureKind?: EmailFailureKind | null;
  willRetry?: boolean;
}

export interface SendMailOptions {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  fromName?: string;
  inReplyTo?: string;
  references?: string;
  templateType?: string;
  dedupeKey?: string;
  dedupeWindowMs?: number;
  bypassDedupe?: boolean;
  sensitiveCredential?: boolean;
  triggeredByUserId?: string;
  targetEntityId?: string;
  isRetry?: boolean;
}

@Injectable()
export class IamMailerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(IamMailerService.name);
  private readonly recentDedupeMap = new Map<string, number>();
  private readonly inFlightMap = new Map<string, Promise<EmailDispatchResult>>();
  private retryTimer: NodeJS.Timeout | null = null;
  private retryRunning = false;

  constructor(
    private readonly config: ConfigService,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly audit?: AuditLogService,
  ) { }

  onModuleInit(): void {
    const enabled = this.readEnv('EMAIL_AUTO_RETRY').toLowerCase() !== 'false';
    const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
    if (!enabled || isTest || !this.prisma) return;
    const intervalMs = Math.max(Number(this.readEnv('EMAIL_RETRY_INTERVAL_MS') || 120_000), 30_000);
    this.retryTimer = setInterval(() => {
      void this.retryFailedEmails().catch((err) =>
        this.logger.warn(`Auto-retry email sweep failed: ${(err as Error)?.message || err}`),
      );
    }, intervalMs);
    this.retryTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.retryTimer) {
      clearInterval(this.retryTimer);
      this.retryTimer = null;
    }
    this.pooled?.transporter.close();
    this.pooled = null;
  }

  private readEnv(key: string): string {
    const fromConfig = this.config?.get<unknown>(key);
    if (fromConfig !== undefined && fromConfig !== null && String(fromConfig).trim().length > 0) {
      return String(fromConfig).trim();
    }
    return process.env[key]?.trim() || '';
  }

  public getOfficialEmail(): string {
    return this.readEnv('SMTP_FROM_EMAIL') || OFFICIAL_SCHOOL_EMAIL;
  }

  public getFromName(): string {
    return this.sanitizeHeaderName(this.readEnv('SMTP_FROM_NAME') || OFFICIAL_SCHOOL_NAME);
  }

  public getReplyToEmail(): string {
    const explicit = this.readEnv('SMTP_REPLY_TO');
    if (explicit && this.isValidEmail(explicit)) return explicit;
    return this.getOfficialEmail() || OFFICIAL_SCHOOL_EMAIL;
  }

  private sanitizeHeaderName(name: string): string {
    const clean = String(name ?? '')
      .replace(/[\r\n"]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return clean || OFFICIAL_SCHOOL_NAME;
  }

  private sanitizeSubject(subject: string): string {
    return String(subject ?? '')
      .replace(/[\r\n]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim()
      .slice(0, 240);
  }

  private sanitizeMessageIdHeader(value?: string): string | undefined {
    const clean = String(value ?? '')
      .replace(/[\r\n]+/g, ' ')
      .trim();
    if (!clean) return undefined;
    return clean.slice(0, 300);
  }

  private redactSensitiveUrls(text: string): string {
    return String(text ?? '')
      .replace(/([?&](?:token|activationToken|resetToken|otp)=)[^&\s"'<>]+/gi, '$1[REDACTED]')
      .replace(/((?:One-Time\s+)?Temporary\s+Password:\s*)[^\s<]+/gi, '$1[REDACTED]');
  }

  private hasEmbeddedToken(text: string): boolean {
    const s = String(text ?? '');
    return (
      /[?&](?:token|activationToken|resetToken)=[A-Za-z0-9._~%-]{10,}/i.test(s) ||
      /(?:One-Time\s+)?Temporary\s+Password:\s*\S{6,}/i.test(s)
    );
  }

  public getHrRecruitmentEmail(): string {
    return this.readEnv('HR_RECRUITMENT_EMAIL') || OFFICIAL_SCHOOL_EMAIL;
  }

  public getContactReceiverEmail(): string {
    return this.readEnv('CONTACT_RECEIVER_EMAIL') || this.getOfficialEmail() || OFFICIAL_SCHOOL_EMAIL;
  }

  public getSuperAdminAlertEmail(): string {
    return this.readEnv('SUPER_ADMIN_ALERT_EMAIL') || OFFICIAL_SCHOOL_EMAIL;
  }

  public getSmtpConfig() {
    const host = this.readEnv('SMTP_HOST');
    const port = Number(this.readEnv('SMTP_PORT') || 587);
    const secureRaw = this.readEnv('SMTP_SECURE').toLowerCase();
    const secure =
      secureRaw === 'true' || secureRaw === '1'
        ? true
        : secureRaw === 'false' || secureRaw === '0'
          ? false
          : port === 465;
    const user = this.readEnv('SMTP_USER');
    const rawPass = this.readEnv('SMTP_PASS');
    const pass = host.toLowerCase().includes('gmail.com') ? rawPass.replace(/\s+/g, '') : rawPass;
    const from = this.readEnv('SMTP_FROM_EMAIL') || OFFICIAL_SCHOOL_EMAIL;
    const fromName = this.getFromName();
    const replyToRaw = this.readEnv('SMTP_REPLY_TO');
    const replyTo = replyToRaw && EMAIL_REGEX.test(replyToRaw) ? replyToRaw : from;
    // Links in emails must open from the recipient's device: PUBLIC_WEB_BASE_URL wins over WEB_BASE_URL.
    const webBaseUrl = resolvePublicWebBaseUrl({
      ...process.env,
      PUBLIC_WEB_BASE_URL: this.readEnv('PUBLIC_WEB_BASE_URL') || undefined,
      WEB_BASE_URL: this.readEnv('WEB_BASE_URL') || undefined,
    }).url;
    const configured = Boolean(host && user && pass);
    return { host, port, secure, user, pass, rawPass, from, fromName, replyTo, webBaseUrl, configured };
  }

  public isConfigured(): boolean {
    return this.getSmtpConfig().configured;
  }

  private smtpWarningsLogged = false;
  private pooled: { key: string; transporter: ReturnType<typeof nodemailer.createTransport> } | null = null;

  /**
   * One pooled SMTP connection per configuration, reused across emails (a new TLS + AUTH handshake to Gmail
   * costs about a second per message). Rebuilt when the configuration changes.
   */
  private transporterFor(smtp: ReturnType<IamMailerService['getSmtpConfig']>): ReturnType<typeof nodemailer.createTransport> {
    const key = createHash('sha256').update([smtp.host, smtp.port, smtp.secure, smtp.user, smtp.pass].join('|')).digest('hex');
    if (this.pooled?.key === key) return this.pooled.transporter;
    this.pooled?.transporter.close();
    const transporter = nodemailer.createTransport({
      pool: true,
      maxConnections: 3,
      maxMessages: 100,
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: { user: smtp.user, pass: smtp.pass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
    this.pooled = { key, transporter };
    return transporter;
  }

  /**
   * Safe, secret-free configuration checks. Gmail rewrites the From header to the
   * authenticated account, so SMTP_USER must be the official sender (or a verified alias).
   */
  public getSmtpConfigWarnings(): string[] {
    const smtp = this.getSmtpConfig();
    const warnings: string[] = [];
    if (isLoopbackUrl(smtp.webBaseUrl)) {
      warnings.push(`Links in emails point to ${smtp.webBaseUrl}; set PUBLIC_WEB_BASE_URL to the public HTTPS address of the portal so recipients can open them.`);
    } else if (this.readEnv('NODE_ENV') === 'production' && !isProductionSafeHttpsUrl(smtp.webBaseUrl)) {
      warnings.push(`Links in emails point to non-HTTPS URL ${smtp.webBaseUrl}; set PUBLIC_WEB_BASE_URL to an https:// domain in production.`);
    }
    if (!smtp.configured) {
      warnings.push('SMTP is not configured (SMTP_HOST, SMTP_USER, SMTP_PASS); no email is being sent.');
      return warnings;
    }
    if (!Number.isInteger(smtp.port) || smtp.port <= 0) warnings.push('SMTP_PORT is not a valid port number.');
    if (smtp.port === 465 && !smtp.secure) warnings.push('SMTP_PORT 465 requires SMTP_SECURE=true (implicit TLS).');
    if (smtp.port === 587 && smtp.secure) warnings.push('SMTP_PORT 587 uses STARTTLS; set SMTP_SECURE=false.');
    if (!EMAIL_REGEX.test(smtp.from)) warnings.push('SMTP_FROM_EMAIL is not a valid e-mail address.');
    if (smtp.host.toLowerCase().includes('gmail.com') && smtp.user.toLowerCase() !== smtp.from.toLowerCase()) {
      warnings.push(
        `SMTP_USER differs from SMTP_FROM_EMAIL (${smtp.from}); Gmail sends as the authenticated account unless ${smtp.from} is a verified "Send mail as" alias.`,
      );
    }
    if (smtp.from.toLowerCase() !== OFFICIAL_SCHOOL_EMAIL) {
      warnings.push(`SMTP_FROM_EMAIL (${smtp.from}) is not the official school sender ${OFFICIAL_SCHOOL_EMAIL}.`);
    }
    return warnings;
  }

  private logSmtpWarningsOnce(): void {
    if (this.smtpWarningsLogged) return;
    this.smtpWarningsLogged = true;
    for (const w of this.getSmtpConfigWarnings()) this.logger.warn(`SMTP configuration: ${w}`);
  }

  public isValidEmail(email?: string | null): boolean {
    if (!email) return false;
    return EMAIL_REGEX.test(email.trim());
  }

  private classifyFailure(rawError: unknown): EmailFailureKind {
    const err = rawError as { code?: string; responseCode?: number; message?: string } | null;
    const code = String(err?.code || '').toUpperCase();
    const responseCode = Number(err?.responseCode || 0);
    const msg = String(err?.message || '').toUpperCase();
    if ([421, 450, 451, 452].includes(responseCode)) return 'transient';
    if (
      ['ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'EAI_AGAIN', 'ESOCKET', 'ENETUNREACH', 'EHOSTUNREACH', 'ENOTFOUND'].includes(code) ||
      /TEMP|TRY AGAIN|RATE LIMIT|THROTTL|BUSY|TIMEOUT|CONNECTION CLOSED/.test(msg)
    ) {
      return 'transient';
    }
    if (
      [501, 502, 503, 504, 530, 534, 535, 550, 551, 552, 553, 554].includes(responseCode) ||
      code === 'EAUTH' ||
      /AUTHENTICATION|USERNAME AND PASSWORD|INVALID RECIPIENT|MAILBOX UNAVAILABLE|BAD CREDENTIALS/.test(msg)
    ) {
      return 'permanent';
    }
    return 'uncertain';
  }

  private sanitizeErrorMessage(rawError: unknown, passSecret?: string, rawPassSecret?: string): string {
    let msg = rawError instanceof Error ? rawError.message : String(rawError || 'Unknown SMTP failure');
    if (passSecret) {
      msg = msg.split(passSecret).join('[REDACTED]');
    }
    if (rawPassSecret && rawPassSecret !== passSecret) {
      msg = msg.split(rawPassSecret).join('[REDACTED]');
    }
    msg = msg.replace(/\b(AUTH\s+PLAIN|AUTH\s+LOGIN|PASS)\s+\S+/gi, '$1 [REDACTED]');
    msg = this.redactSensitiveUrls(msg);
    return msg.slice(0, 500);
  }

  private escapeHtml(value: string): string {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private wrapSchoolHtml(params: {
    sectionLabel: string;
    title: string;
    bodyHtml: string;
    contactEmail?: string;
    footerNote?: string;
    accentColor?: string;
  }): string {
    const contactEmail = params.contactEmail || this.getOfficialEmail();
    const headerBg = params.accentColor || '#0B1843';
    const footerNote =
      params.footerNote ||
      'This is an official automated notification from Mafed Academy School Management Information System.';
    return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /></head>
<body style="margin:0;padding:16px;background-color:#f8fafc;font-family:'Segoe UI',Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
    <tr>
      <td style="background:${this.escapeHtml(headerBg)};color:#ffffff;padding:22px 24px;border-bottom:4px solid #540518;">
        <p style="margin:0;font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#DFB478;font-weight:700;">${this.escapeHtml(OFFICIAL_SCHOOL_NAME)} &middot; ${this.escapeHtml(params.sectionLabel)}</p>
        <h2 style="margin:8px 0 0;font-size:20px;line-height:1.3;font-family:Georgia,serif;color:#ffffff;">${this.escapeHtml(params.title)}</h2>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;line-height:1.65;font-size:14px;color:#1e293b;">
        ${params.bodyHtml}
      </td>
    </tr>
    <tr>
      <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:16px 24px;font-size:12px;color:#475569;">
        <p style="margin:0;">For questions or assistance, reply to this email or contact ${this.escapeHtml(OFFICIAL_SCHOOL_NAME)} at <a href="mailto:${this.escapeHtml(contactEmail)}" style="color:#0B1843;font-weight:700;text-decoration:underline;">${this.escapeHtml(contactEmail)}</a>.</p>
        <p style="margin:6px 0 0;color:#64748b;">${this.escapeHtml(footerNote)} &middot; Bole Bulbula, Addis Ababa, Ethiopia</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
  }

  private wrapRecruitmentHtml(params: {
    title: string;
    bodyHtml: string;
    hrContactEmail: string;
  }): string {
    return this.wrapSchoolHtml({
      sectionLabel: 'Human Resources & Recruitment',
      title: params.title,
      bodyHtml: params.bodyHtml,
      contactEmail: params.hrContactEmail,
      footerNote: 'Official recruitment communication from Mafed Academy Human Resources.',
    });
  }

  private cleanupDedupeCache(now: number) {
    if (this.recentDedupeMap.size < 200) return;
    for (const [key, expiresAt] of this.recentDedupeMap.entries()) {
      if (expiresAt <= now) {
        this.recentDedupeMap.delete(key);
      }
    }
  }

  private async isRecentlyDispatched(dedupeKey: string, windowMs: number): Promise<boolean> {
    const now = Date.now();
    this.cleanupDedupeCache(now);
    const cachedUntil = this.recentDedupeMap.get(dedupeKey);
    if (cachedUntil && cachedUntil > now) {
      return true;
    }

    if (this.prisma && typeof (this.prisma as any).auditLog?.findFirst === 'function') {
      try {
        const since = new Date(now - windowMs);
        const existing = await this.prisma.auditLog.findFirst({
          where: {
            targetEntity: 'EmailDelivery',
            targetId: dedupeKey.slice(0, 80),
            action: { in: ['EMAIL_SENT', 'EMAIL_RETRY_SENT'] },
            createdAt: { gte: since },
          },
          select: { id: true },
        });
        if (existing) {
          this.recentDedupeMap.set(dedupeKey, now + windowMs);
          return true;
        }
      } catch {
        // Non-fatal: continue with in-memory dedupe check only
      }
    }
    return false;
  }

  private async recordDeliveryAudit(params: {
    action:
    | 'EMAIL_SENT'
    | 'EMAIL_FAILED'
    | 'EMAIL_SMTP_NOT_CONFIGURED'
    | 'EMAIL_RETRY_SENT'
    | 'EMAIL_RETRY_FAILED'
    | 'EMAIL_SUPPRESSED_BY_PREFERENCE';
    dispatchId: string;
    sendOptions: SendMailOptions;
    senderEmail: string;
    replyToEmail: string;
    fromName: string;
    status: EmailDispatchResult['status'];
    messageId?: string;
    providerResponse?: string;
    error?: string;
    failureKind?: EmailFailureKind | null;
    retryAttempt?: number;
  }): Promise<string | undefined> {
    if (!this.audit || !this.prisma) {
      return undefined;
    }
    try {
      const entityId = (params.sendOptions.dedupeKey || params.sendOptions.targetEntityId || params.dispatchId).slice(0, 80);
      const isSensitive =
        params.sendOptions.sensitiveCredential === true ||
        this.hasEmbeddedToken(params.sendOptions.text) ||
        this.hasEmbeddedToken(params.sendOptions.html);
      const retryPayload = isSensitive
        ? null
        : {
          to: params.sendOptions.to,
          subject: params.sendOptions.subject,
          text: params.sendOptions.text,
          html: params.sendOptions.html,
          replyTo: params.replyToEmail,
          fromName: params.fromName,
          inReplyTo: this.sanitizeMessageIdHeader(params.sendOptions.inReplyTo),
          references: this.sanitizeMessageIdHeader(params.sendOptions.references),
          templateType: params.sendOptions.templateType || 'GENERAL',
        };

      await this.audit.log({
        entityType: 'EmailDelivery',
        entityId,
        eventCategory: 'Email',
        action: params.action,
        actorUserId: params.sendOptions.triggeredByUserId,
        reason: params.error || undefined,
        afterState: {
          dispatchId: params.dispatchId,
          templateType: params.sendOptions.templateType || 'GENERAL',
          recipientEmail: params.sendOptions.to,
          senderEmail: params.senderEmail,
          replyToEmail: params.replyToEmail,
          fromName: params.fromName,
          subject: params.sendOptions.subject,
          bodyPreview: isSensitive
            ? '[REDACTED — Credential/activation email content withheld]'
            : this.redactSensitiveUrls(params.sendOptions.text).slice(0, 500),
          deliveryStatus: params.status,
          providerMessageId: params.messageId || null,
          providerResponse: params.providerResponse || null,
          errorMessage: params.error || null,
          failureKind: params.failureKind || null,
          retryAttempt: params.retryAttempt ?? 0,
          sensitiveCredential: isSensitive,
          retryable: !isSensitive && params.status === 'SEND_FAILED',
          retryPayload,
        },
      });
      return entityId;
    } catch (auditErr: any) {
      this.logger.warn(`Failed to persist EmailDelivery audit record: ${auditErr?.message || 'unknown error'}`);
      return undefined;
    }
  }

  public async sendMail(params: SendMailOptions): Promise<EmailDispatchResult> {
    this.logSmtpWarningsOnce();
    const smtp = this.getSmtpConfig();
    const senderEmail = smtp.from || OFFICIAL_SCHOOL_EMAIL;
    const rawReplyTo = params.replyTo?.trim();
    const replyToEmail = rawReplyTo && this.isValidEmail(rawReplyTo) ? rawReplyTo : this.getReplyToEmail();
    const effectiveFromName = this.sanitizeHeaderName(params.fromName?.trim() || smtp.fromName || OFFICIAL_SCHOOL_NAME);
    const safeSubject = this.sanitizeSubject(params.subject);
    const cleanRecipient = String(params.to || '').trim();
    const isSensitive =
      params.sensitiveCredential === true ||
      this.hasEmbeddedToken(params.text) ||
      this.hasEmbeddedToken(params.html);
    const bodyPreview = isSensitive
      ? '[REDACTED — Credential/activation email content withheld]'
      : this.redactSensitiveUrls(params.text).slice(0, 800);
    const dispatchId = `eml_${crypto.randomUUID().slice(0, 12)}`;

    if (!this.isValidEmail(cleanRecipient)) {
      const errorMsg = 'Invalid recipient email address.';
      this.logger.warn(`Blocked email dispatch (${params.subject}): invalid recipient '${cleanRecipient}'`);
      await this.recordDeliveryAudit({
        action: params.isRetry ? 'EMAIL_RETRY_FAILED' : 'EMAIL_FAILED',
        dispatchId,
        sendOptions: { ...params, to: cleanRecipient },
        senderEmail,
        replyToEmail,
        fromName: effectiveFromName,
        status: 'SEND_FAILED',
        error: errorMsg,
      });
      return {
        sent: false,
        status: 'SEND_FAILED',
        error: errorMsg,
        senderEmail,
        replyToEmail,
        subject: params.subject,
        bodyPreview,
      };
    }

    // Part 4: optional-category emails (fee invoices/reminders, attendance alerts, results, teaching
    // assignments) respect the recipient's notification preferences. Every other template, including
    // activation, password recovery and credentials, always sends.
    const preference = await shouldSuppressEmailByPreference(this.prisma, cleanRecipient, params.templateType);
    if (preference.suppress) {
      const reason = `Recipient turned off ${preference.category} email notifications.`;
      this.logger.log(`Email withheld (${params.templateType}): ${reason}`);
      const logId = await this.recordDeliveryAudit({
        action: 'EMAIL_SUPPRESSED_BY_PREFERENCE',
        dispatchId,
        sendOptions: { ...params, to: cleanRecipient },
        senderEmail,
        replyToEmail,
        fromName: effectiveFromName,
        status: 'SUPPRESSED_BY_PREFERENCE',
        error: reason,
      });
      return {
        sent: false,
        status: 'SUPPRESSED_BY_PREFERENCE',
        error: reason,
        senderEmail,
        replyToEmail,
        subject: params.subject,
        bodyPreview,
        logId,
      };
    }

    const effectiveDedupeKey =
      params.dedupeKey ||
      (!params.bypassDedupe
        ? `hash_${createHash('sha256').update(`${cleanRecipient.toLowerCase()}|${params.subject}|${params.text.slice(0, 400)}`).digest('hex').slice(0, 24)}`
        : undefined);
    const effectiveWindowMs = params.dedupeKey ? (params.dedupeWindowMs ?? DEDUPE_WINDOW_MS) : CONTENT_DEDUPE_WINDOW_MS;

    if (effectiveDedupeKey && !params.bypassDedupe) {
      if (this.inFlightMap.has(effectiveDedupeKey)) {
        return this.inFlightMap.get(effectiveDedupeKey)!;
      }
      if (await this.isRecentlyDispatched(effectiveDedupeKey, effectiveWindowMs)) {
        this.logger.debug(`Skipped duplicate email [${effectiveDedupeKey}] to ${cleanRecipient}`);
        return {
          sent: true,
          status: 'SENT',
          duplicatePrevented: true,
          senderEmail,
          replyToEmail,
          subject: params.subject,
          bodyPreview,
        };
      }
    }

    if (!smtp.configured) {
      const missing: string[] = [];
      if (!smtp.host) missing.push('SMTP_HOST');
      if (!smtp.user) missing.push('SMTP_USER');
      if (!smtp.pass) missing.push('SMTP_PASS');
      const errorMsg = `SMTP email delivery requires ${missing.join(', ')} in environment.`;
      this.logger.warn(`Email not sent to ${cleanRecipient} (${params.subject}): ${errorMsg}`);
      const logId = await this.recordDeliveryAudit({
        action: 'EMAIL_SMTP_NOT_CONFIGURED',
        dispatchId,
        sendOptions: { ...params, to: cleanRecipient },
        senderEmail,
        replyToEmail,
        fromName: effectiveFromName,
        status: 'SMTP_NOT_CONFIGURED',
        error: errorMsg,
      });
      return {
        sent: false,
        status: 'SMTP_NOT_CONFIGURED',
        error: errorMsg,
        senderEmail,
        replyToEmail,
        subject: params.subject,
        bodyPreview,
        logId,
        failureKind: 'permanent',
        willRetry: false,
      };
    }

    const executeSend = async (): Promise<EmailDispatchResult> => {
      const transporter = this.transporterFor(smtp);
      const fromHeader = `"${effectiveFromName}" <${senderEmail}>`;
      let lastError: unknown = null;
      const maxInlineAttempts = params.isRetry ? 1 : 2;
      for (let attempt = 1; attempt <= maxInlineAttempts; attempt++) {
        try {
          const inReplyTo = this.sanitizeMessageIdHeader(params.inReplyTo);
          const references = this.sanitizeMessageIdHeader(params.references || params.inReplyTo);
          const info = await transporter.sendMail({
            from: fromHeader,
            to: cleanRecipient,
            replyTo: replyToEmail,
            subject: safeSubject,
            text: params.text,
            html: params.html,
            ...(inReplyTo ? { inReplyTo } : {}),
            ...(references ? { references } : {}),
          });

          const accepted = Array.isArray((info as any)?.accepted) ? (info as any).accepted.map(String) : null;
          const rejected = Array.isArray((info as any)?.rejected) ? (info as any).rejected.map(String) : null;
          if ((rejected && rejected.length > 0) || (accepted !== null && accepted.length === 0)) {
            const rejectedList = rejected && rejected.length > 0 ? rejected.join(', ') : cleanRecipient;
            const rejectErr = new Error(`SMTP server rejected recipient(s): ${rejectedList}`);
            (rejectErr as any).responseCode = 550;
            throw rejectErr;
          }
          const providerResponse =
            typeof (info as any)?.response === 'string' ? (info as any).response.slice(0, 160) : undefined;

          if (effectiveDedupeKey) {
            this.recentDedupeMap.set(effectiveDedupeKey, Date.now() + effectiveWindowMs);
          }

          const logId = await this.recordDeliveryAudit({
            action: params.isRetry ? 'EMAIL_RETRY_SENT' : 'EMAIL_SENT',
            dispatchId,
            sendOptions: { ...params, to: cleanRecipient },
            senderEmail,
            replyToEmail,
            fromName: effectiveFromName,
            status: 'SENT',
            messageId: info.messageId,
            providerResponse,
          });

          this.logger.log(`Email dispatched to ${cleanRecipient} (messageId=${info.messageId})`);
          return {
            sent: true,
            status: 'SENT',
            messageId: info.messageId,
            senderEmail,
            replyToEmail,
            subject: params.subject,
            bodyPreview,
            logId,
          };
        } catch (error: unknown) {
          lastError = error;
          const kind = this.classifyFailure(error);
          if (kind !== 'transient' || attempt >= maxInlineAttempts) break;
          if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
            await new Promise((r) => setTimeout(r, 1500));
          }
        }
      }

      const failureKind = this.classifyFailure(lastError);
      const message = this.sanitizeErrorMessage(lastError, smtp.pass, smtp.rawPass);
      const willRetry = !isSensitive && failureKind === 'transient';
      this.logger.error(`SMTP dispatch failed for ${cleanRecipient} (${failureKind}): ${message}`);
      const logId = await this.recordDeliveryAudit({
        action: params.isRetry ? 'EMAIL_RETRY_FAILED' : 'EMAIL_FAILED',
        dispatchId,
        sendOptions: { ...params, to: cleanRecipient },
        senderEmail,
        replyToEmail,
        fromName: effectiveFromName,
        status: 'SEND_FAILED',
        error: message,
        failureKind,
        retryAttempt: params.isRetry ? 1 : 0,
      });
      if (
        willRetry &&
        !params.isRetry &&
        this.prisma &&
        typeof (this.prisma as any).outboxEvent?.create === 'function'
      ) {
        await (this.prisma as any).outboxEvent
          .create({
            data: {
              eventType: 'email.dispatch_requested',
              aggregateType: 'EmailDelivery',
              aggregateId: logId || dispatchId,
              payload: {
                recipientEmail: cleanRecipient,
                title: safeSubject,
                message: params.text,
                templateType: params.templateType || 'EMAIL_RETRY',
                dedupeKey: (effectiveDedupeKey || logId || dispatchId).slice(0, 80),
                auditLogId: logId || null,
              },
              status: 'Pending',
              availableAt: new Date(Date.now() + 60_000),
            },
          })
          .catch(() => undefined);
      }
      return {
        sent: false,
        status: 'SEND_FAILED',
        error: message,
        senderEmail,
        replyToEmail,
        subject: params.subject,
        bodyPreview,
        logId,
        failureKind,
        willRetry,
      };
    };

    const promise = executeSend();
    if (effectiveDedupeKey && !params.bypassDedupe) {
      this.inFlightMap.set(effectiveDedupeKey, promise);
      try {
        return await promise;
      } finally {
        this.inFlightMap.delete(effectiveDedupeKey);
      }
    }
    return promise;
  }

  public async listEmailDeliveryLogs(params?: { status?: string; search?: string; limit?: number }) {
    if (!this.prisma) {
      return [];
    }
    const take = Math.min(Math.max(Number(params?.limit || 100), 1), 300);
    // Status and search are filtered in the database before LIMIT so older matches are never hidden.
    const status = params?.status?.trim();
    const q = params?.search?.trim();
    const logs = q && typeof (this.prisma as any).$queryRaw === 'function'
      ? await this.prisma.$queryRaw<Array<{ id: string; target_id: string | null; action: string; reason: string | null; after_redacted: any; created_at: Date }>>`
          SELECT id, target_id, action, reason, after_redacted, created_at
            FROM audit_log
           WHERE target_entity = 'EmailDelivery'
             ${status ? Prisma.sql`AND after_redacted->>'deliveryStatus' = ${status}` : Prisma.empty}
             AND (
               LOWER(after_redacted->>'recipientEmail') = ${q.toLowerCase()}
               OR COALESCE(after_redacted->>'templateType', '') ILIKE ${`%${q}%`}
             )
           ORDER BY created_at DESC
           LIMIT ${take}`
      : (
        await this.prisma.auditLog.findMany({
          where: {
            targetEntity: 'EmailDelivery',
            ...(status ? { afterRedacted: { path: ['deliveryStatus'], equals: status } } : {}),
          },
          orderBy: { createdAt: 'desc' },
          take,
        })
      ).map((r) => ({
        id: r.id,
        target_id: r.targetId,
        action: r.action,
        reason: r.reason,
        after_redacted: r.afterRedacted,
        created_at: r.createdAt,
      }));

    const resolvedTargets = new Set<string>();
    const attemptsByTarget = new Map<string, number>();
    for (const row of logs) {
      const a = (row.after_redacted as Record<string, any> | null) || {};
      if (row.target_id && (row.action === 'EMAIL_SENT' || row.action === 'EMAIL_RETRY_SENT')) {
        resolvedTargets.add(row.target_id);
      }
      if (row.target_id && (row.action === 'EMAIL_FAILED' || row.action === 'EMAIL_RETRY_FAILED')) {
        attemptsByTarget.set(row.target_id, Math.max(attemptsByTarget.get(row.target_id) ?? 0, Number(a.retryAttempt ?? 0) + 1));
      }
    }

    return logs.map((row) => {
      const after = (row.after_redacted as Record<string, any> | null) || {};
      const deliveryStatus = after.deliveryStatus || (row.action.includes('SENT') ? 'SENT' : 'SEND_FAILED');
      const isFailed = deliveryStatus === 'SEND_FAILED';
      const resolvedByRetry = Boolean(isFailed && row.target_id && resolvedTargets.has(row.target_id));
      const failureKind = (after.failureKind as EmailFailureKind | null | undefined) ?? null;
      const retryAttempt = Number(after.retryAttempt ?? 0);
      const totalAttempts = row.target_id ? (attemptsByTarget.get(row.target_id) ?? retryAttempt + 1) : retryAttempt + 1;
      const autoRetryPending = Boolean(
        isFailed &&
        !resolvedByRetry &&
        !after.sensitiveCredential &&
        after.retryPayload &&
        failureKind === 'transient' &&
        totalAttempts < MAX_AUTO_RETRY_ATTEMPTS,
      );
      return {
        id: row.id,
        action: row.action,
        templateType: after.templateType || 'GENERAL',
        recipientEmail: maskEmail(after.recipientEmail),
        senderEmail: after.senderEmail || OFFICIAL_SCHOOL_EMAIL,
        replyToEmail: after.replyToEmail || this.getReplyToEmail(),
        deliveryStatus,
        providerMessageId: after.providerMessageId || null,
        providerResponse: safeDiagnostic(after.providerResponse),
        errorMessage: safeDiagnostic(after.errorMessage || row.reason),
        retryable: Boolean(after.retryable && after.retryPayload && !resolvedByRetry),
        // Activation / credential emails are never replayed (their links are single-use); they are re-issued.
        sensitive: Boolean(after.sensitiveCredential),
        failureKind,
        resolvedByRetry,
        autoRetryPending,
        retryAttempt,
        createdAt: row.created_at,
      };
    });
  }

  /** Delivery totals of the last N days (for the administrator's email page). */
  public async emailDeliverySummary(days = 7) {
    if (!this.prisma) return { days, sent: 0, failed: 0, notConfigured: 0 };
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const rows = await this.prisma.$queryRaw<Array<{ status: string | null; n: number }>>`
      SELECT after_redacted->>'deliveryStatus' AS status, count(*)::int AS n
      FROM audit_log WHERE target_entity = 'EmailDelivery' AND created_at >= ${since}
      GROUP BY 1`;
    const get = (k: string) => rows.find((r) => r.status === k)?.n ?? 0;
    return { days, sent: get('SENT'), failed: get('SEND_FAILED'), notConfigured: get('SMTP_NOT_CONFIGURED') };
  }

  public async retryEmailByAuditId(auditId: string, actorUserId?: string): Promise<EmailDispatchResult> {
    if (!this.prisma) {
      return {
        sent: false,
        status: 'SEND_FAILED',
        error: 'Database unavailable to look up email delivery record.',
      };
    }
    const row = await this.prisma.auditLog.findUnique({ where: { id: auditId } });
    if (!row || row.targetEntity !== 'EmailDelivery') {
      return {
        sent: false,
        status: 'SEND_FAILED',
        error: 'Email delivery log record not found.',
      };
    }
    const after = (row.afterRedacted as Record<string, any> | null) || {};
    if (after.sensitiveCredential || !after.retryPayload) {
      return {
        sent: false,
        status: 'SEND_FAILED',
        error:
          'Credential or activation emails cannot be replayed from logs; use Registrar Resend Credentials or IT/Admin Password Reset.',
      };
    }
    if (row.targetId && typeof this.prisma.auditLog.findFirst === 'function') {
      const alreadySent = await this.prisma.auditLog.findFirst({
        where: {
          targetEntity: 'EmailDelivery',
          targetId: row.targetId,
          action: { in: ['EMAIL_SENT', 'EMAIL_RETRY_SENT'] },
          createdAt: { gte: row.createdAt },
        },
        select: { id: true },
      });
      if (alreadySent) {
        return {
          sent: true,
          status: 'SENT',
          duplicatePrevented: true,
          error: 'This email was already accepted on a later attempt.',
        };
      }
    }
    const payload = after.retryPayload as Record<string, any>;
    return await this.sendMail({
      to: payload.to,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
      replyTo: payload.replyTo,
      fromName: payload.fromName,
      inReplyTo: payload.inReplyTo,
      references: payload.references,
      templateType: payload.templateType,
      dedupeKey: row.targetId || undefined,
      bypassDedupe: true,
      triggeredByUserId: actorUserId,
      isRetry: true,
    });
  }

  /** Live SMTP connection & authentication check — sends NO email. */
  public async verifySmtpConnection(): Promise<{ ok: boolean; ms: number; host: string | null; error?: string }> {
    const smtp = this.getSmtpConfig();
    if (!smtp.configured) {
      return { ok: false, ms: 0, host: smtp.host || null, error: 'SMTP is not configured (SMTP_HOST, SMTP_USER, SMTP_PASS).' };
    }
    const started = Date.now();
    try {
      const transporter = this.transporterFor(smtp);
      await transporter.verify();
      return { ok: true, ms: Date.now() - started, host: smtp.host };
    } catch (error: unknown) {
      return {
        ok: false,
        ms: Date.now() - started,
        host: smtp.host,
        error: this.sanitizeErrorMessage(error, smtp.pass, smtp.rawPass),
      };
    }
  }

  /** Sends a controlled SMTP connectivity test email (60s dedupe to prevent accidental spamming). */
  public async sendSmtpTestEmail(toEmail: string, triggeredByUserId?: string): Promise<EmailDispatchResult> {
    const official = this.getOfficialEmail();
    const cleanTo = String(toEmail || official).trim();
    const subject = `${OFFICIAL_SCHOOL_NAME} — SMTP Test Message`;
    const nowIso = new Date().toISOString();
    const text = [
      `This is a diagnostic test message sent from ${OFFICIAL_SCHOOL_NAME} SMIS at ${nowIso}.`,
      `Official School Contact: ${official}`,
      `Reply-To: ${this.getReplyToEmail()}`,
      '',
      'If you received this email, SMTP authentication and message submission are working.',
    ].join('\n');
    const bodyHtml = `
      <p>This is a diagnostic test message sent from <strong>${this.escapeHtml(OFFICIAL_SCHOOL_NAME)} SMIS</strong>.</p>
      <p><strong>Timestamp:</strong> ${this.escapeHtml(nowIso)}</p>
      <p><strong>Official School Contact:</strong> ${this.escapeHtml(official)}</p>
      <p><strong>Reply-To:</strong> ${this.escapeHtml(this.getReplyToEmail())}</p>
      <p style="color:#166534;font-weight:700;">SMTP authentication and outbound submission succeeded.</p>
    `;
    return this.sendMail({
      to: cleanTo,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'Email System Diagnostics',
        title: 'SMTP Delivery Test',
        bodyHtml,
      }),
      templateType: 'SMTP_TEST',
      dedupeKey: `smtp_test_${cleanTo.toLowerCase()}`,
      dedupeWindowMs: 60_000,
      triggeredByUserId,
    });
  }

  /**
   * Background retry sweep for temporarily failed non-credential emails (exponential backoff 2/4/8/16 min,
   * max 4 attempts within 24h). Skips any targetId that already succeeded on a later attempt.
   */
  public async retryFailedEmails(): Promise<{ attempted: number; sent: number; failed: number }> {
    if (!this.prisma || this.retryRunning || !this.isConfigured()) {
      return { attempted: 0, sent: 0, failed: 0 };
    }
    this.retryRunning = true;
    let attempted = 0;
    let sent = 0;
    let failed = 0;
    try {
      const since = new Date(Date.now() - AUTO_RETRY_WINDOW_MS);
      const rows =
        typeof (this.prisma as any).$queryRaw === 'function'
          ? await this.prisma.$queryRaw<
              Array<{ id: string; target_id: string | null; after_redacted: any; created_at: Date }>
            >`
              SELECT DISTINCT ON (target_id) id, target_id, after_redacted, created_at
                FROM audit_log
               WHERE target_entity = 'EmailDelivery'
                 AND target_id IS NOT NULL
                 AND action IN ('EMAIL_FAILED', 'EMAIL_RETRY_FAILED')
                 AND created_at >= ${since}
                 AND COALESCE(after_redacted->>'failureKind', '') = 'transient'
                 AND COALESCE((after_redacted->>'sensitiveCredential')::boolean, false) = false
                 AND after_redacted->'retryPayload' IS NOT NULL
               ORDER BY target_id, created_at DESC
               LIMIT 100`
          : (
              await this.prisma.auditLog.findMany({
                where: {
                  targetEntity: 'EmailDelivery',
                  action: { in: ['EMAIL_FAILED', 'EMAIL_RETRY_FAILED'] },
                  createdAt: { gte: since },
                },
                orderBy: { createdAt: 'desc' },
                take: 100,
              })
            ).map((r) => ({
              id: r.id,
              target_id: r.targetId,
              after_redacted: r.afterRedacted,
              created_at: r.createdAt,
            }));

      const seenTargets = new Set<string>();
      const candidates = rows
        .map((r) => ({
          id: r.id,
          targetId: r.target_id,
          afterRedacted: r.after_redacted,
          createdAt: new Date(r.created_at),
        }))
        .filter((row) => {
          if (!row.targetId || seenTargets.has(row.targetId)) return false;
          seenTargets.add(row.targetId);
          const a = (row.afterRedacted as Record<string, any> | null) || {};
          if (a.sensitiveCredential || !a.retryPayload || a.failureKind !== 'transient') return false;
          const attempts = Number(a.retryAttempt ?? 0) + 1;
          if (attempts >= MAX_AUTO_RETRY_ATTEMPTS) return false;
          const backoffMin = AUTO_RETRY_BACKOFF_MIN[Math.min(attempts - 1, AUTO_RETRY_BACKOFF_MIN.length - 1)]!;
          return Date.now() - row.createdAt.getTime() >= backoffMin * 60_000;
        })
        .slice(0, 20);

      const candidateTargetIds = candidates.map((row) => row.targetId!).filter(Boolean);
      const sentAfterMap = new Map<string, number>();
      if (candidateTargetIds.length > 0 && typeof this.prisma.auditLog.findMany === 'function') {
        const sentRows = await this.prisma.auditLog.findMany({
          where: {
            targetEntity: 'EmailDelivery',
            targetId: { in: candidateTargetIds },
            action: { in: ['EMAIL_SENT', 'EMAIL_RETRY_SENT'] },
            createdAt: { gte: since },
          },
          select: { targetId: true, createdAt: true },
          take: 200,
        });
        for (const s of sentRows) {
          if (!s.targetId) continue;
          const prev = sentAfterMap.get(s.targetId) ?? 0;
          const ts = s.createdAt.getTime();
          if (ts > prev) sentAfterMap.set(s.targetId, ts);
        }
      }

      for (const row of candidates) {
        const sentTs = row.targetId ? (sentAfterMap.get(row.targetId) ?? 0) : 0;
        if (sentTs >= row.createdAt.getTime()) continue;
        attempted += 1;
        const res = await this.retryEmailByAuditId(row.id);
        if (res.sent) sent += 1;
        else failed += 1;
      }
      return { attempted, sent, failed };
    } finally {
      this.retryRunning = false;
    }
  }

  /** Generic branded notification email (used by NotificationDispatcherService Email channel). */
  public async sendNotificationEmail(params: {
    toEmail: string;
    fullName: string;
    category: string;
    title: string;
    body: string;
    notificationId: string;
    triggeredByUserId?: string;
  }): Promise<EmailDispatchResult> {
    const cleanCat = String(params.category || 'GENERAL').toUpperCase();
    const templateType = cleanCat === 'SECURITY' ? 'SECURITY_NOTICE' : `NOTIFICATION_${cleanCat}`;
    const subject = `${OFFICIAL_SCHOOL_NAME} — ${params.title}`;
    const text = [
      `Dear ${params.fullName},`,
      '',
      params.body,
      '',
      `For assistance, contact ${this.getOfficialEmail()}.`,
    ].join('\n');
    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.fullName)}</strong>,</p>
      <div style="background:#f8fafc;border-left:4px solid #0B1843;padding:14px 16px;margin:16px 0;border-radius:4px;">
        <p style="margin:0;white-space:pre-line;">${this.escapeHtml(params.body)}</p>
      </div>
    `;
    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: params.category || 'Notification',
        title: params.title,
        bodyHtml,
      }),
      templateType,
      dedupeKey: `notification:${params.notificationId}`,
      triggeredByUserId: params.triggeredByUserId,
    });
  }

  private buildActionUrl(baseUrl: string, action: 'accept' | 'decline'): string {
    try {
      const url = new URL(baseUrl);
      url.searchParams.set('action', action);
      return url.toString();
    } catch {
      const separator = baseUrl.includes('?') ? '&' : '?';
      return `${baseUrl}${separator}action=${action}`;
    }
  }

  /** Beside the email, never instead of it and never in its way. */
  private announceAccountBySms(username: string): void {
    if (!this.prisma) return;
    void queueAccountReadySms(this.prisma, username).catch((err) =>
      this.logger.warn(`Account SMS was not queued: ${(err as any)?.code || (err as Error)?.name || 'error'}`),
    );
  }

  async sendActivationInvite(params: {
    toEmail: string;
    fullName: string;
    username: string;
    roleTitle: string;
    activationToken: string;
    expiresAt: Date;
    purpose: 'Activation' | 'Recovery';
    temporaryPassword?: string;
    /** The person asked for this email themselves, so no SMS about it. */
    selfRequested?: boolean;
  }): Promise<EmailDispatchResult> {
    if (params.purpose === 'Activation' && !params.selfRequested) this.announceAccountBySms(params.username);
    const { webBaseUrl } = this.getSmtpConfig();
    const normalizedBaseUrl = webBaseUrl.replace(/\/$/, '');
    const loginUrl = `${normalizedBaseUrl}/login`;
    const modeQuery = params.purpose === 'Recovery' ? '&mode=reset' : '';
    const link = `${normalizedBaseUrl}/activate?token=${encodeURIComponent(
      params.activationToken,
    )}${modeQuery}`;
    const hasTempPassword =
      params.purpose !== 'Recovery' &&
      typeof params.temporaryPassword === 'string' &&
      params.temporaryPassword.length > 0;
    const actionLabel =
      params.purpose === 'Recovery'
        ? 'Reset Your Mafed Academy Password'
        : hasTempPassword
          ? 'Open Mafed Academy Login'
          : 'Set Your Password & Activate Account';

    const subject =
      params.purpose === 'Recovery'
        ? `${OFFICIAL_SCHOOL_NAME} — Password Reset Instructions`
        : hasTempPassword
          ? `${OFFICIAL_SCHOOL_NAME} — Your Teacher Account Credentials & Temporary Password`
          : `${OFFICIAL_SCHOOL_NAME} — Your Account & Password Setup (${params.roleTitle})`;

    const text = hasTempPassword
      ? [
        `Hello ${params.fullName},`,
        '',
        `Welcome to ${OFFICIAL_SCHOOL_NAME}! Your ${params.roleTitle} institutional account is ready.`,
        `Official HR / Support Sender: ${OFFICIAL_SCHOOL_EMAIL}`,
        '',
        `Username: ${params.username}`,
        `One-Time Temporary Password: ${params.temporaryPassword}`,
        `Login Page: ${loginUrl}`,
        `Temporary Credential Expires: ${params.expiresAt.toUTCString()}`,
        '',
        'First-login instructions (mandatory password change):',
        `1. Open ${loginUrl} and sign in with your Username (${params.username}) and the One-Time Temporary Password above.`,
        '2. Upon signing in, you will be redirected automatically to set your permanent personal password (minimum 12 characters with uppercase, lowercase, digit, and symbol).',
        '3. Once your new password is saved, this temporary password is permanently invalidated and your Teacher Portal opens immediately.',
        `4. Alternative one-time setup link (also expires ${params.expiresAt.toUTCString()}): ${link}`,
      ].join('\n')
      : [
        `Hello ${params.fullName},`,
        '',
        params.purpose === 'Recovery'
          ? `A password reset was requested for your ${OFFICIAL_SCHOOL_NAME} account (${params.username}).`
          : `Welcome to ${OFFICIAL_SCHOOL_NAME}! Your ${params.roleTitle} institutional account has been created.`,
        `Username: ${params.username}`,
        '',
        'First-login instructions:',
        `1. Open this secure one-time password setup link before ${params.expiresAt.toUTCString()}:`,
        link,
        '2. Choose a strong password (minimum 12 characters with upper/lowercase letters, digits, and symbol).',
        `3. After activating your account, sign in at the ${OFFICIAL_SCHOOL_NAME} Portal Login page using your username (${params.username}) and new password:`,
        loginUrl,
        '',
        'For security, one-time password setup links expire automatically and can only be used once.',
      ].join('\n');

    const bodyHtml = hasTempPassword
      ? `
      <p>Hello <strong>${this.escapeHtml(params.fullName)}</strong>,</p>
      <p>Welcome to <strong>${this.escapeHtml(OFFICIAL_SCHOOL_NAME)}</strong>! Your institutional account has been provisioned for role <strong>${this.escapeHtml(params.roleTitle)}</strong>.</p>
      <div style="margin:14px 0;padding:14px 16px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;">
        <p style="margin:0 0 8px;font-size:12px;color:#475569;text-transform:uppercase;letter-spacing:0.06em;font-weight:700;">Account &amp; One-Time Temporary Credentials</p>
        <p style="margin:0 0 6px;"><strong>Username:</strong> <code style="font-size:14px;background:#e2e8f0;padding:2px 6px;border-radius:4px;">${this.escapeHtml(params.username)}</code></p>
        <p style="margin:0 0 6px;"><strong>One-Time Temporary Password:</strong> <code style="font-size:14px;background:#fef3c7;color:#92400e;padding:2px 8px;border-radius:4px;border:1px solid #f59e0b;">${this.escapeHtml(params.temporaryPassword!)}</code></p>
        <p style="margin:0 0 6px;"><strong>Login Page:</strong> <a href="${this.escapeHtml(loginUrl)}" style="color:#0B1843;font-weight:600;">${this.escapeHtml(loginUrl)}</a></p>
        <p style="margin:0;font-size:12px;color:#475569;"><strong>Valid Until:</strong> ${this.escapeHtml(params.expiresAt.toUTCString())}</p>
      </div>
      <p style="margin:16px 0 8px;font-weight:700;color:#0B1843;">First-login instructions (mandatory password change):</p>
      <ol style="margin:0 0 16px;padding-left:20px;color:#1e293b;">
        <li>Open the <a href="${this.escapeHtml(loginUrl)}" style="color:#0B1843;font-weight:600;">Mafed Academy Login Page</a> and sign in using username <code>${this.escapeHtml(params.username)}</code> and the one-time temporary password above.</li>
        <li>You will be guided immediately to create your private permanent password (at least 12 characters containing uppercase, lowercase, digits, and a symbol).</li>
        <li>After saving your new password, this temporary password is permanently invalidated.</li>
      </ol>
      <p style="margin:22px 0;">
        <a href="${this.escapeHtml(loginUrl)}" style="background:#0B1843;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:700;display:inline-block;margin-right:10px;">
          Sign In Now
        </a>
        <a href="${this.escapeHtml(link)}" style="background:#f8fafc;color:#0B1843;border:1px solid #0B1843;text-decoration:none;padding:11px 18px;border-radius:8px;font-weight:700;display:inline-block;">
          Set Password Directly
        </a>
      </p>
      <p style="font-size:12px;color:#475569;">Sent by ${this.escapeHtml(OFFICIAL_SCHOOL_NAME)} (${this.escapeHtml(OFFICIAL_SCHOOL_EMAIL)}). This one-time credential expires on <strong>${this.escapeHtml(params.expiresAt.toUTCString())}</strong>.</p>
    `
      : `
      <p>Hello <strong>${this.escapeHtml(params.fullName)}</strong>,</p>
      <p>${params.purpose === 'Recovery'
        ? `A password reset link has been generated for username <code>${this.escapeHtml(params.username)}</code>.`
        : `Welcome to ${this.escapeHtml(OFFICIAL_SCHOOL_NAME)}! Your institutional account has been provisioned for role <strong>${this.escapeHtml(params.roleTitle)}</strong>.`
      }</p>
      <div style="margin:14px 0;padding:12px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
        <p style="margin:0 0 6px;font-size:12px;color:#475569;text-transform:uppercase;letter-spacing:0.06em;font-weight:700;">Account &amp; First-Login Details</p>
        <p style="margin:0 0 6px;"><strong>Username:</strong> <code style="font-size:14px;background:#e2e8f0;padding:2px 6px;border-radius:4px;">${this.escapeHtml(params.username)}</code></p>
        <p style="margin:0;"><strong>Login Page:</strong> <a href="${this.escapeHtml(loginUrl)}" style="color:#0B1843;font-weight:600;">${this.escapeHtml(loginUrl)}</a></p>
      </div>
      <p style="margin:16px 0 8px;font-weight:700;color:#0B1843;">First-login instructions:</p>
      <ol style="margin:0 0 16px;padding-left:20px;color:#1e293b;">
        <li>Click the button below to open your one-time password setup page and set your private password.</li>
        <li>Open the <a href="${this.escapeHtml(loginUrl)}" style="color:#0B1843;font-weight:600;">Mafed Academy Login Page</a> and sign in with username <code>${this.escapeHtml(params.username)}</code> and your new password.</li>
      </ol>
      <p style="margin:22px 0;">
        <a href="${this.escapeHtml(link)}" style="background:#0B1843;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:700;display:inline-block;margin-right:10px;">
          ${this.escapeHtml(actionLabel)}
        </a>
        <a href="${this.escapeHtml(loginUrl)}" style="background:#f8fafc;color:#0B1843;border:1px solid #0B1843;text-decoration:none;padding:11px 18px;border-radius:8px;font-weight:700;display:inline-block;">
          Open Login Page
        </a>
      </p>
      <p style="font-size:12px;color:#475569;">This one-time setup link expires on <strong>${this.escapeHtml(params.expiresAt.toUTCString())}</strong>.</p>
    `;

    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'Identity & Access Management',
        title: actionLabel,
        bodyHtml,
      }),
      replyTo: this.getReplyToEmail(),
      templateType: params.purpose === 'Recovery' ? 'PASSWORD_RECOVERY' : 'ACCOUNT_ACTIVATION',
      sensitiveCredential: true,
      // Never put any part of the raw token in the audit log: the key uses a hash of it.
      dedupeKey: `iam_${params.purpose.toLowerCase()}_${params.username}_${createHash('sha256').update(params.activationToken).digest('hex').slice(0, 16)}`,
    });
  }

  async sendApplicationConfirmation(params: {
    toEmail: string;
    studentName: string;
    applicationNumber: string;
    gradeLevel: string;
    admissionCycle: string;
    pathway?: string;
  }): Promise<EmailDispatchResult> {
    const { webBaseUrl } = this.getSmtpConfig();
    const trackUrl = `${webBaseUrl.replace(/\/$/, '')}/admissions/status?code=${encodeURIComponent(
      params.applicationNumber,
    )}`;

    const subject = `${OFFICIAL_SCHOOL_NAME} — Application Received (${params.applicationNumber})`;
    const text = [
      `Dear ${params.studentName},`,
      '',
      `Your admission application for ${params.gradeLevel} (${params.admissionCycle}) has been recorded.`,
      params.pathway ? `Admission Pathway: ${params.pathway}` : '',
      `Application Reference ID: ${params.applicationNumber}`,
      `Track your live verification progress here: ${trackUrl}`,
    ]
      .filter(Boolean)
      .join('\n');

    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.studentName)}</strong>,</p>
      <p>We have received your admission application for <strong>${this.escapeHtml(params.gradeLevel)}</strong> (${this.escapeHtml(params.admissionCycle)}).</p>
      <div style="background:#f8fafc;border-left:4px solid #0B1843;padding:14px 16px;border-radius:6px;margin:16px 0;">
        <p style="margin:0 0 6px;"><strong>Application Reference ID:</strong> <code>${this.escapeHtml(params.applicationNumber)}</code></p>
        ${params.pathway ? `<p style="margin:0 0 6px;"><strong>Pathway:</strong> ${this.escapeHtml(params.pathway)}</p>` : ''}
        <p style="margin:0;"><strong>Current Stage:</strong> Submitted for Admissions Review</p>
      </div>
      <p style="margin:20px 0;">
        <a href="${this.escapeHtml(trackUrl)}" style="background:#0B1843;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:700;display:inline-block;">Track Application Status</a>
      </p>
    `;

    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'Office of Admissions',
        title: `Application Confirmed: ${params.applicationNumber}`,
        bodyHtml,
      }),
      templateType: 'ADMISSION_SUBMITTED',
      dedupeKey: `adm_submit_${params.applicationNumber}_${params.toEmail}`,
    });
  }

  async sendStatusUpdateEmail(params: {
    toEmail: string;
    studentName: string;
    applicationNumber: string;
    status: string;
    notes?: string;
  }): Promise<EmailDispatchResult> {
    const { webBaseUrl } = this.getSmtpConfig();
    const trackUrl = `${webBaseUrl.replace(/\/$/, '')}/admissions/status?code=${encodeURIComponent(
      params.applicationNumber,
    )}`;

    const subject = `${OFFICIAL_SCHOOL_NAME} — Application ${params.applicationNumber} Status: ${params.status}`;
    const text = [
      `Hello ${params.studentName},`,
      '',
      `Your application ${params.applicationNumber} status is now: ${params.status}.`,
      params.notes ? `Office Notes: ${params.notes}` : '',
      `Track status: ${trackUrl}`,
    ]
      .filter(Boolean)
      .join('\n');

    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.studentName)}</strong>,</p>
      <p>Your application <strong>${this.escapeHtml(params.applicationNumber)}</strong> status has been updated:</p>
      <div style="background:#f8fafc;border-left:4px solid #0B1843;padding:14px 16px;border-radius:6px;margin:16px 0;">
        <p style="margin:0;font-size:15px;font-weight:700;color:#0B1843;">${this.escapeHtml(params.status)}</p>
        ${params.notes ? `<p style="margin:8px 0 0;color:#334155;"><strong>Office Notes:</strong> ${this.escapeHtml(params.notes)}</p>` : ''}
      </div>
      <p style="margin:20px 0;">
        <a href="${this.escapeHtml(trackUrl)}" style="background:#0B1843;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:700;display:inline-block;">View Live Application Tracker</a>
      </p>
    `;

    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'Admissions & Finance Workflow',
        title: `Application Update: ${params.applicationNumber}`,
        bodyHtml,
      }),
      templateType: 'APPLICATION_STATUS_UPDATE',
      dedupeKey: `adm_status_${params.applicationNumber}_${params.status}_${params.toEmail}`,
    });
  }

  async sendStudentActivationEmail(params: {
    toEmail: string;
    studentName: string;
    studentCode: string;
    username: string;
    activationToken: string;
    expiresAt: Date;
  }): Promise<EmailDispatchResult> {
    this.announceAccountBySms(params.username);
    const { webBaseUrl } = this.getSmtpConfig();
    const activateUrl = `${webBaseUrl.replace(/\/$/, '')}/activate?token=${encodeURIComponent(
      params.activationToken,
    )}`;

    const subject = `${OFFICIAL_SCHOOL_NAME} — Official Enrollment & Student Portal Activation (${params.studentCode})`;
    const text = [
      `Congratulations ${params.studentName}!`,
      '',
      `You are officially enrolled at ${OFFICIAL_SCHOOL_NAME}.`,
      `Permanent Student ID: ${params.studentCode}`,
      `Username: ${params.username}`,
      '',
      `Activate your student portal and choose your private password before ${params.expiresAt.toUTCString()}:`,
      activateUrl,
    ].join('\n');

    const bodyHtml = `
      <p>Congratulations <strong>${this.escapeHtml(params.studentName)}</strong>!</p>
      <p>Your registration at <strong>${this.escapeHtml(OFFICIAL_SCHOOL_NAME)}</strong> is officially completed.</p>
      <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:14px 16px;margin:16px 0;">
        <p style="margin:0 0 6px;"><strong>Permanent Student ID:</strong> <code>${this.escapeHtml(params.studentCode)}</code></p>
        <p style="margin:0;"><strong>Username:</strong> <code>${this.escapeHtml(params.username)}</code></p>
      </div>
      <p style="margin:20px 0;">
        <a href="${this.escapeHtml(activateUrl)}" style="background:#0B1843;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:700;display:inline-block;">
          Set Password &amp; Activate Student Portal
        </a>
      </p>
      <p style="font-size:12px;color:#475569;">Activation link expires on ${this.escapeHtml(params.expiresAt.toUTCString())}.</p>
    `;

    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'Office of the Registrar',
        title: 'Official Student Enrollment Confirmed',
        bodyHtml,
      }),
      templateType: 'STUDENT_ACTIVATION',
      sensitiveCredential: true,
    });
  }

  /**
   * Dispatches newly generated Student Portal credentials with temporary password
   * (used on registration completion / transfer / direct enrollment / resend).
   * Plaintext password is only transmitted via SMTP and never persisted or shown in Registrar UI.
   */
  async sendStudentWelcomeCredentialsEmail(params: {
    toEmail: string;
    studentName: string;
    studentCode: string;
    username: string;
    temporaryPassword: string;
    gradeName?: string;
    sectionName?: string | null;
    academicYearName?: string;
    activationToken?: string;
    credentialsExpiresAt?: Date;
  }): Promise<EmailDispatchResult> {
    const { webBaseUrl } = this.getSmtpConfig();
    const baseClean = webBaseUrl.replace(/\/$/, '');
    const loginUrl = `${baseClean}/login?username=${encodeURIComponent(params.username)}`;
    const activateUrl = params.activationToken
      ? `${baseClean}/activate?token=${encodeURIComponent(params.activationToken)}`
      : null;

    const studentName = this.escapeHtml(params.studentName);
    const studentCode = this.escapeHtml(params.studentCode);
    const academicYearName = params.academicYearName ? this.escapeHtml(params.academicYearName) : '';
    const gradeName = params.gradeName ? this.escapeHtml(params.gradeName) : '';
    const sectionName = params.sectionName ? this.escapeHtml(params.sectionName) : '';
    const username = this.escapeHtml(params.username);
    const temporaryPassword = this.escapeHtml(params.temporaryPassword);
    const safeLoginUrl = this.escapeHtml(loginUrl);
    const expiryLabel = params.credentialsExpiresAt ? params.credentialsExpiresAt.toUTCString() : null;

    const subject = `${OFFICIAL_SCHOOL_NAME} — Your Student Portal Account & Login Credentials (${params.studentCode})`;
    const text = [
      `Dear ${params.studentName},`,
      '',
      `Your official student registration at ${OFFICIAL_SCHOOL_NAME} is complete.`,
      `Student ID: ${params.studentCode}`,
      params.academicYearName ? `Academic Year: ${params.academicYearName}` : null,
      params.gradeName
        ? `Placement: ${params.gradeName}${params.sectionName ? ` (${params.sectionName})` : ''}`
        : null,
      `Username: ${params.username}`,
      `Temporary Password: ${params.temporaryPassword}`,
      expiryLabel ? `Temporary Credential Valid Until: ${expiryLabel}` : null,
      '',
      `Sign in at: ${loginUrl}`,
      activateUrl ? `Or activate directly via one-time link: ${activateUrl}` : null,
      'For security, you must change this temporary password immediately on first login. Once changed, your temporary password is permanently invalidated.',
      '',
      `${OFFICIAL_SCHOOL_NAME} · Office of the Registrar`,
    ]
      .filter((line): line is string => line !== null)
      .join('\n');

    const bodyHtml = `
      <p>Dear <strong>${studentName}</strong>,</p>
      <p>Your registration at <strong>${this.escapeHtml(OFFICIAL_SCHOOL_NAME)}</strong> has been finalized by the Office of the Registrar.</p>
      <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:14px 16px;margin:16px 0;">
        <ul style="list-style:none;padding:0;margin:0;">
          <li style="margin-bottom:6px;"><strong>Permanent Student ID:</strong> <code>${studentCode}</code></li>
          ${academicYearName ? `<li style="margin-bottom:6px;"><strong>Academic Year:</strong> ${academicYearName}</li>` : ''}
          ${gradeName ? `<li style="margin-bottom:6px;"><strong>Placement:</strong> ${gradeName}${sectionName ? ` — ${sectionName}` : ''}</li>` : ''}
          <li style="margin-bottom:6px;"><strong>Login Username:</strong> <code>${username}</code></li>
          <li style="margin-bottom:6px;"><strong>Temporary Password:</strong> <code>${temporaryPassword}</code></li>
          ${expiryLabel ? `<li><strong>Expires At:</strong> ${this.escapeHtml(expiryLabel)}</li>` : ''}
        </ul>
      </div>
      <p style="margin:20px 0;">
        <a href="${safeLoginUrl}" style="background:#0B1843;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold;display:inline-block;">
          Log In to Student Portal
        </a>
        ${activateUrl
        ? ` <a href="${this.escapeHtml(activateUrl)}" style="background:#DFB478;color:#0B1843;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:bold;display:inline-block;margin-left:8px;">Activate via One-Time Link</a>`
        : ''
      }
      </p>
      <p style="font-size:13px;color:#475569;">
        <strong>Security Notice:</strong> You will be required to change this temporary password immediately upon first sign-in. Once updated, the temporary password is permanently invalidated.
      </p>
    `;

    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'Office of the Registrar',
        title: 'Official Registration & Student Portal Credentials',
        bodyHtml,
      }),
      templateType: 'STUDENT_WELCOME_CREDENTIALS',
      sensitiveCredential: true,
    });
  }

  async sendFeeInvoiceOrReminderEmail(params: {
    toEmail: string;
    recipientName: string;
    studentName: string;
    studentCode: string;
    invoiceNumber: string;
    amountEtb: number;
    dueDate?: string;
    isOverdueReminder?: boolean;
  }): Promise<EmailDispatchResult> {
    const title = params.isOverdueReminder ? 'Tuition Payment Reminder' : 'Annual Tuition Fee Invoice Issued';
    const subject = `${OFFICIAL_SCHOOL_NAME} — ${title} (${params.invoiceNumber})`;
    const text = [
      `Dear ${params.recipientName},`,
      '',
      `${title} for student ${params.studentName} (${params.studentCode}).`,
      `Invoice Number: ${params.invoiceNumber}`,
      `Amount Due: ETB ${params.amountEtb.toFixed(2)}`,
      params.dueDate ? `Due Date: ${params.dueDate}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.recipientName)}</strong>,</p>
      <p>Please review the billing notice below for <strong>${this.escapeHtml(params.studentName)}</strong> (<code>${this.escapeHtml(params.studentCode)}</code>):</p>
      <div style="background:#f8fafc;border-left:4px solid #0B1843;padding:14px 16px;margin:16px 0;border-radius:6px;">
        <p style="margin:0 0 6px;"><strong>Invoice Number:</strong> <code>${this.escapeHtml(params.invoiceNumber)}</code></p>
        <p style="margin:0 0 6px;"><strong>Total Amount:</strong> ETB ${params.amountEtb.toLocaleString()}</p>
        ${params.dueDate ? `<p style="margin:0;"><strong>Due Date:</strong> ${this.escapeHtml(params.dueDate)}</p>` : ''}
      </div>
    `;

    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'Finance & Student Billing',
        title,
        bodyHtml,
      }),
      templateType: params.isOverdueReminder ? 'OVERDUE_FEE_REMINDER' : 'FEE_INVOICE_ISSUED',
      dedupeKey: `fin_inv_${params.invoiceNumber}_${params.isOverdueReminder ? 'rem' : 'new'}_${params.toEmail}`,
    });
  }

  async sendOfficialReceiptEmail(params: {
    toEmail: string;
    recipientName: string;
    receiptNumber: string;
    amountEtb: number;
    studentName?: string;
    purpose?: string;
  }): Promise<EmailDispatchResult> {
    const subject = `${OFFICIAL_SCHOOL_NAME} — Official Payment Receipt (${params.receiptNumber})`;
    const text = [
      `Dear ${params.recipientName},`,
      '',
      `Official receipt ${params.receiptNumber} has been issued for ETB ${params.amountEtb.toFixed(2)}.`,
      params.studentName ? `Student: ${params.studentName}` : '',
      params.purpose ? `Purpose: ${params.purpose}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.recipientName)}</strong>,</p>
      <p>Thank you. Your payment has been verified and recorded with an official institutional receipt:</p>
      <div style="background:#f0fdf4;border:1px solid #bbf7d0;padding:14px 16px;margin:16px 0;border-radius:8px;">
        <p style="margin:0 0 6px;"><strong>Receipt Number:</strong> <code>${this.escapeHtml(params.receiptNumber)}</code></p>
        <p style="margin:0 0 6px;"><strong>Amount Credited:</strong> ETB ${params.amountEtb.toLocaleString()}</p>
        ${params.studentName ? `<p style="margin:0 0 6px;"><strong>Student:</strong> ${this.escapeHtml(params.studentName)}</p>` : ''}
        ${params.purpose ? `<p style="margin:0;"><strong>Purpose:</strong> ${this.escapeHtml(params.purpose)}</p>` : ''}
      </div>
    `;

    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'Bursar & Finance Office',
        title: `Official Receipt: ${params.receiptNumber}`,
        bodyHtml,
      }),
      templateType: 'PAYMENT_RECEIPT',
      dedupeKey: `fin_rct_${params.receiptNumber}_${params.toEmail}`,
    });
  }

  async sendRefundDecisionEmail(params: {
    toEmail: string;
    recipientName: string;
    refundId: string;
    amountEtb: number;
    decision: 'Approved' | 'Rejected' | 'Pending';
    reason?: string;
  }): Promise<EmailDispatchResult> {
    const subject = `${OFFICIAL_SCHOOL_NAME} — Refund Request Update: ${params.decision}`;
    const text = [
      `Dear ${params.recipientName},`,
      '',
      `Refund request ${params.refundId} for ETB ${params.amountEtb.toFixed(2)} is now: ${params.decision}.`,
      params.reason ? `Notes: ${params.reason}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.recipientName)}</strong>,</p>
      <p>Your refund request (<code>${this.escapeHtml(params.refundId)}</code>) for <strong>ETB ${params.amountEtb.toLocaleString()}</strong> status is now: <strong>${this.escapeHtml(params.decision)}</strong>.</p>
      ${params.reason ? `<p><strong>Remarks:</strong> ${this.escapeHtml(params.reason)}</p>` : ''}
    `;

    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'Finance & Adjustments',
        title: `Refund ${params.decision}`,
        bodyHtml,
      }),
      templateType: 'REFUND_DECISION',
      dedupeKey: `fin_ref_${params.refundId}_${params.decision}_${params.toEmail}`,
    });
  }

  async sendReturningStudentConfirmationEmail(params: {
    toEmail: string;
    studentName: string;
    studentCode: string;
    academicYearName: string;
    gradeName: string;
    caseCode?: string;
  }): Promise<EmailDispatchResult> {
    const { webBaseUrl } = this.getSmtpConfig();
    const loginUrl = `${webBaseUrl.replace(/\/$/, '')}/login`;
    const subject = `${OFFICIAL_SCHOOL_NAME} — Returning Student Re-Enrollment Confirmed (${params.studentCode})`;
    const text = [
      `Welcome back ${params.studentName}!`,
      '',
      `Your returning student enrollment has been confirmed at ${OFFICIAL_SCHOOL_NAME}.`,
      `Student ID: ${params.studentCode}`,
      `Academic Year: ${params.academicYearName}`,
      `Placed Grade: ${params.gradeName}`,
      params.caseCode ? `Returning Case Reference: ${params.caseCode}` : '',
      `Sign in to view your historical transcripts and current timetable: ${loginUrl}`,
    ]
      .filter(Boolean)
      .join('\n');

    const bodyHtml = `
      <p>Welcome back <strong>${this.escapeHtml(params.studentName)}</strong>!</p>
      <p>The Office of the Registrar has confirmed your returning student enrollment with your existing permanent record and academic history preserved.</p>
      <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:14px 16px;margin:16px 0;">
        <p style="margin:0 0 6px;"><strong>Student ID:</strong> <code>${this.escapeHtml(params.studentCode)}</code></p>
        <p style="margin:0 0 6px;"><strong>Academic Year:</strong> ${this.escapeHtml(params.academicYearName)}</p>
        <p style="margin:0;"><strong>Grade Placement:</strong> ${this.escapeHtml(params.gradeName)}</p>
      </div>
      <p><a href="${this.escapeHtml(loginUrl)}" style="background:#0B1843;color:#ffffff;padding:11px 20px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">Open Student Portal</a></p>
    `;

    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'Office of the Registrar',
        title: 'Returning Student Re-Enrollment Confirmed',
        bodyHtml,
      }),
      templateType: 'RETURNING_ENROLLMENT_CONFIRMED',
      dedupeKey: `ret_conf_${params.studentCode}_${params.academicYearName}_${params.toEmail}`,
    });
  }

  async sendAttendanceAbsenceEmail(params: {
    toEmail: string;
    recipientName: string;
    studentName: string;
    studentCode?: string;
    details: string;
    dedupeKey?: string;
    dedupeWindowMs?: number;
  }): Promise<EmailDispatchResult> {
    const subject = `${OFFICIAL_SCHOOL_NAME} — Student Attendance Alert (${params.studentName})`;
    const text = [
      `Dear ${params.recipientName},`,
      '',
      `Attendance alert for ${params.studentName}${params.studentCode ? ` (${params.studentCode})` : ''}:`,
      params.details,
    ].join('\n');

    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.recipientName)}</strong>,</p>
      <p>Please note the following attendance update for <strong>${this.escapeHtml(params.studentName)}</strong>:</p>
      <div style="background:#fffbeb;border-left:4px solid #d97706;padding:14px 16px;margin:16px 0;border-radius:6px;">
        <p style="margin:0;">${this.escapeHtml(params.details)}</p>
      </div>
    `;

    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'Student Attendance Monitoring',
        title: 'Attendance Notification',
        bodyHtml,
      }),
      templateType: 'ATTENDANCE_ALERT',
      ...(params.dedupeKey ? { dedupeKey: params.dedupeKey } : {}),
      ...(params.dedupeWindowMs ? { dedupeWindowMs: params.dedupeWindowMs } : {}),
    });
  }

  async sendExamResultsPublishedEmail(params: {
    toEmail: string;
    recipientName: string;
    studentName: string;
    examTitle: string;
    gradeName?: string;
  }): Promise<EmailDispatchResult> {
    const { webBaseUrl } = this.getSmtpConfig();
    const portalUrl = `${webBaseUrl.replace(/\/$/, '')}/login`;
    const subject = `${OFFICIAL_SCHOOL_NAME} — Examination Results Published (${params.examTitle})`;
    const text = [
      `Dear ${params.recipientName},`,
      '',
      `Official results for "${params.examTitle}" are now published for ${params.studentName}.`,
      `Sign in to the Student or Parent Portal to view your report card: ${portalUrl}`,
    ].join('\n');

    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.recipientName)}</strong>,</p>
      <p>Official academic results for <strong>${this.escapeHtml(params.examTitle)}</strong>${params.gradeName ? ` (${this.escapeHtml(params.gradeName)})` : ''} have been published for <strong>${this.escapeHtml(params.studentName)}</strong>.</p>
      <p style="margin:20px 0;"><a href="${this.escapeHtml(portalUrl)}" style="background:#0B1843;color:#ffffff;padding:11px 20px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">View Published Results</a></p>
    `;

    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'Academic Examinations & Records',
        title: 'Academic Results Published',
        bodyHtml,
      }),
      templateType: 'EXAM_RESULTS_PUBLISHED',
      dedupeKey: `exam_pub_${params.examTitle}_${params.studentName}_${params.toEmail}`,
    });
  }

  async sendSupportTicketEmail(params: {
    toEmail: string;
    recipientName: string;
    ticketCode: string;
    status: string;
    summary: string;
  }): Promise<EmailDispatchResult> {
    const subject = `${OFFICIAL_SCHOOL_NAME} — Support Request ${params.ticketCode} (${params.status})`;
    const text = [
      `Dear ${params.recipientName},`,
      '',
      `Support ticket ${params.ticketCode} is currently ${params.status}.`,
      `Summary: ${params.summary}`,
    ].join('\n');

    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.recipientName)}</strong>,</p>
      <p>Ticket <code>${this.escapeHtml(params.ticketCode)}</code> status: <strong>${this.escapeHtml(params.status)}</strong></p>
      <p>${this.escapeHtml(params.summary)}</p>
    `;

    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'IT & Helpdesk Support',
        title: `Support Ticket ${params.ticketCode}`,
        bodyHtml,
      }),
      templateType: 'SUPPORT_TICKET_UPDATE',
      dedupeKey: `tkt_${params.ticketCode}_${params.status}_${params.toEmail}`,
    });
  }

  async sendSecurityAlertEmail(params: {
    toEmail?: string;
    title: string;
    details: string;
    dedupeKey?: string;
    dedupeWindowMs?: number;
    targetEntityId?: string;
  }): Promise<EmailDispatchResult> {
    const targetEmail = params.toEmail?.trim() || this.getSuperAdminAlertEmail();
    const subject = `${OFFICIAL_SCHOOL_NAME} Security Alert — ${params.title}`;
    const bodyHtml = `
      <div style="background:#fef2f2;border-left:4px solid #dc2626;padding:14px 16px;border-radius:6px;">
        <p style="margin:0;font-weight:700;color:#991b1b;">${this.escapeHtml(params.title)}</p>
        <p style="margin:8px 0 0;color:#7f1d1d;">${this.escapeHtml(params.details)}</p>
      </div>
    `;
    return this.sendMail({
      to: targetEmail,
      subject,
      text: `${params.title}\n\n${params.details}`,
      html: this.wrapSchoolHtml({
        sectionLabel: 'Security & Governance Alert',
        title: params.title,
        bodyHtml,
        accentColor: '#7f1d1d',
      }),
      templateType: 'SECURITY_ALERT',
      dedupeKey: params.dedupeKey,
      dedupeWindowMs: params.dedupeWindowMs,
      targetEntityId: params.targetEntityId,
    });
  }

  async sendContactInquiryEmails(params: {
    senderName: string;
    senderEmail: string;
    subjectLine: string;
    message: string;
    referenceId: string;
  }): Promise<{ inboxResult: EmailDispatchResult; confirmationResult: EmailDispatchResult }> {
    const receiverEmail = this.getContactReceiverEmail();
    const cleanName = params.senderName.trim() || 'Website Visitor';

    const inboxResult = await this.sendMail({
      to: receiverEmail,
      replyTo: params.senderEmail,
      subject: `${OFFICIAL_SCHOOL_NAME} Website Inquiry [${params.referenceId}] — ${params.subjectLine}`,
      text: [
        `New Contact Us submission received (${params.referenceId}).`,
        `From: ${cleanName} <${params.senderEmail}>`,
        `Subject: ${params.subjectLine}`,
        '',
        params.message,
      ].join('\n'),
      html: this.wrapSchoolHtml({
        sectionLabel: 'Website Contact Inquiry',
        title: `New Inquiry: ${params.subjectLine}`,
        bodyHtml: `
          <p><strong>Reference:</strong> <code>${this.escapeHtml(params.referenceId)}</code></p>
          <p><strong>From:</strong> ${this.escapeHtml(cleanName)} (&lt;${this.escapeHtml(params.senderEmail)}&gt;)</p>
          <div style="background:#f8fafc;border-left:4px solid #0B1843;padding:14px 16px;margin:14px 0;border-radius:6px;">
            <p style="margin:0;">${this.escapeHtml(params.message).replace(/\n/g, '<br />')}</p>
          </div>
        `,
        contactEmail: receiverEmail,
      }),
      templateType: 'CONTACT_INBOX_FORWARD',
      dedupeKey: `contact_in_${params.referenceId}`,
    });

    const confirmationResult = await this.sendMail({
      to: params.senderEmail,
      replyTo: receiverEmail,
      subject: `${OFFICIAL_SCHOOL_NAME} — We Received Your Message (${params.referenceId})`,
      text: [
        `Dear ${cleanName},`,
        '',
        `Thank you for contacting ${OFFICIAL_SCHOOL_NAME}. We have received your inquiry regarding "${params.subjectLine}" (Reference: ${params.referenceId}).`,
        `Our team will review your message and reply shortly.`,
        '',
        `Official Contact Email: ${receiverEmail}`,
      ].join('\n'),
      html: this.wrapSchoolHtml({
        sectionLabel: 'Communications Desk',
        title: 'Thank You for Contacting Mafed Academy',
        bodyHtml: `
          <p>Dear <strong>${this.escapeHtml(cleanName)}</strong>,</p>
          <p>Thank you for reaching out to <strong>${this.escapeHtml(OFFICIAL_SCHOOL_NAME)}</strong>. We have logged your inquiry under reference <code>${this.escapeHtml(params.referenceId)}</code>.</p>
          <p><strong>Topic:</strong> ${this.escapeHtml(params.subjectLine)}</p>
          <p>A member of our admissions and administration team will respond directly from <strong>${this.escapeHtml(receiverEmail)}</strong>.</p>
        `,
        contactEmail: receiverEmail,
      }),
      templateType: 'CONTACT_CONFIRMATION',
      dedupeKey: `contact_ack_${params.senderEmail}_${params.referenceId}`,
    });

    return { inboxResult, confirmationResult };
  }

  async sendContactInquiryReply(params: {
    toEmail: string;
    recipientName: string;
    referenceId: string;
    originalSubject: string;
    originalMessage: string;
    originalSubmittedAt?: string;
    originalMessageId?: string | null;
    replySubject?: string;
    replyMessage: string;
    repliedByName: string;
    triggeredByUserId?: string;
  }): Promise<EmailDispatchResult> {
    const officialEmail = this.getContactReceiverEmail();
    const cleanName = params.recipientName.trim() || 'Valued Visitor';
    const baseSubject = (params.replySubject || '').trim() || params.originalSubject.trim() || 'Website Inquiry';
    const refTag = `[${params.referenceId}]`;
    const subject = baseSubject.includes(refTag)
      ? baseSubject.startsWith('Re:')
        ? baseSubject
        : `Re: ${baseSubject}`
      : `Re: ${baseSubject} ${refTag}`;
    const originalWhen = params.originalSubmittedAt
      ? new Date(params.originalSubmittedAt).toUTCString()
      : null;

    const text = [
      `Dear ${cleanName},`,
      '',
      params.replyMessage.trim(),
      '',
      `Best regards,`,
      `${params.repliedByName}`,
      `${OFFICIAL_SCHOOL_NAME}`,
      `Email: ${officialEmail}`,
      '',
      '--- Original Inquiry ---',
      `Reference: ${params.referenceId}`,
      originalWhen ? `Submitted: ${originalWhen}` : '',
      `Subject: ${params.originalSubject}`,
      '',
      params.originalMessage,
    ]
      .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
      .join('\n');

    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(cleanName)}</strong>,</p>
      <div style="margin:14px 0 18px;line-height:1.65;color:#0f172a;">
        ${this.escapeHtml(params.replyMessage.trim()).replace(/\n/g, '<br />')}
      </div>
      <p style="margin:0 0 18px;">
        Best regards,<br />
        <strong>${this.escapeHtml(params.repliedByName)}</strong><br />
        ${this.escapeHtml(OFFICIAL_SCHOOL_NAME)}
      </p>
      <div style="background:#f8fafc;border-left:4px solid #94a3b8;padding:12px 16px;margin-top:18px;border-radius:6px;font-size:12px;color:#475569;">
        <p style="margin:0 0 6px;font-weight:700;color:#334155;">Original Inquiry &middot; <code>${this.escapeHtml(params.referenceId)}</code>${originalWhen ? ` &middot; ${this.escapeHtml(originalWhen)}` : ''}</p>
        <p style="margin:0 0 6px;"><strong>Subject:</strong> ${this.escapeHtml(params.originalSubject)}</p>
        <p style="margin:0;">${this.escapeHtml(params.originalMessage).replace(/\n/g, '<br />')}</p>
      </div>
    `;

    const replyDedupe = createHash('sha256')
      .update(`${params.referenceId}|${params.toEmail.toLowerCase()}|${params.replyMessage.trim()}`)
      .digest('hex')
      .slice(0, 16);

    return this.sendMail({
      to: params.toEmail,
      replyTo: officialEmail,
      fromName: this.getFromName(),
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: `Inquiry Response · ${params.referenceId}`,
        title: `Response to Your Inquiry (${params.referenceId})`,
        bodyHtml,
        contactEmail: officialEmail,
        footerNote: `Reply directly to this email to continue the conversation with ${OFFICIAL_SCHOOL_NAME}.`,
      }),
      inReplyTo: params.originalMessageId || undefined,
      references: params.originalMessageId || undefined,
      templateType: 'CONTACT_INQUIRY_REPLY',
      dedupeKey: `contact_reply_${params.referenceId}_${replyDedupe}`,
      dedupeWindowMs: 60_000,
      triggeredByUserId: params.triggeredByUserId,
      targetEntityId: params.referenceId,
    });
  }

  async sendNewsletterConfirmationEmail(params: { toEmail: string }): Promise<EmailDispatchResult> {
    const official = this.getOfficialEmail();
    const subject = `${OFFICIAL_SCHOOL_NAME} — Newsletter Subscription Confirmed`;
    const text = [
      `Thank you for subscribing to ${OFFICIAL_SCHOOL_NAME} Updates!`,
      '',
      'You will receive official academic calendar reminders, admissions announcements, and school bulletins.',
      `For inquiries, write to ${official}.`,
    ].join('\n');

    return this.sendMail({
      to: params.toEmail,
      replyTo: official,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'School Bulletins & Newsletter',
        title: 'Newsletter Subscription Confirmed',
        bodyHtml: `
          <p>Thank you for subscribing to official updates from <strong>${this.escapeHtml(OFFICIAL_SCHOOL_NAME)}</strong>.</p>
          <p>You will now stay informed on academic calendar milestones, admissions openings, and campus announcements.</p>
        `,
        contactEmail: official,
      }),
      templateType: 'NEWSLETTER_SUBSCRIPTION',
      dedupeKey: `newsletter_${params.toEmail.trim().toLowerCase()}`,
      dedupeWindowMs: 24 * 60 * 60 * 1000,
    });
  }

  /**
   * The one email sent after the website newsletter form: a confirmation link for a new reader
   * (`confirmUrl` set) or a short notice for an address that is already subscribed (`confirmUrl` null).
   */
  async sendNewsletterRequestEmail(params: {
    toEmail: string;
    confirmUrl: string | null;
    unsubscribeUrl: string;
    dedupeKey: string;
  }): Promise<EmailDispatchResult> {
    const official = this.getOfficialEmail();
    const title = params.confirmUrl ? 'Confirm Your Subscription' : 'You Are Already Subscribed';
    const intro = params.confirmUrl
      ? `Someone asked to send school news from ${OFFICIAL_SCHOOL_NAME} to this address. Please confirm that it was you. The link works for 48 hours.`
      : `Someone asked to send school news from ${OFFICIAL_SCHOOL_NAME} to this address. It is already subscribed, so there is nothing to do.`;
    const outro = params.confirmUrl
      ? 'If you did not ask for this, ignore this email. You will not be subscribed.'
      : 'If you no longer want school news by email, you can unsubscribe at any time.';
    return this.sendMail({
      to: params.toEmail,
      replyTo: official,
      subject: `${OFFICIAL_SCHOOL_NAME}: ${params.confirmUrl ? 'please confirm your newsletter subscription' : 'you are already subscribed to our newsletter'}`,
      text: [
        intro,
        ...(params.confirmUrl ? ['', 'Confirm your subscription:', params.confirmUrl] : []),
        '',
        outro,
        '',
        'Unsubscribe:',
        params.unsubscribeUrl,
      ].join('\n'),
      html: this.wrapSchoolHtml({
        sectionLabel: 'School Newsletter',
        title,
        bodyHtml: `
          <p>${this.escapeHtml(intro)}</p>
          ${params.confirmUrl ? `<p style="margin:20px 0;"><a href="${this.escapeHtml(params.confirmUrl)}" style="background:#0B1843;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:700;display:inline-block;">Confirm Subscription</a></p>` : ''}
          <p>${this.escapeHtml(outro)}</p>
          <p style="font-size:12px;color:#64748b;"><a href="${this.escapeHtml(params.unsubscribeUrl)}" style="color:#0B1843;">Unsubscribe</a></p>
        `,
        contactEmail: official,
        footerNote: 'Sent because this address was entered in the newsletter form on the Mafed Academy website.',
      }),
      templateType: params.confirmUrl ? 'NEWSLETTER_DOUBLE_OPT_IN' : 'NEWSLETTER_ALREADY_SUBSCRIBED',
      sensitiveCredential: true,
      dedupeKey: params.dedupeKey,
    });
  }

  async sendNewsletterOfficeNotification(params: { subscriberEmail: string }): Promise<EmailDispatchResult> {
    const official = this.getContactReceiverEmail();
    const subject = `${OFFICIAL_SCHOOL_NAME} — New Newsletter Subscriber (${params.subscriberEmail})`;
    const text = `A new visitor subscribed to Mafed Academy updates: ${params.subscriberEmail}`;
    return this.sendMail({
      to: official,
      replyTo: params.subscriberEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'Newsletter Administration',
        title: 'New Newsletter Subscription',
        bodyHtml: `
          <p>A website visitor has subscribed to official <strong>${this.escapeHtml(OFFICIAL_SCHOOL_NAME)}</strong> bulletins.</p>
          <p><strong>Subscriber Email:</strong> ${this.escapeHtml(params.subscriberEmail)}</p>
        `,
        contactEmail: official,
      }),
      templateType: 'NEWSLETTER_OFFICE_NOTICE',
      dedupeKey: `newsletter_office_${params.subscriberEmail.trim().toLowerCase()}`,
      dedupeWindowMs: 24 * 60 * 60 * 1000,
    });
  }

  async sendRecruitmentApplicationConfirmation(params: {
    toEmail: string;
    applicantName: string;
    applicationCode: string;
    vacancyTitle: string;
    trackingUrl: string;
  }): Promise<EmailDispatchResult> {
    const hrEmail = this.getHrRecruitmentEmail();
    const subject = `${OFFICIAL_SCHOOL_NAME} — Teaching Application Received (${params.applicationCode})`;
    const text = [
      `Dear ${params.applicantName},`,
      '',
      `Thank you for applying for the position: ${params.vacancyTitle} at ${OFFICIAL_SCHOOL_NAME}.`,
      `Your Unique Application Reference ID: ${params.applicationCode}`,
      '',
      'Next Steps:',
      '1. Our Human Resources team will verify your academic credentials and experience.',
      '2. You will receive automated email updates as your application progresses.',
      '3. Track your application anytime using your email and reference ID:',
      params.trackingUrl,
      '',
      `For inquiries, reply to this email or contact ${hrEmail}.`,
    ].join('\n');

    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.applicantName)}</strong>,</p>
      <p>Thank you for submitting your application for <strong>${this.escapeHtml(params.vacancyTitle)}</strong> at ${this.escapeHtml(OFFICIAL_SCHOOL_NAME)}.</p>
      <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:14px 16px;margin:16px 0;">
        <p style="margin:0;font-size:12px;color:#166534;text-transform:uppercase;letter-spacing:0.08em;font-weight:700;">Application Reference ID</p>
        <p style="margin:4px 0 0;font-size:20px;font-family:monospace;font-weight:700;color:#0B1843;">${this.escapeHtml(params.applicationCode)}</p>
      </div>
      <p><strong>What Happens Next:</strong> Our HR team will review your profile, qualifications, and uploaded documents. Keep your Application Reference ID safe to check status updates at any time.</p>
      <p style="margin:22px 0;">
        <a href="${this.escapeHtml(params.trackingUrl)}" style="background:#0B1843;color:#ffffff;padding:11px 20px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">Track Your Application</a>
      </p>
    `;

    return this.sendMail({
      to: params.toEmail,
      replyTo: hrEmail,
      fromName: `${OFFICIAL_SCHOOL_NAME} HR`,
      subject,
      text,
      html: this.wrapRecruitmentHtml({
        title: `Application Confirmed: ${params.applicationCode}`,
        bodyHtml,
        hrContactEmail: hrEmail,
      }),
      templateType: 'RECRUITMENT_CONFIRMATION',
    });
  }

  private getStageNextStepGuidance(statusLabel: string): string {
    switch (statusLabel) {
      case 'UnderReview':
        return 'Our Human Resources team is actively reviewing your submitted documents and academic qualifications.';
      case 'Shortlisted':
        return 'Congratulations! You have been shortlisted for the next stage of recruitment. HR will contact you shortly with interview scheduling details.';
      case 'InterviewScheduled':
        return 'Your interview has been scheduled. Please review the scheduled date, time, and location or meeting link in your tracker.';
      case 'InterviewCompleted':
        return 'Thank you for completing your interview with Mafed Academy. Our team is finalizing interview feedback.';
      case 'Selected':
        return 'Congratulations! You have been selected by HR as a finalist for this position and your dossier is advancing toward final leadership sign-off.';
      case 'OnHold':
        return 'Your application is currently placed on hold while HR finalizes upcoming staffing decisions. Your dossier remains active.';
      case 'RecommendedForHiring':
      case 'AwaitingDirectorApproval':
        return 'HR has recommended your candidacy and submitted your file to the School Director for formal hiring approval.';
      case 'Approved':
        return 'The School Director has approved your hiring recommendation. HR will issue your formal employment offer shortly.';
      case 'OfferIssued':
        return 'A formal employment offer is waiting for your review and response in the application tracker.';
      case 'OfferAccepted':
        return 'Thank you for accepting our employment offer! HR will complete your onboarding and send your account activation link.';
      case 'Hired':
        return 'Welcome to Mafed Academy! Your employee onboarding record has been created.';
      case 'Rejected':
        return 'We appreciate your time and interest in Mafed Academy and encourage you to watch our public noticeboard for future openings.';
      default:
        return 'Please open your application tracker to view full timeline updates and next steps.';
    }
  }

  async sendRecruitmentStageUpdate(params: {
    toEmail: string;
    applicantName: string;
    applicationCode: string;
    vacancyTitle: string;
    statusLabel: string;
    comment?: string;
    trackingUrl: string;
  }): Promise<EmailDispatchResult> {
    const hrEmail = this.getHrRecruitmentEmail();
    const guidance = this.getStageNextStepGuidance(params.statusLabel);
    const subject = `${OFFICIAL_SCHOOL_NAME} — Application ${params.applicationCode} Update: ${params.statusLabel}`;
    const text = [
      `Dear ${params.applicantName},`,
      '',
      `There is a recruitment update for your application (${params.applicationCode}) for "${params.vacancyTitle}".`,
      `New Status: ${params.statusLabel}`,
      '',
      guidance,
      params.comment ? `HR Remarks: ${params.comment}` : '',
      '',
      `Track live status and full history: ${params.trackingUrl}`,
    ]
      .filter(Boolean)
      .join('\n');

    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.applicantName)}</strong>,</p>
      <p>Your application <strong>${this.escapeHtml(params.applicationCode)}</strong> for <strong>${this.escapeHtml(params.vacancyTitle)}</strong> has been updated to:</p>
      <div style="background:#f8fafc;border-left:4px solid #0B1843;padding:12px 16px;margin:14px 0;border-radius:4px;">
        <p style="margin:0;font-size:16px;font-weight:700;color:#0B1843;">${this.escapeHtml(params.statusLabel)}</p>
        <p style="margin:6px 0 0;color:#334155;">${this.escapeHtml(guidance)}</p>
      </div>
      ${params.comment
        ? `<p><strong>Notes from HR:</strong> ${this.escapeHtml(params.comment)}</p>`
        : ''
      }
      <p style="margin:22px 0;">
        <a href="${this.escapeHtml(params.trackingUrl)}" style="background:#0B1843;color:#ffffff;padding:11px 20px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">View Application Tracker</a>
      </p>
    `;

    return this.sendMail({
      to: params.toEmail,
      replyTo: hrEmail,
      fromName: `${OFFICIAL_SCHOOL_NAME} HR`,
      subject,
      text,
      html: this.wrapRecruitmentHtml({
        title: `Application Status: ${params.statusLabel}`,
        bodyHtml,
        hrContactEmail: hrEmail,
      }),
      templateType: 'RECRUITMENT_STAGE_UPDATE',
    });
  }

  async sendInterviewNotification(params: {
    toEmail: string;
    applicantName: string;
    applicationCode: string;
    vacancyTitle: string;
    scheduledAt: Date;
    locationOrLink?: string;
    notes?: string;
    isReschedule?: boolean;
    trackingUrl: string;
  }): Promise<EmailDispatchResult> {
    const hrEmail = this.getHrRecruitmentEmail();
    const action = params.isReschedule ? 'Interview Schedule Updated' : 'Interview Invitation';
    const subject = `${OFFICIAL_SCHOOL_NAME} — ${action} (${params.applicationCode})`;
    const text = [
      `Dear ${params.applicantName},`,
      '',
      `${action} for "${params.vacancyTitle}" (${params.applicationCode}).`,
      `Scheduled Time: ${params.scheduledAt.toUTCString()}`,
      params.locationOrLink ? `Location / Meeting Link: ${params.locationOrLink}` : '',
      params.notes ? `Instructions: ${params.notes}` : '',
      `Application Tracker: ${params.trackingUrl}`,
    ]
      .filter(Boolean)
      .join('\n');

    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.applicantName)}</strong>,</p>
      <p>You are invited to an interview for <strong>${this.escapeHtml(params.vacancyTitle)}</strong> (Reference: <strong>${this.escapeHtml(params.applicationCode)}</strong>).</p>
      <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:14px 16px;margin:16px 0;">
        <p style="margin:0 0 6px;"><strong>Date &amp; Time:</strong> ${this.escapeHtml(params.scheduledAt.toUTCString())}</p>
        ${params.locationOrLink
        ? `<p style="margin:0 0 6px;"><strong>Location / Meeting Link:</strong> ${this.escapeHtml(params.locationOrLink)}</p>`
        : ''
      }
        ${params.notes
        ? `<p style="margin:0;"><strong>Instructions:</strong> ${this.escapeHtml(params.notes)}</p>`
        : ''
      }
      </div>
      <p style="margin:22px 0;">
        <a href="${this.escapeHtml(params.trackingUrl)}" style="background:#0B1843;color:#ffffff;padding:11px 20px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">Open Application Tracker</a>
      </p>
    `;

    return this.sendMail({
      to: params.toEmail,
      replyTo: hrEmail,
      fromName: `${OFFICIAL_SCHOOL_NAME} HR`,
      subject,
      text,
      html: this.wrapRecruitmentHtml({
        title: action,
        bodyHtml,
        hrContactEmail: hrEmail,
      }),
      templateType: 'INTERVIEW_NOTIFICATION',
    });
  }

  async sendRecruitmentRejection(params: {
    toEmail: string;
    applicantName: string;
    applicationCode: string;
    vacancyTitle: string;
    reason?: string;
    trackingUrl?: string;
  }): Promise<EmailDispatchResult> {
    const hrEmail = this.getHrRecruitmentEmail();
    const subject = `${OFFICIAL_SCHOOL_NAME} — Application Outcome (${params.applicationCode})`;
    const text = [
      `Dear ${params.applicantName},`,
      '',
      `Thank you for applying for "${params.vacancyTitle}" (${params.applicationCode}).`,
      `After careful evaluation, we are unable to move forward with your application at this time.`,
      params.reason ? `Remarks: ${params.reason}` : '',
      params.trackingUrl ? `View your application summary: ${params.trackingUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.applicantName)}</strong>,</p>
      <p>Thank you for your interest in teaching at ${this.escapeHtml(OFFICIAL_SCHOOL_NAME)} for <strong>${this.escapeHtml(params.vacancyTitle)}</strong> (Reference: <strong>${this.escapeHtml(params.applicationCode)}</strong>).</p>
      <p>After careful review of your application, we regret to inform you that your candidacy was not selected to advance further at this time.</p>
      ${params.reason ? `<p><strong>Remarks:</strong> ${this.escapeHtml(params.reason)}</p>` : ''}
      ${params.trackingUrl
        ? `<p style="margin:20px 0;"><a href="${this.escapeHtml(params.trackingUrl)}" style="background:#334155;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block;">View Application History</a></p>`
        : ''
      }
    `;

    return this.sendMail({
      to: params.toEmail,
      replyTo: hrEmail,
      fromName: `${OFFICIAL_SCHOOL_NAME} HR`,
      subject,
      text,
      html: this.wrapRecruitmentHtml({
        title: `Application Outcome (${params.applicationCode})`,
        bodyHtml,
        hrContactEmail: hrEmail,
      }),
      templateType: 'RECRUITMENT_REJECTION',
    });
  }

  async sendEmploymentOfferEmail(params: {
    toEmail: string;
    applicantName: string;
    applicationCode: string;
    vacancyTitle: string;
    salaryEtb: number;
    contractType: string;
    startDate: string;
    expiresAt: Date;
    /** Secure one-time contract review link (contains the raw token; never logged). */
    contractUrl: string;
    acceptUrl?: string;
    declineUrl?: string;
    departmentName?: string;
    endDate?: string | null;
    benefits?: string | null;
    versionNo?: number;
    isReissue?: boolean;
  }): Promise<EmailDispatchResult> {
    const hrEmail = this.getHrRecruitmentEmail();
    const acceptUrl = params.acceptUrl || this.buildActionUrl(params.contractUrl, 'accept');
    const declineUrl = params.declineUrl || this.buildActionUrl(params.contractUrl, 'decline');
    const subject = `${OFFICIAL_SCHOOL_NAME} — Employment Contract Offer (${params.applicationCode})`;
    const terms: Array<[string, string]> = [
      ['Position', params.vacancyTitle],
      ...(params.departmentName ? [['Department', params.departmentName] as [string, string]] : []),
      ['Employment Type', params.contractType],
      ['Monthly Salary', `${params.salaryEtb.toLocaleString()} ETB`],
      ['Start Date', params.startDate],
      ...(params.endDate ? [['End Date', params.endDate] as [string, string]] : []),
      ...(params.benefits ? [['Benefits', params.benefits] as [string, string]] : []),
      ...(params.versionNo ? [['Contract Version', String(params.versionNo)] as [string, string]] : []),
    ];
    const intro = params.isReissue
      ? `A new secure link to your ${OFFICIAL_SCHOOL_NAME} employment contract (${params.applicationCode}) has been issued. Any earlier link no longer works.`
      : `Congratulations! ${OFFICIAL_SCHOOL_NAME} is pleased to offer you employment (${params.applicationCode}).`;
    const text = [
      `Dear ${params.applicantName},`,
      '',
      intro,
      '',
      ...terms.map(([k, v]) => `${k}: ${v}`),
      '',
      'Open your personal, secure contract link to review the complete terms, Accept Contract, or Decline Contract:',
      `Review Employment Contract: ${params.contractUrl}`,
      `Accept Contract: ${acceptUrl}`,
      `Decline Contract: ${declineUrl}`,
      '',
      `These links share your personal single-use contract token, can be used to respond once, and expire on ${params.expiresAt.toUTCString()}.`,
      `Questions? Reply to this email or contact HR at ${hrEmail}.`,
    ].join('\n');

    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.applicantName)}</strong>,</p>
      <p>${this.escapeHtml(intro)}</p>
      <ul>
        ${terms.map(([k, v]) => `<li><strong>${this.escapeHtml(k)}:</strong> ${this.escapeHtml(v)}</li>`).join('')}
      </ul>
      <p>Review the complete contract terms and respond using one of the secure options below:</p>
      <p style="margin:22px 0;">
        <a href="${this.escapeHtml(params.contractUrl)}" style="background:#0B1843;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block;margin:0 8px 8px 0;">Review Contract</a>
        <a href="${this.escapeHtml(acceptUrl)}" style="background:#047857;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block;margin:0 8px 8px 0;">Accept Contract</a>
        <a href="${this.escapeHtml(declineUrl)}" style="background:#b91c1c;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block;margin:0 0 8px 0;">Decline Contract</a>
      </p>
      <p style="font-size:12px;color:#475569;">These secure links are personal to you, can be used to respond only once, and expire on <strong>${this.escapeHtml(params.expiresAt.toUTCString())}</strong>. Do not forward this email.</p>
    `;

    return this.sendMail({
      to: params.toEmail,
      replyTo: hrEmail,
      fromName: `${OFFICIAL_SCHOOL_NAME} HR`,
      subject,
      text,
      html: this.wrapRecruitmentHtml({
        title: 'Employment Contract Offer',
        bodyHtml,
        hrContactEmail: hrEmail,
      }),
      templateType: 'EMPLOYMENT_OFFER',
      // The contract link carries a secret token: keep it out of delivery logs and log replays.
      sensitiveCredential: true,
    });
  }

  async sendContractResponseConfirmation(params: {
    toEmail: string;
    applicantName: string;
    applicationCode: string;
    vacancyTitle: string;
    decision: 'Accepted' | 'Rejected';
    respondedAt: Date;
    versionNo: number;
  }): Promise<EmailDispatchResult> {
    const hrEmail = this.getHrRecruitmentEmail();
    const accepted = params.decision === 'Accepted';
    const subject = `${OFFICIAL_SCHOOL_NAME} — Employment Contract ${params.decision} (${params.applicationCode})`;
    const nextStep = accepted
      ? 'HR will now complete your onboarding and create your teacher account. You will receive a separate email with a secure link to set your password.'
      : 'Thank you for considering Mafed Academy. No further action is needed from you.';
    const summary = `You ${accepted ? 'accepted' : 'rejected'} the employment contract for "${params.vacancyTitle}" (${params.applicationCode}, contract version ${params.versionNo}) on ${params.respondedAt.toUTCString()}.`;
    const text = [`Dear ${params.applicantName},`, '', `We confirm: ${summary}`, '', nextStep, '', `Questions? Contact HR at ${hrEmail}.`].join('\n');
    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.applicantName)}</strong>,</p>
      <p>We confirm: ${this.escapeHtml(summary)}</p>
      <p>${this.escapeHtml(nextStep)}</p>
    `;
    return this.sendMail({
      to: params.toEmail,
      replyTo: hrEmail,
      fromName: `${OFFICIAL_SCHOOL_NAME} HR`,
      subject,
      text,
      html: this.wrapRecruitmentHtml({ title: `Contract ${params.decision}`, bodyHtml, hrContactEmail: hrEmail }),
      templateType: accepted ? 'CONTRACT_ACCEPTED_CONFIRMATION' : 'CONTRACT_REJECTED_CONFIRMATION',
      dedupeKey: `contract_response_${params.applicationCode}_${params.versionNo}`,
    });
  }

  /** Generic HR workflow alert (Director decision, contract responses, onboarding). */
  async sendHrRecruitmentAlert(params: {
    toEmail?: string;
    title: string;
    lines: string[];
    actionUrl?: string;
    actionLabel?: string;
    templateType: string;
    dedupeKey?: string;
  }): Promise<EmailDispatchResult> {
    const hrEmail = params.toEmail?.trim() || this.getHrRecruitmentEmail();
    const subject = `${OFFICIAL_SCHOOL_NAME} HR Alert — ${params.title}`;
    const lines = params.lines.filter(Boolean);
    const text = [...lines, ...(params.actionUrl ? ['', `Open: ${params.actionUrl}`] : [])].join('\n');
    const bodyHtml = `
      ${lines.map((l) => `<p>${this.escapeHtml(l)}</p>`).join('')}
      ${params.actionUrl
        ? `<p style="margin:22px 0;"><a href="${this.escapeHtml(params.actionUrl)}" style="background:#0B1843;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block;">${this.escapeHtml(params.actionLabel || 'Open HR Dashboard')}</a></p>`
        : ''
      }
    `;
    return this.sendMail({
      to: hrEmail,
      fromName: `${OFFICIAL_SCHOOL_NAME} Recruitment`,
      subject,
      text,
      html: this.wrapRecruitmentHtml({ title: params.title, bodyHtml, hrContactEmail: hrEmail }),
      templateType: params.templateType,
      dedupeKey: params.dedupeKey,
    });
  }

  async sendTeacherAssignmentNotification(params: {
    toEmail: string;
    teacherName: string;
    change: 'Assigned' | 'Removed';
    gradeName: string;
    sectionName: string;
    subjectName: string;
    academicYearName: string;
    dedupeKey?: string;
  }): Promise<EmailDispatchResult> {
    const { webBaseUrl } = this.getSmtpConfig();
    const dashboardUrl = `${webBaseUrl.replace(/\/$/, '')}/teacher`;
    const assigned = params.change === 'Assigned';
    const classLabel = `${params.gradeName} — Section ${params.sectionName} · ${params.subjectName} (${params.academicYearName})`;
    const subject = assigned
      ? `${OFFICIAL_SCHOOL_NAME} — New Teaching Assignment: ${params.gradeName} ${params.sectionName}`
      : `${OFFICIAL_SCHOOL_NAME} — Teaching Assignment Removed: ${params.gradeName} ${params.sectionName}`;
    const lead = assigned
      ? 'Your Department Head has assigned you to'
      : 'Your Department Head has removed this teaching assignment';
    const text = [`Dear ${params.teacherName},`, '', `${lead}: ${classLabel}.`, '', `Your dashboard has been updated: ${dashboardUrl}`].join('\n');
    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.teacherName)}</strong>,</p>
      <p>${this.escapeHtml(lead)}:</p>
      <p style="font-size:15px;"><strong>${this.escapeHtml(classLabel)}</strong></p>
      <p style="margin:22px 0;"><a href="${this.escapeHtml(dashboardUrl)}" style="background:#0B1843;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block;">Open Teacher Dashboard</a></p>
    `;
    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'Academic Department',
        title: assigned ? 'New Teaching Assignment' : 'Teaching Assignment Removed',
        bodyHtml,
      }),
      templateType: assigned ? 'TEACHER_ASSIGNMENT_CREATED' : 'TEACHER_ASSIGNMENT_REMOVED',
      dedupeKey: params.dedupeKey,
    });
  }

  /**
   * Branded notice to a parent / guardian (application received, student registered, admission decision).
   * Carries no password or activation token.
   */
  async sendGuardianNotice(params: {
    toEmail: string;
    fullName: string;
    subject: string;
    title: string;
    paragraphs: string[];
    actionLabel?: string;
    actionPath?: string;
    templateType: string;
    dedupeKey: string;
  }): Promise<EmailDispatchResult> {
    const { webBaseUrl } = this.getSmtpConfig();
    const actionUrl = params.actionPath ? `${webBaseUrl.replace(/\/$/, '')}${params.actionPath}` : null;
    const text = [`Dear ${params.fullName},`, '', ...params.paragraphs.flatMap((p) => [p, '']), actionUrl ? `${params.actionLabel ?? 'Open'}: ${actionUrl}` : '']
      .join('\n')
      .trim();
    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.fullName)}</strong>,</p>
      ${params.paragraphs.map((p) => `<p>${this.escapeHtml(p)}</p>`).join('\n')}
      ${actionUrl
        ? `<p style="margin:22px 0;"><a href="${this.escapeHtml(actionUrl)}" style="background:#0B1843;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block;">${this.escapeHtml(params.actionLabel ?? 'Open')}</a></p>`
        : ''
      }
    `;
    return this.sendMail({
      to: params.toEmail,
      subject: `${OFFICIAL_SCHOOL_NAME} — ${params.subject}`,
      text,
      html: this.wrapSchoolHtml({ sectionLabel: 'Parent & Guardian Portal', title: params.title, bodyHtml }),
      templateType: params.templateType,
      dedupeKey: params.dedupeKey,
    });
  }

  async sendAccountActivatedConfirmation(params: {
    toEmail: string;
    fullName: string;
    username: string;
    roleTitle: string;
  }): Promise<EmailDispatchResult> {
    const { webBaseUrl } = this.getSmtpConfig();
    const loginUrl = `${webBaseUrl.replace(/\/$/, '')}/login`;
    const subject = `${OFFICIAL_SCHOOL_NAME} — Your Account Is Active`;
    const text = [
      `Dear ${params.fullName},`,
      '',
      `Your ${OFFICIAL_SCHOOL_NAME} ${params.roleTitle} account (${params.username}) is now active. Sign in at ${loginUrl}.`,
      '',
      'If you did not set this password yourself, contact the school immediately.',
    ].join('\n');
    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.fullName)}</strong>,</p>
      <p>Your ${this.escapeHtml(params.roleTitle)} account <code>${this.escapeHtml(params.username)}</code> is now active.</p>
      <p style="margin:22px 0;"><a href="${this.escapeHtml(loginUrl)}" style="background:#0B1843;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block;">Sign In</a></p>
      <p style="font-size:12px;color:#475569;">If you did not set this password yourself, contact the school immediately.</p>
    `;
    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({ sectionLabel: 'Identity & Access Management', title: 'Account Activated', bodyHtml }),
      templateType: 'ACCOUNT_ACTIVATED',
      dedupeKey: `account_activated_${params.username}`,
    });
  }

  async sendOfferDecisionNotificationToHr(params: {
    toEmail: string;
    applicantName: string;
    applicationCode: string;
    vacancyTitle: string;
    decision: 'OfferAccepted' | 'OfferDeclined';
    note?: string;
  }): Promise<EmailDispatchResult> {
    const hrEmail = this.getHrRecruitmentEmail();
    const label = params.decision === 'OfferAccepted' ? 'Accepted' : 'Declined';
    const subject = `${OFFICIAL_SCHOOL_NAME} HR Alert — Candidate Offer ${label} (${params.applicationCode})`;
    const text = [
      `Candidate ${params.applicantName} has ${label.toLowerCase()} the offer for "${params.vacancyTitle}" (${params.applicationCode}).`,
      params.note ? `Candidate Note: ${params.note}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const bodyHtml = `
      <p><strong>${this.escapeHtml(params.applicantName)}</strong> has <strong>${this.escapeHtml(label.toLowerCase())}</strong> the offer for <strong>${this.escapeHtml(params.vacancyTitle)}</strong> (${this.escapeHtml(params.applicationCode)}).</p>
      ${params.note ? `<p><strong>Candidate Note:</strong> ${this.escapeHtml(params.note)}</p>` : ''}
    `;

    return this.sendMail({
      to: params.toEmail,
      replyTo: hrEmail,
      fromName: `${OFFICIAL_SCHOOL_NAME} Recruitment`,
      subject,
      text,
      html: this.wrapRecruitmentHtml({
        title: `Offer ${label}: ${params.applicationCode}`,
        bodyHtml,
        hrContactEmail: hrEmail,
      }),
      templateType: 'OFFER_DECISION_ALERT',
    });
  }

  async sendNewApplicationAlertToHr(params: {
    toEmail?: string;
    applicantName: string;
    applicantEmail: string;
    applicantPhone?: string;
    applicationCode: string;
    vacancyTitle: string;
    teachingMajor?: string;
    experienceYears: number;
    reviewUrl: string;
  }): Promise<EmailDispatchResult> {
    const hrEmail = params.toEmail?.trim() || this.getHrRecruitmentEmail();
    const subject = `${OFFICIAL_SCHOOL_NAME} HR Alert — New Application ${params.applicationCode}: ${params.vacancyTitle}`;
    const text = [
      `A new teaching application has been submitted on ${OFFICIAL_SCHOOL_NAME}.`,
      '',
      `Application Reference: ${params.applicationCode}`,
      `Position: ${params.vacancyTitle}`,
      `Applicant Name: ${params.applicantName}`,
      `Applicant Email: ${params.applicantEmail}`,
      params.applicantPhone ? `Phone: ${params.applicantPhone}` : '',
      params.teachingMajor ? `Subject / Major: ${params.teachingMajor}` : '',
      `Experience: ${params.experienceYears} years`,
      '',
      `Review in HR Dashboard: ${params.reviewUrl}`,
    ]
      .filter(Boolean)
      .join('\n');

    const bodyHtml = `
      <p>A new teaching candidate application has been received and logged in the ${this.escapeHtml(OFFICIAL_SCHOOL_NAME)} HR dashboard.</p>
      <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:14px 16px;margin:14px 0;">
        <p style="margin:0 0 6px;"><strong>Reference ID:</strong> <code>${this.escapeHtml(params.applicationCode)}</code></p>
        <p style="margin:0 0 6px;"><strong>Position:</strong> ${this.escapeHtml(params.vacancyTitle)}</p>
        <p style="margin:0 0 6px;"><strong>Applicant:</strong> ${this.escapeHtml(params.applicantName)} (&lt;${this.escapeHtml(params.applicantEmail)}&gt;)</p>
        ${params.applicantPhone ? `<p style="margin:0 0 6px;"><strong>Phone:</strong> ${this.escapeHtml(params.applicantPhone)}</p>` : ''}
        ${params.teachingMajor ? `<p style="margin:0 0 6px;"><strong>Major:</strong> ${this.escapeHtml(params.teachingMajor)}</p>` : ''}
        <p style="margin:0;"><strong>Teaching Experience:</strong> ${params.experienceYears} years</p>
      </div>
      <p style="margin:20px 0;"><a href="${this.escapeHtml(params.reviewUrl)}" style="background:#0B1843;color:#ffffff;padding:11px 20px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">Review Application in HR</a></p>
    `;

    return this.sendMail({
      to: hrEmail,
      replyTo: params.applicantEmail,
      fromName: `${OFFICIAL_SCHOOL_NAME} Recruitment`,
      subject,
      text,
      html: this.wrapRecruitmentHtml({
        title: `New Application: ${params.applicationCode}`,
        bodyHtml,
        hrContactEmail: this.getHrRecruitmentEmail(),
      }),
      templateType: 'HR_NEW_APPLICATION_ALERT',
    });
  }

  /**
   * Paginated, filterable EmailDelivery query for the Super Admin console.
   * Resolves retry history across the full table rather than only the current page.
   */
  public async listEmailDeliveryLogsPaged(params?: {
    status?: string;
    templateType?: string;
    failureKind?: string;
    retryingOnly?: boolean;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    page?: number;
    pageSize?: number;
  }) {
    const page = Math.max(Number(params?.page) || 1, 1);
    const pageSize = Math.min(Math.max(Number(params?.pageSize) || 25, 1), 100);
    if (!this.prisma) {
      return { items: [], total: 0, page, pageSize, totalPages: 1 };
    }
    const skip = (page - 1) * pageSize;
    const status = params?.status?.trim();
    const templateType = params?.templateType?.trim();
    const failureKind = params?.failureKind?.trim();
    const q = params?.search?.trim();
    const fromDate = params?.dateFrom ? new Date(params.dateFrom) : null;
    const toDate = params?.dateTo ? new Date(params.dateTo) : null;
    const validFrom = fromDate && !Number.isNaN(fromDate.getTime()) ? fromDate : null;
    const validTo = toDate && !Number.isNaN(toDate.getTime()) ? toDate : null;

    const clauses: Prisma.Sql[] = [Prisma.sql`target_entity = 'EmailDelivery'`];
    if (status === 'RETRYING') {
      clauses.push(Prisma.sql`after_redacted->>'deliveryStatus' = 'SEND_FAILED'`);
      clauses.push(Prisma.sql`after_redacted->>'failureKind' = 'transient'`);
      clauses.push(Prisma.sql`COALESCE((after_redacted->>'sensitiveCredential')::boolean, false) = false`);
    } else if (status) {
      clauses.push(Prisma.sql`after_redacted->>'deliveryStatus' = ${status}`);
    }
    if (params?.retryingOnly) {
      clauses.push(Prisma.sql`after_redacted->>'deliveryStatus' = 'SEND_FAILED'`);
      clauses.push(Prisma.sql`after_redacted->>'failureKind' = 'transient'`);
      clauses.push(Prisma.sql`COALESCE((after_redacted->>'sensitiveCredential')::boolean, false) = false`);
    }
    if (templateType) clauses.push(Prisma.sql`after_redacted->>'templateType' = ${templateType}`);
    if (failureKind) clauses.push(Prisma.sql`after_redacted->>'failureKind' = ${failureKind}`);
    if (validFrom) clauses.push(Prisma.sql`created_at >= ${validFrom}`);
    if (validTo) clauses.push(Prisma.sql`created_at <= ${validTo}`);
    if (q) {
      // A person is found by their whole address only, so the log cannot be used to look addresses up.
      const like = `%${q}%`;
      clauses.push(Prisma.sql`(
        LOWER(after_redacted->>'recipientEmail') = ${q.toLowerCase()}
        OR COALESCE(after_redacted->>'templateType', '') ILIKE ${like}
        OR COALESCE(after_redacted->>'errorMessage', '') ILIKE ${like}
      )`);
    }
    const whereSql = Prisma.join(clauses, ' AND ');
    const [countRows, logs, bounceByRecipient] = await Promise.all([
      this.prisma.$queryRaw<Array<{ n: number }>>`SELECT COUNT(*)::int AS n FROM audit_log WHERE ${whereSql}`,
      this.prisma.$queryRaw<
        Array<{ id: string; target_id: string | null; action: string; reason: string | null; after_redacted: any; created_at: Date }>
      >`
        SELECT id, target_id, action, reason, after_redacted, created_at
          FROM audit_log
         WHERE ${whereSql}
         ORDER BY created_at DESC
         LIMIT ${pageSize} OFFSET ${skip}`,
      this.loadRecentBounceMap(),
    ]);
    const total = countRows[0]?.n ?? 0;

    const targetIds = [...new Set(logs.map((r) => r.target_id).filter((t): t is string => Boolean(t)))];
    const resolvedTargets = new Set<string>();
    const attemptsByTarget = new Map<string, number>();
    if (targetIds.length > 0) {
      const related = await this.prisma.auditLog.findMany({
        where: { targetEntity: 'EmailDelivery', targetId: { in: targetIds } },
        select: { targetId: true, action: true, afterRedacted: true },
        take: Math.min(targetIds.length * 10, 500),
      });
      for (const row of related) {
        if (!row.targetId) continue;
        const a = (row.afterRedacted as Record<string, any> | null) || {};
        if (row.action === 'EMAIL_SENT' || row.action === 'EMAIL_RETRY_SENT') {
          resolvedTargets.add(row.targetId);
        }
        if (row.action === 'EMAIL_FAILED' || row.action === 'EMAIL_RETRY_FAILED') {
          attemptsByTarget.set(row.targetId, Math.max(attemptsByTarget.get(row.targetId) ?? 0, Number(a.retryAttempt ?? 0) + 1));
        }
      }
    }


    const items = logs.map((row) => {
      const after = (row.after_redacted as Record<string, any> | null) || {};
      const deliveryStatus = after.deliveryStatus || (row.action.includes('SENT') ? 'SENT' : 'SEND_FAILED');
      const isFailed = deliveryStatus === 'SEND_FAILED';
      const resolvedByRetry = Boolean(isFailed && row.target_id && resolvedTargets.has(row.target_id));
      const kind = (after.failureKind as EmailFailureKind | null | undefined) ?? null;
      const retryAttempt = Number(after.retryAttempt ?? 0);
      const totalAttempts = row.target_id ? (attemptsByTarget.get(row.target_id) ?? retryAttempt + 1) : retryAttempt + 1;
      const autoRetryPending = Boolean(
        isFailed &&
        !resolvedByRetry &&
        !after.sensitiveCredential &&
        after.retryPayload &&
        kind === 'transient' &&
        totalAttempts < MAX_AUTO_RETRY_ATTEMPTS,
      );
      const recipientEmail = after.recipientEmail || '';
      const bounceMatch = recipientEmail ? bounceByRecipient.get(recipientEmail.toLowerCase()) : undefined;
      const bounceWarning =
        bounceMatch && Math.abs(bounceMatch.detectedAt.getTime() - new Date(row.created_at).getTime()) <= 72 * 3600_000
          ? {
              kind: bounceMatch.kind,
              code: bounceMatch.code,
              reason: safeDiagnostic(bounceMatch.reason) ?? '',
              detectedAt: bounceMatch.detectedAt,
            }
          : null;
      return {
        id: row.id,
        action: row.action,
        templateType: after.templateType || 'GENERAL',
        recipientEmail: maskEmail(recipientEmail),
        senderEmail: after.senderEmail || OFFICIAL_SCHOOL_EMAIL,
        replyToEmail: after.replyToEmail || this.getReplyToEmail(),
        fromName: after.fromName || OFFICIAL_SCHOOL_NAME,
        deliveryStatus,
        providerMessageId: after.providerMessageId || null,
        providerResponse: safeDiagnostic(after.providerResponse),
        errorMessage: safeDiagnostic(after.errorMessage || row.reason),
        retryable: Boolean(after.retryable && after.retryPayload && !resolvedByRetry),
        sensitive: Boolean(after.sensitiveCredential),
        failureKind: kind,
        resolvedByRetry,
        autoRetryPending,
        bounceWarning,
        retryAttempt,
        totalAttempts,
        createdAt: row.created_at,
      };
    });
    return { items, total, page, pageSize, totalPages: Math.max(Math.ceil(total / pageSize), 1) };
  }

  private async loadRecentBounceMap(): Promise<
    Map<string, { kind: string; code: string | null; reason: string; detectedAt: Date }>
  > {
    const map = new Map<string, { kind: string; code: string | null; reason: string; detectedAt: Date }>();
    if (!this.prisma || typeof (this.prisma as any).auditLog?.findMany !== 'function') return map;
    const since = new Date(Date.now() - 7 * 24 * 3600_000);
    const rows = await this.prisma.auditLog
      .findMany({
        where: {
          targetEntity: 'InboundEmail',
          createdAt: { gte: since },
          afterRedacted: { path: ['isBounce'], equals: true },
        },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true, afterRedacted: true },
        take: 30,
      })
      .catch(() => []);
    for (const r of rows) {
      const a = (r.afterRedacted as Record<string, any> | null) || {};
      const text = String(a.textBody || '');
      const recips: string[] = Array.isArray(a.bounceRecipients) && a.bounceRecipients.length > 0
        ? a.bounceRecipients
        : [...text.matchAll(/\b(?:delivering (?:your )?message to\s+|Final-Recipient:\s*rfc822;\s*)<?([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})>?/gi)].map((m) =>
            String(m[1] || '').toLowerCase(),
          );
      const code = a.bounceCode || /\b([45]\d{2}\s+\d\.\d\.\d)\b/.exec(text)?.[1] || null;
      const reason =
        a.bounceReason ||
        text
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find((l) => /\b([45]\d{2}\s+\d\.\d\.\d|storage space|does not exist|user unknown)\b/i.test(l)) ||
        String(a.subject || 'Delivery bounce/delay');
      const kind = a.bounceKind || (code && /^4/.test(code) ? 'temporary_delay' : 'permanent_bounce');
      const detectedAt = a.date ? new Date(a.date) : r.createdAt;
      for (const email of recips) {
        if (!email || map.has(email)) continue;
        map.set(email, { kind, code, reason: reason.slice(0, 240), detectedAt });
      }
    }
    return map;
  }

  /** One delivery and its attempts: status and technical answers, never the message (see email-privacy.ts). */
  public async getEmailDeliveryById(auditId: string) {
    if (!this.prisma || !/^[0-9a-f-]{36}$/i.test(auditId)) return null;
    const row = await this.prisma.auditLog.findUnique({ where: { id: auditId } });
    if (!row || row.targetEntity !== 'EmailDelivery') return null;
    const after = (row.afterRedacted as Record<string, any> | null) || {};
    const timelineRows = row.targetId
      ? await this.prisma.auditLog.findMany({
          where: { targetEntity: 'EmailDelivery', targetId: row.targetId },
          orderBy: { createdAt: 'asc' },
          select: { id: true, action: true, afterRedacted: true, createdAt: true, reason: true },
          take: 20,
        })
      : [];
    const isSensitive = Boolean(after.sensitiveCredential);
    return {
      id: row.id,
      action: row.action,
      templateType: after.templateType || 'GENERAL',
      recipientEmail: maskEmail(after.recipientEmail),
      senderEmail: after.senderEmail || OFFICIAL_SCHOOL_EMAIL,
      replyToEmail: after.replyToEmail || this.getReplyToEmail(),
      fromName: after.fromName || OFFICIAL_SCHOOL_NAME,
      deliveryStatus: after.deliveryStatus || (row.action.includes('SENT') ? 'SENT' : 'SEND_FAILED'),
      providerMessageId: after.providerMessageId || null,
      providerResponse: safeDiagnostic(after.providerResponse),
      errorMessage: safeDiagnostic(after.errorMessage || row.reason),
      failureKind: after.failureKind || null,
      sensitive: isSensitive,
      retryable: Boolean(after.retryable && after.retryPayload && !isSensitive),
      retryAttempt: Number(after.retryAttempt ?? 0),
      createdAt: row.createdAt,
      timeline: timelineRows.map((t) => {
        const ta = (t.afterRedacted as Record<string, any> | null) || {};
        return {
          id: t.id,
          action: t.action,
          deliveryStatus: ta.deliveryStatus || null,
          errorMessage: safeDiagnostic(ta.errorMessage || t.reason),
          providerResponse: safeDiagnostic(ta.providerResponse),
          providerMessageId: ta.providerMessageId || null,
          retryAttempt: Number(ta.retryAttempt ?? 0),
          createdAt: t.createdAt,
        };
      }),
    };
  }

  /** Outbox queue counts + worker heartbeat (safe, secret-free). */
  public async getWorkerAndSyncStatus() {
    const autoRetryEnabled =
      this.readEnv('EMAIL_AUTO_RETRY').toLowerCase() !== 'false' &&
      process.env.NODE_ENV !== 'test' &&
      !process.env.VITEST;
    const retryIntervalMs = Math.max(Number(this.readEnv('EMAIL_RETRY_INTERVAL_MS') || 120_000), 30_000);
    if (!this.prisma) {
      return { autoRetryEnabled, retryIntervalMs, retryRunning: this.retryRunning, outbox: null, heartbeat: null };
    }
    const [outboxRows, hbRow, bounceMap] = await Promise.all([
      this.prisma.$queryRaw<Array<{ status: string; n: number }>>`
        SELECT status, COUNT(*)::int AS n FROM outbox_event GROUP BY status
      `.catch(() => []),
      this.prisma.systemConfig.findUnique({ where: { key: 'email.worker.heartbeat' } }).catch(() => null),
      this.loadRecentBounceMap(),
    ]);
    const countFor = (s: string) => outboxRows.find((r) => r.status === s)?.n ?? 0;
    return {
      autoRetryEnabled,
      retryIntervalMs,
      retryRunning: this.retryRunning,
      outbox: {
        pending: countFor('Pending'),
        processing: countFor('Processing'),
        failed: countFor('Failed'),
        published: countFor('Published'),
        deadLetter: countFor('DeadLetter'),
      },
      heartbeat: (hbRow?.valueJson as Record<string, unknown> | null) ?? null,
      recentBounces: [...bounceMap.entries()].slice(0, 10).map(([email, b]) => ({
        ...b,
        recipientEmail: maskEmail(email),
        reason: safeDiagnostic(b.reason) ?? '',
      })),
    };
  }

  public async listOutboxEvents(params?: { status?: string; page?: number; pageSize?: number }) {
    const page = Math.max(Number(params?.page) || 1, 1);
    const pageSize = Math.min(Math.max(Number(params?.pageSize) || 25, 1), 100);
    if (!this.prisma) return { items: [], total: 0, page, pageSize, totalPages: 1 };
    const status = params?.status?.trim();
    const where: Prisma.OutboxEventWhereInput =
      status && status !== 'all'
        ? { status }
        : { status: { in: ['DeadLetter', 'Failed', 'Processing', 'Pending', 'Published'] } };
    const [total, rows] = await Promise.all([
      this.prisma.outboxEvent.count({ where }),
      this.prisma.outboxEvent.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    const rowIds = rows.map((r) => r.id);
    const dlqAudits =
      rowIds.length > 0
        ? await this.prisma.auditLog.findMany({
            where: { targetEntity: 'OutboxEvent', action: 'OUTBOX_DEAD_LETTER', targetId: { in: rowIds } },
            select: { targetId: true, reason: true },
            take: rowIds.length,
          })
        : [];
    const reasonMap = new Map(dlqAudits.map((a) => [a.targetId, a.reason]));
    return {
      items: rows.map((r) => {
        const p = (r.payload as Record<string, any> | null) || {};
        return {
          id: r.id,
          eventType: r.eventType,
          aggregateType: r.aggregateType,
          aggregateId: r.aggregateId,
          status: r.status,
          attempts: r.attempts,
          availableAt: r.availableAt,
          createdAt: r.createdAt,
          lastError: safeDiagnostic(reasonMap.get(r.id)),
          recipientPreview: maskEmail(p.recipientEmail || p.applicantEmail || p.parentEmail) || null,
        };
      }),
      total,
      page,
      pageSize,
      totalPages: Math.max(Math.ceil(total / pageSize), 1),
    };
  }

  public async requeueOutboxEvent(id: string, actorUserId?: string) {
    if (!this.prisma || !/^[0-9a-f-]{36}$/i.test(id)) {
      return { success: false, error: 'Invalid outbox event identifier.' };
    }
    const existing = await this.prisma.outboxEvent.findUnique({ where: { id } });
    if (!existing) return { success: false, error: 'Outbox event not found.' };
    if (existing.status === 'Published') {
      return { success: true, alreadyPublished: true, message: 'Outbox event is already Published.' };
    }
    const updated = await this.prisma.outboxEvent.update({
      where: { id },
      data: { status: 'Pending', attempts: 0, availableAt: new Date() },
    });
    if (this.audit) {
      await this.audit
        .log({
          entityType: 'OutboxEvent',
          entityId: id,
          eventCategory: 'Email',
          action: 'OUTBOX_EVENT_REQUEUED',
          actorUserId,
          beforeState: { status: existing.status, attempts: existing.attempts },
          afterState: { status: 'Pending', attempts: 0 },
        })
        .catch(() => undefined);
    }
    return { success: true, event: { id: updated.id, status: updated.status, attempts: updated.attempts } };
  }

  async sendPasswordChangedNotice(params: {
    toEmail: string;
    fullName: string;
    username: string;
    source: 'password_change' | 'password_reset';
  }): Promise<EmailDispatchResult> {
    const { webBaseUrl } = this.getSmtpConfig();
    const loginUrl = `${webBaseUrl.replace(/\/$/, '')}/login`;
    const isReset = params.source === 'password_reset';
    const subject = `${OFFICIAL_SCHOOL_NAME} — Password ${isReset ? 'Reset' : 'Changed'} Confirmation`;
    const when = new Date().toUTCString();
    const text = [
      `Hello ${params.fullName},`,
      '',
      `The password for your ${OFFICIAL_SCHOOL_NAME} account (${params.username}) was ${isReset ? 'reset' : 'changed'} on ${when}.`,
      'If you made this change, no further action is needed.',
      `If you did NOT authorize this change, contact IT Support or ${this.getOfficialEmail()} immediately.`,
      `Portal login: ${loginUrl}`,
    ].join('\n');
    const bodyHtml = `
      <p>Hello <strong>${this.escapeHtml(params.fullName)}</strong>,</p>
      <p>The password for your <strong>${this.escapeHtml(OFFICIAL_SCHOOL_NAME)}</strong> account (<code>${this.escapeHtml(params.username)}</code>) was successfully <strong>${isReset ? 'reset' : 'changed'}</strong> on ${this.escapeHtml(when)}.</p>
      <div style="background:#fefce8;border-left:4px solid #ca8a04;padding:12px 16px;margin:14px 0;border-radius:6px;">
        <p style="margin:0;color:#713f12;">If you did <strong>not</strong> make this change, please contact us immediately at <a href="mailto:${this.escapeHtml(this.getOfficialEmail())}" style="color:#0B1843;font-weight:700;">${this.escapeHtml(this.getOfficialEmail())}</a>.</p>
      </div>
    `;
    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'Account Security Notice',
        title: `Password ${isReset ? 'Reset' : 'Changed'}`,
        bodyHtml,
      }),
      templateType: 'PASSWORD_CHANGED_NOTICE',
      dedupeKey: `pwd_chg_${params.username}_${Math.floor(Date.now() / 60_000)}`,
      dedupeWindowMs: 60_000,
    });
  }

  async sendAccountStatusChangedEmail(params: {
    toEmail: string;
    fullName: string;
    username: string;
    status: 'Suspended' | 'Active' | 'Archived' | 'Unlocked';
    reason?: string;
  }): Promise<EmailDispatchResult> {
    const labelMap: Record<typeof params.status, string> = {
      Suspended: 'Account Suspended',
      Active: 'Account Reactivated',
      Archived: 'Account Deactivated',
      Unlocked: 'Account Unlocked',
    };
    const title = labelMap[params.status];
    const subject = `${OFFICIAL_SCHOOL_NAME} — ${title} (${params.username})`;
    const text = [
      `Hello ${params.fullName},`,
      '',
      `Your ${OFFICIAL_SCHOOL_NAME} account (${params.username}) status update: ${title}.`,
      params.reason ? `Reason: ${params.reason}` : '',
      `For assistance, contact ${this.getOfficialEmail()}.`,
    ]
      .filter(Boolean)
      .join('\n');
    const bodyHtml = `
      <p>Hello <strong>${this.escapeHtml(params.fullName)}</strong>,</p>
      <p>Your <strong>${this.escapeHtml(OFFICIAL_SCHOOL_NAME)}</strong> account (<code>${this.escapeHtml(params.username)}</code>) has been updated to: <strong>${this.escapeHtml(title)}</strong>.</p>
      ${params.reason ? `<p><strong>Reason:</strong> ${this.escapeHtml(params.reason)}</p>` : ''}
    `;
    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'Account Security & Access',
        title,
        bodyHtml,
        accentColor: params.status === 'Suspended' || params.status === 'Archived' ? '#7f1d1d' : '#0B1843',
      }),
      templateType: 'ACCOUNT_STATUS_CHANGED',
      dedupeKey: `acct_status_${params.username}_${params.status}_${Math.floor(Date.now() / 60_000)}`,
      dedupeWindowMs: 60_000,
    });
  }

  async sendEmailAddressChangeNotice(params: {
    toEmail: string;
    fullName: string;
    username: string;
    oldEmail: string;
    newEmail: string;
    copyFor: 'old' | 'new';
  }): Promise<EmailDispatchResult> {
    const subject = `${OFFICIAL_SCHOOL_NAME} — Account Email Address Updated`;
    const bodyHtml =
      params.copyFor === 'old'
        ? `
          <p>Hello <strong>${this.escapeHtml(params.fullName)}</strong>,</p>
          <p>The email address on your <strong>${this.escapeHtml(OFFICIAL_SCHOOL_NAME)}</strong> account (<code>${this.escapeHtml(params.username)}</code>) was changed from <strong>${this.escapeHtml(params.oldEmail)}</strong> to <strong>${this.escapeHtml(params.newEmail)}</strong>.</p>
          <p style="color:#991b1b;">If you did not authorize this change, contact ${this.escapeHtml(this.getOfficialEmail())} immediately.</p>
        `
        : `
          <p>Hello <strong>${this.escapeHtml(params.fullName)}</strong>,</p>
          <p>This email address (<strong>${this.escapeHtml(params.newEmail)}</strong>) is now registered for your <strong>${this.escapeHtml(OFFICIAL_SCHOOL_NAME)}</strong> account (<code>${this.escapeHtml(params.username)}</code>).</p>
          <p>Future account, academic, and official school notifications will be sent here.</p>
        `;
    const text =
      params.copyFor === 'old'
        ? `Hello ${params.fullName},\nYour Mafed Academy account (${params.username}) email was changed from ${params.oldEmail} to ${params.newEmail}. If unauthorized, contact ${this.getOfficialEmail()} immediately.`
        : `Hello ${params.fullName},\nThis email address (${params.newEmail}) is now registered for your Mafed Academy account (${params.username}).`;
    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'Account Security Notice',
        title: 'Email Address Updated',
        bodyHtml,
        accentColor: params.copyFor === 'old' ? '#7f1d1d' : '#0B1843',
      }),
      templateType: 'EMAIL_ADDRESS_CHANGED',
      dedupeKey: `email_chg_${params.username}_${params.copyFor}_${params.newEmail.toLowerCase()}`,
      dedupeWindowMs: 5 * 60_000,
    });
  }

  async sendDirectorHiringApprovalRequest(params: {
    toEmail: string;
    directorName: string;
    candidateName: string;
    vacancyTitle: string;
    referenceCode: string;
    reviewUrl: string;
  }): Promise<EmailDispatchResult> {
    const hrEmail = this.getHrRecruitmentEmail();
    const subject = `${OFFICIAL_SCHOOL_NAME} — Director Hiring Approval Requested (${params.referenceCode})`;
    const text = [
      `Dear ${params.directorName},`,
      '',
      `HR has submitted a hiring dossier for your review and approval:`,
      `Candidate: ${params.candidateName}`,
      `Position: ${params.vacancyTitle}`,
      `Reference: ${params.referenceCode}`,
      `Review in Director Portal: ${params.reviewUrl}`,
    ].join('\n');
    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.directorName)}</strong>,</p>
      <p>The Human Resources Office has submitted a hiring dossier awaiting your decision:</p>
      <div style="background:#f8fafc;border-left:4px solid #0B1843;padding:14px 16px;margin:14px 0;border-radius:6px;">
        <p style="margin:0 0 6px;"><strong>Reference:</strong> <code>${this.escapeHtml(params.referenceCode)}</code></p>
        <p style="margin:0 0 6px;"><strong>Candidate:</strong> ${this.escapeHtml(params.candidateName)}</p>
        <p style="margin:0;"><strong>Position:</strong> ${this.escapeHtml(params.vacancyTitle)}</p>
      </div>
      <p style="margin:20px 0;"><a href="${this.escapeHtml(params.reviewUrl)}" style="background:#0B1843;color:#ffffff;padding:11px 20px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">Open Hiring Review</a></p>
    `;
    return this.sendMail({
      to: params.toEmail,
      replyTo: hrEmail,
      fromName: `${OFFICIAL_SCHOOL_NAME} HR`,
      subject,
      text,
      html: this.wrapRecruitmentHtml({
        title: `Hiring Approval Required: ${params.referenceCode}`,
        bodyHtml,
        hrContactEmail: hrEmail,
      }),
      templateType: 'DIRECTOR_HIRING_APPROVAL_REQUEST',
      dedupeKey: `hr_dir_req_${params.referenceCode}_${params.toEmail.toLowerCase()}`,
    });
  }

  async sendRefundProcessedEmail(params: {
    toEmail: string;
    recipientName: string;
    refundId: string;
    amountEtb: number;
    note?: string;
  }): Promise<EmailDispatchResult> {
    const subject = `${OFFICIAL_SCHOOL_NAME} — Refund Paid Out (${params.refundId.slice(0, 8)})`;
    const text = [
      `Dear ${params.recipientName},`,
      '',
      `Your approved refund of ETB ${params.amountEtb.toFixed(2)} (Ref: ${params.refundId}) has been processed and paid out.`,
      params.note ? `Pay-out Note: ${params.note}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.recipientName)}</strong>,</p>
      <p>Your approved refund (<code>${this.escapeHtml(params.refundId)}</code>) of <strong>ETB ${params.amountEtb.toLocaleString()}</strong> has been <strong>paid out</strong>.</p>
      ${params.note ? `<p><strong>Pay-out Reference / Note:</strong> ${this.escapeHtml(params.note)}</p>` : ''}
    `;
    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({ sectionLabel: 'Finance & Refunds', title: 'Refund Processed', bodyHtml }),
      templateType: 'REFUND_PROCESSED',
      dedupeKey: `fin_ref_proc_${params.refundId}_${params.toEmail.toLowerCase()}`,
    });
  }

  async sendLedgerAdjustmentEmail(params: {
    toEmail: string;
    recipientName: string;
    studentName: string;
    invoiceNumber: string;
    adjustmentType: string;
    amountEtb: number;
    reason: string;
  }): Promise<EmailDispatchResult> {
    const subject = `${OFFICIAL_SCHOOL_NAME} — Invoice Adjustment Recorded (${params.invoiceNumber})`;
    const text = [
      `Dear ${params.recipientName},`,
      '',
      `A ${params.adjustmentType} adjustment of ETB ${params.amountEtb.toFixed(2)} was applied to invoice ${params.invoiceNumber} for ${params.studentName}.`,
      `Reason: ${params.reason}`,
    ].join('\n');
    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.recipientName)}</strong>,</p>
      <p>A <strong>${this.escapeHtml(params.adjustmentType)}</strong> adjustment of <strong>ETB ${params.amountEtb.toLocaleString()}</strong> has been recorded on invoice <code>${this.escapeHtml(params.invoiceNumber)}</code> for <strong>${this.escapeHtml(params.studentName)}</strong>.</p>
      <p><strong>Reason:</strong> ${this.escapeHtml(params.reason)}</p>
    `;
    return this.sendMail({
      to: params.toEmail,
      subject,
      text,
      html: this.wrapSchoolHtml({ sectionLabel: 'Finance & Adjustments', title: `Invoice ${params.adjustmentType}`, bodyHtml }),
      templateType: 'LEDGER_ADJUSTMENT_NOTICE',
      dedupeKey: `fin_adj_${params.invoiceNumber}_${params.adjustmentType}_${params.amountEtb}_${params.toEmail.toLowerCase()}`,
    });
  }

  async sendMarksWorkflowEmail(params: {
    toEmail: string;
    recipientName: string;
    title: string;
    message: string;
    dedupeKey: string;
  }): Promise<EmailDispatchResult> {
    const { webBaseUrl } = this.getSmtpConfig();
    const portalUrl = `${webBaseUrl.replace(/\/$/, '')}/login`;
    const subject = `${OFFICIAL_SCHOOL_NAME} — ${params.title}`;
    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.recipientName)}</strong>,</p>
      <div style="background:#f8fafc;border-left:4px solid #0B1843;padding:14px 16px;margin:14px 0;border-radius:6px;">
        <p style="margin:0;">${this.escapeHtml(params.message)}</p>
      </div>
      <p style="margin:18px 0;"><a href="${this.escapeHtml(portalUrl)}" style="background:#0B1843;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">Open Portal</a></p>
    `;
    return this.sendMail({
      to: params.toEmail,
      subject,
      text: `Dear ${params.recipientName},\n\n${params.message}\n\nOpen Portal: ${portalUrl}`,
      html: this.wrapSchoolHtml({ sectionLabel: 'Academic Marks Workflow', title: params.title, bodyHtml }),
      templateType: 'MARKS_WORKFLOW_NOTICE',
      dedupeKey: params.dedupeKey,
    });
  }

  async sendTimetablePublishedEmail(params: {
    toEmail: string;
    recipientName: string;
    scopeLabel: string;
    versionNo: number;
    dedupeKey: string;
  }): Promise<EmailDispatchResult> {
    const { webBaseUrl } = this.getSmtpConfig();
    const portalUrl = `${webBaseUrl.replace(/\/$/, '')}/login`;
    const subject = `${OFFICIAL_SCHOOL_NAME} — Timetable Published (${params.scopeLabel}, v${params.versionNo})`;
    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.recipientName)}</strong>,</p>
      <p>An updated official timetable (<strong>v${params.versionNo}</strong>) for <strong>${this.escapeHtml(params.scopeLabel)}</strong> has been published.</p>
      <p style="margin:18px 0;"><a href="${this.escapeHtml(portalUrl)}" style="background:#0B1843;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">View Timetable</a></p>
    `;
    return this.sendMail({
      to: params.toEmail,
      subject,
      text: `Dear ${params.recipientName},\n\nTimetable v${params.versionNo} for ${params.scopeLabel} has been published. View it at ${portalUrl}`,
      html: this.wrapSchoolHtml({ sectionLabel: 'Timetable & Scheduling', title: 'Timetable Published', bodyHtml }),
      templateType: 'TIMETABLE_PUBLISHED',
      dedupeKey: params.dedupeKey,
    });
  }

  async sendAssignmentGradedEmail(params: {
    toEmail: string;
    recipientName: string;
    studentName: string;
    assignmentTitle: string;
    scoreLabel: string;
    returnedForResubmission: boolean;
    feedback?: string;
    dedupeKey: string;
  }): Promise<EmailDispatchResult> {
    const { webBaseUrl } = this.getSmtpConfig();
    const portalUrl = `${webBaseUrl.replace(/\/$/, '')}/login`;
    const title = params.returnedForResubmission ? 'Assignment Returned for Resubmission' : 'Assignment Graded';
    const subject = `${OFFICIAL_SCHOOL_NAME} — ${title} (${params.assignmentTitle})`;
    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.recipientName)}</strong>,</p>
      <p>Coursework <strong>${this.escapeHtml(params.assignmentTitle)}</strong> for <strong>${this.escapeHtml(params.studentName)}</strong> has been updated:</p>
      <div style="background:#f8fafc;border-left:4px solid #0B1843;padding:12px 16px;margin:14px 0;border-radius:6px;">
        <p style="margin:0;"><strong>Result:</strong> ${this.escapeHtml(params.scoreLabel)}</p>
        ${params.feedback ? `<p style="margin:6px 0 0;"><strong>Feedback:</strong> ${this.escapeHtml(params.feedback)}</p>` : ''}
      </div>
      <p style="margin:18px 0;"><a href="${this.escapeHtml(portalUrl)}" style="background:#0B1843;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">Open Portal</a></p>
    `;
    return this.sendMail({
      to: params.toEmail,
      subject,
      text: `Dear ${params.recipientName},\n\n${title}: "${params.assignmentTitle}" for ${params.studentName} — ${params.scoreLabel}.${params.feedback ? ` Feedback: ${params.feedback}` : ''}`,
      html: this.wrapSchoolHtml({ sectionLabel: 'Assignments & Coursework', title, bodyHtml }),
      templateType: 'ASSIGNMENT_GRADED',
      dedupeKey: params.dedupeKey,
    });
  }

  async sendLeaveDecisionEmail(params: {
    toEmail: string;
    recipientName: string;
    leaveType: string;
    startDate: string;
    endDate: string;
    decision: 'Approved' | 'Rejected';
    reason?: string;
    dedupeKey: string;
  }): Promise<EmailDispatchResult> {
    const subject = `${OFFICIAL_SCHOOL_NAME} — Leave Request ${params.decision}`;
    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.recipientName)}</strong>,</p>
      <p>Your <strong>${this.escapeHtml(params.leaveType)}</strong> leave request (<strong>${this.escapeHtml(params.startDate)}</strong> to <strong>${this.escapeHtml(params.endDate)}</strong>) has been <strong>${this.escapeHtml(params.decision)}</strong>.</p>
      ${params.reason ? `<p><strong>Reason / Notes:</strong> ${this.escapeHtml(params.reason)}</p>` : ''}
    `;
    return this.sendMail({
      to: params.toEmail,
      subject,
      text: `Dear ${params.recipientName},\n\nYour ${params.leaveType} leave request (${params.startDate} to ${params.endDate}) was ${params.decision}.${params.reason ? ` Reason: ${params.reason}` : ''}`,
      html: this.wrapSchoolHtml({ sectionLabel: 'Human Resources', title: `Leave Request ${params.decision}`, bodyHtml }),
      templateType: 'LEAVE_DECISION',
      dedupeKey: params.dedupeKey,
    });
  }

  async sendBoardPackPublishedEmail(params: {
    toEmail: string;
    recipientName: string;
    quarterLabel: string;
    snapshotId: string;
  }): Promise<EmailDispatchResult> {
    const { webBaseUrl } = this.getSmtpConfig();
    const portalUrl = `${webBaseUrl.replace(/\/$/, '')}/login`;
    const subject = `${OFFICIAL_SCHOOL_NAME} — School Board Review Pack Published (${params.quarterLabel})`;
    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.recipientName)}</strong>,</p>
      <p>The School Board review pack for <strong>${this.escapeHtml(params.quarterLabel)}</strong> is now published and ready for governance review.</p>
      <p style="margin:18px 0;"><a href="${this.escapeHtml(portalUrl)}" style="background:#0B1843;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">Open Board Portal</a></p>
    `;
    return this.sendMail({
      to: params.toEmail,
      subject,
      text: `Dear ${params.recipientName},\n\nThe School Board review pack for ${params.quarterLabel} is available in the Board Portal: ${portalUrl}`,
      html: this.wrapSchoolHtml({ sectionLabel: 'School Board Governance', title: `Board Pack: ${params.quarterLabel}`, bodyHtml }),
      templateType: 'BOARD_PACK_PUBLISHED',
      dedupeKey: `board_pack_${params.snapshotId}_${params.toEmail.toLowerCase()}`,
    });
  }

  async sendNewsletterDoubleOptInEmail(params: {
    toEmail: string;
    confirmUrl: string;
    unsubscribeUrl: string;
  }): Promise<EmailDispatchResult> {
    const official = this.getOfficialEmail();
    const subject = `${OFFICIAL_SCHOOL_NAME} — Confirm Your Newsletter Subscription`;
    const text = [
      `Thank you for requesting updates from ${OFFICIAL_SCHOOL_NAME}.`,
      '',
      `Please confirm your subscription using this one-time link:`,
      params.confirmUrl,
      '',
      `If you did not request this, you can safely ignore this email or unsubscribe:`,
      params.unsubscribeUrl,
    ].join('\n');
    const bodyHtml = `
      <p>Thank you for requesting official bulletins and admissions updates from <strong>${this.escapeHtml(OFFICIAL_SCHOOL_NAME)}</strong>.</p>
      <p style="margin:20px 0;">
        <a href="${this.escapeHtml(params.confirmUrl)}" style="background:#0B1843;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:700;display:inline-block;">Confirm Subscription</a>
      </p>
      <p style="font-size:12px;color:#64748b;">Did not request this email? Ignore it or <a href="${this.escapeHtml(params.unsubscribeUrl)}" style="color:#0B1843;">unsubscribe immediately</a>.</p>
    `;
    return this.sendMail({
      to: params.toEmail,
      replyTo: official,
      subject,
      text,
      html: this.wrapSchoolHtml({
        sectionLabel: 'School Bulletins & Newsletter',
        title: 'Confirm Your Subscription',
        bodyHtml,
        contactEmail: official,
      }),
      templateType: 'NEWSLETTER_DOUBLE_OPT_IN',
      sensitiveCredential: true,
      dedupeKey: `newsletter_optin_${createHash('sha256').update(params.toEmail.trim().toLowerCase()).digest('hex').slice(0, 16)}`,
      dedupeWindowMs: 10 * 60_000,
    });
  }

  async sendHrDirectApplicantEmail(params: {
    toEmail: string;
    applicantName: string;
    applicationCode: string;
    vacancyTitle: string;
    subjectLine: string;
    messageBody: string;
    senderName?: string;
    trackingUrl: string;
  }): Promise<EmailDispatchResult> {
    const hrEmail = this.getHrRecruitmentEmail();
    const subject = `${OFFICIAL_SCHOOL_NAME} HR (${params.applicationCode}) — ${params.subjectLine}`;
    const text = [
      `Dear ${params.applicantName},`,
      '',
      `Regarding your application ${params.applicationCode} for "${params.vacancyTitle}":`,
      '',
      params.messageBody,
      '',
      params.senderName
        ? `Sent by: ${params.senderName} (${hrEmail})`
        : `${OFFICIAL_SCHOOL_NAME} Human Resources (${hrEmail})`,
      `Track your application: ${params.trackingUrl}`,
    ].join('\n');

    const formattedMessage = this.escapeHtml(params.messageBody).replace(/\n/g, '<br />');
    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.applicantName)}</strong>,</p>
      <p>Regarding your application <strong>${this.escapeHtml(params.applicationCode)}</strong> for <strong>${this.escapeHtml(params.vacancyTitle)}</strong>:</p>
      <div style="background:#f8fafc;border-left:4px solid #0B1843;padding:14px 16px;margin:16px 0;border-radius:4px;">
        <p style="margin:0;">${formattedMessage}</p>
      </div>
      ${params.senderName
        ? `<p style="font-size:13px;color:#475569;">Sent by <strong>${this.escapeHtml(params.senderName)}</strong> &middot; ${this.escapeHtml(OFFICIAL_SCHOOL_NAME)} HR</p>`
        : ''
      }
      <p style="margin:20px 0;"><a href="${this.escapeHtml(params.trackingUrl)}" style="background:#0B1843;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">View Application Tracker</a></p>
    `;

    return this.sendMail({
      to: params.toEmail,
      replyTo: hrEmail,
      fromName: `${OFFICIAL_SCHOOL_NAME} HR`,
      subject,
      text,
      html: this.wrapRecruitmentHtml({
        title: params.subjectLine,
        bodyHtml,
        hrContactEmail: hrEmail,
      }),
      templateType: 'HR_DIRECT_APPLICANT_EMAIL',
    });
  }
}
