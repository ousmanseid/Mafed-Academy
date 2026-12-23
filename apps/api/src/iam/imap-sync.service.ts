import { createHash } from 'node:crypto';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { AuditLogService } from '../audit/audit-log.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { ImapFetchedMessage, ImapInboxService } from './imap-inbox.service.js';

export const IMAP_SYNC_STATE_KEY = 'email.imap_sync.state';
const DEFAULT_SYNC_INTERVAL_MS = 60_000;
const MIN_SYNC_INTERVAL_MS = 30_000;

export interface ImapSyncState {
  lastSyncedAt: string | null;
  lastAttemptAt: string | null;
  lastUidValidity: number | null;
  lastUid: number;
  lastTotalMessages: number | null;
  lastStatus: 'ok' | 'error' | 'disabled' | 'idle';
  lastError: string | null;
  importedTotal: number;
  lastBatchImported: number;
  lastBatchMatched: number;
}

export interface ImapSyncRunResult {
  ok: boolean;
  skipped?: boolean;
  fetched: number;
  imported: number;
  duplicates: number;
  matchedInquiries: number;
  bounces: number;
  error?: string;
}

function normalizeMessageIds(raw: string): string[] {
  if (!raw) return [];
  return [...raw.matchAll(/<([^<>\s]+)>/g)].map((m) => m[1]!.toLowerCase()).concat(
    raw
      .split(/\s+/)
      .map((s) => s.replace(/^<|>$/g, '').trim().toLowerCase())
      .filter((s) => s.includes('@')),
  ).filter((v, i, arr) => v.length > 0 && arr.indexOf(v) === i);
}

export function buildInboundDedupeKey(msg: Pick<ImapFetchedMessage, 'messageId' | 'uidValidity' | 'uid' | 'fromEmail' | 'subject' | 'date'>): string {
  const seed = msg.messageId
    ? `mid:${msg.messageId.trim().toLowerCase()}`
    : `uid:${msg.uidValidity ?? 0}:${msg.uid}:${msg.fromEmail}:${msg.subject}:${msg.date}`;
  return `in_${createHash('sha256').update(seed).digest('hex').slice(0, 48)}`;
}

export function extractBounceDetails(msg: Pick<ImapFetchedMessage, 'isBounce' | 'subject' | 'textBody' | 'fromEmail'>, officialEmail: string) {
  if (!msg.isBounce) {
    return { bounceRecipients: [] as string[], bounceCode: null as string | null, bounceKind: null as 'temporary_delay' | 'permanent_bounce' | null, bounceReason: null as string | null };
  }
  const text = String(msg.textBody || '');
  const codeMatch = /\b([45]\d{2}\s+\d\.\d\.\d)\b/.exec(text) || /\b([45]\d{2})\b/.exec(text);
  const bounceCode = codeMatch ? codeMatch[1]! : null;
  const isDelay =
    Boolean(bounceCode && /^4/.test(bounceCode)) ||
    /delivery incomplete|delay|temporar|overquota|try again/i.test(`${msg.subject} ${text}`);
  const bounceKind: 'temporary_delay' | 'permanent_bounce' = isDelay ? 'temporary_delay' : 'permanent_bounce';

  const official = officialEmail.trim().toLowerCase();
  const candidates = new Set<string>();
  const targetedMatches = [
    ...text.matchAll(/(?:Final-Recipient:\s*rfc822;\s*|Original-Recipient:\s*rfc822;\s*|delivering (?:your )?message to\s+|failed for\s+|recipient\s+)<?([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})>?/gi),
    ...text.matchAll(/<([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})>/gi),
  ];
  for (const m of targetedMatches) {
    const email = (m[1] || '').trim().toLowerCase();
    if (!email || email === official || email === msg.fromEmail.toLowerCase()) continue;
    if (/mailer-daemon|postmaster|noreply|no-reply|googlemail\.com$/i.test(email)) continue;
    candidates.add(email);
  }
  const reasonLine =
    text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => /\b([45]\d{2}\s+\d\.\d\.\d|storage space|does not exist|user unknown|mailbox unavailable|rejected|blocked|quota)\b/i.test(l)) ||
    msg.subject;

  return {
    bounceRecipients: [...candidates].slice(0, 10),
    bounceCode,
    bounceKind,
    bounceReason: reasonLine.slice(0, 300),
  };
}

