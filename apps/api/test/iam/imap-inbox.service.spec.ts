import { afterEach, describe, expect, it, vi } from 'vitest';
import { ImapInboxService } from '../../src/iam/imap-inbox.service.js';

describe('ImapInboxService (read-only IMAP inspection)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const makeService = (env: Record<string, string>) => {
    for (const k of ['IMAP_HOST', 'IMAP_PORT', 'IMAP_SECURE', 'IMAP_USER', 'IMAP_PASS', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS']) {
      vi.stubEnv(k, '');
    }
    const config = { get: vi.fn((k: string) => env[k]) } as any;
    return new ImapInboxService(config);
  };

  it('derives imap.gmail.com:993 from Gmail SMTP config and masks credentials in getPublicConfig()', () => {
    const svc = makeService({
      SMTP_HOST: 'smtp.gmail.com',
      SMTP_USER: 'mafedacademyteam@gmail.com',
      SMTP_PASS: 'abcd efgh ijkl mnop',
    });
    const cfg = svc.getImapConfig();
    expect(cfg.configured).toBe(true);
    expect(cfg.host).toBe('imap.gmail.com');
    expect(cfg.port).toBe(993);
    expect(cfg.secure).toBe(true);
    expect(cfg.pass).toBe('abcdefghijklmnop');

    const pub = svc.getPublicConfig();
    expect(pub.account).toBe('m***@gmail.com');
    expect(JSON.stringify(pub)).not.toContain('abcdefghijklmnop');
    expect(JSON.stringify(pub)).not.toContain('abcd efgh');
  });

  it('redacts raw, stripped, and LOGIN arguments from error messages', () => {
    const svc = makeService({
      IMAP_HOST: 'imap.gmail.com',
      IMAP_USER: 'mafedacademyteam@gmail.com',
      IMAP_PASS: 'abcd efgh ijkl mnop',
    });
    const cfg = svc.getImapConfig();
    const msg = svc.sanitizeError(
      new Error('LOGIN mafedacademyteam@gmail.com abcdefghijklmnop failed for abcd efgh ijkl mnop'),
      cfg,
    );
    expect(msg).not.toContain('abcdefghijklmnop');
    expect(msg).not.toContain('abcd efgh ijkl mnop');
    expect(msg).toContain('[REDACTED]');
  });

  it('parses folded MIME headers, extracts INQ/REC/APP references, and sorts newest first', () => {
    const svc = makeService({});
    const h1 =
      'From: Visitor <visitor@example.org>\r\n' +
      'To: Mafed Academy <mafedacademyteam@gmail.com>\r\n' +
      'Subject: Re: Mafed Academy Website Inquiry\r\n' +
      ' [INQ-2026-AB12CD] — Grade 9\r\n' +
      'Date: Sun, 20 Dec 2026 15:10:00 +0000\r\n' +
      'Message-ID: <m1@example.org>\r\n' +
      'In-Reply-To: <orig@gmail.com>\r\n\r\n';
    const h2 =
      'From: =?UTF-8?B?TWFmZWQgSFI=?= <mafedacademyteam@gmail.com>\r\n' +
      'To: candidate@example.org\r\n' +
      'Subject: REC-2026-0013 Update\r\n' +
      'Date: Sun, 20 Dec 2026 15:20:00 +0000\r\n' +
      'Message-ID: <m2@gmail.com>\r\n\r\n';
    const raw =
      `* 10 FETCH (BODY[HEADER.FIELDS (FROM TO REPLY-TO SUBJECT DATE MESSAGE-ID IN-REPLY-TO)] {${Buffer.byteLength(h1)}}\r\n${h1})\r\n` +
      `* 11 FETCH (BODY[HEADER.FIELDS (FROM TO REPLY-TO SUBJECT DATE MESSAGE-ID IN-REPLY-TO)] {${Buffer.byteLength(h2)}}\r\n${h2})\r\n` +
      'A003 OK Success\r\n';

    const parsed = svc.parseFetchHeaders(raw);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]!.seq).toBe(11);
    expect(parsed[0]!.from).toContain('Mafed HR');
    expect(parsed[0]!.matchedRef).toBe('REC-2026-0013');
    expect(parsed[1]!.seq).toBe(10);
    expect(parsed[1]!.matchedRef).toBe('INQ-2026-AB12CD');
    expect(parsed[1]!.inReplyTo).toBe('<orig@gmail.com>');
  });

  it('ignores linear whitespace between adjacent RFC 2047 encoded-words so folded INQ/REC codes match', () => {
    const svc = makeService({});
    const h =
      'From: Mafed Academy <mafedacademyteam@gmail.com>\r\n' +
      'To: mafedacademyteam@gmail.com\r\n' +
      'Subject: =?UTF-8?Q?Mafed_Academy_Website_Inquiry_[INQ-202?=\r\n' +
      ' =?UTF-8?Q?6-3399B8]_=E2=80=94_view?=\r\n' +
      'Date: Sun, 20 Dec 2026 15:05:48 +0000\r\n' +
      'Message-ID: <m3@gmail.com>\r\n\r\n';
    const raw =
      `* 6 FETCH (BODY[HEADER.FIELDS (FROM TO REPLY-TO SUBJECT DATE MESSAGE-ID IN-REPLY-TO)] {${Buffer.byteLength(h)}}\r\n${h})\r\n` +
      'A003 OK Success\r\n';

    const parsed = svc.parseFetchHeaders(raw);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]!.subject).toBe('Mafed Academy Website Inquiry [INQ-2026-3399B8] — view');
    expect(parsed[0]!.matchedRef).toBe('INQ-2026-3399B8');
  });
});
