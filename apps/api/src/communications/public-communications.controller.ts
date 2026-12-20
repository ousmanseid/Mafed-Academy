import {
  Body,
  Controller,
  HttpCode,
  HttpException,
  HttpStatus,
  Optional,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import * as crypto from 'node:crypto';
import { Errors } from '@mafed/shared';
import { PublicRoute } from '../auth/decorators/auth.decorators.js';
import { RateLimiterService } from '../common/guards/rate-limiter.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { IamMailerService, OFFICIAL_SCHOOL_EMAIL } from '../iam/iam-mailer.service.js';

@Controller('public')
export class PublicCommunicationsController {
  private readonly recentContactHashes = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly mailer?: IamMailerService,
    @Optional() private readonly rateLimiter?: RateLimiterService,
  ) {}

  @PublicRoute()
  @Post('contact')
  @HttpCode(HttpStatus.OK)
  async submitContactForm(
    @Body()
    body: {
      name?: string;
      email?: string;
      subject?: string;
      message?: string;
      website?: string;
    },
    @Req() req?: Request,
  ) {
    if (body?.website && String(body.website).trim().length > 0) {
      throw Errors.validation('Invalid inquiry submission detected.');
    }

    const cleanName = String(body?.name || '').trim();
    const cleanEmail = String(body?.email || '').trim().toLowerCase();
    const cleanSubject = String(body?.subject || '').trim() || 'Website Inquiry';
    const cleanMessage = String(body?.message || '').trim();

    if (cleanName.length < 2) {
      throw Errors.validation('Please provide your full name.');
    }
    if (!this.mailer?.isValidEmail(cleanEmail) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw Errors.validation('Please provide a valid email address.');
    }
    if (cleanSubject.length < 2) {
      throw Errors.validation('Please provide a subject or topic for your message.');
    }
    if (cleanMessage.length < 10) {
      throw Errors.validation('Please enter a message of at least 10 characters.');
    }

    const clientIp = req?.ip || 'unknown';
    const limit = this.rateLimiter?.checkLimit(`contact:${clientIp}:${cleanEmail}`, 5, 300);
    if (limit && !limit.isAllowed) {
      throw Errors.forbidden(
        'Too many inquiries submitted recently. Please wait a few minutes and try again.',
        'RATE_LIMIT_EXCEEDED',
      );
    }

    const dedupeHash = crypto
      .createHash('sha256')
      .update(`${cleanEmail}|${cleanSubject.toLowerCase()}|${cleanMessage}`)
      .digest('hex')
      .slice(0, 24);
    const dedupeKey = `contact.dedupe.${dedupeHash}`;
    const nowMs = Date.now();
    const lastSentAt = this.recentContactHashes.get(dedupeHash);
    if (lastSentAt && nowMs - lastSentAt < 10 * 60_000) {
      throw Errors.conflict(
        'A duplicate message with the same details was already submitted recently. Please wait a few minutes before resending.',
        'DUPLICATE_CONTACT_SUBMISSION',
      );
    }
    if (typeof (this.prisma as any).systemConfig?.findUnique === 'function') {
      const existingDedupe = await this.prisma.systemConfig.findUnique({ where: { key: dedupeKey } });
      const prevTs = Number((existingDedupe?.valueJson as any)?.submittedAtMs || 0);
      if (prevTs > 0 && nowMs - prevTs < 10 * 60_000) {
        throw Errors.conflict(
          'A duplicate message with the same details was already submitted recently. Please wait a few minutes before resending.',
          'DUPLICATE_CONTACT_SUBMISSION',
        );
      }
    }

    const destinationEmail = this.mailer?.getContactReceiverEmail() || OFFICIAL_SCHOOL_EMAIL;
    const referenceId = `INQ-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const inquiryKey = `contact.inquiry.${referenceId}`;

    if (typeof (this.prisma as any).systemConfig?.upsert === 'function') {
      await this.prisma.systemConfig.upsert({
        where: { key: inquiryKey },
        update: {
          valueJson: {
            referenceId,
            senderName: cleanName,
            senderEmail: cleanEmail,
            subject: cleanSubject,
            message: cleanMessage,
            destinationEmail,
            status: 'PendingEmail',
            submittedAt: new Date(nowMs).toISOString(),
          },
          category: 'ContactInquiries',
        },
        create: {
          key: inquiryKey,
          valueJson: {
            referenceId,
            senderName: cleanName,
            senderEmail: cleanEmail,
            subject: cleanSubject,
            message: cleanMessage,
            destinationEmail,
            status: 'PendingEmail',
            submittedAt: new Date(nowMs).toISOString(),
          },
          category: 'ContactInquiries',
        },
      });
    }

    await this.audit.log({
      entityType: 'ContactInquiry',
      entityId: referenceId,
      eventCategory: 'Communications',
      action: 'PUBLIC_CONTACT_INQUIRY',
      ipAddress: req?.ip,
      userAgent: req?.headers?.['user-agent'],
      afterState: {
        referenceId,
        senderName: cleanName,
        senderEmail: cleanEmail,
        subject: cleanSubject,
        destinationEmail,
      },
    });

    const mailResults = this.mailer
      ? await this.mailer.sendContactInquiryEmails({
          senderName: cleanName,
          senderEmail: cleanEmail,
          subjectLine: cleanSubject,
          message: cleanMessage,
          referenceId,
        })
      : {
          inboxResult: { sent: false, status: 'SMTP_NOT_CONFIGURED' as const, error: 'Mailer unavailable' },
          confirmationResult: { sent: false, status: 'SMTP_NOT_CONFIGURED' as const, error: 'Mailer unavailable' },
        };

    if (!mailResults.inboxResult.sent) {
      if (typeof (this.prisma as any).systemConfig?.upsert === 'function') {
        await this.prisma.systemConfig.upsert({
          where: { key: inquiryKey },
          update: {
            valueJson: {
              referenceId,
              senderName: cleanName,
              senderEmail: cleanEmail,
              subject: cleanSubject,
              message: cleanMessage,
              destinationEmail,
              status: 'EmailDeliveryFailed',
              emailError: mailResults.inboxResult.error || mailResults.inboxResult.status,
              submittedAt: new Date(nowMs).toISOString(),
            },
            category: 'ContactInquiries',
          },
          create: {
            key: inquiryKey,
            valueJson: {
              referenceId,
              senderName: cleanName,
              senderEmail: cleanEmail,
              subject: cleanSubject,
              message: cleanMessage,
              destinationEmail,
              status: 'EmailDeliveryFailed',
              emailError: mailResults.inboxResult.error || mailResults.inboxResult.status,
              submittedAt: new Date(nowMs).toISOString(),
            },
            category: 'ContactInquiries',
          },
        });
      }

      throw new HttpException(
        {
          success: false,
          code: 'EMAIL_DELIVERY_FAILED',
          referenceId,
          destinationEmail,
          inboxEmailSent: false,
          emailStatus: mailResults.inboxResult.status,
          emailError: mailResults.inboxResult.error || mailResults.inboxResult.status,
          message: `We could not deliver your inquiry to ${destinationEmail} (${mailResults.inboxResult.error || mailResults.inboxResult.status}). Please retry or write directly to ${destinationEmail}.`,
        },
        HttpStatus.BAD_GATEWAY,
      );
    }

    this.recentContactHashes.set(dedupeHash, nowMs);
    if (this.recentContactHashes.size > 500) {
      for (const [k, ts] of this.recentContactHashes) {
        if (nowMs - ts > 10 * 60_000) this.recentContactHashes.delete(k);
      }
    }

    if (typeof (this.prisma as any).systemConfig?.upsert === 'function') {
      await Promise.all([
        this.prisma.systemConfig.upsert({
          where: { key: inquiryKey },
          update: {
            valueJson: {
              referenceId,
              senderName: cleanName,
              senderEmail: cleanEmail,
              subject: cleanSubject,
              message: cleanMessage,
              destinationEmail,
              status: 'Delivered',
              messageId: mailResults.inboxResult.messageId || null,
              submittedAt: new Date(nowMs).toISOString(),
            },
            category: 'ContactInquiries',
          },
          create: {
            key: inquiryKey,
            valueJson: {
              referenceId,
              senderName: cleanName,
              senderEmail: cleanEmail,
              subject: cleanSubject,
              message: cleanMessage,
              destinationEmail,
              status: 'Delivered',
              messageId: mailResults.inboxResult.messageId || null,
              submittedAt: new Date(nowMs).toISOString(),
            },
            category: 'ContactInquiries',
          },
        }),
        this.prisma.systemConfig.upsert({
          where: { key: dedupeKey },
          update: {
            valueJson: { submittedAtMs: nowMs, referenceId },
            category: 'ContactDedupe',
          },
          create: {
            key: dedupeKey,
            valueJson: { submittedAtMs: nowMs, referenceId },
            category: 'ContactDedupe',
          },
        }),
      ]);
    }

    return {
      success: true,
      referenceId,
      destinationEmail,
      inboxEmailSent: mailResults.inboxResult.sent,
      confirmationEmailSent: mailResults.confirmationResult.sent,
      emailStatus: mailResults.inboxResult.status,
      emailError: mailResults.confirmationResult.error || null,
      message: mailResults.confirmationResult.sent
        ? `Inquiry ${referenceId} delivered to ${destinationEmail}. Confirmation accepted for ${cleanEmail}.`
        : `Inquiry ${referenceId} delivered to ${destinationEmail}, though an automated confirmation copy could not be sent to ${cleanEmail}.`,
    };
  }

  @PublicRoute()
  @Post('newsletter')
  @HttpCode(HttpStatus.OK)
  async subscribeNewsletter(
    @Body() body: { email?: string },
    @Req() req?: Request,
  ) {
    const cleanEmail = String(body?.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw Errors.validation('Please provide a valid email address.');
    }

    const clientIp = req?.ip || 'unknown';
    const limit = this.rateLimiter?.checkLimit(`newsletter:${clientIp}:${cleanEmail}`, 5, 300);
    if (limit && !limit.isAllowed) {
      throw Errors.forbidden(
        'Too many subscription attempts recently. Please wait a few minutes and try again.',
        'RATE_LIMIT_EXCEEDED',
      );
    }

    const subKey = `newsletter.sub.${crypto.createHash('sha256').update(cleanEmail).digest('hex').slice(0, 24)}`;
    if (typeof (this.prisma as any).systemConfig?.findUnique === 'function') {
      const existing = await this.prisma.systemConfig.findUnique({ where: { key: subKey } });
      if ((existing?.valueJson as any)?.status === 'Active') {
        throw Errors.conflict(
          'This email address is already subscribed to Mafed Academy newsletter updates.',
          'NEWSLETTER_ALREADY_SUBSCRIBED',
        );
      }
    }

    const officialEmail = this.mailer?.getOfficialEmail() || OFFICIAL_SCHOOL_EMAIL;
    const mailResult = this.mailer
      ? await this.mailer.sendNewsletterConfirmationEmail({ toEmail: cleanEmail })
      : { sent: false, status: 'SMTP_NOT_CONFIGURED' as const, error: 'Mailer unavailable' };

    if (!mailResult.sent) {
      throw new HttpException(
        {
          success: false,
          code: 'NEWSLETTER_EMAIL_FAILED',
          email: cleanEmail,
          emailSent: false,
          emailStatus: mailResult.status,
          emailError: mailResult.error || mailResult.status,
          message: `We could not verify email delivery to ${cleanEmail} (${mailResult.error || mailResult.status}). Subscription was not completed. Please email ${officialEmail} directly.`,
        },
        HttpStatus.BAD_GATEWAY,
      );
    }

    await this.prisma.systemConfig.upsert({
      where: { key: subKey },
      update: {
        valueJson: {
          email: cleanEmail,
          subscribedAt: new Date().toISOString(),
          status: 'Active',
          confirmationMessageId: mailResult.messageId || null,
        },
        category: 'Communications',
      },
      create: {
        key: subKey,
        valueJson: {
          email: cleanEmail,
          subscribedAt: new Date().toISOString(),
          status: 'Active',
          confirmationMessageId: mailResult.messageId || null,
        },
        category: 'Communications',
      },
    });

    await this.audit.log({
      entityType: 'NewsletterSubscription',
      entityId: cleanEmail,
      eventCategory: 'Communications',
      action: 'NEWSLETTER_SUBSCRIBED',
      ipAddress: req?.ip,
      userAgent: req?.headers?.['user-agent'],
      afterState: { email: cleanEmail, messageId: mailResult.messageId || null },
    });

    // Notify official school desk asynchronously if helper is present (non-blocking)
    if (typeof (this.mailer as any)?.sendNewsletterOfficeNotification === 'function') {
      await (this.mailer as any).sendNewsletterOfficeNotification({ subscriberEmail: cleanEmail }).catch(() => {});
    }

    return {
      success: true,
      email: cleanEmail,
      emailSent: mailResult.sent,
      emailStatus: mailResult.status,
      emailError: null,
      message: `Subscribed ${cleanEmail}. Confirmation email sent from ${officialEmail}.`,
    };
  }
}
