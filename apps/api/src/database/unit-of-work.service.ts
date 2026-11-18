import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from './prisma.service.js';
import { AuditLogService, type AuditLogEntry } from '../audit/audit-log.service.js';
import { OutboxService, type EmitOutboxEventParams } from '../events/outbox.service.js';

export interface UnitOfWorkContext {
  tx: Prisma.TransactionClient;
  audit(entry: AuditLogEntry): Promise<void>;
  emit<T = Record<string, unknown>>(params: EmitOutboxEventParams<T>): Promise<void>;
}

/**
 * Enterprise Transactional Unit of Work (UoW) Coordinator
 * Source Authority: PR-01, PR-02, DBR-04, ARCHITECTURE.md Section 3
 *
 * Guarantees that:
 * 1. Domain state mutations
 * 2. Immutable audit logs (SC-21, IC-14)
 * 3. Outbox domain events (DBR-04, EV-01..14)
 * are committed together atomically in a SINGLE PostgreSQL transaction.
 */
@Injectable()
export class TransactionalUnitOfWork {
  private readonly logger = new Logger(TransactionalUnitOfWork.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogService: AuditLogService,
    private readonly outboxService: OutboxService,
  ) {}

  /**
   * Executes a business operation within an atomic transaction
   */
  async execute<T>(
    operation: (ctx: UnitOfWorkContext) => Promise<T>,
    options?: { timeout?: number; maxWait?: number },
  ): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        const ctx: UnitOfWorkContext = {
          tx,
          audit: (entry: AuditLogEntry) => this.auditLogService.log(entry, tx),
          emit: <P = Record<string, unknown>>(params: EmitOutboxEventParams<P>) =>
            this.outboxService.emit(params, tx),
        };

        return await operation(ctx);
      },
      {
        timeout: options?.timeout ?? 10000, // 10 seconds default
        maxWait: options?.maxWait ?? 5000,
      },
    );
  }
}
