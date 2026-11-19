import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import { OutboxEventType } from '@mafed/shared';

export interface EmitOutboxEventParams<T = Record<string, unknown>> {
  eventType: OutboxEventType;
  aggregateType: string;
  aggregateId: string;
  payload: T;
}

/**
 * Enterprise Transactional Outbox Event Dispatcher
 * Source Authority: ARCHITECTURE.md Section 3, DBR-04, Table 3.1
 *
 * Guarantees at-least-once delivery by writing event records
 * to outbox_event inside the SAME ACID transaction as domain state mutations.
 */
@Injectable()
export class OutboxService {
  private readonly logger = new Logger(OutboxService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Emits an outbox event. Requires or defaults to transaction client `tx`.
   */
  async emit<T = Record<string, unknown>>(
    params: EmitOutboxEventParams<T>,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx || this.prisma;

    await client.outboxEvent.create({
      data: {
        eventType: params.eventType,
        aggregateType: params.aggregateType,
        aggregateId: params.aggregateId,
        payload: params.payload as unknown as Prisma.InputJsonValue,
        status: 'Pending',
        retryCount: 0,
      },
    });

    this.logger.debug(
      `Outbox event emitted: [${params.eventType}] for ${params.aggregateType}:${params.aggregateId}`,
    );
  }
}
