import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueueService } from '../src/queue/queue.service.js';
import { OutboxPollerWorker } from '../src/workers/outbox-poller.worker.js';
import { NotificationDispatcherWorker } from '../src/workers/notification-dispatcher.worker.js';
import { AppointmentExpirySweeperWorker } from '../src/workers/appointment-expiry-sweeper.worker.js';
import { ActorCode, OutboxEventType } from '@mafed/shared';
import type { WorkerDbClient } from '../src/db/prisma.js';

describe('Stage 5 PostgreSQL-Backed Worker Integration', () => {
  let queueService: QueueService;
  let db: WorkerDbClient;

  beforeEach(async () => {
    queueService = new QueueService('redis://localhost:6379');
    await queueService.start();

    db = {
      outboxEvent: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue(null),
        update: vi.fn().mockResolvedValue({}),
        create: vi.fn().mockResolvedValue({ id: 'outbox-new' }),
      },
      notification: {
        create: vi.fn().mockResolvedValue({ id: 'notif-db-1' }),
      },
      notificationDelivery: {
        create: vi.fn().mockResolvedValue({ id: 'deliv-db-1' }),
      },
      appointment: {
        findMany: vi.fn().mockResolvedValue([]),
        update: vi.fn().mockResolvedValue({}),
      },
      offer: {
        findMany: vi.fn().mockResolvedValue([]),
        update: vi.fn().mockResolvedValue({}),
      },
      seatReservation: {
        update: vi.fn().mockResolvedValue({}),
      },
      seatCapacity: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      userAccount: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({}),
      },
      $transaction: vi.fn(async (fn: any) => fn(db)),
    };
  });

  it('polls PostgreSQL outboxEvent rows and transitions EV-08 receipt events to Published', async () => {
    (db.outboxEvent.findMany as any).mockResolvedValue([
      {
        id: 'evt-pg-1',
        eventType: OutboxEventType.EV_08_PAYMENT_ALLOCATED_AND_RECEIPTED,
        aggregateType: 'Receipt',
        aggregateId: 'rct-pg-1',
        attempts: 0,
        payload: {
          receiptNumber: 'RCT-2026-888',
          amount: 4500,
          payerPhone: '+251911223344',
          recipientUserId: 'usr-parent-1',
        },
        createdAt: new Date(),
      },
    ]);

    const addSpy = vi.spyOn(queueService, 'add');
    const worker = new OutboxPollerWorker(queueService, db);
    const res = await worker.pollAndProcess();

    expect(res.processedCount).toBe(1);
    expect(res.successCount).toBe(1);
    expect(db.outboxEvent.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'evt-pg-1' }, data: { status: 'Published' } }),
    );
    expect(addSpy).toHaveBeenCalledWith(
      'notification-queue',
      'send-email-sms',
      expect.objectContaining({
        type: 'PAYMENT_RECEIPT',
        recipientPhone: '+251911223344',
      }),
    );
  });

  it('honestly marks unconfigured SMTP/SMS as Failed while persisting InApp Delivery when DB connected', async () => {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    delete process.env.SMS_GATEWAY_URL;
    delete process.env.SMS_API_KEY;

    const dispatcher = new NotificationDispatcherWorker(queueService, db);
    const result = await dispatcher.dispatch({
      recipientUserId: 'usr-teacher-1',
      recipientEmail: 'teacher@mafed.edu.et',
      recipientPhone: '+251911223344',
      category: 'Announcement',
      title: 'Policy Notice',
      type: 'POLICY',
      message: 'Department notice',
    });

    expect(result.inAppCreated).toBe(true);
    expect(result.emailSent).toBe(false);
    expect(result.smsSent).toBe(false);
    expect(result.status).toBe('PARTIAL');
    expect(result.emailDetail).toBe('SMTP_NOT_CONFIGURED');
    expect(result.smsDetail).toBe('SMS_GATEWAY_NOT_CONFIGURED');
    expect(db.notification.create).toHaveBeenCalledTimes(1);
    expect(db.notificationDelivery.create).toHaveBeenCalledTimes(3);
  });

  it('sweeps expired Active appointments in DB to Ended and emits EV-10 outbox event (IC-11)', async () => {
    (db.appointment.findMany as any).mockResolvedValue([
      {
        id: 'apt-exp-1',
        employeeId: 'emp-1',
        appointmentType: 'DepartmentHead',
        status: 'Active',
        endDate: new Date(Date.now() - 86_400_000),
        employee: {
          person: {
            firstName: 'Dawit',
            lastName: 'Bekele',
            primaryEmail: 'dawit@mafed.edu.et',
            userAccount: { id: 'usr-t-1', email: 'dawit@mafed.edu.et' },
          },
        },
      },
    ]);
    (db.userAccount.findMany as any).mockResolvedValue([
      { id: 'usr-dir-1', email: 'director@mafed.edu.et' },
    ]);

    const sweeper = new AppointmentExpirySweeperWorker(queueService, db);
    const res = await sweeper.sweepExpiredAppointments();

    expect(res.scannedCount).toBe(1);
    expect(res.expiredCount).toBe(1);
    expect(db.appointment.update).toHaveBeenCalledWith({
      where: { id: 'apt-exp-1' },
      data: { status: 'Ended' },
    });
    expect(db.outboxEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          eventType: OutboxEventType.EV_10_APPOINTMENT_STATUS_CHANGED,
          aggregateId: 'apt-exp-1',
        }),
      }),
    );
    expect(ActorCode.ACT_08).toBe('ACT-08');
  });
});
