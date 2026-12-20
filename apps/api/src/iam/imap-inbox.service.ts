import * as net from 'node:net';
import * as tls from 'node:tls';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface ImapConfig {
  configured: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  rawPass: string;
}

export interface ImapVerifyResult {
  ok: boolean;
  ms: number;
  host: string | null;
  port: number | null;
  mailbox: string;
  messageCount: number | null;
  error?: string;
}

export interface ImapMessageHeader {
  seq: number;
  from: string;
  to: string;
  replyTo: string;
  subject: string;
  date: string;
  messageId: string;
  inReplyTo: string;
  matchedRef: string | null;
}

export interface ImapInboxListResult {
  ok: boolean;
  mailbox: string;
  totalMessages: number | null;
  messages: ImapMessageHeader[];
  error?: string;
}

const COMMAND_TIMEOUT_MS = 10_000;
const REF_PATTERN = /\b((?:INQ|REC|APP)-\d{4}-[A-Z0-9]{4,10})\b/i;

function decodeMimeWords(input: string): string {
  // RFC 2047 §6.2: linear whitespace separating adjacent encoded-words must be ignored,
  // otherwise folded UTF-8 headers split reference codes (e.g. "INQ-202 6-3399B8").
  const normalized = String(input || '').replace(/(\?=)[ \t]+(=\?)/g, '$1$2');
  const tokenRe = /=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi;
  const parts: Array<{ charset: string; bytes: Buffer } | { text: string }> = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ text: normalized.slice(lastIndex, match.index) });
    }
    const charset = match[1]!.toLowerCase();
    const enc = match[2]!.toUpperCase();
    const body = match[3]!;
    try {
      const bytes =
        enc === 'B'
          ? Buffer.from(body, 'base64')
          : Buffer.from(
              body.replace(/_/g, ' ').replace(/=([0-9A-F]{2})/gi, (_m, hex: string) =>
                String.fromCharCode(parseInt(hex, 16)),
              ),
              'latin1',
            );
      parts.push({ charset, bytes });
    } catch {
      parts.push({ text: match[0] });
    }
    lastIndex = tokenRe.lastIndex;
  }
  if (lastIndex < normalized.length) {
    parts.push({ text: normalized.slice(lastIndex) });
  }
  // Concatenate adjacent encoded-word bytes sharing a charset so split UTF-8 characters decode cleanly.
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    if ('text' in part) {
      out.push(part.text);
      continue;
    }
    const chunks: Buffer[] = [part.bytes];
    while (i + 1 < parts.length) {
      const next = parts[i + 1]!;
      if ('bytes' in next && next.charset === part.charset) {
        chunks.push(next.bytes);
        i += 1;
      } else {
        break;
      }
    }
    out.push(Buffer.concat(chunks).toString(part.charset === 'utf-8' ? 'utf8' : 'latin1'));
  }
  return out.join('');
}

function unfoldHeaders(rawBlock: string): Record<string, string> {
  const unfolded = rawBlock.replace(/\r?\n[ \t]+/g, ' ');
  const map: Record<string, string> = {};
  for (const line of unfolded.split(/\r?\n/)) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = decodeMimeWords(line.slice(colon + 1).trim());
    if (!map[key]) map[key] = val;
  }
  return map;
}

