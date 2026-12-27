import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import { ActorCode } from '@mafed/shared';
import { deferredWrite } from '../database/deferred-write.js';
import { redactAuditSnapshot, redactAuditText } from '../iam/email-privacy.js';
import { normalizeIp } from '../config/client-ip.js';

/** Domain-specific audit event codes are stored as strings (see AuditLog.action in Prisma). */
export type AuditAction = string;

export interface AuditLogEntry {
  entityType: string;
  entityId: string;
  action: AuditAction;
  eventCategory?: string;
  /** UserAccount id of the actor, used by the modern domain services. */
  actorUserId?: string;
  /** Person id of the actor, used by the legacy auth endpoints. */
  performedByPersonId?: string;
  actorCode?: ActorCode | string;
  ipAddress?: string;
  userAgent?: string;
  reason?: string;
  /** Domain event payload; persisted as the redacted "after" snapshot. */
  details?: Record<string, unknown> | null;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Enterprise Audit Logging Service
 * Source Authority: SC-21, IC-14, TC-077
 *
 * Rules:
 * - Records are strictly append-only (IC-14 trigger blocks UPDATE and DELETE)
 * - Must mask confidential fields (passwords, tokens, payment secrets)
 * - Supports executing inside a Prisma interactive transaction client
 */
@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);
  constructor(private readonly prisma: PrismaService) { }

  private isSensitiveKey(key: string): boolean {
    const lower = key.toLowerCase();
    return (
      lower.includes('password') ||
      lower.includes('token') ||
      lower.includes('secret') ||
      lower.includes('cvv') ||
      lower.includes('cardnumber') ||
      lower.includes('auth')
    );
  }

  /**
   * Writes an audit entry. Can accept a transaction client `tx` to commit atomically.
   */
  async log(entry: AuditLogEntry, tx?: Prisma.TransactionClient): Promise<void> {
    const client = tx || this.prisma;

    const before = entry.beforeState ?? null;
    const after = entry.afterState ?? entry.details ?? null;
    const afterWithMeta =
      entry.userAgent && (!after || typeof after === 'object')
        ? { ...(after ?? {}), userAgent: entry.userAgent }
        : after;

    const sanitizedBefore = before ? this.maskSensitiveData(before) : Prisma.JsonNull;
    const sanitizedAfter = afterWithMeta ? this.maskSensitiveData(afterWithMeta) : Prisma.JsonNull;
    const rawActorId = entry.actorUserId ?? entry.performedByPersonId;
    const actorUserId = rawActorId && UUID_REGEX.test(rawActorId) ? rawActorId : null;

    const data = {
      actorUserId,
      actorRole: entry.actorCode ?? null,
      eventCategory: (entry.eventCategory ?? entry.entityType).slice(0, 60),
      action: entry.action.slice(0, 80),
      targetEntity: entry.entityType.slice(0, 60),
      targetId: entry.entityId ? String(entry.entityId).slice(0, 80) : null,
      reason: entry.reason ?? null,
      beforeRedacted: sanitizedBefore as Prisma.InputJsonValue,
      afterRedacted: sanitizedAfter as Prisma.InputJsonValue,
      ipAddress: normalizeIp(entry.ipAddress),
    };
    const writeOperation = () => client.auditLog.create({ data });

    if (tx && typeof tx.$executeRaw === 'function') {
      // Same row as below. Inside a transaction the caller does not wait for it separately; it commits with the rest.
      await deferredWrite(tx, Prisma.sql`
        INSERT INTO audit_log
          (id, actor_user_id, actor_role, event_category, action, target_entity, target_id, reason, before_redacted, after_redacted, ip_address)
        VALUES (
          ${randomUUID()}::uuid, ${data.actorUserId}::uuid, ${data.actorRole}, ${data.eventCategory}, ${data.action},
          ${data.targetEntity}, ${data.targetId}, ${data.reason},
          ${before ? JSON.stringify(sanitizedBefore) : 'null'}::jsonb, ${afterWithMeta ? JSON.stringify(sanitizedAfter) : 'null'}::jsonb, ${data.ipAddress ?? null}
        )`);
    } else if (!tx && typeof this.prisma.withRetry === 'function') {
      await this.prisma.withRetry(writeOperation, 2);
    } else {
      await writeOperation();
    }

    this.logger.debug(
      `Audit logged: [${entry.action}] on ${entry.entityType}:${entry.entityId} by ${entry.actorCode ?? 'system'}`,
    );
  }

  /**
   * Read-only filtered query for Super Admin & authorized governance audit trail inspection (SC-21, UC-45)
   */
  async queryLogs(filters?: {
    targetEntity?: string;
    eventCategory?: string;
    action?: string;
    actorRole?: string;
    actorUserId?: string;
    search?: string;
    from?: Date;
    to?: Date;
    /** Cursor: only rows older than this time (the createdAt of the last row already shown). */
    before?: Date;
    limit?: number;
    /** False for lists that show one line per row: the stored before/after states are then not read. */
    withStates?: boolean;
  }) {
    const limit = Math.min(Math.max(filters?.limit ?? 100, 1), 500);
    // The whole e-mail kept for a retry is never shown, so only the fact that there is one is read.
    const states =
      filters?.withStates === false
        ? Prisma.sql`NULL::jsonb AS "beforeRedacted", NULL::jsonb AS "afterRedacted"`
        : Prisma.sql`a.before_redacted AS "beforeRedacted",
             CASE WHEN a.target_entity = 'EmailDelivery' AND jsonb_typeof(a.after_redacted -> 'retryPayload') = 'object'
                  THEN jsonb_set(a.after_redacted, '{retryPayload}', 'true'::jsonb) ELSE a.after_redacted END AS "afterRedacted"`;
    const where: Prisma.Sql[] = [Prisma.sql`TRUE`];

    if (filters?.targetEntity) where.push(Prisma.sql`a.target_entity = ${filters.targetEntity}`);
    if (filters?.eventCategory) where.push(Prisma.sql`a.event_category = ${filters.eventCategory}`);
    if (filters?.action) where.push(Prisma.sql`a.action ILIKE ${`%${filters.action}%`}`);
    if (filters?.actorRole) where.push(Prisma.sql`a.actor_role = ${filters.actorRole}`);
    if (filters?.actorUserId && UUID_REGEX.test(filters.actorUserId)) {
      where.push(Prisma.sql`a.actor_user_id = ${filters.actorUserId}::uuid`);
    }
    if (filters?.from) where.push(Prisma.sql`a.created_at >= ${filters.from}`);
    if (filters?.to) where.push(Prisma.sql`a.created_at <= ${filters.to}`);
    if (filters?.before) where.push(Prisma.sql`a.created_at < ${filters.before}`);
    if (filters?.search?.trim()) {
      const like = `%${filters.search.trim()}%`;
      // A person's name or username finds the rows they performed.
      where.push(Prisma.sql`(a.action ILIKE ${like} OR a.target_entity ILIKE ${like} OR a.target_id ILIKE ${like}
        OR a.reason ILIKE ${like} OR a.actor_role ILIKE ${like} OR a.event_category ILIKE ${like}
        OR a.actor_user_id IN (
          SELECT su.id FROM user_account su JOIN person sp ON sp.id = su.person_id
           WHERE su.username ILIKE ${like} OR sp.first_name ILIKE ${like} OR sp.last_name ILIKE ${like}
           ORDER BY su.id LIMIT 50))`);
    }

    // One round trip: the rows with the account that acted and, for rows about accounts, the account they are about
    // (it may since have been deleted: then the stored snapshot names it).
    const rows = await this.prisma.$queryRaw<
      Array<{
        id: string; actorUserId: string | null; actorRole: string | null; eventCategory: string; action: string;
        targetEntity: string; targetId: string | null; reason: string | null; beforeRedacted: Prisma.JsonValue;
        afterRedacted: Prisma.JsonValue; ipAddress: string | null; createdAt: Date;
        actorUsername: string | null; actorFirst: string | null; actorLast: string | null;
        targetUsername: string | null; targetFirst: string | null; targetLast: string | null;
      }>
    >`
      SELECT a.id, a.actor_user_id AS "actorUserId", a.actor_role AS "actorRole", a.event_category AS "eventCategory",
             a.action, a.target_entity AS "targetEntity", a.target_id AS "targetId", a.reason,
             ${states}, a.ip_address AS "ipAddress",
             a.created_at AS "createdAt",
             au.username AS "actorUsername", ap.first_name AS "actorFirst", ap.last_name AS "actorLast",
             tu.username AS "targetUsername", tp.first_name AS "targetFirst", tp.last_name AS "targetLast"
        FROM (
          SELECT page.*, row_number() OVER () AS row_no
            FROM (SELECT a.* FROM audit_log a WHERE ${Prisma.join(where, ' AND ')} ORDER BY a.created_at DESC LIMIT ${limit}) page
        ) a
        LEFT JOIN user_account au ON au.id = a.actor_user_id
        LEFT JOIN person ap ON ap.id = au.person_id
        LEFT JOIN user_account tu
          ON a.target_entity = 'UserAccount'
         AND tu.id = CASE WHEN a.target_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN a.target_id::uuid END
        LEFT JOIN person tp ON tp.id = tu.person_id
       ORDER BY a.row_no`;

    const userMap = new Map<string, { username: string; person: { firstName: string | null; lastName: string | null } }>();
    for (const r of rows) {
      if (r.targetId && r.targetUsername) {
        userMap.set(r.targetId, { username: r.targetUsername, person: { firstName: r.targetFirst, lastName: r.targetLast } });
      }
      if (r.actorUserId && r.actorUsername) {
        userMap.set(r.actorUserId, { username: r.actorUsername, person: { firstName: r.actorFirst, lastName: r.actorLast } });
      }
    }

    return rows.map((stored) => {
      // The audit trail shows that an email was sent, never what it said.
      const row = {
        ...stored,
        targetId: redactAuditText(stored.targetEntity, stored.targetId),
        reason: redactAuditText(stored.targetEntity, stored.reason),
        beforeRedacted: redactAuditSnapshot(stored.targetEntity, stored.beforeRedacted),
        afterRedacted: redactAuditSnapshot(stored.targetEntity, stored.afterRedacted),
      };
      const actor = row.actorUserId ? userMap.get(row.actorUserId) : undefined;
      const actorName = actor
        ? `${actor.person?.firstName ?? ''} ${actor.person?.lastName ?? ''}`.trim() || actor.username
        : null;
      return {
        id: row.id,
        actorUserId: row.actorUserId,
        actorUsername: actor?.username ?? null,
        actorName,
        actorRole: row.actorRole,
        eventCategory: row.eventCategory,
        action: row.action,
        targetEntity: row.targetEntity,
        targetId: row.targetId,
        reason: row.reason,
        beforeRedacted: row.beforeRedacted,
        afterRedacted: row.afterRedacted,
        // Rows are append-only: an old value that is not an address is shown as not available, never rewritten.
        ipAddress: normalizeIp(row.ipAddress),
        createdAt: row.createdAt,
        targetLabel: AuditLogService.targetLabel(row, userMap),
        summary: AuditLogService.summarize(row),
      };
    });
  }

  /** A readable name for the record a row is about, when one can be resolved. */
  private static targetLabel(row: { targetEntity: string | null; targetId: string | null; beforeRedacted: unknown; afterRedacted: unknown }, users: Map<string, any>): string | null {
    if (row.targetEntity === 'UserAccount' && row.targetId) {
      const u = users.get(row.targetId);
      if (u) return `${`${u.person?.firstName ?? ''} ${u.person?.lastName ?? ''}`.trim() || u.username} (@${u.username})`;
      const snap = (row.beforeRedacted ?? row.afterRedacted) as Record<string, unknown> | null;
      if (snap && typeof snap === 'object' && snap.username) return `${snap.fullName ?? ''} (@${String(snap.username)})`.trim();
    }
    const snap = (row.afterRedacted ?? row.beforeRedacted) as Record<string, unknown> | null;
    if (snap && typeof snap === 'object') {
      for (const k of ['name', 'title', 'username', 'invoiceNumber', 'receiptNumber', 'studentCode', 'employeeCode', 'applicationNumber', 'subjectCode', 'sectionName', 'roleCode', 'code', 'examination', 'subject', 'email']) {
        if (typeof snap[k] === 'string' && snap[k]) return String(snap[k]);
      }
    }
    return null;
  }

  /** One line describing what changed: the reason, or the changed fields of before -> after. */
  private static summarize(row: { action?: string; reason: string | null; beforeRedacted: unknown; afterRedacted: unknown }): string | null {
    if (row.reason) return row.reason;
    const before = (row.beforeRedacted && typeof row.beforeRedacted === 'object' ? row.beforeRedacted : {}) as Record<string, unknown>;
    const after = (row.afterRedacted && typeof row.afterRedacted === 'object' ? row.afterRedacted : {}) as Record<string, unknown>;
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
    if (keys.length === 0) {
      if (row.action === 'LOGOUT') return 'User signed out';
      return null;
    }
    const show = (v: unknown) => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v).slice(0, 40) : String(v).slice(0, 40));
    const parts = keys
      .filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]))
      .slice(0, 4)
      .map((k) => (k in before && k in after ? `${k}: ${show(before[k])} → ${show(after[k])}` : `${k}: ${show(k in after ? after[k] : before[k])}`));
    return parts.length ? parts.join('; ') : null;
  }

  /**
   * Recursively masks sensitive fields before persisting to audit log
   */
  maskSensitiveData(data: Record<string, unknown>): Record<string, unknown> {
    const masked: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(data)) {
      if (this.isSensitiveKey(key)) {
        masked[key] = '[REDACTED]';
      } else if (value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)) {
        masked[key] = this.maskSensitiveData(value as Record<string, unknown>);
      } else {
        masked[key] = value;
      }
    }

    return masked;
  }
}
