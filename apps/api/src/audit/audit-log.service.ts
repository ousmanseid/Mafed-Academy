import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import { ActorCode } from '@mafed/shared';

export interface AuditLogEntry {
  entityType: string;
  entityId: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'PUBLISH' | 'APPROVE' | 'REJECT' | 'LOGIN' | 'REVOKE';
  performedByPersonId?: string;
  actorCode: ActorCode;
  ipAddress?: string;
  userAgent?: string;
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

    const sanitizedBefore = entry.beforeState ? this.maskSensitiveData(entry.beforeState) : Prisma.JsonNull;
    const sanitizedAfter = entry.afterState ? this.maskSensitiveData(entry.afterState) : Prisma.JsonNull;

    await client.auditLog.create({
      data: {
        entityType: entry.entityType,
        entityId: entry.entityId,
        action: entry.action,
        actorPersonId: entry.performedByPersonId,
        actorCode: entry.actorCode,
        ipAddress: entry.ipAddress,
        userAgent: entry.userAgent,
        beforeState: sanitizedBefore as Prisma.InputJsonValue,
        afterState: sanitizedAfter as Prisma.InputJsonValue,
      },
    });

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
