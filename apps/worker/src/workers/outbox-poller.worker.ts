/**
 * MAFED Academy SMIS — Outbox Poller Worker
 * Reliably processes pending OutboxEvents (EV-01..EV-14) with at-least-once delivery,
 * retry backoff, and Dead-Letter Queue recording.
 */

import { OutboxEventType } from '@mafed/shared';
import { QueueService, Job } from '../queue/queue.service.js';
import type { WorkerDbClient } from '../db/prisma.js';

export interface OutboxEventRecord {
  id: string;
  eventType: OutboxEventType | string;
  aggregateType: string;
  aggregateId: string;
  payloadJson: Record<string, any>;
  status: 'PENDING' | 'PROCESSING' | 'PUBLISHED' | 'FAILED';
  retryCount: number;
  maxRetries: number;
  lastError?: string;
  createdAt: Date;
  processedAt?: Date;
}

export interface OutboxPollResult {
  processedCount: number;
  successCount: number;
  failureCount: number;
  deadLetterCount: number;
}

const DB_MAX_ATTEMPTS = 5;

export class OutboxPollerWorker {
  private readonly queueService: QueueService;
  private readonly prisma?: WorkerDbClient | null;
  private readonly outboxStore = new Map<string, OutboxEventRecord>();

  constructor(queueService: QueueService, prisma?: WorkerDbClient | null) {
    this.queueService = queueService;
    this.prisma = prisma;
    this.registerWorker();
  }

  private registerWorker(): void {
    this.queueService.registerWorker('outbox-queue', async (job: Job<{ eventId?: string }>) => {
      if (job.data?.eventId) {
        return this.processSingleEvent(job.data.eventId);
      }
      return this.pollAndProcess();
    });
  }

  /**
   * Insert an in-memory outbox event (unit-test convenience when no DB is attached)
   */
  public addEventToOutbox(event: Omit<OutboxEventRecord, 'status' | 'retryCount' | 'maxRetries' | 'createdAt'>): OutboxEventRecord {
    const record: OutboxEventRecord = {
      ...event,
      status: 'PENDING',
      retryCount: 0,
      maxRetries: 3,
      createdAt: new Date(),
    };
    this.outboxStore.set(record.id, record);
    return record;
  }

  public getEvent(id: string): OutboxEventRecord | undefined {
    return this.outboxStore.get(id);
  }

  /**
   * Poll and process pending events (PostgreSQL outbox_event when connected, else unit-test store)
   */
  public async pollAndProcess(): Promise<OutboxPollResult> {
    if (this.prisma) {
      return this.pollAndProcessDb();
    }

    const result: OutboxPollResult = {
      processedCount: 0,
      successCount: 0,
      failureCount: 0,
      deadLetterCount: 0,
    };

    const pendingEvents = Array.from(this.outboxStore.values()).filter(
      (e) => e.status === 'PENDING' || (e.status === 'FAILED' && e.retryCount < e.maxRetries),
    );

    for (const event of pendingEvents) {
      result.processedCount += 1;
      try {
        await this.processSingleEvent(event.id);
        result.successCount += 1;
      } catch {
        result.failureCount += 1;
        if (event.retryCount >= event.maxRetries) {
          result.deadLetterCount += 1;
        }
      }
    }

    return result;
  }

