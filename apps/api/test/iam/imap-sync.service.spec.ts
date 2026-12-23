import { describe, expect, it, vi } from 'vitest';
import { ImapInboxService, sanitizeInboundHtml } from '../../src/iam/imap-inbox.service.js';
import { ImapSyncService, buildInboundDedupeKey } from '../../src/iam/imap-sync.service.js';

describe('ImapInboxService & ImapSyncService', () => {
  it('sanitizeInboundHtml strips scripts, iframes, inline event handlers, and javascript: links', () => {
    const dirty =
      '<p onclick="alert(1)">Hello</p><script>steal()</script><iframe src="https://evil.test"></iframe><a href="javascript:alert(2)">Click</a><p>World</p>';
    const clean = sanitizeInboundHtml(dirty);
    expect(clean).not.toMatch(/<script|<iframe|onclick|javascript:/i);
    expect(clean).toContain('Hello');
    expect(clean).toContain('World');
  });

  it('parseFetchedMessage extracts multipart text, flags executable attachments, bounces, and self-copies', () => {
    const svc = new ImapInboxService({ get: () => '' } as any);
    const body = [
      'From: "Visitor Name" <visitor@example.org>',
      'To: mafedacademyteam@gmail.com',
      'Subject: Re: Tuition inquiry [INQ-2026-ABCDEF]',
      'Date: Sun, 20 Dec 2026 19:00:00 +0000',
      'Message-ID: <reply-123@example.org>',
      'In-Reply-To: <orig-001@gmail.com>',
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="BND1"',
      '',
      '--BND1',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Thank you, when can we visit the Bole Bulbula campus?',
      '--BND1',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<p>Thank you</p><script>bad()</script>',
      '--BND1',
      'Content-Type: application/octet-stream; name="invoice.exe"',
      'Content-Disposition: attachment; filename="invoice.exe"',
      'Content-Transfer-Encoding: base64',
      '',
      'TVqQ',
      '--BND1--',
    ].join('\r\n');
    const raw = `* 42 FETCH (UID 100 BODY[]<0.262144> {${Buffer.byteLength(body, 'utf8')}}\r\n${body}\r\n)\r\nA003 OK Success\r\n`;
    const [msg] = svc.parseFetchedMessage(raw, 55, 'mafedacademyteam@gmail.com', 262_144);
    expect(msg).toBeDefined();
    expect(msg!.uid).toBe(100);
    expect(msg!.fromEmail).toBe('visitor@example.org');
    expect(msg!.matchedRef).toBe('INQ-2026-ABCDEF');
    expect(msg!.inReplyTo).toBe('<orig-001@gmail.com>');
    expect(msg!.textBody).toContain('Bole Bulbula campus');
    expect(msg!.htmlSanitized).not.toMatch(/<script/i);
    expect(msg!.isBounce).toBe(false);
    expect(msg!.isSelfCopy).toBe(false);
    expect(msg!.attachments).toEqual([
      expect.objectContaining({ filename: 'invoice.exe', blockedExecutable: true }),
    ]);

    const bounceBody = [
      'From: Mail Delivery Subsystem <mailer-daemon@googlemail.com>',
      'To: mafedacademyteam@gmail.com',
      'Subject: Delivery Status Notification (Failure)',
      'Auto-Submitted: auto-replied',
      'Message-ID: <bounce-1@googlemail.com>',
      '',
      'Address not found.',
    ].join('\r\n');
    const bounceRaw = `* 43 FETCH (UID 101 BODY[]<0.262144> {${Buffer.byteLength(bounceBody, 'utf8')}}\r\n${bounceBody}\r\n)\r\n`;
    const [bounce] = svc.parseFetchedMessage(bounceRaw, 55, 'mafedacademyteam@gmail.com', 262_144);
    expect(bounce!.isBounce).toBe(true);

    const selfBody = [
      'From: Mafed Academy <mafedacademyteam@gmail.com>',
      'To: mafedacademyteam@gmail.com',
      'Subject: Mafed Academy Website Inquiry [INQ-2026-ABCDEF] — Hello',
      'Message-ID: <self-1@gmail.com>',
      '',
      'Internal copy.',
    ].join('\r\n');
    const selfRaw = `* 44 FETCH (UID 102 BODY[]<0.262144> {${Buffer.byteLength(selfBody, 'utf8')}}\r\n${selfBody}\r\n)\r\n`;
    const [selfMsg] = svc.parseFetchedMessage(selfRaw, 55, 'mafedacademyteam@gmail.com', 262_144);
    expect(selfMsg!.isSelfCopy).toBe(true);
  });

  it('refuses plaintext IMAP LOGIN when IMAP_SECURE=false unless explicitly overridden', async () => {
    const svc = new ImapInboxService({
      get: (k: string) =>
        ({ IMAP_HOST: 'imap.example.org', IMAP_PORT: '143', IMAP_SECURE: 'false', IMAP_USER: 'u@example.org', IMAP_PASS: 'supersecret' })[k] ?? '',
    } as any);
    const res = await svc.verifyImapConnection('INBOX');
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/plaintext IMAP LOGIN/i);
    expect(res.error).not.toContain('supersecret');
  });

  it('syncNow() threads replies by In-Reply-To, deduplicates repeats, and advances cursor only after persistence', async () => {
    const storedConfigs = new Map<string, any>([
      [
        'contact.inquiry.INQ-2026-AABBCC',
        {
          referenceId: 'INQ-2026-AABBCC',
          senderEmail: 'parent@example.org',
          messageId: '<inq-orig@gmail.com>',
          confirmationMessageId: '<inq-ack@gmail.com>',
          replies: [],
          inboundReplies: [],
        },
      ],
    ]);
    const auditLogs: any[] = [];
    const prisma = {
      systemConfig: {
        findUnique: vi.fn(async ({ where }: any) => {
          const v = storedConfigs.get(where.key);
          return v ? { key: where.key, valueJson: v } : null;
        }),
        findMany: vi.fn(async () =>
          [...storedConfigs.entries()]
            .filter(([k]) => k.startsWith('contact.inquiry.'))
            .map(([key, valueJson]) => ({ key, valueJson })),
        ),
        upsert: vi.fn(async ({ where, create, update }: any) => {
          storedConfigs.set(where.key, storedConfigs.has(where.key) ? update.valueJson : create.valueJson);
        }),
        update: vi.fn(async ({ where, data }: any) => {
          storedConfigs.set(where.key, data.valueJson);
        }),
      },
      auditLog: {
        findMany: vi.fn(async ({ where }: any) =>
          auditLogs.filter((l) => l.targetEntity === where.targetEntity && where.targetId.in.includes(l.targetId)),
        ),
      },
      $transaction: vi.fn(async (cb: any) =>
        cb({
          $queryRaw: vi.fn(async (strings: TemplateStringsArray, key: string) => [
            { key, value_json: storedConfigs.get(key) },
          ]),
          systemConfig: {
            update: vi.fn(async ({ where, data }: any) => {
              storedConfigs.set(where.key, data.valueJson);
            }),
          },
        }),
      ),
    } as any;
    const audit = {
      log: vi.fn(async (entry: any) => {
        auditLogs.push({ targetEntity: entry.entityType, targetId: entry.entityId, afterRedacted: entry.afterState });
      }),
    } as any;
    const realtime = { publish: vi.fn() } as any;

    const replyMsg = {
      uid: 50,
      uidValidity: 99,
      from: 'Parent <parent@example.org>',
      fromEmail: 'parent@example.org',
      to: 'mafedacademyteam@gmail.com',
      replyTo: '',
      subject: 'Re: Thank you', // No INQ- ref in Subject — must thread via In-Reply-To!
      date: 'Sun, 20 Dec 2026 19:05:00 +0000',
      messageId: '<parent-reply-1@example.org>',
      inReplyTo: '<inq-ack@gmail.com>',
      references: '',
      matchedRef: null,
      textBody: 'Here is our follow-up question.',
      htmlSanitized: '<p>Here is our follow-up question.</p>',
      attachments: [],
      isBounce: false,
      isSelfCopy: false,
      truncated: false,
    };

    const imapInbox = {
      isConfigured: () => true,
      fetchIncomingMessages: vi.fn().mockResolvedValue({
        ok: true,
        mailbox: 'INBOX',
        uidValidity: 99,
        uidNext: 51,
        totalMessages: 50,
        messages: [replyMsg],
      }),
    } as any;

    const syncSvc = new ImapSyncService({ get: () => '' } as any, imapInbox, prisma, audit, realtime);

    // First sync imports and threads the reply
    const first = await syncSvc.syncNow();
    expect(first).toEqual({ ok: true, fetched: 1, imported: 1, duplicates: 0, matchedInquiries: 1, bounces: 0 });
    const inq = storedConfigs.get('contact.inquiry.INQ-2026-AABBCC');
    expect(inq.inboundReplies).toHaveLength(1);
    expect(inq.inboundReplies[0].inboundKey).toBe(buildInboundDedupeKey(replyMsg));
    expect(inq.inboundReplies[0].textBody).toContain('follow-up question');
    expect(storedConfigs.get('email.imap_sync.state').lastUid).toBe(50);
    expect(realtime.publish).toHaveBeenCalledWith(expect.objectContaining({ domain: 'admissions', action: 'INQUIRY_REPLY_RECEIVED' }));

    // Re-running sync with same message prevents duplicate import
    const second = await syncSvc.syncNow();
    expect(second).toEqual({ ok: true, fetched: 1, imported: 0, duplicates: 1, matchedInquiries: 0, bounces: 0 });
    expect(storedConfigs.get('contact.inquiry.INQ-2026-AABBCC').inboundReplies).toHaveLength(1);

    // Failure leaves cursor untouched
    imapInbox.fetchIncomingMessages.mockResolvedValueOnce({
      ok: false,
      mailbox: 'INBOX',
      uidValidity: null,
      uidNext: null,
      totalMessages: null,
      messages: [],
      error: 'IMAP connection timed out.',
    });
    const failed = await syncSvc.syncNow();
    expect(failed.ok).toBe(false);
    expect(storedConfigs.get('email.imap_sync.state').lastUid).toBe(50);
    expect(storedConfigs.get('email.imap_sync.state').lastStatus).toBe('error');
  });
});
