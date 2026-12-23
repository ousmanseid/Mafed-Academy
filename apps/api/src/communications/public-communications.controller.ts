import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Optional,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { resolvePublicWebBaseUrl } from '../common/public-web-url.js';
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
  ) { }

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
              confirmationMessageId: mailResults.confirmationResult.messageId || null,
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
              confirmationMessageId: mailResults.confirmationResult.messageId || null,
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
        return {
          success: true,
          email: cleanEmail,
          status: 'Active',
          emailSent: false,
          emailStatus: 'ALREADY_SUBSCRIBED',
          emailError: null,
          message: 'If this address is not yet subscribed, a confirmation link has been sent.',
        };
      }
    }

    const officialEmail = this.mailer?.getOfficialEmail() || OFFICIAL_SCHOOL_EMAIL;
    const confirmToken = crypto.randomBytes(24).toString('base64url');
    const unsubscribeToken = crypto.randomBytes(24).toString('base64url');
    const confirmTokenHash = crypto.createHash('sha256').update(confirmToken).digest('hex');
    const unsubscribeTokenHash = crypto.createHash('sha256').update(unsubscribeToken).digest('hex');
    const publicBase = resolvePublicWebBaseUrl().url;
    const confirmUrl = `${publicBase}/api/v1/public/newsletter/confirm?token=${encodeURIComponent(confirmToken)}&ref=${encodeURIComponent(subKey)}`;
    const unsubscribeUrl = `${publicBase}/api/v1/public/newsletter/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}&ref=${encodeURIComponent(subKey)}`;

    const mailResult = this.mailer
      ? typeof (this.mailer as any).sendNewsletterDoubleOptInEmail === 'function'
        ? await (this.mailer as any).sendNewsletterDoubleOptInEmail({ toEmail: cleanEmail, confirmUrl, unsubscribeUrl })
        : await this.mailer.sendNewsletterConfirmationEmail({ toEmail: cleanEmail })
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

    const record = {
      email: cleanEmail,
      requestedAt: new Date().toISOString(),
      status: 'PendingConfirmation',
      confirmTokenHash,
      unsubscribeTokenHash,
      confirmationMessageId: mailResult.messageId || null,
    };
    await this.prisma.systemConfig.upsert({
      where: { key: subKey },
      update: { valueJson: record, category: 'Communications' },
      create: { key: subKey, valueJson: record, category: 'Communications' },
    });

    await this.audit.log({
      entityType: 'NewsletterSubscription',
      entityId: cleanEmail,
      eventCategory: 'Communications',
      action: 'NEWSLETTER_CONFIRMATION_SENT',
      ipAddress: req?.ip,
      userAgent: req?.headers?.['user-agent'],
      afterState: { email: cleanEmail, status: 'PendingConfirmation', messageId: mailResult.messageId || null },
    });

    return {
      success: true,
      email: cleanEmail,
      status: 'PendingConfirmation',
      emailSent: mailResult.sent,
      emailStatus: mailResult.status,
      emailError: null,
      message: `Confirmation link sent to ${cleanEmail}. Please click the link in your email to activate your subscription.`,
    };
  }

  @PublicRoute()
  @Get('newsletter/confirm')
  @HttpCode(HttpStatus.OK)
  async confirmNewsletter(@Query('token') token?: string, @Query('ref') ref?: string) {
    const cleanToken = String(token || '').trim();
    const cleanRef = String(ref || '').trim();
    if (cleanToken.length < 16 || !/^newsletter\.sub\.[a-f0-9]{24}$/.test(cleanRef)) {
      throw Errors.validation('Invalid confirmation link.');
    }
    const existing = await this.prisma.systemConfig.findUnique({ where: { key: cleanRef } });
    const val = (existing?.valueJson as Record<string, any> | null) ?? null;
    if (!val) throw Errors.notFound('Newsletter subscription request not found.');
    if (val.status === 'Active') {
      return { success: true, status: 'Active', message: 'Your Mafed Academy newsletter subscription is already confirmed.' };
    }
    const tokenHash = crypto.createHash('sha256').update(cleanToken).digest('hex');
    if (val.confirmTokenHash !== tokenHash) {
      throw Errors.forbidden('Invalid or expired confirmation link.');
    }
    const nowIso = new Date().toISOString();
    await this.prisma.systemConfig.upsert({
      where: { key: cleanRef },
      update: { valueJson: { ...val, status: 'Active', confirmedAt: nowIso, confirmTokenHash: null }, category: 'Communications' },
      create: { key: cleanRef, valueJson: { ...val, status: 'Active', confirmedAt: nowIso, confirmTokenHash: null }, category: 'Communications' },
    });
    await this.audit.log({
      entityType: 'NewsletterSubscription',
      entityId: String(val.email || cleanRef),
      eventCategory: 'Communications',
      action: 'NEWSLETTER_CONFIRMED',
      afterState: { email: val.email, status: 'Active' },
    });
    if (typeof (this.mailer as any)?.sendNewsletterOfficeNotification === 'function' && val.email) {
      void (this.mailer as any).sendNewsletterOfficeNotification({ subscriberEmail: String(val.email) }).catch(() => { });
    }
    return { success: true, status: 'Active', message: 'Subscription confirmed. Thank you for subscribing to Mafed Academy updates.' };
  }

  @PublicRoute()
  @Get('newsletter/unsubscribe')
  @HttpCode(HttpStatus.OK)
  async unsubscribeNewsletter(@Query('token') token?: string, @Query('ref') ref?: string) {
    const cleanToken = String(token || '').trim();
    const cleanRef = String(ref || '').trim();
    if (cleanToken.length < 16 || !/^newsletter\.sub\.[a-f0-9]{24}$/.test(cleanRef)) {
      throw Errors.validation('Invalid unsubscribe link.');
    }
    const existing = await this.prisma.systemConfig.findUnique({ where: { key: cleanRef } });
    const val = (existing?.valueJson as Record<string, any> | null) ?? null;
    if (!val) throw Errors.notFound('Newsletter subscription not found.');
    const tokenHash = crypto.createHash('sha256').update(cleanToken).digest('hex');
    if (val.unsubscribeTokenHash !== tokenHash) {
      throw Errors.forbidden('Invalid unsubscribe link.');
    }
    await this.prisma.systemConfig.upsert({
      where: { key: cleanRef },
      update: { valueJson: { ...val, status: 'Unsubscribed', unsubscribedAt: new Date().toISOString() }, category: 'Communications' },
      create: { key: cleanRef, valueJson: { ...val, status: 'Unsubscribed', unsubscribedAt: new Date().toISOString() }, category: 'Communications' },
    });
    await this.audit.log({
      entityType: 'NewsletterSubscription',
      entityId: String(val.email || cleanRef),
      eventCategory: 'Communications',
      action: 'NEWSLETTER_UNSUBSCRIBED',
      afterState: { email: val.email, status: 'Unsubscribed' },
    });
    return { success: true, status: 'Unsubscribed', message: 'You have been unsubscribed from Mafed Academy newsletter updates.' };
  }
}
