import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Optional,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import * as crypto from 'node:crypto';
import { Errors } from '@mafed/shared';
import { PublicRoute, SkipSessionHydration } from '../auth/decorators/auth.decorators.js';
import { RateLimiterService } from '../common/guards/rate-limiter.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { IamMailerService, OFFICIAL_SCHOOL_EMAIL } from '../iam/iam-mailer.service.js';
import { AnnouncementService } from './announcement.service.js';
import { NewsletterService } from './newsletter.service.js';

@Controller('public')
export class PublicCommunicationsController {
  private readonly recentContactHashes = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly newsletter: NewsletterService,
    private readonly announcements: AnnouncementService,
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
    // Per address as well: the e-mail address is typed by the sender, so it alone limits nothing.
    const perIp = this.rateLimiter?.checkLimit(`contact-ip:${clientIp}`, 20, 3600);
    const limit = perIp && !perIp.isAllowed ? perIp : this.rateLimiter?.checkLimit(`contact:${clientIp}:${cleanEmail}`, 5, 300);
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

  private limitNewsletter(key: string, limit: number, windowSeconds: number): void {
    const result = this.rateLimiter?.checkLimit(`newsletter:${key}`, limit, windowSeconds);
    if (result && !result.isAllowed) throw Errors.rateLimitExceeded(result.resetSeconds);
  }

  /** Asks for a subscription; it becomes active only through the link sent to the address. */
  @PublicRoute()
  @Post('newsletter')
  @HttpCode(HttpStatus.OK)
  async subscribeNewsletter(@Body() body: { email?: string; consent?: boolean }, @Req() req?: Request) {
    this.limitNewsletter(`ip:${req?.ip || 'unknown'}`, 10, 600);
    const address = String(body?.email || '').trim().toLowerCase().slice(0, 254);
    this.limitNewsletter(`address:${address}`, 5, 3600);
    return await this.newsletter.subscribe(
      { email: body?.email, consent: body?.consent },
      { ip: req?.ip, userAgent: req?.headers?.['user-agent'] },
    );
  }

  // Confirm and unsubscribe are POST only: mail scanners open links in emails, and a GET must not change anything.
  @PublicRoute()
  @Post('newsletter/confirm')
  @HttpCode(HttpStatus.OK)
  async confirmNewsletter(@Body() body: { token?: string }, @Req() req?: Request) {
    this.limitNewsletter(`token-ip:${req?.ip || 'unknown'}`, 30, 300);
    return await this.newsletter.confirm(body?.token);
  }

  @PublicRoute()
  @Post('newsletter/unsubscribe')
  @HttpCode(HttpStatus.OK)
  async unsubscribeNewsletter(@Body() body: { token?: string }, @Req() req?: Request) {
    this.limitNewsletter(`token-ip:${req?.ip || 'unknown'}`, 30, 300);
    return await this.newsletter.unsubscribe(body?.token);
  }

  // ---- News for the public website: published, public, not expired. Nothing else is ever returned here. ----

  @PublicRoute()
  @SkipSessionHydration()
  @Get('news')
  async listNews(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('category') category?: string,
  ) {
    return await this.announcements.listPublicNews({
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 9,
      category: typeof category === 'string' ? category : undefined,
    });
  }

  @PublicRoute()
  @SkipSessionHydration()
  @Get('news/:id')
  async getNewsItem(@Param('id', ParseUUIDPipe) id: string) {
    return await this.announcements.getPublicNewsItem(id);
  }
}