/**
 * Periodically synchronizes new incoming messages from the official Gmail IMAP inbox
 * into immutable AuditLog records (`targetEntity: 'InboundEmail'`) and threads visitor
 * replies directly onto matching `contact.inquiry.INQ-*` records.
 *
 * Guarantees:
 * - Read-only IMAP access (EXAMINE + BODY.PEEK[]): never modifies or deletes Gmail messages.
 * - Zero duplicate imports (stable SHA-256 key on Message-ID or UIDVALIDITY+UID).
 * - Cursor (`email.imap_sync.state`) advances ONLY after DB persistence succeeds.
 * - Row-locked JSON updates (`SELECT ... FOR UPDATE`) prevent reply overwrite races.
 * - Safe sanitized text/HTML previews and metadata-only attachment records.
 */
@Injectable()
export class ImapSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ImapSyncService.name);
  private timer: NodeJS.Timeout | null = null;
  private syncing = false;

  constructor(
    private readonly config: ConfigService,
    private readonly imapInbox: ImapInboxService,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly audit?: AuditLogService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  private readEnv(key: string): string {
    const v = this.config?.get<unknown>(key);
    if (v !== undefined && v !== null && String(v).trim().length > 0) return String(v).trim();
    return process.env[key]?.trim() || '';
  }

  private isAutoSyncEnabled(): boolean {
    const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
    if (isTest) return false;
    return this.readEnv('IMAP_AUTO_SYNC').toLowerCase() !== 'false' && this.imapInbox.isConfigured() && Boolean(this.prisma);
  }

  onModuleInit(): void {
    if (!this.isAutoSyncEnabled()) return;
    const intervalMs = Math.max(Number(this.readEnv('IMAP_SYNC_INTERVAL_MS') || DEFAULT_SYNC_INTERVAL_MS), MIN_SYNC_INTERVAL_MS);
    this.timer = setInterval(() => {
      void this.syncNow().catch((err) =>
        this.logger.warn(`Scheduled IMAP sync failed: ${(err as Error)?.message || err}`),
      );
    }, intervalMs);
    this.timer.unref?.();
    // Run first sync shortly after boot without blocking startup.
    const kickoff = setTimeout(() => {
      void this.syncNow().catch(() => undefined);
    }, 15_000);
    kickoff.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private defaultState(): ImapSyncState {
    return {
      lastSyncedAt: null,
      lastAttemptAt: null,
      lastUidValidity: null,
      lastUid: 0,
      lastTotalMessages: null,
      lastStatus: this.imapInbox.isConfigured() ? 'idle' : 'disabled',
      lastError: null,
      importedTotal: 0,
      lastBatchImported: 0,
      lastBatchMatched: 0,
    };
  }

  public async getSyncStatus(): Promise<ImapSyncState & { autoSyncEnabled: boolean; syncIntervalMs: number; syncing: boolean }> {
    const syncIntervalMs = Math.max(Number(this.readEnv('IMAP_SYNC_INTERVAL_MS') || DEFAULT_SYNC_INTERVAL_MS), MIN_SYNC_INTERVAL_MS);
    const autoSyncEnabled = this.isAutoSyncEnabled();
    if (!this.prisma) {
      return { ...this.defaultState(), autoSyncEnabled, syncIntervalMs, syncing: this.syncing };
    }
    const row = await this.prisma.systemConfig.findUnique({ where: { key: IMAP_SYNC_STATE_KEY } }).catch(() => null);
    const val = (row?.valueJson as Partial<ImapSyncState> | null) ?? {};
    return {
      ...this.defaultState(),
      ...val,
      autoSyncEnabled,
      syncIntervalMs,
      syncing: this.syncing,
    };
  }

  private async saveState(state: ImapSyncState): Promise<void> {
    if (!this.prisma) return;
    await this.prisma.systemConfig.upsert({
      where: { key: IMAP_SYNC_STATE_KEY },
      update: { valueJson: state as unknown as Prisma.InputJsonValue, category: 'EmailSync' },
      create: { key: IMAP_SYNC_STATE_KEY, valueJson: state as unknown as Prisma.InputJsonValue, category: 'EmailSync' },
    });
  }

  private async findMatchingInquiryKey(
    msg: ImapFetchedMessage,
    inquiryRowsCache?: { loaded: boolean; rows: Array<{ key: string; valueJson: any }> },
  ): Promise<string | null> {
    if (!this.prisma) return null;
    // 1. Direct reference code in Subject (must exist in system_config).
    if (msg.matchedRef && msg.matchedRef.startsWith('INQ-')) {
      const candidateKey = `contact.inquiry.${msg.matchedRef}`;
      const exists = await this.prisma.systemConfig.findUnique({
        where: { key: candidateKey },
        select: { key: true },
      });
      if (exists) return exists.key;
    }

    // 2. Threading headers (`In-Reply-To` / `References`) matched against stored message IDs.
    const threadIds = [
      ...normalizeMessageIds(msg.inReplyTo),
      ...normalizeMessageIds(msg.references),
    ];
    if (threadIds.length === 0) return null;
    const uniqueIds = [...new Set(threadIds)].slice(0, 12);
    // Load the inquiry table at most once per sync batch instead of once per threaded email.
    let rows: Array<{ key: string; valueJson: any }>;
    if (inquiryRowsCache) {
      if (!inquiryRowsCache.loaded) {
        inquiryRowsCache.rows = await this.prisma.systemConfig.findMany({
          where: { key: { startsWith: 'contact.inquiry.' } },
          select: { key: true, valueJson: true },
          orderBy: { updatedAt: 'desc' },
          take: 200,
        });
        inquiryRowsCache.loaded = true;
      }
      rows = inquiryRowsCache.rows;
    } else {
      rows = await this.prisma.systemConfig.findMany({
        where: { key: { startsWith: 'contact.inquiry.' } },
        select: { key: true, valueJson: true },
        orderBy: { updatedAt: 'desc' },
        take: 200,
      });
    }
    for (const row of rows) {
      const v = (row.valueJson as Record<string, any> | null) ?? {};
      const knownIds = new Set<string>();
      for (const field of [v.messageId, v.confirmationMessageId]) {
        if (typeof field === 'string') {
          for (const id of normalizeMessageIds(field)) knownIds.add(id);
        }
      }
      if (Array.isArray(v.replies)) {
        for (const rep of v.replies) {
          if (typeof rep?.messageId === 'string') {
            for (const id of normalizeMessageIds(rep.messageId)) knownIds.add(id);
          }
        }
      }
      if (uniqueIds.some((tid) => knownIds.has(tid))) {
        return row.key;
      }
    }
    return null;
  }

  private async appendInboundReplyToInquiry(inquiryKey: string, inboundKey: string, msg: ImapFetchedMessage): Promise<boolean> {
    if (!this.prisma) return false;
    return await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ key: string; value_json: any }>>`
        SELECT key, value_json FROM system_config WHERE key = ${inquiryKey} FOR UPDATE`;
      const row = locked[0];
      if (!row) return false;
      const val = (row.value_json && typeof row.value_json === 'object' ? row.value_json : {}) as Record<string, any>;
      const prior: any[] = Array.isArray(val.inboundReplies) ? val.inboundReplies : [];
      if (prior.some((r) => r?.inboundKey === inboundKey)) return false;

      const parsedDate = msg.date ? new Date(msg.date) : null;
      const receivedAt = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : new Date().toISOString();
      const entry = {
        inboundKey,
        from: msg.from.slice(0, 240),
        fromEmail: msg.fromEmail.slice(0, 200),
        subject: msg.subject.slice(0, 240),
        textBody: msg.textBody.slice(0, 8000),
        messageId: msg.messageId || null,
        inReplyTo: msg.inReplyTo || null,
        attachments: msg.attachments,
        receivedAt,
        direction: 'inbound',
        status: 'RECEIVED',
      };
      const nextInbound = [...prior, entry];
      await tx.systemConfig.update({
        where: { key: inquiryKey },
        data: {
          valueJson: {
            ...val,
            inboundReplies: nextInbound,
            inboundReplyCount: nextInbound.length,
            lastInboundAt: receivedAt,
          } as unknown as Prisma.InputJsonValue,
        },
      });
      return true;
    });
  }

  public async syncNow(): Promise<ImapSyncRunResult> {
    if (this.syncing) {
      return { ok: true, skipped: true, fetched: 0, imported: 0, duplicates: 0, matchedInquiries: 0, bounces: 0 };
    }
    if (!this.imapInbox.isConfigured()) {
      return { ok: false, skipped: true, fetched: 0, imported: 0, duplicates: 0, matchedInquiries: 0, bounces: 0, error: 'IMAP is not configured.' };
    }
    if (!this.prisma || !this.audit) {
      return { ok: false, skipped: true, fetched: 0, imported: 0, duplicates: 0, matchedInquiries: 0, bounces: 0, error: 'Database unavailable.' };
    }

    this.syncing = true;
    const prev = await this.getSyncStatus();
    const attemptAt = new Date().toISOString();
    try {
      const fetchRes = await this.imapInbox.fetchIncomingMessages({
        mailbox: 'INBOX',
        lastUid: prev.lastUid,
        lastUidValidity: prev.lastUidValidity,
        maxMessages: 25,
      });

      if (!fetchRes.ok) {
        await this.saveState({
          ...prev,
          lastAttemptAt: attemptAt,
          lastStatus: 'error',
          lastError: fetchRes.error || 'IMAP fetch failed',
          lastBatchImported: 0,
          lastBatchMatched: 0,
        });
        return { ok: false, fetched: 0, imported: 0, duplicates: 0, matchedInquiries: 0, bounces: 0, error: fetchRes.error };
      }

      const messages = fetchRes.messages;
      const dedupeKeys = messages.map((m) => buildInboundDedupeKey(m));
      const existingRows =
        dedupeKeys.length > 0
          ? await this.prisma.auditLog.findMany({
              where: { targetEntity: 'InboundEmail', targetId: { in: dedupeKeys } },
              select: { targetId: true },
              take: dedupeKeys.length,
            })
          : [];
      const existingSet = new Set(existingRows.map((r) => r.targetId).filter(Boolean));

      let imported = 0;
      let duplicates = 0;
      let matchedInquiries = 0;
      let bounces = 0;
      let highestUid = prev.lastUidValidity === fetchRes.uidValidity ? prev.lastUid : 0;

      const inquiryRowsCache = { loaded: false, rows: [] as Array<{ key: string; valueJson: any }> };
      for (let i = 0; i < messages.length; i++) {
        const msg = messages[i]!;
        const inboundKey = dedupeKeys[i]!;
        if (existingSet.has(inboundKey)) {
          duplicates += 1;
          if (msg.uid > highestUid) highestUid = msg.uid;
          continue;
        }

        const matchedInquiryKey = !msg.isSelfCopy && !msg.isBounce ? await this.findMatchingInquiryKey(msg, inquiryRowsCache) : null;
        const matchedInquiryRef = matchedInquiryKey ? matchedInquiryKey.replace('contact.inquiry.', '') : null;

        // Persist inquiry reply BEFORE recording sync cursor so a crash never drops a reply.
        if (matchedInquiryKey) {
          await this.appendInboundReplyToInquiry(matchedInquiryKey, inboundKey, msg);
          matchedInquiries += 1;
        }

        const kind = msg.isBounce
          ? 'bounce'
          : msg.isSelfCopy
            ? 'internal'
            : matchedInquiryRef
              ? 'inquiry'
              : 'unmatched';
        if (msg.isBounce) bounces += 1;
        const bounceInfo = extractBounceDetails(msg, this.readEnv('SMTP_FROM_EMAIL') || this.readEnv('SMTP_USER') || '');

        const parsedDate = msg.date ? new Date(msg.date) : null;
        const receivedAt = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : new Date().toISOString();

        await this.audit.log({
          entityType: 'InboundEmail',
          entityId: inboundKey,
          eventCategory: 'Email',
          action: 'EMAIL_RECEIVED',
          afterState: {
            inboundKey,
            uid: msg.uid,
            uidValidity: msg.uidValidity,
            from: msg.from.slice(0, 240),
            fromEmail: msg.fromEmail.slice(0, 200),
            to: msg.to.slice(0, 240),
            replyTo: msg.replyTo.slice(0, 240),
            subject: msg.subject.slice(0, 240),
            date: receivedAt,
            messageId: msg.messageId || null,
            inReplyTo: msg.inReplyTo || null,
            references: msg.references ? msg.references.slice(0, 400) : null,
            matchedRef: matchedInquiryRef || msg.matchedRef,
            kind,
            isBounce: msg.isBounce,
            isSelfCopy: msg.isSelfCopy,
            ...(msg.isBounce ? bounceInfo : {}),
            textBody: msg.textBody.slice(0, 8000),
            htmlSanitized: msg.htmlSanitized.slice(0, 8000),
            attachments: msg.attachments,
            truncated: msg.truncated,
            status: 'RECEIVED',
          },
        });

        imported += 1;
        if (msg.uid > highestUid) highestUid = msg.uid;
      }

      // Advance cursor only AFTER every message in the batch was safely persisted.
      await this.saveState({
        lastSyncedAt: new Date().toISOString(),
        lastAttemptAt: attemptAt,
        lastUidValidity: fetchRes.uidValidity,
        lastUid: highestUid,
        lastTotalMessages: fetchRes.totalMessages,
        lastStatus: 'ok',
        lastError: null,
        importedTotal: prev.importedTotal + imported,
        lastBatchImported: imported,
        lastBatchMatched: matchedInquiries,
      });

      if (matchedInquiries > 0) {
        this.realtime?.publish({ domain: 'admissions', action: 'INQUIRY_REPLY_RECEIVED', broad: true } as any);
      }
      if (imported > 0) {
        this.realtime?.publish({ domain: 'admin', action: 'INBOUND_EMAIL_SYNCED', broad: true } as any);
      }

      return { ok: true, fetched: messages.length, imported, duplicates, matchedInquiries, bounces };
    } catch (err) {
      const safeMsg = err instanceof Error ? err.message.slice(0, 300) : String(err).slice(0, 300);
      this.logger.warn(`IMAP sync failed: ${safeMsg}`);
      await this.saveState({
        ...prev,
        lastAttemptAt: attemptAt,
        lastStatus: 'error',
        lastError: safeMsg,
        lastBatchImported: 0,
        lastBatchMatched: 0,
      }).catch(() => undefined);
      return { ok: false, fetched: 0, imported: 0, duplicates: 0, matchedInquiries: 0, bounces: 0, error: safeMsg };
    } finally {
      this.syncing = false;
    }
  }

  public async listSyncedInboundEmails(params?: {
    search?: string;
    matchedRef?: string;
    kind?: string;
    page?: number;
    pageSize?: number;
  }) {
    const page = Math.max(Number(params?.page) || 1, 1);
    const pageSize = Math.min(Math.max(Number(params?.pageSize) || 25, 1), 100);
    if (!this.prisma) {
      return { items: [], total: 0, page, pageSize, totalPages: 1 };
    }
    const skip = (page - 1) * pageSize;
    const clauses: Prisma.Sql[] = [Prisma.sql`target_entity = 'InboundEmail'`];
    const kind = params?.kind?.trim();
    if (kind && kind !== 'all') {
      clauses.push(Prisma.sql`after_redacted->>'kind' = ${kind}`);
    }
    const matchedRef = params?.matchedRef?.trim().toUpperCase();
    if (matchedRef) {
      clauses.push(Prisma.sql`UPPER(COALESCE(after_redacted->>'matchedRef', '')) LIKE ${`%${matchedRef}%`}`);
    }
    const q = params?.search?.trim();
    if (q) {
      const like = `%${q}%`;
      clauses.push(Prisma.sql`(
        COALESCE(after_redacted->>'from', '') ILIKE ${like}
        OR COALESCE(after_redacted->>'subject', '') ILIKE ${like}
        OR COALESCE(after_redacted->>'textBody', '') ILIKE ${like}
        OR COALESCE(after_redacted->>'matchedRef', '') ILIKE ${like}
      )`);
    }
    const whereSql = Prisma.join(clauses, ' AND ');
    const [countRows, rows] = await Promise.all([
      this.prisma.$queryRaw<Array<{ n: number }>>`SELECT COUNT(*)::int AS n FROM audit_log WHERE ${whereSql}`,
      this.prisma.$queryRaw<Array<{ id: string; target_id: string | null; after_redacted: any; created_at: Date }>>`
        SELECT id, target_id, after_redacted, created_at
          FROM audit_log
         WHERE ${whereSql}
         ORDER BY created_at DESC
         LIMIT ${pageSize} OFFSET ${skip}`,
    ]);
    const total = countRows[0]?.n ?? 0;
    return {
      items: rows.map((r) => {
        const a = (r.after_redacted as Record<string, any> | null) ?? {};
        return {
          id: r.id,
          inboundKey: a.inboundKey || r.target_id,
          from: a.from || '',
          fromEmail: a.fromEmail || '',
          to: a.to || '',
          replyTo: a.replyTo || '',
          subject: a.subject || '(no subject)',
          date: a.date || r.created_at.toISOString(),
          messageId: a.messageId || null,
          inReplyTo: a.inReplyTo || null,
          matchedRef: a.matchedRef || null,
          kind: a.kind || 'unmatched',
          isBounce: Boolean(a.isBounce),
          isSelfCopy: Boolean(a.isSelfCopy),
          textBody: a.textBody || '',
          attachments: Array.isArray(a.attachments) ? a.attachments : [],
          truncated: Boolean(a.truncated),
          status: a.status || 'RECEIVED',
          syncedAt: r.created_at,
        };
      }),
      total,
      page,
      pageSize,
      totalPages: Math.max(Math.ceil(total / pageSize), 1),
    };
  }
}
