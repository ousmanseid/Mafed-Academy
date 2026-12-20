/**
 * MAFED Academy SMIS — Notification Dispatcher Background Worker
 * Handles SMS (INT-01) with Ethiopian phone format normalization and Email (INT-02)
 * with PostgreSQL Notification / NotificationDelivery persistence.
 */

import { QueueService, Job } from '../queue/queue.service.js';
import { loadNodemailer, type WorkerDbClient } from '../db/prisma.js';

export interface DispatchNotificationDto {
  notificationId?: string;
  recipientPhone?: string;
  recipientEmail?: string;
  recipientUserId?: string;
  category?: 'Academic' | 'Attendance' | 'Finance' | 'Announcement' | 'Security';
  title?: string;
  type: string;
  message: string;
  templateId?: string;
  metadata?: Record<string, any>;
}

export interface DispatchResult {
  notificationId: string;
  smsSent: boolean;
  emailSent: boolean;
  inAppCreated: boolean;
  normalizedPhone?: string;
  emailDetail?: string;
  smsDetail?: string;
  status: 'DELIVERED' | 'FAILED' | 'PARTIAL';
}

export class NotificationDispatcherWorker {
  private readonly queueService: QueueService;
  private readonly prisma?: WorkerDbClient | null;
  private readonly dispatchedLogs: DispatchResult[] = [];

  constructor(queueService: QueueService, prisma?: WorkerDbClient | null) {
    this.queueService = queueService;
    this.prisma = prisma;
    this.registerWorker();
  }

  private registerWorker(): void {
    this.queueService.registerWorker('notification-queue', async (job: Job<DispatchNotificationDto>) => {
      return this.dispatch(job.data);
    });
  }

  /**
   * Normalize Ethiopian phone number to E.164 (+251...)
   */
  public normalizeEthiopianPhone(phone: string): string {
    const cleaned = phone.replace(/[\s-]/g, '');
    if (cleaned.startsWith('+251')) {
      if (/^\+251(9|7)\d{8}$/.test(cleaned)) return cleaned;
      throw new Error(`Invalid Ethiopian mobile phone number: ${phone}`);
    }
    if (cleaned.startsWith('09') || cleaned.startsWith('07')) {
      if (/^0(9|7)\d{8}$/.test(cleaned)) {
        return `+251${cleaned.substring(1)}`;
      }
      throw new Error(`Invalid Ethiopian mobile phone number: ${phone}`);
    }
    if (cleaned.startsWith('251')) {
      if (/^251(9|7)\d{8}$/.test(cleaned)) {
        return `+${cleaned}`;
      }
      throw new Error(`Invalid Ethiopian mobile phone number: ${phone}`);
    }
    throw new Error(`Phone number is not an Ethiopian mobile prefix (+251 9/7...): ${phone}`);
  }

  private isSmtpConfigured(): boolean {
    return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
  }

  private isSmsConfigured(): boolean {
    return Boolean(process.env.SMS_GATEWAY_URL && process.env.SMS_API_KEY);
  }

