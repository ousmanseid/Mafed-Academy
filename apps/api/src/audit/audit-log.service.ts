import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import { ActorCode } from '@mafed/shared';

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
  constructor(private readonly prisma: PrismaService) {}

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

    const writeOperation = () =>
      client.auditLog.create({
        data: {
          actorUserId,
          actorRole: entry.actorCode ?? null,
          eventCategory: (entry.eventCategory ?? entry.entityType).slice(0, 60),
          action: entry.action.slice(0, 80),
          targetEntity: entry.entityType.slice(0, 60),
          targetId: entry.entityId ? String(entry.entityId).slice(0, 80) : null,
          reason: entry.reason ?? null,
          beforeRedacted: sanitizedBefore as Prisma.InputJsonValue,
          afterRedacted: sanitizedAfter as Prisma.InputJsonValue,
          ipAddress: entry.ipAddress ? entry.ipAddress.slice(0, 45) : null,
        },
      });

    if (!tx && typeof this.prisma.withRetry === 'function') {
      await this.prisma.withRetry(writeOperation, 2);
    } else {
      await writeOperation();
    }

    this.logger.debug(
      `Audit logged: [${entry.action}] on ${entry.entityType}:${entry.entityId} by ${entry.actorCode ?? 'system'}`,
    );
  }

  /**
   * Read-only filtered query for Super Admin & Auditor audit trail inspection (SC-21, UC-45)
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
    limit?: number;
  }) {
    const limit = Math.min(Math.max(filters?.limit ?? 100, 1), 500);
    const where: Prisma.AuditLogWhereInput = {};

    if (filters?.targetEntity) where.targetEntity = filters.targetEntity;
    if (filters?.eventCategory) where.eventCategory = filters.eventCategory;
    if (filters?.action) where.action = { contains: filters.action, mode: 'insensitive' };
    if (filters?.actorRole) where.actorRole = filters.actorRole;
    if (filters?.actorUserId && UUID_REGEX.test(filters.actorUserId)) {
      where.actorUserId = filters.actorUserId;
    }
    if (filters?.from || filters?.to) {
      where.createdAt = {
        ...(filters.from ? { gte: filters.from } : {}),
        ...(filters.to ? { lte: filters.to } : {}),
      };
    }
    if (filters?.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { action: { contains: q, mode: 'insensitive' } },
        { targetEntity: { contains: q, mode: 'insensitive' } },
        { targetId: { contains: q, mode: 'insensitive' } },
        { reason: { contains: q, mode: 'insensitive' } },
        { actorRole: { contains: q, mode: 'insensitive' } },
      ];
    }

    const rows = await this.prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    const userIds = Array.from(
      new Set(rows.map((r) => r.actorUserId).filter((v): v is string => Boolean(v))),
    );
    const users =
      userIds.length > 0
        ? await this.prisma.userAccount.findMany({
            where: { id: { in: userIds } },
            select: {
              id: true,
              username: true,
              email: true,
              person: { select: { firstName: true, lastName: true } },
            },
          })
        : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    return rows.map((row) => {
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
        ipAddress: row.ipAddress,
        createdAt: row.createdAt,
      };
    });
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
