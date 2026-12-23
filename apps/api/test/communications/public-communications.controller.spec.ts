import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HttpException } from '@nestjs/common';
import { PublicCommunicationsController } from '../../src/communications/public-communications.controller.js';
import { SmisDomainError } from '@mafed/shared';

describe('PublicCommunicationsController (Contact & Newsletter)', () => {
  let controller: PublicCommunicationsController;
  let mockPrisma: any;
  let mockAudit: any;
  let mockMailer: any;
  let mockRateLimiter: any;
  const dbStore = new Map<string, any>();

  beforeEach(() => {
    dbStore.clear();
    mockPrisma = {
      systemConfig: {
        findUnique: vi.fn(async ({ where }: any) => {
          const val = dbStore.get(where.key);
          return val ? { key: where.key, valueJson: val } : null;
        }),
        upsert: vi.fn(async ({ where, create, update }: any) => {
          const val = dbStore.has(where.key) ? update.valueJson : create.valueJson;
          dbStore.set(where.key, val);
          return { key: where.key, valueJson: val };
        }),
      },
    };
    mockAudit = { log: vi.fn().mockResolvedValue(undefined) };
    mockMailer = {
      isValidEmail: vi.fn((e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)),
      getOfficialEmail: vi.fn().mockReturnValue('mafedacademyteam@gmail.com'),
      getContactReceiverEmail: vi.fn().mockReturnValue('mafedacademyteam@gmail.com'),
      sendContactInquiryEmails: vi.fn().mockResolvedValue({
        inboxResult: { sent: true, status: 'SENT', messageId: 'smtp-msg-1' },
        confirmationResult: { sent: true, status: 'SENT', messageId: 'smtp-msg-2' },
      }),
      sendNewsletterConfirmationEmail: vi.fn().mockResolvedValue({
        sent: true,
        status: 'SENT',
        messageId: 'smtp-news-1',
      }),
      sendNewsletterDoubleOptInEmail: vi.fn().mockResolvedValue({
        sent: true,
        status: 'SENT',
        messageId: 'smtp-news-doi-1',
      }),
      sendNewsletterOfficeNotification: vi.fn().mockResolvedValue({
        sent: true,
        status: 'SENT',
      }),
    };
    mockRateLimiter = {
      checkLimit: vi.fn().mockReturnValue({ isAllowed: true, limit: 5, remaining: 4, resetSeconds: 60 }),
    };

    controller = new PublicCommunicationsController(mockPrisma, mockAudit, mockMailer, mockRateLimiter);
  });

  it('stores contact inquiry in database, delivers to mafedacademyteam@gmail.com, and prevents duplicates', async () => {
    const payload = {
      name: 'Selamawit Bekele',
      email: 'selam@example.com',
      subject: 'Grade 10 Admissions',
      message: 'Please share the transfer requirements and visit schedule.',
    };

    const res = await controller.submitContactForm(payload, { ip: '127.0.0.1', headers: {} } as any);

    expect(res.success).toBe(true);
    expect(res.destinationEmail).toBe('mafedacademyteam@gmail.com');
    expect(res.inboxEmailSent).toBe(true);
    expect(mockPrisma.systemConfig.upsert).toHaveBeenCalled();

    // Immediate identical resubmit is blocked cleanly as duplicate
    await expect(
      controller.submitContactForm(payload, { ip: '127.0.0.1', headers: {} } as any),
    ).rejects.toThrow(SmisDomainError);
  });

  it('never returns fake success when contact email delivery fails', async () => {
    mockMailer.sendContactInquiryEmails.mockResolvedValue({
      inboxResult: { sent: false, status: 'SEND_FAILED', error: 'SMTP timeout' },
      confirmationResult: { sent: false, status: 'SEND_FAILED', error: 'SMTP timeout' },
    });

    await expect(
      controller.submitContactForm(
        {
          name: 'Dawit Tadesse',
          email: 'dawit@example.com',
          subject: 'Campus Visit',
          message: 'Would like to schedule a tour at Bole Bulbula, Addis Ababa, Ethiopia.',
        },
        { ip: '127.0.0.1', headers: {} } as any,
      ),
    ).rejects.toThrow(HttpException);
  });

  it('uses double opt-in with confirmation, unsubscribe, and uniform response for active subscribers', async () => {
    const res = await controller.subscribeNewsletter(
      { email: 'parent.subscriber@example.com' },
      { ip: '127.0.0.1', headers: {} } as any,
    );

    expect(res.success).toBe(true);
    expect(res.status).toBe('PendingConfirmation');
    expect(res.emailSent).toBe(true);
    expect(mockMailer.sendNewsletterDoubleOptInEmail).toHaveBeenCalledTimes(1);
    const callArg = mockMailer.sendNewsletterDoubleOptInEmail.mock.calls[0][0];
    expect(callArg.toEmail).toBe('parent.subscriber@example.com');
    const confirmParsed = new URL(callArg.confirmUrl);
    const unsubParsed = new URL(callArg.unsubscribeUrl);
    expect(confirmParsed.pathname).toBe('/api/v1/public/newsletter/confirm');
    expect(unsubParsed.pathname).toBe('/api/v1/public/newsletter/unsubscribe');

    // Invalid confirmation token is rejected
    await expect(
      controller.confirmNewsletter('wrong-token-value-123456', confirmParsed.searchParams.get('ref')!),
    ).rejects.toThrow(SmisDomainError);

    // Valid confirmation activates subscription and notifies school office
    const confirmed = await controller.confirmNewsletter(
      confirmParsed.searchParams.get('token')!,
      confirmParsed.searchParams.get('ref')!,
    );
    expect(confirmed.success).toBe(true);
    expect(confirmed.status).toBe('Active');
    expect(mockMailer.sendNewsletterOfficeNotification).toHaveBeenCalledWith({
      subscriberEmail: 'parent.subscriber@example.com',
    });

    // Re-subscribing an active address returns a uniform 200 without re-emailing
    const dup = await controller.subscribeNewsletter(
      { email: 'parent.subscriber@example.com' },
      { ip: '127.0.0.1', headers: {} } as any,
    );
    expect(dup.success).toBe(true);
    expect(dup.emailSent).toBe(false);
    expect(mockMailer.sendNewsletterDoubleOptInEmail).toHaveBeenCalledTimes(1);

    // Unsubscribe transitions subscription cleanly
    const unsub = await controller.unsubscribeNewsletter(
      unsubParsed.searchParams.get('token')!,
      unsubParsed.searchParams.get('ref')!,
    );
    expect(unsub.success).toBe(true);
    expect(unsub.status).toBe('Unsubscribed');
  });
});
