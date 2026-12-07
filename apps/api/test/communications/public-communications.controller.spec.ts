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
      getOfficialEmail: vi.fn().mockReturnValue('mafedacademysupport@gmail.com'),
      getContactReceiverEmail: vi.fn().mockReturnValue('mafedacademysupport@gmail.com'),
      sendContactInquiryEmails: vi.fn().mockResolvedValue({
        inboxResult: { sent: true, status: 'SENT', messageId: 'smtp-msg-1' },
        confirmationResult: { sent: true, status: 'SENT', messageId: 'smtp-msg-2' },
      }),
      sendNewsletterConfirmationEmail: vi.fn().mockResolvedValue({
        sent: true,
        status: 'SENT',
        messageId: 'smtp-news-1',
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

  it('stores contact inquiry in database, delivers to mafedacademysupport@gmail.com, and prevents duplicates', async () => {
    const payload = {
      name: 'Selamawit Bekele',
      email: 'selam@example.com',
      subject: 'Grade 10 Admissions',
      message: 'Please share the transfer requirements and visit schedule.',
    };

    const res = await controller.submitContactForm(payload, { ip: '127.0.0.1', headers: {} } as any);

    expect(res.success).toBe(true);
    expect(res.destinationEmail).toBe('mafedacademysupport@gmail.com');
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

  it('saves newsletter subscription, sends confirmation email, and blocks duplicates', async () => {
    const res = await controller.subscribeNewsletter(
      { email: 'parent.subscriber@example.com' },
      { ip: '127.0.0.1', headers: {} } as any,
    );

    expect(res.success).toBe(true);
    expect(res.emailSent).toBe(true);
    expect(mockMailer.sendNewsletterConfirmationEmail).toHaveBeenCalledWith({
      toEmail: 'parent.subscriber@example.com',
    });

    // Duplicate email rejected cleanly with conflict
    await expect(
      controller.subscribeNewsletter(
        { email: 'parent.subscriber@example.com' },
        { ip: '127.0.0.1', headers: {} } as any,
      ),
    ).rejects.toThrow(SmisDomainError);
  });
});
