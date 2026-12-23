import { describe, it, expect, vi, beforeEach } from 'vitest';
import { OutboxEventType } from '@mafed/shared';
import { QueueService } from '../src/queue/queue.service.js';
import { OutboxPollerWorker } from '../src/workers/outbox-poller.worker.js';
import type { WorkerDbClient } from '../src/db/prisma.js';

function createDb(rows: any[]): WorkerDbClient {
  return {
    outboxEvent: {
      findMany: vi.fn().mockResolvedValue(rows),
      findUnique: vi.fn(async ({ where }: any) => rows.find((r) => r.id === where.id) ?? null),
      update: vi.fn(async ({ where, data }: any) => {
        const target = rows.find((r) => r.id === where.id);
        if (target) Object.assign(target, data);
        return target ?? {};
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const matches = rows.filter(
          (r) =>
            (!where.id || r.id === where.id) &&
            (!where.status?.in || where.status.in.includes(r.status)) &&
            (!where.status || typeof where.status !== 'string' || r.status === where.status),
        );
        for (const m of matches) {
          if (where.availableAt?.lte && m.availableAt > where.availableAt.lte) continue;
          Object.assign(m, data);
        }
        return { count: matches.length };
      }),
      create: vi.fn().mockResolvedValue({ id: 'new-evt' }),
    },
    notification: { create: vi.fn().mockResolvedValue({ id: 'n-1' }) },
    notificationDelivery: { create: vi.fn().mockResolvedValue({ id: 'd-1' }) },
    appointment: { findMany: vi.fn().mockResolvedValue([]), update: vi.fn() },
    offer: { findMany: vi.fn().mockResolvedValue([]), update: vi.fn() },
    seatReservation: { update: vi.fn() },
    seatCapacity: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
    userAccount: { findMany: vi.fn().mockResolvedValue([]) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
    $transaction: vi.fn(async (fn: any) => fn(this)),
  };
}

describe('Outbox DB-backed dispatch reliability', () => {
  let queueService: QueueService;

  beforeEach(async () => {
    queueService = new QueueService('redis://localhost:6379');
    await queueService.start();
  });

  it('never marks an outbox event Published when direct dispatch fails, preserves notificationId, and succeeds after worker restart', async () => {
    const row = {
      id: 'evt-restart-1',
      eventType: OutboxEventType.EV_08_PAYMENT_ALLOCATED_AND_RECEIPTED,
      aggregateType: 'Receipt',
      aggregateId: 'rct-1',
      status: 'Pending',
      attempts: 0,
      availableAt: new Date(Date.now() - 1000),
      payload: {
        receiptNumber: 'RCT-2026-001',
        amount: 2500,
        recipientEmail: 'parent@example.org',
        recipientUserId: 'usr-parent-1',
      },
      createdAt: new Date(),
    };
    const db = createDb([row]);

    // First worker instance fails SMTP delivery after persisting the in-app notification.
    const failingDispatcher = {
      dispatch: vi.fn().mockResolvedValue({
        notificationId: 'notif-persisted-1',
        smsSent: false,
        emailSent: false,
        inAppCreated: true,
        emailDetail: 'ETIMEDOUT',
        status: 'PARTIAL',
      }),
    };
    const worker1 = new OutboxPollerWorker(queueService, db, failingDispatcher as any);
    const res1 = await worker1.pollAndProcess();

    expect(res1.processedCount).toBe(1);
    expect(res1.successCount).toBe(0);
    expect(res1.failureCount).toBe(1);
    expect(row.status).toBe('Failed');
    expect(row.attempts).toBe(1);
    // Preserves created notificationId so retry does not create duplicate in-app notifications.
    expect((row.payload as any).notificationId).toBe('notif-persisted-1');

    // Simulate worker restart with a fresh OutboxPollerWorker once backoff elapses.
    row.availableAt = new Date(Date.now() - 1000);
    const okDispatcher = {
      dispatch: vi.fn().mockResolvedValue({
        notificationId: 'notif-persisted-1',
        smsSent: false,
        emailSent: true,
        inAppCreated: true,
        emailDetail: '<msg-ok@example.org>',
        status: 'DELIVERED',
      }),
    };
    const worker2 = new OutboxPollerWorker(queueService, db, okDispatcher as any);
    const res2 = await worker2.pollAndProcess();

    expect(res2.processedCount).toBe(1);
    expect(res2.successCount).toBe(1);
    expect(row.status).toBe('Published');
    expect(okDispatcher.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        notificationId: 'notif-persisted-1',
        recipientEmail: 'parent@example.org',
      }),
    );
  });

  it('dead-letters events after 5 failed attempts and records OUTBOX_DEAD_LETTER audit log', async () => {
    const row = {
      id: 'evt-dlq-1',
      eventType: OutboxEventType.EV_02_ADMISSION_DECISION_OR_OFFER,
      aggregateType: 'Offer',
      aggregateId: 'off-1',
      status: 'Failed',
      attempts: 4,
      availableAt: new Date(Date.now() - 1000),
      payload: {
        applicantEmail: 'applicant@example.org',
        studentName: 'Test Applicant',
      },
      createdAt: new Date(),
    };
    const db = createDb([row]);
    const failingDispatcher = {
      dispatch: vi.fn().mockResolvedValue({
        notificationId: 'n-dlq',
        smsSent: false,
        emailSent: false,
        inAppCreated: false,
        emailDetail: '550 User unknown',
        status: 'FAILED',
      }),
    };
    const worker = new OutboxPollerWorker(queueService, db, failingDispatcher as any);
    const res = await worker.pollAndProcess();

    expect(res.failureCount).toBe(1);
    expect(res.deadLetterCount).toBe(1);
    expect(row.status).toBe('DeadLetter');
    expect(row.attempts).toBe(5);
    expect(db.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'OUTBOX_DEAD_LETTER',
          targetEntity: 'OutboxEvent',
          targetId: 'evt-dlq-1',
        }),
      }),
    );
  });

  it('respects bounded concurrency when dispatching multiple outbox rows', async () => {
    let active = 0;
    let peak = 0;
    const rows = Array.from({ length: 6 }, (_, i) => ({
      id: `evt-c-${i}`,
      eventType: OutboxEventType.EV_01_APPLICATION_SUBMITTED,
      aggregateType: 'Application',
      aggregateId: `app-${i}`,
      status: 'Pending',
      attempts: 0,
      availableAt: new Date(Date.now() - 1000),
      payload: { applicantEmail: `applicant${i}@example.org`, applicationNumber: `APP-${i}` },
      createdAt: new Date(),
    }));
    const db = createDb(rows);
    const slowDispatcher = {
      dispatch: vi.fn(async () => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 20));
        active -= 1;
        return {
          notificationId: 'n-c',
          smsSent: false,
          emailSent: true,
          inAppCreated: false,
          status: 'DELIVERED',
        };
      }),
    };
    process.env.OUTBOX_CONCURRENCY = '2';
    try {
      const worker = new OutboxPollerWorker(queueService, db, slowDispatcher as any);
      const res = await worker.pollAndProcess();
      expect(res.successCount).toBe(6);
      expect(peak).toBeLessThanOrEqual(2);
      expect(peak).toBeGreaterThanOrEqual(1);
    } finally {
      delete process.env.OUTBOX_CONCURRENCY;
    }
  });

  it('resolves DB recipients for domain outbox events and skips duplicates already recorded in EmailDelivery', async () => {
    const rows = [
      {
        id: 'evt-fv-1',
        eventType: OutboxEventType.EV_09_FEE_VERSION_APPROVED,
        aggregateType: 'fee_version',
        aggregateId: 'fv-1',
        status: 'Pending',
        attempts: 0,
        availableAt: new Date(Date.now() - 1000),
        payload: { feeVersionId: 'fv-1', versionNo: 2 },
        createdAt: new Date(),
      },
      {
        id: 'evt-apt-1',
        eventType: OutboxEventType.EV_10_APPOINTMENT_STATUS_CHANGED,
        aggregateType: 'Appointment',
        aggregateId: 'apt-1',
        status: 'Pending',
        attempts: 0,
        availableAt: new Date(Date.now() - 1000),
        payload: {
          appointmentId: 'apt-1',
          employeeId: 'emp-1',
          appointmentType: 'DepartmentHead',
          previousStatus: 'Draft',
          newStatus: 'Active',
        },
        createdAt: new Date(),
      },
    ];
    const db = createDb(rows);
    db.feeVersion = {
      findUnique: vi.fn().mockResolvedValue({ id: 'fv-1', name: '2026 Tariff', versionNo: 2 }),
    };
    db.userRole = {
      findMany: vi.fn().mockResolvedValue([
        {
          userId: 'fin-1',
          user: {
            id: 'fin-1',
            email: 'finance@example.org',
            username: 'finance.m',
            person: { firstName: 'M', lastName: 'Fin', primaryEmail: null },
          },
        },
        {
          userId: 'fin-2',
          user: {
            id: 'fin-2',
            email: 'finance2@example.org',
            username: 'finance.2',
            person: { firstName: 'F', lastName: 'Two', primaryEmail: null },
          },
        },
      ]),
    };
    db.employee = {
      findUnique: vi.fn().mockResolvedValue({
        id: 'emp-1',
        person: {
          firstName: 'Abel',
          lastName: 'Depart',
          primaryEmail: 'abel@example.org',
          userAccount: { id: 'u-dh-1', email: 'abel@example.org' },
        },
      }),
    };
    // Simulate fin-1 was already dispatched inline so worker only dispatches fin-2 and apt-1.
    db.auditLog.findFirst = vi.fn(async ({ where }: any) => {
      if (where?.targetId === 'wrk_fv_fv-1_fin-1') return { id: 'already-sent' };
      return null;
    });

    const dispatched: any[] = [];
    const dispatcher = {
      dispatch: vi.fn(async (dto: any) => {
        dispatched.push(dto);
        return {
          notificationId: `n-${dispatched.length}`,
          smsSent: false,
          emailSent: true,
          inAppCreated: true,
          status: 'DELIVERED',
        };
      }),
    };

    const worker = new OutboxPollerWorker(queueService, db, dispatcher as any);
    const res = await worker.pollAndProcess();

    expect(res.successCount).toBe(2);
    expect(dispatched.map((d) => d.recipientEmail).sort()).toEqual(['abel@example.org', 'finance2@example.org']);
    expect(rows.every((r) => r.status === 'Published')).toBe(true);
  });
});
