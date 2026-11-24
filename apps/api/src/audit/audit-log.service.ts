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
  /** UserAccount id of the actor, used by the modern domain services. */
  actorUserId?: string;
  /** Person id of the actor, used by the legacy auth endpoints. */
  performedByPersonId?: string;
  actorCode?: ActorCode;
  ipAddress?: string;
  userAgent?: string;
  reason?: string;
  /** Domain event payload; persisted as the redacted "after" snapshot. */
  details?: Record<string, unknown> | null;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
}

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
    const sanitizedBefore = before ? this.maskSensitiveData(before) : Prisma.JsonNull;
    const sanitizedAfter = after ? this.maskSensitiveData(after) : Prisma.JsonNull;

    // Legacy domain services and their consumers read the original field names
    // from this payload. Keep them alongside the Prisma schema columns so the
    // audit contract stays unchanged for both.
    const data = {
      targetEntity: entry.entityType,
      targetId: entry.entityId,
      action: entry.action,
      actorUserId: entry.actorUserId ?? entry.performedByPersonId,
      actorRole: entry.actorCode,
      eventCategory: entry.entityType,
      reason: entry.reason,
      ipAddress: entry.ipAddress,
      beforeRedacted: sanitizedBefore as Prisma.InputJsonValue,
      afterRedacted: sanitizedAfter as Prisma.InputJsonValue,
      entityType: entry.entityType,
      entityId: entry.entityId,
      actorCode: entry.actorCode,
      beforeState: sanitizedBefore as Prisma.InputJsonValue,
      afterState: sanitizedAfter as Prisma.InputJsonValue,
    };

    await client.auditLog.create({ data: data as Prisma.AuditLogCreateInput });

    this.logger.debug(
      `Audit logged: [${entry.action}] on ${entry.entityType}:${entry.entityId} by ${entry.actorCode}`,
    );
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
