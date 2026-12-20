import { describe, expect, it, vi } from 'vitest';
import { HttpStatus } from '@nestjs/common';
import { AdmissionsController } from '../../src/admissions/admissions.controller.js';

describe('AdmissionsController — Contact Inquiry Replies & Inbound IMAP Filter', () => {
  const buildController = (opts?: {
    existing?: any;
    mailResult?: any;
    imapList?: any;
  }) => {
    const prisma = {
      systemConfig: {
        findUnique: vi.fn().mockResolvedValue(opts?.existing ?? null),
        update: vi.fn().mockResolvedValue({}),
      },
      userAccount: {
        findUnique: vi.fn().mockResolvedValue({
          person: { firstName: 'Hanna', lastName: 'Tadesse' },
        }),
      },
    } as any;
    const mailer = {
      isValidEmail: (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e),
      getContactReceiverEmail: () => 'mafedacademyteam@gmail.com',
      sendContactInquiryReply: vi.fn().mockResolvedValue(
        opts?.mailResult ?? {
          sent: true,
          status: 'SENT',
          messageId: '<reply-99@gmail.com>',
          senderEmail: 'mafedacademyteam@gmail.com',
          replyToEmail: 'mafedacademyteam@gmail.com',
          subject: 'Re: Admissions Question [INQ-2026-AA11BB]',
        },
      ),
    } as any;
    const imapInbox = {
      listRecentInboxHeaders: vi.fn().mockResolvedValue(opts?.imapList ?? { ok: true, mailbox: 'INBOX', totalMessages: 4, messages: [] }),
    } as any;
    const audit = { log: vi.fn().mockResolvedValue(undefined) } as any;
    const realtime = { publish: vi.fn() } as any;

    const controller = new AdmissionsController(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      undefined,
      prisma,
      undefined,
      mailer,
      imapInbox,
      audit,
      realtime,
    );
    return { controller, prisma, mailer, imapInbox, audit, realtime };
  };

  it('replies directly to the stored external senderEmail and persists reply history', async () => {
    const existing = {
      key: 'contact.inquiry.INQ-2026-AA11BB',
      updatedAt: new Date('2026-12-20T14:00:00Z'),
      valueJson: {
        referenceId: 'INQ-2026-AA11BB',
        senderName: 'Faruk Kalid',
        senderEmail: 'faruk.visitor@example.org',
        subject: 'Admissions Question',
        message: 'How do I apply for Grade 9?',
        messageId: '<orig-inq@gmail.com>',
        status: 'Delivered',
        submittedAt: '2026-12-20T14:00:00.000Z',
        replies: [],
      },
    };
    const { controller, mailer, prisma, audit, realtime } = buildController({ existing });

    const res = await controller.replyToContactInquiry(
      'inq-2026-aa11bb',
      { message: 'Please submit your application online at the Admissions page.' },
      { userId: 'adm-1' } as any,
    );

    expect(res.success).toBe(true);
    expect(mailer.sendContactInquiryReply).toHaveBeenCalledWith(
      expect.objectContaining({
        toEmail: 'faruk.visitor@example.org',
        recipientName: 'Faruk Kalid',
        referenceId: 'INQ-2026-AA11BB',
        originalMessageId: '<orig-inq@gmail.com>',
        repliedByName: 'Hanna Tadesse',
      }),
    );
    expect(prisma.systemConfig.update).toHaveBeenCalledTimes(1);
    const updatedJson = prisma.systemConfig.update.mock.calls[0][0].data.valueJson;
    expect(updatedJson.replyCount).toBe(1);
    expect(updatedJson.replies[0].recipientEmail).toBe('faruk.visitor@example.org');
    expect(updatedJson.replies[0].sent).toBe(true);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'CONTACT_INQUIRY_REPLIED' }));
    expect(realtime.publish).toHaveBeenCalled();
  });

  it('persists failed reply attempt and throws 502 when SMTP fails', async () => {
    const existing = {
      key: 'contact.inquiry.INQ-2026-AA11BB',
      updatedAt: new Date('2026-12-20T14:00:00Z'),
      valueJson: {
        referenceId: 'INQ-2026-AA11BB',
        senderName: 'Faruk Kalid',
        senderEmail: 'faruk.visitor@example.org',
        subject: 'Admissions Question',
        message: 'How do I apply?',
        replies: [],
      },
    };
    const { controller, prisma, audit } = buildController({
      existing,
      mailResult: {
        sent: false,
        status: 'SEND_FAILED',
        error: '550 Mailbox unavailable',
        replyToEmail: 'mafedacademyteam@gmail.com',
      },
    });

    await expect(
      controller.replyToContactInquiry(
        'INQ-2026-AA11BB',
        { message: 'Following up on your question.' },
        { userId: 'adm-1' } as any,
      ),
    ).rejects.toMatchObject({ status: HttpStatus.BAD_GATEWAY });
    expect(prisma.systemConfig.update).toHaveBeenCalledTimes(1);
    expect(prisma.systemConfig.update.mock.calls[0][0].data.valueJson.replies[0].sent).toBe(false);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'CONTACT_INQUIRY_REPLY_FAILED' }));
  });

  it('rejects malformed inquiry reference IDs and scopes inbound IMAP replies to INQ- prefix', async () => {
    const { controller, imapInbox } = buildController();
    await expect(
      controller.replyToContactInquiry('NOT-A-REF', { message: 'Hello world' }, { userId: 'adm-1' } as any),
    ).rejects.toThrow(/Invalid inquiry reference/);

    await controller.listInboundInquiryReplies('15');
    expect(imapInbox.listRecentInboxHeaders).toHaveBeenCalledWith({
      limit: 15,
      refPrefix: 'INQ-',
    });
  });
});
