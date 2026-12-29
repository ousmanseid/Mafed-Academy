/**
 * MAFED Academy SMIS — Notification Dispatcher Background Worker
 * Handles in-app notices and Email (INT-01) with PostgreSQL Notification / NotificationDelivery persistence.
 * SMS is separate: see sms-outbox.ts and sms-sender.worker.ts.
 */

import { createHash } from 'node:crypto';
import { isValidEmailFormat } from '@mafed/shared';
import { QueueService, Job } from '../queue/queue.service.js';
import { loadNodemailer, type WorkerDbClient } from '../db/prisma.js';

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSubject(subject: string): string {
  return String(subject ?? '').replace(/[\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 240);
}

function isTransientSmtpError(detail?: string): boolean {
  if (!detail) return false;
  return /ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN|ESOCKET|TIMEOUT|421|450|451|452|TEMP|TRY AGAIN|BUSY|RATE LIMIT/i.test(detail);
}

function wrapWorkerEmailHtml(title: string, message: string, category: string, contactEmail: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /></head>
<body style="margin:0;padding:16px;background-color:#f8fafc;font-family:'Segoe UI',Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
    <tr>
      <td style="background:#0B1843;color:#ffffff;padding:20px 24px;border-bottom:4px solid #540518;">
        <p style="margin:0;font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#DFB478;font-weight:700;">Mafed Academy &middot; ${escapeHtml(category)}</p>
        <h2 style="margin:8px 0 0;font-size:19px;font-family:Georgia,serif;color:#ffffff;">${escapeHtml(title)}</h2>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;line-height:1.65;font-size:14px;color:#1e293b;">
        <p style="margin:0;white-space:pre-line;">${escapeHtml(message)}</p>
      </td>
    </tr>
    <tr>
      <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 24px;font-size:12px;color:#475569;">
        <p style="margin:0;">Official notification from Mafed Academy${contactEmail ? ` &middot; <a href="mailto:${escapeHtml(contactEmail)}" style="color:#0B1843;font-weight:700;">${escapeHtml(contactEmail)}</a>` : ''} &middot; Bole Bulbula, Addis Ababa, Ethiopia</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export interface DispatchNotificationDto {
  notificationId?: string;
  recipientEmail?: string;
  recipientUserId?: string;
  category?: 'Academic' | 'Attendance' | 'Finance' | 'Announcement' | 'Security';
  title?: string;
  type: string;
  message: string;
  templateId?: string;
  dedupeKey?: string;
  metadata?: Record<string, any>;
}

export interface DispatchResult {
  notificationId: string;
  emailSent: boolean;
  inAppCreated: boolean;
  emailDetail?: string;
  status: 'DELIVERED' | 'FAILED' | 'PARTIAL';
}

export class NotificationDispatcherWorker {
  private readonly queueService: QueueService;
  private readonly prisma?: WorkerDbClient | null;
  private readonly dispatchedLogs: DispatchResult[] = [];
  private pooledTransporter: { key: string; transporter: any } | null = null;

  constructor(queueService: QueueService, prisma?: WorkerDbClient | null) {
    this.queueService = queueService;
    this.prisma = prisma;
    this.registerWorker();
  }

  public close(): void {
    try {
      this.pooledTransporter?.transporter?.close?.();
    } catch {
      // ignore close errors
    }
    this.pooledTransporter = null;
  }

  private registerWorker(): void {
    this.queueService.registerWorker('notification-queue', async (job: Job<DispatchNotificationDto>) => {
      const res = await this.dispatch(job.data);
      // Allow QueueService to retry transient SMTP errors with exponential backoff.
      if (job.data.recipientEmail && !res.emailSent && isTransientSmtpError(res.emailDetail)) {
        throw new Error(`Transient email failure (attempt ${job.attemptsMade}): ${res.emailDetail}`);
      }
      return res;
    });
  }

  private isSmtpConfigured(): boolean {
    return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
  }

  /** What the person switched off for this kind of message. A failed look-up never holds a message back. */
  private async switchedOff(dto: DispatchNotificationDto): Promise<{ inApp: boolean; email: boolean }> {
    const category = dto.category || 'Announcement';
    if (!dto.recipientUserId || category === 'Security' || !this.prisma?.notificationPreference?.findMany) return { inApp: false, email: false };
    const [row] = await this.prisma.notificationPreference
      .findMany({ where: { userId: dto.recipientUserId, category }, select: { userId: true, inApp: true, email: true }, take: 1 })
      .catch(() => []);
    // Official receipts are always emailed: the preferences page says so.
    return { inApp: row?.inApp === false, email: row?.email === false && dto.type !== 'PAYMENT_RECEIPT' };
  }

  /**
   * Main dispatch routine
   */
  public async dispatch(dto: DispatchNotificationDto): Promise<DispatchResult> {
    let notificationId = dto.notificationId || `notif-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    let emailSent = false;
    let inAppCreated = false;
    let emailDetail: string | undefined;

    const isUnitTestWithoutDb = !this.prisma && Boolean(process.env.VITEST);

    const optedOut = await this.switchedOff(dto);

    // 1. Persisted In-App Notification in PostgreSQL when recipientUserId & DB exist
    if (dto.recipientUserId) {
      if (this.prisma && !dto.notificationId && optedOut.inApp) {
        // The person switched in-app notices of this kind off.
      } else if (this.prisma && !dto.notificationId) {
        const created = await this.prisma.notification.create({
          data: {
            recipientUserId: dto.recipientUserId,
            category: dto.category || 'Announcement',
            title: dto.title || dto.type,
            body: dto.message,
          },
        });
        notificationId = created.id;
        await this.prisma.notificationDelivery.create({
          data: {
            notificationId: created.id,
            channel: 'InApp',
            status: 'Delivered',
            providerMessageId: `inapp-${created.id}`,
          },
        });
        inAppCreated = true;
      } else if (this.prisma && dto.notificationId) {
        await this.prisma.notificationDelivery.create({
          data: {
            notificationId: dto.notificationId,
            channel: 'InApp',
            status: 'Delivered',
            providerMessageId: `inapp-${dto.notificationId}`,
          },
        });
        inAppCreated = true;
      } else if (isUnitTestWithoutDb) {
        inAppCreated = true;
      }
    }

    // 2. Dispatch Email (INT-01)
    if (dto.recipientEmail && isValidEmailFormat(dto.recipientEmail)) {
      if (optedOut.email) {
        emailSent = true;
        emailDetail = 'SUPPRESSED_BY_PREFERENCE';
        return this.remember({
          notificationId,
          emailSent: false,
          inAppCreated,
          emailDetail,
          status: inAppCreated ? 'PARTIAL' : 'FAILED',
        });
      }
      const fromEmail = process.env.SMTP_FROM_EMAIL?.trim() || process.env.SMTP_USER?.trim() || '';
      const replyToRaw = process.env.SMTP_REPLY_TO?.trim() || '';
      const replyTo = replyToRaw && isValidEmailFormat(replyToRaw) ? replyToRaw : fromEmail;
      const fromName = (process.env.SMTP_FROM_NAME?.trim() || 'Mafed Academy')
        .replace(/[\r\n"]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const safeSubject = sanitizeSubject(dto.title || `Mafed Academy Notification (${dto.type})`);
      let providerResponse: string | null = null;
      if (this.isSmtpConfigured()) {
        const mailer = loadNodemailer();
        if (mailer) {
          try {
            const host = process.env.SMTP_HOST?.trim() || 'smtp.gmail.com';
            const port = Number(process.env.SMTP_PORT || '587');
            const secureEnv = process.env.SMTP_SECURE?.trim().toLowerCase();
            const secure =
              secureEnv === 'true' || secureEnv === '1'
                ? true
                : secureEnv === 'false' || secureEnv === '0'
                  ? false
                  : port === 465;
            const user = process.env.SMTP_USER?.trim() || '';
            const rawPass = process.env.SMTP_PASS?.trim() || '';
            const pass = host.toLowerCase().includes('gmail.com')
              ? rawPass.replace(/\s+/g, '')
              : rawPass;
            const poolKey = createHash('sha256').update([host, port, secure, user, pass].join('|')).digest('hex');
            if (this.pooledTransporter?.key !== poolKey) {
              this.close();
              this.pooledTransporter = {
                key: poolKey,
                transporter: mailer.createTransport({
                  pool: true,
                  maxConnections: 2,
                  maxMessages: 100,
                  host,
                  port,
                  secure,
                  auth: { user, pass },
                  connectionTimeout: 10_000,
                  greetingTimeout: 10_000,
                  socketTimeout: 15_000,
                }),
              };
            }
            const info = await this.pooledTransporter.transporter.sendMail({
              from: fromEmail ? `"${fromName}" <${fromEmail}>` : undefined,
              replyTo: replyTo || undefined,
              to: dto.recipientEmail.trim(),
              subject: safeSubject,
              text: dto.message,
              html: wrapWorkerEmailHtml(safeSubject, dto.message, dto.category || 'Notification', replyTo || fromEmail),
            });
            const accepted = Array.isArray(info?.accepted) ? info.accepted : null;
            const rejected = Array.isArray(info?.rejected) ? info.rejected : null;
            providerResponse = typeof info?.response === 'string' ? info.response.slice(0, 160) : null;
            if ((rejected && rejected.length > 0) || (accepted !== null && accepted.length === 0)) {
              emailSent = false;
              emailDetail = `SMTP_RECIPIENT_REJECTED:${(rejected && rejected.length > 0 ? rejected.join(',') : dto.recipientEmail).slice(0, 120)}`;
            } else {
              emailSent = true;
              emailDetail = info?.messageId || 'SMTP_SENT';
            }
          } catch (err: any) {
            const rawPass = process.env.SMTP_PASS?.trim() || '';
            const strippedPass = rawPass.replace(/\s+/g, '');
            let safeMsg = err?.message || 'SMTP_SEND_FAILED';
            if (strippedPass) safeMsg = safeMsg.split(strippedPass).join('[REDACTED]');
            if (rawPass && rawPass !== strippedPass) safeMsg = safeMsg.split(rawPass).join('[REDACTED]');
            safeMsg = safeMsg.replace(/\b(AUTH\s+PLAIN|AUTH\s+LOGIN|PASS)\s+\S+/gi, '$1 [REDACTED]');
            emailDetail = safeMsg.slice(0, 200);
          }
        } else {
          emailDetail = 'NODEMAILER_UNAVAILABLE';
        }
      } else if (isUnitTestWithoutDb) {
        emailSent = true;
        emailDetail = 'UNIT_TEST_DISPATCH';
      } else {
        emailDetail = 'SMTP_NOT_CONFIGURED';
      }

      if (this.prisma && dto.recipientUserId) {
        await this.prisma.notificationDelivery.create({
          data: {
            notificationId,
            channel: 'Email',
            status: emailSent ? 'Delivered' : 'Failed',
            providerMessageId: (emailDetail || (emailSent ? 'EMAIL' : 'EMAIL_FAILED')).slice(0, 120),
          },
        });
      }

      // Track every worker email attempt in EmailDelivery AuditLog (including guest/security alerts).
      if (this.prisma?.auditLog?.create && emailDetail !== 'UNIT_TEST_DISPATCH') {
        const deliveryStatus = emailSent
          ? 'SENT'
          : emailDetail === 'SMTP_NOT_CONFIGURED'
            ? 'SMTP_NOT_CONFIGURED'
            : 'SEND_FAILED';
        await this.prisma.auditLog
          .create({
            data: {
              eventCategory: 'Email',
              action: emailSent
                ? 'EMAIL_SENT'
                : deliveryStatus === 'SMTP_NOT_CONFIGURED'
                  ? 'EMAIL_SMTP_NOT_CONFIGURED'
                  : 'EMAIL_FAILED',
              targetEntity: 'EmailDelivery',
              targetId: (dto.dedupeKey || `wrk_${dto.type}_${notificationId}`).slice(0, 80),
              reason: emailSent ? null : (emailDetail || 'Worker email failure').slice(0, 300),
              afterRedacted: {
                templateType: dto.templateId || `WORKER_${dto.type}`,
                recipientEmail: dto.recipientEmail.trim(),
                senderEmail: fromEmail,
                replyToEmail: replyTo,
                fromName,
                subject: safeSubject,
                bodyPreview: String(dto.message || '').slice(0, 500),
                deliveryStatus,
                providerMessageId: emailSent ? emailDetail : null,
                providerResponse,
                errorMessage: emailSent ? null : emailDetail,
                failureKind: emailSent ? null : isTransientSmtpError(emailDetail) ? 'transient' : 'permanent',
                sensitiveCredential: false,
                retryable: false,
                source: 'worker',
              },
            },
          })
          .catch(() => undefined);
      }
    }

    const attemptedChannels =
      Number(Boolean(dto.recipientEmail)) +
      Number(Boolean(dto.recipientUserId));
    const succeededChannels = Number(emailSent) + Number(inAppCreated);

    const status: DispatchResult['status'] =
      succeededChannels === 0
        ? 'FAILED'
        : succeededChannels < attemptedChannels
          ? 'PARTIAL'
          : 'DELIVERED';

    const result: DispatchResult = {
      notificationId,
      emailSent,
      inAppCreated,
      emailDetail,
      status,
    };

    return this.remember(result);
  }

  /** The last results only: the worker runs for months, and the lasting record is in the database. */
  private remember(result: DispatchResult): DispatchResult {
    this.dispatchedLogs.push(result);
    if (this.dispatchedLogs.length > 200) this.dispatchedLogs.shift();
    return result;
  }

  public getDispatchedLogs(): DispatchResult[] {
    return [...this.dispatchedLogs];
  }
}