  private async pollAndProcessDb(): Promise<OutboxPollResult> {
    const prisma = this.prisma!;
    const now = new Date();
    const result: OutboxPollResult = {
      processedCount: 0,
      successCount: 0,
      failureCount: 0,
      deadLetterCount: 0,
    };

    const pendingRows = await prisma.outboxEvent.findMany({
      where: {
        status: { in: ['Pending', 'Failed'] },
        availableAt: { lte: now },
        attempts: { lt: DB_MAX_ATTEMPTS },
      },
      orderBy: { createdAt: 'asc' },
      take: 50,
    });

    for (const row of pendingRows) {
      result.processedCount += 1;
      try {
        await prisma.outboxEvent.update({
          where: { id: row.id },
          data: { status: 'Processing' },
        });

        await this.routeEventToNotificationQueue(
          row.eventType,
          row.aggregateType,
          row.aggregateId,
          (row.payload as Record<string, any>) || {},
        );

        await prisma.outboxEvent.update({
          where: { id: row.id },
          data: { status: 'Published' },
        });
        result.successCount += 1;
      } catch (err) {
        const nextAttempts = (row.attempts ?? 0) + 1;
        const isDeadLetter = nextAttempts >= DB_MAX_ATTEMPTS;
        const backoffMs = Math.min(60_000 * nextAttempts, 300_000);

        await prisma.outboxEvent.update({
          where: { id: row.id },
          data: {
            attempts: nextAttempts,
            status: isDeadLetter ? 'DeadLetter' : 'Failed',
            availableAt: new Date(Date.now() + backoffMs),
          },
        });

        result.failureCount += 1;
        if (isDeadLetter) {
          result.deadLetterCount += 1;
        }
      }
    }

    return result;
  }

  private async routeEventToNotificationQueue(
    eventType: string,
    aggregateType: string,
    aggregateId: string,
    payload: Record<string, any>,
  ): Promise<void> {
    const recipientPhone = payload.applicantPhone || payload.parentPhone || payload.payerPhone || payload.recipientPhone;
    const recipientEmail = payload.applicantEmail || payload.parentEmail || payload.recipientEmail;
    const recipientUserId = payload.recipientUserId || payload.userId;

    switch (eventType) {
      case OutboxEventType.EV_01_APPLICATION_SUBMITTED:
      case 'application.submitted':
        if (recipientPhone || recipientEmail || recipientUserId) {
          await this.queueService.add('notification-queue', 'send-email-sms', {
            type: 'APPLICATION_CONFIRMATION',
            recipientPhone,
            recipientEmail,
            recipientUserId,
            category: 'Announcement',
            title: 'Application Received',
            message: `MAFED Academy: Your application ${payload.applicationNumber || aggregateId} has been received.`,
          });
        }
        break;

      case OutboxEventType.EV_02_ADMISSION_DECISION_OR_OFFER:
      case 'offer.extended':
        if (recipientPhone || recipientEmail || recipientUserId) {
          await this.queueService.add('notification-queue', 'send-email-sms', {
            type: 'ADMISSION_OFFER',
            recipientPhone,
            recipientEmail,
            recipientUserId,
            category: 'Announcement',
            title: 'Admission Offer Extended',
            message: `MAFED Academy: Admission offer extended${payload.studentName ? ` for ${payload.studentName}` : ''}. Seat held for 7 days.`,
          });
        }
        break;

      case OutboxEventType.EV_08_PAYMENT_ALLOCATED_AND_RECEIPTED:
      case 'payment.receipt_minted':
        if (recipientPhone || recipientEmail || recipientUserId) {
          await this.queueService.add('notification-queue', 'send-email-sms', {
            type: 'PAYMENT_RECEIPT',
            recipientPhone,
            recipientEmail,
            recipientUserId,
            category: 'Finance',
            title: 'Official Payment Receipt',
            message: `MAFED Academy: Official receipt ${payload.receiptNumber || aggregateId} issued${payload.amount ? ` for ${payload.amount} ETB` : ''}.`,
          });
        }
        break;

      case OutboxEventType.EV_06_RESULTS_PUBLISHED:
      case 'results.published':
        if (recipientPhone || recipientEmail || recipientUserId) {
          await this.queueService.add('notification-queue', 'send-email-sms', {
            type: 'RESULTS_PUBLISHED',
            recipientPhone,
            recipientEmail,
            recipientUserId,
            category: 'Academic',
            title: 'Academic Results Published',
            message: 'Mafed Academy: Term academic reports have been published on the Student and Parent Portals.',
          });
        }
        break;

      case OutboxEventType.EV_11_ANNOUNCEMENT_OR_ALERT_PUBLISHED:
      case 'announcement.published': {
        if (payload.alertType === 'STUDENT_ABSENCE' || aggregateType === 'attendance_alert') {
          if (recipientPhone || recipientEmail || recipientUserId) {
            await this.queueService.add('notification-queue', 'send-email-sms', {
              type: 'ATTENDANCE_ALERT',
              recipientPhone,
              recipientEmail,
              recipientUserId,
              category: 'Attendance',
              title: payload.isCritical ? 'Critical Attendance Alert' : 'Student Attendance Notice',
              message:
                Array.isArray(payload.alerts) && payload.alerts.length > 0
                  ? payload.alerts.join(' ')
                  : `Mafed Academy Attendance Alert for ${payload.studentCode || payload.attendanceDate || aggregateId}.`,
            });
          }
        } else if (recipientEmail || recipientUserId) {
          // Never substitute the school mailbox when a user-targeted announcement lacks recipientEmail.
          await this.queueService.add('notification-queue', 'send-email-sms', {
            type: 'SCHOOL_ANNOUNCEMENT',
            recipientPhone,
            recipientEmail: recipientEmail || undefined,
            recipientUserId,
            category: 'Announcement',
            title: payload.title || 'Mafed Academy Official Announcement',
            message: payload.title
              ? `Mafed Academy Notice: ${payload.title}`
              : 'A new institutional announcement has been published on Mafed Academy SMIS.',
          });
        }
        break;
      }

      case OutboxEventType.EV_14_ANOMALY_OR_TAMPER_ALERT:
      case 'security.anomaly_or_tamper_alert': {
        const secEmail =
          recipientEmail ||
          process.env.SECURITY_ALERT_EMAIL ||
          process.env.SUPER_ADMIN_ALERT_EMAIL ||
          'mafedacademyteam@gmail.com';
        await this.queueService.add('notification-queue', 'send-security-alert', {
          type: 'SECURITY_ALERT',
          recipientEmail: secEmail,
          recipientUserId,
          category: 'Security',
          title: 'Security Anomaly Alert',
          message: `SECURITY ALERT: Anomaly detected on ${aggregateType}:${aggregateId} (${payload.reason || 'review required'})`,
        });
        break;
      }

      default:
        break;
    }
  }