function quoteImapString(val: string): string {
  if (/[\r\n\0]/.test(val)) {
    throw new Error('Invalid control characters in IMAP command argument.');
  }
  return `"${val.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * Strictly read-only IMAP client for verifying that replies and contact messages
 * actually arrive in the official school mailbox (SMTP sends; IMAP receives).
 *
 * Safety invariants:
 * - Always opens mailbox with EXAMINE (read-only), never SELECT.
 * - Uses BODY.PEEK[HEADER.FIELDS (...)] so unread state is never modified.
 * - Never writes, moves, flags, or deletes messages.
 * - Never logs or returns IMAP/SMTP passwords.
 */
@Injectable()
export class ImapInboxService {
  private readonly logger = new Logger(ImapInboxService.name);

  constructor(private readonly config: ConfigService) {}

  private readEnv(key: string): string {
    const fromConfig = this.config?.get<unknown>(key);
    if (fromConfig !== undefined && fromConfig !== null && String(fromConfig).trim().length > 0) {
      return String(fromConfig).trim();
    }
    return process.env[key]?.trim() || '';
  }

  public getImapConfig(): ImapConfig {
    const smtpHost = this.readEnv('SMTP_HOST');
    const explicitHost = this.readEnv('IMAP_HOST');
    const host =
      explicitHost || (smtpHost.toLowerCase().includes('gmail.com') ? 'imap.gmail.com' : '');
    const portRaw = this.readEnv('IMAP_PORT');
    const port = Number(portRaw || 993);
    const secureRaw = this.readEnv('IMAP_SECURE').toLowerCase();
    const secure =
      secureRaw === 'true' || secureRaw === '1'
        ? true
        : secureRaw === 'false' || secureRaw === '0'
          ? false
          : port === 993;
    const user = this.readEnv('IMAP_USER') || this.readEnv('SMTP_USER');
    const rawPass = this.readEnv('IMAP_PASS') || this.readEnv('SMTP_PASS');
    const pass = host.toLowerCase().includes('gmail.com') ? rawPass.replace(/\s+/g, '') : rawPass;
    const configured = Boolean(host && Number.isInteger(port) && port > 0 && user && pass);
    return { configured, host, port, secure, user, pass, rawPass };
  }

  public getPublicConfig() {
    const cfg = this.getImapConfig();
    return {
      configured: cfg.configured,
      host: cfg.host || null,
      port: cfg.configured ? cfg.port : null,
      secure: cfg.configured ? cfg.secure : null,
      account: cfg.user ? cfg.user.replace(/^(.).*(@.*)$/, '$1***$2') : null,
    };
  }

  public isConfigured(): boolean {
    return this.getImapConfig().configured;
  }

  public sanitizeError(rawError: unknown, cfg: ImapConfig): string {
    let msg = rawError instanceof Error ? rawError.message : String(rawError || 'IMAP error');
    if (cfg.pass) msg = msg.split(cfg.pass).join('[REDACTED]');
    if (cfg.rawPass && cfg.rawPass !== cfg.pass) msg = msg.split(cfg.rawPass).join('[REDACTED]');
    msg = msg.replace(/\b(LOGIN|PASS)\s+\S+\s+\S+/gi, '$1 [REDACTED] [REDACTED]');
    return msg.slice(0, 300);
  }

  private async withSession<T>(
    cfg: ImapConfig,
    fn: (send: (cmd: string) => Promise<string>) => Promise<T>,
  ): Promise<T> {
    return await new Promise<T>((resolve, reject) => {
      let settled = false;
      let tagSeq = 0;
      let buffer = '';
      let waiting:
        | { tag: string; resolve: (raw: string) => void; reject: (err: Error) => void; timer: NodeJS.Timeout }
        | { tag: null; resolve: (raw: string) => void; reject: (err: Error) => void; timer: NodeJS.Timeout }
        | null = null;

      const socket: net.Socket | tls.TLSSocket = cfg.secure
        ? tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host, minVersion: 'TLSv1.2' })
        : net.connect({ host: cfg.host, port: cfg.port });

      const finish = (err: Error | null, value?: T) => {
        if (settled) return;
        settled = true;
        if (waiting) {
          clearTimeout(waiting.timer);
          waiting = null;
        }
        try {
          socket.removeAllListeners();
          socket.destroy();
        } catch {
          // ignore close errors
        }
        if (err) reject(err);
        else resolve(value as T);
      };

      socket.setTimeout(COMMAND_TIMEOUT_MS, () => {
        finish(new Error('IMAP connection timed out.'));
      });
      socket.on('error', (err) => finish(err instanceof Error ? err : new Error(String(err))));
      socket.on('close', () => {
        if (!settled) finish(new Error('IMAP connection closed unexpectedly.'));
      });

      const checkBuffer = () => {
        if (!waiting) return;
        if (waiting.tag === null) {
          const nl = buffer.indexOf('\r\n');
          if (nl === -1) return;
          const line = buffer.slice(0, nl);
          buffer = buffer.slice(nl + 2);
          const w = waiting;
          waiting = null;
          clearTimeout(w.timer);
          w.resolve(line);
          return;
        }
        const re = new RegExp(`(?:^|\\r\\n)${waiting.tag} (OK|NO|BAD)[^\\r\\n]*\\r\\n`);
        const match = re.exec(buffer);
        if (!match) return;
        const endIdx = match.index + match[0].length;
        const raw = buffer.slice(0, endIdx);
        buffer = buffer.slice(endIdx);
        const w = waiting;
        waiting = null;
        clearTimeout(w.timer);
        if (match[1] !== 'OK') {
          const detail = match[0].replace(/^\r\n/, '').trim();
          w.reject(new Error(`IMAP command failed: ${detail}`));
        } else {
          w.resolve(raw);
        }
      };

      socket.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        if (buffer.length > 2 * 1024 * 1024) {
          finish(new Error('IMAP response exceeded safety limit.'));
          return;
        }
        checkBuffer();
      });

      const waitGreeting = () =>
        new Promise<string>((res, rej) => {
          const timer = setTimeout(() => rej(new Error('IMAP greeting timed out.')), COMMAND_TIMEOUT_MS);
          waiting = { tag: null, resolve: res, reject: rej, timer };
          checkBuffer();
        });

      const send = (cmd: string) =>
        new Promise<string>((res, rej) => {
          tagSeq += 1;
          const tag = `A${String(tagSeq).padStart(3, '0')}`;
          const timer = setTimeout(() => rej(new Error(`IMAP command timed out (${tag}).`)), COMMAND_TIMEOUT_MS);
          waiting = { tag, resolve: res, reject: rej, timer };
          socket.write(`${tag} ${cmd}\r\n`);
        });

      const onConnect = async () => {
        try {
          const greeting = await waitGreeting();
          if (!/^\* (OK|PREAUTH)/i.test(greeting)) {
            throw new Error('Unexpected IMAP server greeting.');
          }
          const result = await fn(send);
          try {
            await send('LOGOUT');
          } catch {
            // ignore logout error after result collected
          }
          finish(null, result);
        } catch (err) {
          finish(err instanceof Error ? err : new Error(String(err)));
        }
      };

      socket.once(cfg.secure ? 'secureConnect' : 'connect', () => {
        void onConnect();
      });
    });
  }

  public async verifyImapConnection(mailbox = 'INBOX'): Promise<ImapVerifyResult> {
    const cfg = this.getImapConfig();
    if (!cfg.configured) {
      return {
        ok: false,
        ms: 0,
        host: cfg.host || null,
        port: cfg.port || null,
        mailbox,
        messageCount: null,
        error: 'IMAP is not configured (set IMAP_HOST/IMAP_USER/IMAP_PASS or Gmail SMTP credentials).',
      };
    }
    const started = Date.now();
    try {
      const messageCount = await this.withSession(cfg, async (send) => {
        await send(`LOGIN ${quoteImapString(cfg.user)} ${quoteImapString(cfg.pass)}`);
        const examined = await send(`EXAMINE ${quoteImapString(mailbox)}`);
        const m = /\*\s+(\d+)\s+EXISTS/i.exec(examined);
        return m ? Number(m[1]) : 0;
      });
      return {
        ok: true,
        ms: Date.now() - started,
        host: cfg.host,
        port: cfg.port,
        mailbox,
        messageCount,
      };
    } catch (error) {
      const safe = this.sanitizeError(error, cfg);
      this.logger.warn(`IMAP verification failed (${cfg.host}:${cfg.port}): ${safe}`);
      return {
        ok: false,
        ms: Date.now() - started,
        host: cfg.host,
        port: cfg.port,
        mailbox,
        messageCount: null,
        error: safe,
      };
    }
  }

  public parseFetchHeaders(rawFetch: string): ImapMessageHeader[] {
    const messages: ImapMessageHeader[] = [];
    const blockRe = /\* (\d+) FETCH \([\s\S]*?\{(\d+)\}\r\n/gi;
    let match: RegExpExecArray | null;
    while ((match = blockRe.exec(rawFetch)) !== null) {
      const seq = Number(match[1]);
      const byteLen = Number(match[2]);
      const headerStart = match.index + match[0].length;
      const headerBuf = Buffer.from(rawFetch.slice(headerStart), 'utf8').subarray(0, byteLen).toString('utf8');
      const headers = unfoldHeaders(headerBuf);
      const subject = headers.subject || '(no subject)';
      const refMatch = REF_PATTERN.exec(subject);
      messages.push({
        seq,
        from: headers.from || '',
        to: headers.to || '',
        replyTo: headers['reply-to'] || '',
        subject,
        date: headers.date || '',
        messageId: headers['message-id'] || '',
        inReplyTo: headers['in-reply-to'] || '',
        matchedRef: refMatch ? refMatch[1]!.toUpperCase() : null,
      });
    }
    return messages.sort((a, b) => b.seq - a.seq);
  }

  public async listRecentInboxHeaders(options?: {
    limit?: number;
    searchRef?: string;
    refPrefix?: string;
    mailbox?: string;
  }): Promise<ImapInboxListResult> {
    const mailbox = options?.mailbox || 'INBOX';
    const limit = Math.min(Math.max(Number(options?.limit) || 20, 1), 50);
    const searchRef = (options?.searchRef || '').replace(/[\r\n"]/g, '').trim().slice(0, 60);
    const refPrefix = (options?.refPrefix || '').trim().toUpperCase();
    const cfg = this.getImapConfig();
    if (!cfg.configured) {
      return {
        ok: false,
        mailbox,
        totalMessages: null,
        messages: [],
        error: 'IMAP is not configured (set IMAP_HOST/IMAP_USER/IMAP_PASS or Gmail SMTP credentials).',
      };
    }

    try {
      const result = await this.withSession(cfg, async (send) => {
        await send(`LOGIN ${quoteImapString(cfg.user)} ${quoteImapString(cfg.pass)}`);
        const examined = await send(`EXAMINE ${quoteImapString(mailbox)}`);
        const existsMatch = /\*\s+(\d+)\s+EXISTS/i.exec(examined);
        const total = existsMatch ? Number(existsMatch[1]) : 0;
        if (total === 0) {
          return { totalMessages: 0, messages: [] as ImapMessageHeader[] };
        }

        let seqSet: string;
        if (searchRef) {
          const searchResp = await send(`SEARCH SUBJECT ${quoteImapString(searchRef)}`);
          const line = searchResp.split(/\r?\n/).find((l) => /^\* SEARCH\b/i.test(l)) || '';
          const ids = line
            .replace(/^\* SEARCH\s*/i, '')
            .trim()
            .split(/\s+/)
            .filter((s) => /^\d+$/.test(s))
            .slice(-limit);
          if (ids.length === 0) {
            return { totalMessages: total, messages: [] as ImapMessageHeader[] };
          }
          seqSet = ids.join(',');
        } else {
          const scanWindow = refPrefix ? Math.min(total, Math.max(limit * 4, 80)) : limit;
          const start = Math.max(1, total - scanWindow + 1);
          seqSet = `${start}:${total}`;
        }

        const fetched = await send(
          `FETCH ${seqSet} (BODY.PEEK[HEADER.FIELDS (FROM TO REPLY-TO SUBJECT DATE MESSAGE-ID IN-REPLY-TO)])`,
        );
        let messages = this.parseFetchHeaders(fetched);
        if (refPrefix) {
          messages = messages.filter((m) => m.matchedRef?.startsWith(refPrefix));
        }
        return { totalMessages: total, messages: messages.slice(0, limit) };
      });
      return {
        ok: true,
        mailbox,
        totalMessages: result.totalMessages,
        messages: result.messages,
      };
    } catch (error) {
      const safe = this.sanitizeError(error, cfg);
      this.logger.warn(`IMAP inbox read failed (${cfg.host}:${cfg.port}): ${safe}`);
      return {
        ok: false,
        mailbox,
        totalMessages: null,
        messages: [],
        error: safe,
      };
    }
  }
}
