import { describe, expect, it, vi, beforeEach } from 'vitest';
import { TransactionalUnitOfWork } from '../../src/database/unit-of-work.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { ActorCode, OutboxEventType } from '@mafed/shared';

describe('TransactionalUnitOfWork Coordinator (PR-01, PR-02, DBR-04)', () => {
  let uow: TransactionalUnitOfWork;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;
  let mockOutbox: OutboxService;

  beforeEach(() => {
    mockPrisma = {
      $transaction: vi.fn(async (cb) => {
        const fakeTx = { fake: 'tx_client' };
        return await cb(fakeTx);
      }),
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    mockOutbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    } as unknown as OutboxService;

    uow = new TransactionalUnitOfWork(mockPrisma, mockAudit, mockOutbox);
  });

  it('coordinates domain mutation, audit log, and outbox event atomically', async () => {
    const result = await uow.execute(async (ctx) => {
      // 1. Audit log
      await ctx.audit({
        entityType: 'FeeStructure',
        entityId: 'fee_1',
        action: 'APPROVE',
        actorCode: ActorCode.ACT_02,
      });

      // 2. Outbox event
      await ctx.emit({
        eventType: OutboxEventType.EV_09_FEE_VERSION_APPROVED,
        aggregateType: 'FeeStructure',
        aggregateId: 'fee_1',
        payload: { versionNumber: 2 },
      });

      return { success: true };
    });

    expect(result).toEqual({ success: true });
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: 'FeeStructure' }),
      { fake: 'tx_client' },
    );
    expect(mockOutbox.emit).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: OutboxEventType.EV_09_FEE_VERSION_APPROVED }),
      { fake: 'tx_client' },
    );
  });

  it('propagates transaction error causing complete rollback', async () => {
    await expect(
      uow.execute(async (ctx) => {
        await ctx.audit({
          entityType: 'Test',
          entityId: 't1',
          action: 'CREATE',
          actorCode: ActorCode.ACT_01,
        });
        throw new Error('Database constraint error in business logic');
      }),
    ).rejects.toThrow('Database constraint error in business logic');
  });
});
