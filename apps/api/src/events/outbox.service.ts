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

  constructor(private readonly prisma: PrismaService) { }

  /**
   * Emits an outbox event. Requires or defaults to transaction client `tx`.
   *
   * The positional form is kept for domain services that predate the params
   * object; aggregate metadata is derived from the event payload in that case.
   */
  async emit<T = Record<string, unknown>>(
    eventType: OutboxEventType,
    payload: T,
    tx?: Prisma.TransactionClient,
  ): Promise<void>;
  async emit<T = Record<string, unknown>>(
    params: EmitOutboxEventParams<T>,
    tx?: Prisma.TransactionClient,
  ): Promise<void>;
  async emit<T = Record<string, unknown>>(
    paramsOrEventType: EmitOutboxEventParams<T> | OutboxEventType,
    payloadOrTx?: T | Prisma.TransactionClient,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    let params: EmitOutboxEventParams<T>;
    let transactionClient: Prisma.TransactionClient | undefined;

    if (typeof paramsOrEventType === 'string') {
      const payload = (payloadOrTx ?? {}) as T;
      const payloadRecord = payload as Record<string, unknown>;
      params = {
        eventType: paramsOrEventType,
        aggregateType:
          typeof payloadRecord.aggregateType === 'string'
            ? payloadRecord.aggregateType
            : 'DomainEvent',
        aggregateId:
          typeof payloadRecord.aggregateId === 'string' ? payloadRecord.aggregateId : '',
        payload,
      };
      transactionClient = tx;
    } else {
      params = paramsOrEventType;
      transactionClient = payloadOrTx as Prisma.TransactionClient | undefined;
    }

    const client = transactionClient || this.prisma;

    await client.outboxEvent.create({
      data: {
        eventType: params.eventType,
        aggregateType: params.aggregateType,
        aggregateId: params.aggregateId || '00000000-0000-0000-0000-000000000000',
        payload: params.payload as unknown as Prisma.InputJsonValue,
        status: 'Pending',
        attempts: 0,
      },
    });

    this.logger.debug(
      `Outbox event emitted: [${params.eventType}] for ${params.aggregateType}:${params.aggregateId}`,
    );
  }
}
