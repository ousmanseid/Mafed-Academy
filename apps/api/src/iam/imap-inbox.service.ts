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
  allowInsecurePlaintext: boolean;
}

export interface ImapAttachmentMeta {
  filename: string;
  contentType: string;
  sizeBytes: number;
  blockedExecutable: boolean;
}

export interface ImapFetchedMessage {
  uid: number;
  uidValidity: number | null;
  from: string;
  fromEmail: string;
  to: string;
  replyTo: string;
  subject: string;
  date: string;
  messageId: string;
  inReplyTo: string;
  references: string;
  matchedRef: string | null;
  textBody: string;
  htmlSanitized: string;
  attachments: ImapAttachmentMeta[];
  isBounce: boolean;
  isSelfCopy: boolean;
  truncated: boolean;
}

export interface ImapSyncFetchResult {
  ok: boolean;
  mailbox: string;
  uidValidity: number | null;
  uidNext: number | null;
  totalMessages: number | null;
  messages: ImapFetchedMessage[];
  error?: string;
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
const DEFAULT_MAX_MESSAGE_BYTES = 262_144; // 256 KB safety cap per message
const DANGEROUS_EXT_RE = /\.(?:exe|bat|cmd|com|scr|pif|msi|vbs|js|jse|wsf|ps1|sh|dll|hta|jar)$/i;
const EMAIL_ADDR_RE = /<([^<>@\s]+@[^<>@\s]+)>|([^\s<>,;"']+@[^\s<>,;"']+)/;

function extractEmailAddress(header: string): string {
  const m = EMAIL_ADDR_RE.exec(String(header || ''));
  return (m?.[1] || m?.[2] || '').trim().toLowerCase();
}

function decodeQuotedPrintable(input: string, charset: string): string {
  const unfolded = input.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < unfolded.length; i++) {
    const ch = unfolded[i]!;
    if (ch === '=' && /^[0-9A-F]{2}$/i.test(unfolded.slice(i + 1, i + 3))) {
      bytes.push(parseInt(unfolded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(unfolded.charCodeAt(i) & 0xff);
    }
  }
  return Buffer.from(bytes).toString(charset === 'utf-8' ? 'utf8' : 'latin1');
}

function decodeBodyTransfer(body: string, encoding: string, charset: string): string {
  const enc = (encoding || '').toLowerCase().trim();
  const cs = (charset || 'utf-8').toLowerCase().trim();
  if (enc === 'base64') {
    const cleaned = body.replace(/\s+/g, '');
    try {
      return Buffer.from(cleaned, 'base64').toString(cs === 'utf-8' ? 'utf8' : 'latin1');
    } catch {
      return body;
    }
  }
  if (enc === 'quoted-printable') {
    return decodeQuotedPrintable(body, cs);
  }
  return body;
}

/**
 * Strips scripts, styles, embeds, inline event handlers, and unsafe URI schemes from inbound HTML.
 * Produces safe preview text or stripped markup — never executed in the browser directly.
 */
export function sanitizeInboundHtml(html: string): string {
  return String(html || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|iframe|object|embed|svg|math|form|meta|link|base)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|svg|math|form|meta|link|base|input|button)\b[^>]*\/?>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+(?:href|src|action|formaction)\s*=\s*(?:"\s*(?:javascript|vbscript|data):[^"]*"|'\s*(?:javascript|vbscript|data):[^']*'|(?:javascript|vbscript|data):[^\s>]+)/gi, '')
    .replace(/\s+style\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/<[^>]+>/g, (tag) => (/^<\/?(?:p|br|div|b|strong|i|em|ul|ol|li|blockquote)\b/i.test(tag) ? tag : ' '))
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
    .slice(0, 8000);
}

function htmlToPlainText(html: string): string {
  return sanitizeInboundHtml(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 8000);
}

function parseMimeParam(header: string, paramName: string): string {
  const re = new RegExp(`(?:^|;)\\s*${paramName}\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))`, 'i');
  const m = re.exec(header || '');
  return (m?.[1] || m?.[2] || '').trim();
}

function parseMimeParts(rawMessage: string, state: {
  textParts: string[];
  htmlParts: string[];
  attachments: ImapAttachmentMeta[];
}, depth = 0): void {
  if (depth > 5) return;
  const sepIdx = rawMessage.search(/\r?\n\r?\n/);
  if (sepIdx === -1) return;
  const rawHeaders = rawMessage.slice(0, sepIdx);
  const sepLen = rawMessage.slice(sepIdx).startsWith('\r\n\r\n') ? 4 : 2;
  const body = rawMessage.slice(sepIdx + sepLen);
  const headers = unfoldHeaders(rawHeaders);
  const contentType = headers['content-type'] || 'text/plain; charset=utf-8';
  const disposition = headers['content-disposition'] || '';
  const transferEnc = headers['content-transfer-encoding'] || '7bit';
  const charset = parseMimeParam(contentType, 'charset') || 'utf-8';
  const boundary = parseMimeParam(contentType, 'boundary');

  if (/^multipart\//i.test(contentType) && boundary) {
    const delimiter = `--${boundary}`;
    const chunks = body.split(delimiter);
    for (let i = 1; i < chunks.length; i++) {
      const part = chunks[i]!;
      if (part.startsWith('--')) break;
      const trimmed = part.replace(/^\r?\n/, '').replace(/\r?\n$/, '');
      if (trimmed) parseMimeParts(trimmed, state, depth + 1);
    }
    return;
  }

  const filename = decodeMimeWords(
    parseMimeParam(disposition, 'filename') || parseMimeParam(contentType, 'name') || '',
  ).trim();
  const isAttachment =
    /^attachment\b/i.test(disposition) ||
    (filename.length > 0 && !/^text\/(?:plain|html)\b/i.test(contentType));
  if (isAttachment) {
    const estBytes =
      transferEnc.toLowerCase() === 'base64'
        ? Math.floor((body.replace(/\s+/g, '').length * 3) / 4)
        : Buffer.byteLength(body, 'utf8');
    const safeMime = contentType.split(';')[0]!.trim().toLowerCase() || 'application/octet-stream';
    state.attachments.push({
      filename: (filename || 'attachment').slice(0, 140),
      contentType: safeMime.slice(0, 80),
      sizeBytes: estBytes,
      blockedExecutable: DANGEROUS_EXT_RE.test(filename) || /x-msdownload|x-sh|javascript|executable/i.test(safeMime),
    });
    return;
  }

  if (/^text\/plain\b/i.test(contentType)) {
    const decoded = decodeBodyTransfer(body, transferEnc, charset).trim();
    if (decoded) state.textParts.push(decoded.slice(0, 8000));
  } else if (/^text\/html\b/i.test(contentType)) {
    const decoded = decodeBodyTransfer(body, transferEnc, charset).trim();
    if (decoded) state.htmlParts.push(decoded.slice(0, 16_000));
  }
}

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
    const allowInsecurePlaintext = this.readEnv('IMAP_ALLOW_INSECURE_PLAINTEXT').toLowerCase() === 'true';
    return { configured, host, port, secure, user, pass, rawPass, allowInsecurePlaintext };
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
    if (!cfg.secure && !cfg.allowInsecurePlaintext) {
      throw new Error('Refusing plaintext IMAP LOGIN without TLS (set IMAP_SECURE=true on port 993).');
    }
    return await new Promise<T>((resolve, reject) => {
      let settled = false;
      let tagSeq = 0;
      const chunks: Buffer[] = [];
      let totalBytes = 0;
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

      const consumeBuffer = (): Buffer => {
        const combined = chunks.length === 1 ? chunks[0]! : Buffer.concat(chunks);
        chunks.length = 0;
        totalBytes = 0;
        return combined;
      };

      const checkBuffer = () => {
        if (!waiting) return;
        const buf = consumeBuffer();
        const text = buf.toString('utf8');
        if (waiting.tag === null) {
          const nl = buf.indexOf(0x0a); // \n
          if (nl === -1) {
            if (buf.length > 0) {
              chunks.push(buf);
              totalBytes = buf.length;
            }
            return;
          }
          const line = buf.subarray(0, nl).toString('utf8').replace(/\r$/, '');
          const rest = buf.subarray(nl + 1);
          if (rest.length > 0) {
            chunks.push(rest);
            totalBytes = rest.length;
          }
          const w = waiting;
          waiting = null;
          clearTimeout(w.timer);
          w.resolve(line);
          return;
        }
        const re = new RegExp(`(?:^|\\r\\n)${waiting.tag} (OK|NO|BAD)[^\\r\\n]*\\r\\n`);
        const match = re.exec(text);
        if (!match) {
          if (buf.length > 0) {
            chunks.push(buf);
            totalBytes = buf.length;
          }
          return;
        }
        const endByteIdx = Buffer.byteLength(text.slice(0, match.index + match[0].length), 'utf8');
        const raw = buf.subarray(0, endByteIdx).toString('utf8');
        const rest = buf.subarray(endByteIdx);
        if (rest.length > 0) {
          chunks.push(rest);
          totalBytes = rest.length;
        }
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
        chunks.push(chunk);
        totalBytes += chunk.length;
        if (totalBytes > 4 * 1024 * 1024) {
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

  public parseFetchedMessage(rawFetch: string, uidValidity: number | null, mailboxUser: string, maxBytes: number): ImapFetchedMessage[] {
    const out: ImapFetchedMessage[] = [];
    const blockRe = /\* \d+ FETCH \(([^\r\n]*?)\{(\d+)\}\r\n/gi;
    const rawBuf = Buffer.from(rawFetch, 'utf8');
    let match: RegExpExecArray | null;
    while ((match = blockRe.exec(rawFetch)) !== null) {
      const meta = match[1] || '';
      const uidMatch = /\bUID\s+(\d+)/i.exec(meta);
      const uid = uidMatch ? Number(uidMatch[1]) : 0;
      const literalLen = Number(match[2]);
      const bodyStartBytes = Buffer.byteLength(rawFetch.slice(0, match.index + match[0].length), 'utf8');
      const truncated = literalLen > maxBytes;
      const sliceBuf = rawBuf.subarray(bodyStartBytes, bodyStartBytes + Math.min(literalLen, maxBytes));
      const rawMessage = sliceBuf.toString('utf8');
      const sepIdx = rawMessage.search(/\r?\n\r?\n/);
      const rawHeaders = sepIdx === -1 ? rawMessage : rawMessage.slice(0, sepIdx);
      const headers = unfoldHeaders(rawHeaders);

      const mimeState = { textParts: [] as string[], htmlParts: [] as string[], attachments: [] as ImapAttachmentMeta[] };
      parseMimeParts(rawMessage, mimeState);

      const from = headers.from || '';
      const fromEmail = extractEmailAddress(from);
      const subject = headers.subject || '(no subject)';
      const refMatch = REF_PATTERN.exec(subject);
      const officialEmail = mailboxUser.trim().toLowerCase();
      const autoSubmitted = (headers['auto-submitted'] || '').toLowerCase();
      const isBounce =
        /mailer-daemon|postmaster|delivery-status/i.test(from) ||
        /delivery status notification|undeliverable|mail delivery subsystem|returned mail/i.test(subject) ||
        autoSubmitted === 'auto-replied' ||
        autoSubmitted === 'auto-generated';
      const isSelfCopy =
        Boolean(officialEmail && fromEmail === officialEmail) &&
        /website inquiry \[|hr alert|smtp test message|new newsletter subscriber/i.test(subject);

      const rawHtml = mimeState.htmlParts.join('\n').trim();
      const htmlSanitized = rawHtml ? sanitizeInboundHtml(rawHtml) : '';
      const textBody = (mimeState.textParts.join('\n\n').trim() || (rawHtml ? htmlToPlainText(rawHtml) : '')).slice(0, 8000);

      out.push({
        uid,
        uidValidity,
        from,
        fromEmail,
        to: headers.to || '',
        replyTo: headers['reply-to'] || '',
        subject,
        date: headers.date || '',
        messageId: headers['message-id'] || '',
        inReplyTo: headers['in-reply-to'] || '',
        references: headers.references || '',
        matchedRef: refMatch ? refMatch[1]!.toUpperCase() : null,
        textBody,
        htmlSanitized,
        attachments: mimeState.attachments.slice(0, 20),
        isBounce,
        isSelfCopy,
        truncated,
      });
    }
    return out.sort((a, b) => a.uid - b.uid);
  }

  /**
   * Strictly read-only fetch of new messages via UIDVALIDITY/UID cursor and BODY.PEEK[].
   * Never marks messages read, moves, flags, or deletes anything in Gmail.
   */
  public async fetchIncomingMessages(options?: {
    mailbox?: string;
    lastUid?: number;
    lastUidValidity?: number | null;
    maxMessages?: number;
    maxMessageBytes?: number;
  }): Promise<ImapSyncFetchResult> {
    const mailbox = options?.mailbox || 'INBOX';
    const maxMessages = Math.min(Math.max(Number(options?.maxMessages) || 25, 1), 50);
    const maxMessageBytes = Math.min(Math.max(Number(options?.maxMessageBytes) || DEFAULT_MAX_MESSAGE_BYTES, 16_384), 524_288);
    const cfg = this.getImapConfig();
    if (!cfg.configured) {
      return {
        ok: false,
        mailbox,
        uidValidity: null,
        uidNext: null,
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
        const uvMatch = /\[UIDVALIDITY\s+(\d+)\]/i.exec(examined);
        const unMatch = /\[UIDNEXT\s+(\d+)\]/i.exec(examined);
        const totalMessages = existsMatch ? Number(existsMatch[1]) : 0;
        const uidValidity = uvMatch ? Number(uvMatch[1]) : null;
        const uidNext = unMatch ? Number(unMatch[1]) : null;
        if (totalMessages === 0) {
          return { uidValidity, uidNext, totalMessages: 0, messages: [] as ImapFetchedMessage[] };
        }

        const sameMailboxEpoch =
          options?.lastUidValidity != null &&
          uidValidity != null &&
          options.lastUidValidity === uidValidity &&
          typeof options.lastUid === 'number' &&
          options.lastUid > 0;

        let targetUids: number[];
        if (sameMailboxEpoch) {
          const searchResp = await send(`UID SEARCH UID ${options!.lastUid! + 1}:*`);
          const line = searchResp.split(/\r?\n/).find((l) => /^\* SEARCH\b/i.test(l)) || '';
          targetUids = line
            .replace(/^\* SEARCH\s*/i, '')
            .trim()
            .split(/\s+/)
            .filter((s) => /^\d+$/.test(s))
            .map(Number)
            .filter((u) => u > options!.lastUid!)
            .sort((a, b) => a - b)
            .slice(0, maxMessages);
        } else {
          const start = Math.max(1, totalMessages - maxMessages + 1);
          const uidListResp = await send(`FETCH ${start}:${totalMessages} (UID)`);
          targetUids = [...uidListResp.matchAll(/\bUID\s+(\d+)/gi)]
            .map((m) => Number(m[1]))
            .sort((a, b) => a - b)
            .slice(-maxMessages);
        }

        if (targetUids.length === 0) {
          return { uidValidity, uidNext, totalMessages, messages: [] as ImapFetchedMessage[] };
        }

        // Fetch capped byte prefix per UID so large messages never blow memory.
        const messages: ImapFetchedMessage[] = [];
        for (const uid of targetUids) {
          const fetched = await send(`UID FETCH ${uid} (UID BODY.PEEK[]<0.${maxMessageBytes}>)`);
          const parsed = this.parseFetchedMessage(fetched, uidValidity, cfg.user, maxMessageBytes);
          messages.push(...parsed);
        }
        return { uidValidity, uidNext, totalMessages, messages };
      });
      return {
        ok: true,
        mailbox,
        uidValidity: result.uidValidity,
        uidNext: result.uidNext,
        totalMessages: result.totalMessages,
        messages: result.messages,
      };
    } catch (error) {
      const safe = this.sanitizeError(error, cfg);
      this.logger.warn(`IMAP incoming sync fetch failed (${cfg.host}:${cfg.port}): ${safe}`);
      return {
        ok: false,
        mailbox,
        uidValidity: null,
        uidNext: null,
        totalMessages: null,
        messages: [],
        error: safe,
      };
    }
  }
}
