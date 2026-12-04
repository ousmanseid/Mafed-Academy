import { Body, Controller, HttpCode, HttpStatus, Optional, Post, Req } from '@nestjs/common';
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
    },
    @Req() req?: Request,
  ) {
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

    const referenceId = `INQ-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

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
        destinationEmail: this.mailer?.getContactReceiverEmail() || OFFICIAL_SCHOOL_EMAIL,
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

    return {
      success: true,
      referenceId,
      destinationEmail: this.mailer?.getContactReceiverEmail() || OFFICIAL_SCHOOL_EMAIL,
      inboxEmailSent: mailResults.inboxResult.sent,
      confirmationEmailSent: mailResults.confirmationResult.sent,
      emailStatus: mailResults.inboxResult.status,
      emailError: mailResults.inboxResult.error || mailResults.confirmationResult.error || null,
      message: mailResults.inboxResult.sent
        ? `Inquiry ${referenceId} delivered to ${OFFICIAL_SCHOOL_EMAIL}. Confirmation sent to ${cleanEmail}.`
        : `Inquiry ${referenceId} logged cleanly. Email dispatch pending SMTP verification (${mailResults.inboxResult.error || mailResults.inboxResult.status}).`,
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
    await this.prisma.systemConfig.upsert({
      where: { key: subKey },
      update: {
        valueJson: {
          email: cleanEmail,
          subscribedAt: new Date().toISOString(),
          status: 'Active',
        },
        category: 'Communications',
      },
      create: {
        key: subKey,
        valueJson: {
          email: cleanEmail,
          subscribedAt: new Date().toISOString(),
          status: 'Active',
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
      afterState: { email: cleanEmail },
    });

    const mailResult = this.mailer
      ? await this.mailer.sendNewsletterConfirmationEmail({ toEmail: cleanEmail })
      : { sent: false, status: 'SMTP_NOT_CONFIGURED' as const, error: 'Mailer unavailable' };

    return {
      success: true,
      email: cleanEmail,
      emailSent: mailResult.sent,
      emailStatus: mailResult.status,
      emailError: mailResult.error || null,
      message: mailResult.sent
        ? `Subscribed ${cleanEmail} and sent confirmation from ${OFFICIAL_SCHOOL_EMAIL}.`
        : `Subscribed ${cleanEmail}. Confirmation email status: ${mailResult.error || mailResult.status}.`,
    };
  }
}
