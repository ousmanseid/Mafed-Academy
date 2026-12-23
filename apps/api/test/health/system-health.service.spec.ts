import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SystemHealthService } from '../../src/health/system-health.service.js';

describe('SystemHealthService (MOD-16, INT-13, SC-32)', () => {
  let service: SystemHealthService;
  let mockPrisma: any;
  let mockAudit: any;

  beforeEach(() => {
    mockPrisma = {
      $queryRaw: vi.fn(),
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
      outboxEvent: {
        count: vi.fn(),
      },
      backupRecord: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
      },
    };

    mockAudit = {
      log: vi.fn().mockResolvedValue({ id: 'aud-1' }),
    };

    service = new SystemHealthService(mockPrisma, mockAudit);
  });

  it('returns instant liveness status (INT-13)', () => {
    const live = service.getLiveness();
    expect(live.status).toBe('UP');
    expect(typeof live.uptimeSeconds).toBe('number');
  });

  it('returns UP readiness when DB is connected, outbox clean, and backup rehearsal compliant within 30 days (SC-32)', async () => {
    mockPrisma.$queryRaw.mockResolvedValue([{ 1: 1 }]);
    mockPrisma.outboxEvent.count
      .mockResolvedValueOnce(0) // pending
      .mockResolvedValueOnce(0); // deadletters

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    mockPrisma.backupRecord.findFirst.mockResolvedValue({
      id: 'bak-1',
      createdAt: new Date(),
      status: 'Verified',
      restoreVerifiedAt: sevenDaysAgo,
    });

    const ready = await service.getReadiness();

    expect(ready.status).toBe('UP');
    expect(ready.checks.database.status).toBe('UP');
    expect(ready.checks.outboxQueue.status).toBe('UP');
    expect(ready.checks.disasterRecovery.isRehearsalCompliant).toBe(true);
    expect(ready.checks.disasterRecovery.daysSinceLastRehearsal).toBe(7);
  });

  it('returns DEGRADED when disaster recovery rehearsal is overdue beyond 30 days (SC-32)', async () => {
    mockPrisma.$queryRaw.mockResolvedValue([{ 1: 1 }]);
    mockPrisma.outboxEvent.count
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(0);

    const fortyDaysAgo = new Date();
    fortyDaysAgo.setDate(fortyDaysAgo.getDate() - 40);

    mockPrisma.backupRecord.findFirst.mockResolvedValue({
      id: 'bak-old',
      createdAt: fortyDaysAgo,
      restoreVerifiedAt: fortyDaysAgo,
    });

    const ready = await service.getReadiness();

    expect(ready.status).toBe('DEGRADED');
    expect(ready.checks.disasterRecovery.isRehearsalCompliant).toBe(false);
    expect(ready.checks.disasterRecovery.daysSinceLastRehearsal).toBe(40);
  });

  it('returns DOWN when database connectivity fails', async () => {
    mockPrisma.$queryRaw.mockRejectedValue(new Error('Connection refused to postgres:5432'));

    const ready = await service.getReadiness();

    expect(ready.status).toBe('DOWN');
    expect(ready.checks.database.status).toBe('DOWN');
  });
});