  /**
   * Process a single outbox event
   */
  public async processSingleEvent(eventId: string): Promise<OutboxEventRecord> {
    if (this.prisma) {
      const row = await this.prisma.outboxEvent.findUnique({ where: { id: eventId } });
      if (!row) {
        throw new Error(`Outbox event ${eventId} not found`);
      }
      await this.prisma.outboxEvent.update({
        where: { id: row.id },
        data: { status: 'Processing' },
      });
      try {
        await this.routeEventToNotificationQueue(
          row.eventType,
          row.aggregateType,
          row.aggregateId,
          (row.payload as Record<string, any>) || {},
        );
        await this.prisma.outboxEvent.update({
          where: { id: row.id },
          data: { status: 'Published' },
        });
        return {
          id: row.id,
          eventType: row.eventType,
          aggregateType: row.aggregateType,
          aggregateId: row.aggregateId,
          payloadJson: (row.payload as Record<string, any>) || {},
          status: 'PUBLISHED',
          retryCount: row.attempts ?? 0,
          maxRetries: DB_MAX_ATTEMPTS,
          createdAt: row.createdAt,
          processedAt: new Date(),
        };
      } catch (err: any) {
        const attempts = (row.attempts ?? 0) + 1;
        const dead = attempts >= DB_MAX_ATTEMPTS;
        await this.prisma.outboxEvent.update({
          where: { id: row.id },
          data: {
            status: dead ? 'DeadLetter' : 'Failed',
            attempts,
          },
        });
        throw err;
      }
    }

    const event = this.outboxStore.get(eventId);
    if (!event) {
      throw new Error(`Outbox event ${eventId} not found`);
    }

    event.status = 'PROCESSING';

    try {
      await this.routeEventToNotificationQueue(
        String(event.eventType),
        event.aggregateType,
        event.aggregateId,
        event.payloadJson || {},
      );

      event.status = 'PUBLISHED';
      event.processedAt = new Date();
      return event;
    } catch (err: any) {
      event.retryCount += 1;
      event.lastError = err?.message || String(err);
      event.status = event.retryCount >= event.maxRetries ? 'FAILED' : 'PENDING';
      throw err;
    }
  }
}
