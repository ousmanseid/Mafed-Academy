import { createHash, createHmac, randomBytes } from 'node:crypto';
import { HttpException, HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { Errors } from '@mafed/shared';
import { AuditLogService } from '../audit/audit-log.service.js';
import { resolvePublicWebBaseUrl } from '../common/public-web-url.js';
import { PrismaService } from '../database/prisma.service.js';
import { IamMailerService, OFFICIAL_SCHOOL_EMAIL } from '../iam/iam-mailer.service.js';

export const NEWSLETTER_CONSENT_VERSION = 'website-2026-12';
/** One email per address in this period, however often the form is sent. */
const EMAIL_COOLDOWN_MS = 10 * 60_000;
const CONFIRM_VALID_MS = 48 * 60 * 60_000;
const EMAIL_PATTERN = /^[^\s@<>()[\],;:"\\]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

/** Lower-cased address, or null when it is not a usable email address. */
export function normalizeNewsletterEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  if (email.length > 254 || !EMAIL_PATTERN.test(email) || email.includes('..')) return null;
  return email;
}

/**
 * Public newsletter subscriptions with double opt-in.
 *
 * Every address, new or already subscribed, gets the same answer and one email, so the form cannot be used
 * to find out who is subscribed. Only the email itself says which case it is.
 */
@Injectable()
export class NewsletterService {
  private readonly logger = new Logger(NewsletterService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly config: ConfigService,
    @Optional() private readonly mailer?: IamMailerService,
  ) {}

  /** The same link can be put in every email to a reader; the database keeps only its hash. */
  private unsubscribeTokenFor(id: string): string {
    const secret = this.config.get<string>('SESSION_SECRET') || process.env.SESSION_SECRET;
    if (!secret) throw Errors.internal('Newsletter sign-up is not available right now.');
    return createHmac('sha256', secret).update(`newsletter-unsubscribe:${id}`).digest('base64url');
  }

  async subscribe(input: { email?: unknown; consent?: unknown }, meta: { ip?: string; userAgent?: string } = {}) {
    const email = normalizeNewsletterEmail(input.email);
    if (!email) throw Errors.validation('Please enter a valid email address, for example name@example.com.');
    if (input.consent !== true) {
      throw Errors.validation('Please tick the box to agree to receive school news by email.');
    }

    const now = new Date();
    const row = await this.findOrCreate(email, now);

    // Claim the right to send. Of several requests for one address at the same moment, exactly one sends.
    const claimed = await this.prisma.newsletterSubscription.updateMany({
      where: {
        id: row.id,
        OR: [{ lastEmailAt: null }, { lastEmailAt: { lt: new Date(now.getTime() - EMAIL_COOLDOWN_MS) } }],
      },
      data: { lastEmailAt: now },
    });
    if (claimed.count === 1) await this.sendEmail(row.id, email, now, meta);

    return {
      success: true,
      message: 'Your request is saved. Check your inbox and follow the link in our email to finish.',
    };
  }

  private async findOrCreate(email: string, now: Date) {
    const existing = await this.prisma.newsletterSubscription.findUnique({ where: { email } });
    if (existing) return existing;
    try {
      return await this.prisma.newsletterSubscription.create({
        data: { email, status: 'Pending', consentAt: now, consentVersion: NEWSLETTER_CONSENT_VERSION },
      });
    } catch (err) {
      // Another request created the same address a moment earlier.
      if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') throw err;
      return await this.prisma.newsletterSubscription.findUniqueOrThrow({ where: { email } });
    }
  }

  private async sendEmail(id: string, email: string, now: Date, meta: { ip?: string; userAgent?: string }) {
    const base = resolvePublicWebBaseUrl().url;
    const unsubscribeToken = this.unsubscribeTokenFor(id);
    const confirmToken = randomBytes(32).toString('base64url');

    // Conditional on the status, so a confirmation that arrives right now is never undone.
    const prepared = await this.prisma.newsletterSubscription.updateMany({
      where: { id, status: { not: 'Active' } },
      data: {
        status: 'Pending',
        confirmTokenHash: sha256(confirmToken),
        confirmExpiresAt: new Date(now.getTime() + CONFIRM_VALID_MS),
        unsubscribeTokenHash: sha256(unsubscribeToken),
        consentAt: now,
        consentVersion: NEWSLETTER_CONSENT_VERSION,
        unsubscribedAt: null,
      },
    });
    const needsConfirmation = prepared.count === 1;
    if (!needsConfirmation) {
      await this.prisma.newsletterSubscription.update({
        where: { id },
        data: { unsubscribeTokenHash: sha256(unsubscribeToken) },
      });
    }

    const result = await this.mailer
      ?.sendNewsletterRequestEmail({
        toEmail: email,
        confirmUrl: needsConfirmation ? `${base}/newsletter/confirm?token=${confirmToken}` : null,
        unsubscribeUrl: `${base}/newsletter/unsubscribe?token=${unsubscribeToken}`,
        dedupeKey: `newsletter_${sha256(confirmToken).slice(0, 32)}`,
      })
      .catch((err: unknown) => {
        this.logger.error(`Newsletter email failed: ${(err as Error)?.message || err}`);
        return null;
      });

    if (!result?.sent) {
      // Let the visitor try again at once instead of waiting for the cooldown.
      await this.prisma.newsletterSubscription.updateMany({
        where: { id, lastEmailAt: now },
        data: { lastEmailAt: null },
      });
      const contact = this.mailer?.getOfficialEmail() || OFFICIAL_SCHOOL_EMAIL;
      const message = `We could not send the confirmation email, so you are not subscribed yet. Please try again in a few minutes, or write to ${contact}.`;
      throw new HttpException(
        { success: false, code: 'NEWSLETTER_EMAIL_FAILED', message },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    await this.audit.log({
      entityType: 'NewsletterSubscription',
      entityId: id,
      eventCategory: 'Communications',
      action: needsConfirmation ? 'NEWSLETTER_CONFIRMATION_SENT' : 'NEWSLETTER_ALREADY_ACTIVE_NOTICE_SENT',
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    });
  }

  private tokenHash(token: unknown): string {
    const clean = typeof token === 'string' ? token.trim() : '';
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(clean)) {
      throw Errors.validation('This link is not complete. Please open it again from the email.');
    }
    return sha256(clean);
  }

  async confirm(token: unknown) {
    const confirmTokenHash = this.tokenHash(token);
    const now = new Date();
    const activated = await this.prisma.newsletterSubscription.updateMany({
      where: { confirmTokenHash, status: 'Pending', confirmExpiresAt: { gt: now } },
      data: { status: 'Active', confirmedAt: now },
    });
    const row = await this.prisma.newsletterSubscription.findUnique({ where: { confirmTokenHash } });
    if (row?.status !== 'Active') {
      throw Errors.validation(
        'This confirmation link has expired or is no longer valid. Please subscribe again to get a new one.',
      );
    }
    if (activated.count === 1) {
      await this.audit.log({
        entityType: 'NewsletterSubscription',
        entityId: row.id,
        eventCategory: 'Communications',
        action: 'NEWSLETTER_CONFIRMED',
      });
      void this.mailer?.sendNewsletterOfficeNotification({ subscriberEmail: row.email }).catch(() => undefined);
    }
    return { success: true, status: 'Active', message: 'Your subscription is confirmed.' };
  }

  async unsubscribe(token: unknown) {
    const unsubscribeTokenHash = this.tokenHash(token);
    const row = await this.prisma.newsletterSubscription.findUnique({ where: { unsubscribeTokenHash } });
    if (!row) throw Errors.validation('This unsubscribe link is not valid. Please open it again from the email.');
    const changed = await this.prisma.newsletterSubscription.updateMany({
      where: { id: row.id, status: { not: 'Unsubscribed' } },
      // lastEmailAt is cleared so that someone who changes their mind gets a new link at once.
      data: {
        status: 'Unsubscribed',
        unsubscribedAt: new Date(),
        confirmTokenHash: null,
        confirmExpiresAt: null,
        lastEmailAt: null,
      },
    });
    if (changed.count === 1) {
      await this.audit.log({
        entityType: 'NewsletterSubscription',
        entityId: row.id,
        eventCategory: 'Communications',
        action: 'NEWSLETTER_UNSUBSCRIBED',
      });
    }
    return { success: true, status: 'Unsubscribed', message: 'You have been unsubscribed.' };
  }
}