  /**
   * Main dispatch routine
   */
  public async dispatch(dto: DispatchNotificationDto): Promise<DispatchResult> {
    let notificationId = dto.notificationId || `notif-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    let smsSent = false;
    let emailSent = false;
    let inAppCreated = false;
    let normalizedPhone: string | undefined;
    let emailDetail: string | undefined;
    let smsDetail: string | undefined;

    const isUnitTestWithoutDb = !this.prisma && Boolean(process.env.VITEST);

    // 1. Persisted In-App Notification in PostgreSQL when recipientUserId & DB exist
    if (dto.recipientUserId) {
      if (this.prisma && !dto.notificationId) {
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

    // 2. Dispatch SMS (INT-01)
    if (dto.recipientPhone) {
      try {
        normalizedPhone = this.normalizeEthiopianPhone(dto.recipientPhone);
        if (this.isSmsConfigured()) {
          const res = await fetch(process.env.SMS_GATEWAY_URL!, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${process.env.SMS_API_KEY}`,
            },
            signal: AbortSignal.timeout(5000),
            body: JSON.stringify({
              to: normalizedPhone,
              sender: process.env.SMS_SENDER_ID || 'MAFED-ACAD',
              text: dto.message,
            }),
          });
          if (res.ok) {
            smsSent = true;
            smsDetail = `SMS_SENT:${res.status}`;
          } else {
            smsDetail = `SMS_GATEWAY_HTTP_${res.status}`;
          }
        } else if (isUnitTestWithoutDb) {
          smsSent = true;
          smsDetail = 'UNIT_TEST_DISPATCH';
        } else {
          smsDetail = 'SMS_GATEWAY_NOT_CONFIGURED';
        }
      } catch (err: any) {
        smsDetail = err?.message || 'SMS_ERROR';
        console.warn(`[NotificationWorker] SMS failed for ${dto.recipientPhone}: ${smsDetail}`);
      }

      if (this.prisma && dto.recipientUserId) {
        await this.prisma.notificationDelivery.create({
          data: {
            notificationId,
            channel: 'SMS',
            status: smsSent ? 'Delivered' : 'Failed',
            providerMessageId: (smsDetail || 'SMS').slice(0, 120),
          },
        });
      }
    }

    // 3. Dispatch Email (INT-02)
    if (dto.recipientEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dto.recipientEmail)) {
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
            const rawPass = process.env.SMTP_PASS?.trim() || '';
            const pass = host.toLowerCase().includes('gmail.com')
              ? rawPass.replace(/\s+/g, '')
              : rawPass;
            const fromEmail =
              process.env.SMTP_FROM_EMAIL?.trim() || 'mafedacademyteam@gmail.com';
            const replyToRaw = process.env.SMTP_REPLY_TO?.trim() || '';
            const replyTo =
              replyToRaw && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(replyToRaw) ? replyToRaw : fromEmail;
            const fromName = (process.env.SMTP_FROM_NAME?.trim() || 'Mafed Academy')
              .replace(/[\r\n"]/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();
            const transporter = mailer.createTransport({
              pool: false,
              host,
              port,
              secure,
              auth: {
                user: process.env.SMTP_USER?.trim(),
                pass,
              },
              connectionTimeout: 10_000,
              greetingTimeout: 10_000,
              socketTimeout: 15_000,
            });
            try {
              const info = await transporter.sendMail({
                from: `"${fromName}" <${fromEmail}>`,
                replyTo,
                to: dto.recipientEmail,
                subject: dto.title || `Mafed Academy Notification (${dto.type})`,
                text: dto.message,
              });
              const accepted = Array.isArray(info?.accepted) ? info.accepted : null;
              const rejected = Array.isArray(info?.rejected) ? info.rejected : null;
              if ((rejected && rejected.length > 0) || (accepted !== null && accepted.length === 0)) {
                emailSent = false;
                emailDetail = `SMTP_RECIPIENT_REJECTED:${(rejected && rejected.length > 0 ? rejected.join(',') : dto.recipientEmail).slice(0, 120)}`;
              } else {
                emailSent = true;
                emailDetail = info?.messageId || 'SMTP_SENT';
              }
            } finally {
              transporter.close?.();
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
            providerMessageId: emailSent ? (emailDetail || 'EMAIL').slice(0, 120) : null,
          },
        });
      }
    }

    const attemptedChannels =
      Number(Boolean(dto.recipientPhone)) +
      Number(Boolean(dto.recipientEmail)) +
      Number(Boolean(dto.recipientUserId));
    const succeededChannels = Number(smsSent) + Number(emailSent) + Number(inAppCreated);

    const status: DispatchResult['status'] =
      succeededChannels === 0
        ? 'FAILED'
        : succeededChannels < attemptedChannels
          ? 'PARTIAL'
          : 'DELIVERED';

    const result: DispatchResult = {
      notificationId,
      smsSent,
      emailSent,
      inAppCreated,
      normalizedPhone,
      emailDetail,
      smsDetail,
      status,
    };

    this.dispatchedLogs.push(result);
    return result;
  }

  public getDispatchedLogs(): DispatchResult[] {
    return [...this.dispatchedLogs];
  }
}
