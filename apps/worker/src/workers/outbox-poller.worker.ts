/**
 * MAFED Academy SMIS — Outbox Poller Worker
 * Reliably processes pending OutboxEvents (EV-01..EV-14) with at-least-once delivery,
 * retry backoff, and Dead-Letter Queue recording.
 */

import { createHash } from 'node:crypto';
import { OutboxEventType } from '@mafed/shared';
import { QueueService, Job } from '../queue/queue.service.js';
import type { WorkerDbClient } from '../db/prisma.js';
import type { DispatchNotificationDto, NotificationDispatcherWorker } from './notification-dispatcher.worker.js';
import {
  dueVerb,
  enqueueAbsenceSms,
  enqueueAdmissionSms,
  enqueueApplicantSms,
  enqueueFeeReminderSms,
  enqueueReceiptSms,
  isAdmissionNews,
  readFeeReminder,
  personName,
} from './sms-outbox.js';
import { enqueueResultsSms, enqueueStudentNewsSms, isStudentNews, readStudentNews } from './student-news.js';
import { ANNOUNCEMENT_RECIPIENT_EVENT, enqueueAnnouncementSms, fanOutAnnouncement, readAnnouncement, readAnnouncementReader } from './announcement-news.js';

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

/** Who was already told by an event with several recipients. Kept in the event's payload between attempts. */
interface DeliveryProgress {
  told: Record<string, { done: boolean; notificationId?: string }>;
  error?: unknown;
}

/** What the next attempt must know, so that it repeats only the part that failed. */
function payloadForRetry(error: unknown, payload: Record<string, any>): Record<string, any> | undefined {
  const err = (error ?? {}) as { smsOnly?: boolean; told?: DeliveryProgress['told']; notificationId?: string };
  if (err.smsOnly) return { ...payload, smsOnly: true };
  if (err.told) return { ...payload, told: err.told };
  if (err.notificationId && !payload.notificationId) return { ...payload, notificationId: err.notificationId };
  return undefined;
}

export class OutboxPollerWorker {
  private readonly queueService: QueueService;
  private readonly prisma?: WorkerDbClient | null;
  private readonly dispatcher?: NotificationDispatcherWorker | null;
  private lastReclaimAt = 0;
  private readonly outboxStore = new Map<string, OutboxEventRecord>();

  constructor(
    queueService: QueueService,
    prisma?: WorkerDbClient | null,
    dispatcher?: NotificationDispatcherWorker | null,
  ) {
    this.queueService = queueService;
    this.prisma = prisma;
    this.dispatcher = dispatcher;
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

    let reclaim: Promise<unknown> | undefined;
    // Reclaim abandoned Processing rows (e.g., after a worker crash) older than 10 minutes.
    // Once a minute is enough for a 10-minute limit, and the due events do not wait for it.
    if (typeof prisma.outboxEvent.updateMany === 'function' && Date.now() - this.lastReclaimAt >= 60_000) {
      this.lastReclaimAt = Date.now();
      const staleCutoff = new Date(Date.now() - 10 * 60_000);
      reclaim = prisma.outboxEvent
        .updateMany({
          where: { status: 'Processing', availableAt: { lte: staleCutoff } },
          data: { status: 'Failed', availableAt: now },
        })
        .catch(() => undefined);
    }

    const pendingRows = await prisma.outboxEvent.findMany({
      where: {
        status: { in: ['Pending', 'Failed'] },
        availableAt: { lte: now },
        attempts: { lt: DB_MAX_ATTEMPTS },
      },
      orderBy: { createdAt: 'asc' },
      take: 50,
    });
    await reclaim;

    const concurrency = Math.max(1, Math.min(5, Number(process.env.OUTBOX_CONCURRENCY || '2')));
    let nextIdx = 0;

    const processNext = async (): Promise<void> => {
      while (nextIdx < pendingRows.length) {
        const row = pendingRows[nextIdx++];
        // Atomic claim prevents concurrent workers from double-processing the same event.
        if (typeof prisma.outboxEvent.updateMany === 'function') {
          const claimed = await prisma.outboxEvent.updateMany({
            where: { id: row.id, status: { in: ['Pending', 'Failed'] } },
            data: { status: 'Processing', availableAt: now },
          });
          if (claimed.count === 0) continue;
        } else {
          await prisma.outboxEvent.update({
            where: { id: row.id },
            data: { status: 'Processing' },
          });
        }
        result.processedCount += 1;
        const rowPayload = (row.payload as Record<string, any>) || {};
        try {
          await this.routeEventToNotificationQueue(
            row.eventType,
            row.aggregateType,
            row.aggregateId,
            rowPayload,
            row.id,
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
          const errMsg = err instanceof Error ? err.message.slice(0, 300) : String(err).slice(0, 300);
          const updatedPayload = payloadForRetry(err, rowPayload);

          await prisma.outboxEvent.update({
            where: { id: row.id },
            data: {
              attempts: nextAttempts,
              status: isDeadLetter ? 'DeadLetter' : 'Failed',
              availableAt: new Date(Date.now() + backoffMs),
              ...(updatedPayload ? { payload: updatedPayload } : {}),
            },
          });
          console.warn(
            `[OutboxPoller] Event ${row.id} (${row.eventType}) failed attempt ${nextAttempts}/${DB_MAX_ATTEMPTS}: ${errMsg}`,
          );
          if (isDeadLetter && prisma.auditLog?.create) {
            await prisma.auditLog
              .create({
                data: {
                  eventCategory: 'Email',
                  action: 'OUTBOX_DEAD_LETTER',
                  targetEntity: 'OutboxEvent',
                  targetId: String(row.id).slice(0, 80),
                  reason: errMsg,
                  afterRedacted: {
                    eventType: row.eventType,
                    aggregateType: row.aggregateType,
                    attempts: nextAttempts,
                    error: errMsg,
                  },
                },
              })
              .catch(() => undefined);
          }

          result.failureCount += 1;
          if (isDeadLetter) {
            result.deadLetterCount += 1;
          }
        }
      }
    };

    const workers = Array.from({ length: Math.min(concurrency, pendingRows.length) }, () => processNext());
    await Promise.all(workers);

    return result;
  }

  /**
   * When a dispatcher is attached (production worker runtime), dispatch directly and await
   * confirmation BEFORE allowing the outbox event to be marked Published. This prevents
   * losing queued notifications across worker restarts.
   */
  private async deliverOrEnqueue(
    jobName: string,
    dto: DispatchNotificationDto,
    eventId?: string,
  ): Promise<void> {
    if (!this.dispatcher) {
      await this.queueService.add('notification-queue', jobName, dto);
      return;
    }

    const res = await this.dispatcher.dispatch(dto);
    const suppressedByPreference = res.emailDetail === 'SUPPRESSED_BY_PREFERENCE';
    const emailFailed = Boolean(dto.recipientEmail) && !res.emailSent && !suppressedByPreference;
    if (emailFailed || (res.status === 'FAILED' && !suppressedByPreference)) {
      const detail = res.emailDetail || (emailFailed ? 'EMAIL_FAILED' : 'DISPATCH_FAILED');
      const err = new Error(`Dispatch failed for ${dto.type}${eventId ? ` (${eventId})` : ''}: ${detail}`);
      if (res.inAppCreated && res.notificationId) {
        (err as { notificationId?: string }).notificationId = res.notificationId;
      }
      throw err;
    }
  }

  private async isEmailAlreadyDispatched(dedupeKey?: string): Promise<boolean> {
    if (!dedupeKey || typeof this.prisma?.auditLog?.findFirst !== 'function') return false;
    try {
      const hit = await this.prisma.auditLog.findFirst({
        where: {
          targetEntity: 'EmailDelivery',
          targetId: dedupeKey.slice(0, 80),
          action: { in: ['EMAIL_SENT', 'EMAIL_RETRY_SENT'] },
        },
        select: { id: true },
      });
      return Boolean(hit);
    } catch {
      return false;
    }
  }

  /** Tells everyone. One failed email must not hold back the others: the event then fails at its end and is retried for that person only. */
  private async deliverUniqueRecipients(
    recipients: Array<{ userId?: string; email?: string | null; name?: string | null }>,
    buildDto: (r: { userId?: string; email?: string | null; name?: string | null }) => DispatchNotificationDto | null,
    eventId: string | undefined,
    progress: DeliveryProgress,
  ): Promise<void> {
    const seen = new Set<string>();
    for (const r of recipients) {
      const email = r.email?.trim() || undefined;
      const userId = r.userId || undefined;
      if (!email && !userId) continue;
      const identityKey = email ? `e:${email.toLowerCase()}` : `u:${userId}`;
      if (seen.has(identityKey)) continue;
      seen.add(identityKey);

      const dto = buildDto({ ...r, email, userId });
      if (!dto) continue;
      if (dto.dedupeKey && dto.recipientEmail && (await this.isEmailAlreadyDispatched(dto.dedupeKey))) {
        continue;
      }
      // The message is part of the key: one event can tell a guardian about two children.
      const key = createHash('sha256').update(`${identityKey}|${dto.message}`).digest('hex').slice(0, 16);
      const before = progress.told[key];
      if (before?.done) continue;
      try {
        await this.deliverOrEnqueue('send-email-sms', before?.notificationId ? { ...dto, notificationId: before.notificationId } : dto, eventId);
        progress.told[key] = { done: true };
      } catch (err) {
        progress.error ??= err;
        const notificationId = (err as { notificationId?: string } | null)?.notificationId ?? before?.notificationId;
        if (notificationId) progress.told[key] = { done: false, notificationId };
      }
    }
  }

  /** The student and the verified guardians who may see the fees. */
  private async feeRecipients(studentId: string): Promise<Array<{ userId?: string; email?: string | null; name?: string | null }>> {
    const targets: Array<{ userId?: string; email?: string | null; name?: string | null }> = [];
    if (typeof this.prisma?.student?.findUnique !== 'function') return targets;
    const stu = await this.prisma.student
      .findUnique({
        where: { id: studentId },
        include: {
          person: { select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { id: true, email: true } } } },
          parentStudentLinks: {
            where: { verificationStatus: 'Verified', notificationAccess: true, financialAccess: true, isActive: true },
            include: { guardian: { include: { person: { select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { id: true, email: true } } } } } } },
          },
        },
      })
      .catch(() => null);
    if (stu?.person) {
      targets.push({ userId: stu.person.userAccount?.id, email: stu.person.primaryEmail || stu.person.userAccount?.email, name: `${stu.person.firstName} ${stu.person.lastName}`.trim() });
    }
    for (const l of stu?.parentStudentLinks || []) {
      const gp = l.guardian?.person;
      if (gp) targets.push({ userId: gp.userAccount?.id, email: gp.primaryEmail || gp.userAccount?.email, name: `${gp.firstName} ${gp.lastName}`.trim() });
    }
    return targets;
  }

  private async routeEventToNotificationQueue(
    eventType: string,
    aggregateType: string,
    aggregateId: string,
    payload: Record<string, any>,
    eventId?: string,
  ): Promise<void> {
    const recipientEmail = payload.applicantEmail || payload.parentEmail || payload.recipientEmail;
    const recipientUserId = payload.recipientUserId || payload.userId;
    const notificationId = typeof payload.notificationId === 'string' ? payload.notificationId : undefined;

    // SMS rows are always added before the email of the same event. They have their own unique key, so an email that was
    // already sent cannot hide them and an email that is retried cannot repeat them. A problem while adding them must not
    // hold the email back: it is reported after the email, and the retry then does the SMS part only.
    let smsError: unknown;
    const progress: DeliveryProgress = { told: { ...(payload.told ?? {}) } };
    const addSms = async (add: (prisma: WorkerDbClient) => Promise<number>) => {
      if (!this.prisma) return;
      await add(this.prisma).catch((err) => {
        smsError = err ?? new Error('SMS_NOT_STORED');
      });
    };
    /** Steps of the admission workflow. The API has already sent their emails, so there is nothing else to do for them. */
    const addAdmissionSms = async (): Promise<boolean> => {
      if (!isAdmissionNews(payload.admissionNews)) return false;
      await addSms((prisma) =>
        enqueueAdmissionSms(prisma, {
          applicationId: payload.applicationId || aggregateId,
          news: payload.admissionNews,
          round: String(payload.round ?? 'first'),
          sourceEventId: eventId,
        }),
      );
      return true;
    };
    switch (eventType) {
      case 'email.dispatch_requested': {
        const dedupeKey = typeof payload.dedupeKey === 'string' ? payload.dedupeKey : undefined;
        if (recipientEmail && dedupeKey && (await this.isEmailAlreadyDispatched(dedupeKey))) {
          break;
        }
        if (recipientEmail || recipientUserId) {
          await this.deliverOrEnqueue(
            'send-email-sms',
            {
              notificationId,
              type: payload.templateType || 'EMAIL_RETRY',
              templateId: payload.templateType || 'EMAIL_RETRY',
              dedupeKey,
              recipientEmail,
              recipientUserId,
              category: payload.category || 'Announcement',
              title: payload.title || 'Mafed Academy Notification',
              message: payload.message || '',
            },
            eventId,
          );
        }
        break;
      }

      case OutboxEventType.EV_01_APPLICATION_SUBMITTED:
      case 'application.submitted': {
        if (await addAdmissionSms()) break;
        let email = recipientEmail;
        let phone = payload.applicantPhone;
        let appNo = payload.applicationNumber || aggregateId;
        if (!email && typeof this.prisma?.application?.findUnique === 'function') {
          const app = await this.prisma.application
            .findUnique({ where: { id: payload.applicationId || aggregateId }, select: { applicantEmail: true, applicantPhone: true, applicationNumber: true } })
            .catch(() => null);
          if (app) {
            email = app.applicantEmail || email;
            phone = app.applicantPhone || phone;
            appNo = app.applicationNumber || appNo;
          }
        }
        const applicationId = payload.applicationId || aggregateId;
        if (phone) {
          await addSms((prisma) =>
            enqueueApplicantSms(prisma, {
              phone,
              key: `application:${applicationId}`,
              template: 'APPLICATION_CONFIRMATION',
              body: `Mafed Academy: Your application ${appNo} has been received.`,
              sourceEventId: eventId,
            }),
          );
        }
        if (payload.smsOnly) break;
        if (email || recipientUserId) {
          const dedupeKey = email ? `adm_submit_${appNo}_${email.toLowerCase()}` : undefined;
          if (dedupeKey && (await this.isEmailAlreadyDispatched(dedupeKey))) break;
          await this.deliverOrEnqueue(
            'send-email-sms',
            {
              notificationId,
              type: 'APPLICATION_CONFIRMATION',
              dedupeKey,
              recipientEmail: email,
              recipientUserId,
              category: 'Announcement',
              title: 'Application Received',
              message: `MAFED Academy: Your application ${appNo} has been received.`,
            },
            eventId,
          );
        }
        break;
      }

      case OutboxEventType.EV_02_ADMISSION_DECISION_OR_OFFER:
      case 'offer.extended':
        if (await addAdmissionSms()) break;
        // An expired offer is announced by the sweeper that expired it, never as a new offer.
        if (payload.status === 'OfferExpired') break;
        if (recipientEmail || recipientUserId) {
          await this.deliverOrEnqueue(
            'send-email-sms',
            {
              notificationId,
              type: 'ADMISSION_OFFER',
              recipientEmail,
              recipientUserId,
              category: 'Announcement',
              title: 'Admission Offer Extended',
              message: `MAFED Academy: Admission offer extended${payload.studentName ? ` for ${payload.studentName}` : ''}. Seat held for 7 days.`,
            },
            eventId,
          );
        }
        break;

      case OutboxEventType.EV_08_PAYMENT_ALLOCATED_AND_RECEIPTED:
      case 'payment.receipt_minted': {
        const receiptNo = payload.receiptNumber || aggregateId;
        const amountLabel = payload.amount ?? payload.amountEtb;
        await addSms((prisma) =>
          enqueueReceiptSms(prisma, {
            paymentId: payload.paymentId || aggregateId,
            receiptNumber: receiptNo,
            amount: amountLabel,
            sourceEventId: eventId,
          }),
        );
        if (payload.smsOnly) break;
        if (recipientEmail || recipientUserId) {
          const dedupeKey = recipientEmail ? `fin_rct_${receiptNo}_${String(recipientEmail).trim().toLowerCase()}` : undefined;
          if (dedupeKey && (await this.isEmailAlreadyDispatched(dedupeKey))) break;
          await this.deliverOrEnqueue(
            'send-email-sms',
            {
              notificationId,
              type: 'PAYMENT_RECEIPT',
              dedupeKey,
              recipientEmail,
              recipientUserId,
              category: 'Finance',
              title: 'Official Payment Receipt',
              message: `MAFED Academy: Official receipt ${receiptNo} issued${amountLabel ? ` for ${amountLabel} ETB` : ''}.`,
            },
            eventId,
          );
          break;
        }
        if (typeof this.prisma?.payment?.findUnique === 'function') {
          const pay = await this.prisma.payment
            .findUnique({
              where: { id: payload.paymentId || aggregateId },
              select: { studentId: true, applicationId: true, payerUserId: true },
            })
            .catch(() => null);
          const targets: Array<{ userId?: string; email?: string | null; name?: string | null }> = [];
          if (pay?.studentId && typeof this.prisma.student?.findUnique === 'function') {
            targets.push(...(await this.feeRecipients(pay.studentId)));
          } else if (pay?.applicationId && typeof this.prisma.application?.findUnique === 'function') {
            const app = await this.prisma.application
              .findUnique({ where: { id: pay.applicationId }, select: { applicantEmail: true, studentName: true } })
              .catch(() => null);
            if (app) targets.push({ email: app.applicantEmail, name: app.studentName });
          }
          await this.deliverUniqueRecipients(
            targets,
            (r) => ({
              type: 'PAYMENT_RECEIPT',
              templateId: 'PAYMENT_RECEIPT',
              dedupeKey: r.email ? `fin_rct_${receiptNo}_${r.email.toLowerCase()}` : undefined,
              recipientUserId: r.userId,
              recipientEmail: r.email || undefined,
              category: 'Finance',
              title: `Official Payment Receipt (${receiptNo})`,
              message: `Dear ${r.name || 'Payer'},\n\nOfficial payment receipt ${receiptNo} has been issued${amountLabel ? ` for ETB ${amountLabel}` : ''}.`,
            }),
            eventId,
            progress,
          );
        }
        break;
      }

      case 'student.news': {
        if (!this.prisma || !isStudentNews(payload.news)) break;
        const message = await readStudentNews(this.prisma, payload.news, aggregateId, payload);
        if (!message) break;
        await addSms((prisma) => enqueueStudentNewsSms(prisma, message, eventId));
        if (payload.smsOnly) break;
        await this.deliverUniqueRecipients(
          message.targets,
          (r) => ({
            type: 'STUDENT_NEWS',
            templateId: 'STUDENT_NEWS',
            dedupeKey: r.email ? `stu_news_${eventId}_${createHash('sha256').update(r.email.toLowerCase()).digest('hex').slice(0, 16)}` : undefined,
            recipientUserId: r.userId,
            recipientEmail: r.email || undefined,
            category: message.category,
            title: message.title,
            message: `Dear ${r.name || 'Parent / Guardian'},\n\n${message.body}`,
          }),
          eventId,
          progress,
        );
        break;
      }

      // Saved by the API's fee-reminder.service.ts, which decides who is due one and how often.
      case 'fee.reminder_due': {
        if (!this.prisma) break;
        const reminder = await readFeeReminder(this.prisma, aggregateId, Array.isArray(payload.obligationIds) ? payload.obligationIds : []);
        if (!reminder) break;
        await addSms((prisma) => enqueueFeeReminderSms(prisma, reminder, eventId ?? aggregateId));
        if (payload.smsOnly) break;
        const amount = reminder.unpaidEtb.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const payment = reminder.unpaidFees > 1 ? 'first payment' : 'payment';
        await this.deliverUniqueRecipients(
          await this.feeRecipients(reminder.studentId),
          (r) => ({
            type: 'FEE_REMINDER',
            templateId: 'FEE_REMINDER',
            dedupeKey: r.email ? `fee_rem_${eventId}_${createHash('sha256').update(r.email.toLowerCase()).digest('hex').slice(0, 16)}` : undefined,
            recipientUserId: r.userId,
            recipientEmail: r.email || undefined,
            category: 'Finance',
            title: 'School Fee Reminder',
            message: `Dear ${r.name || 'Parent / Guardian'},\n\nETB ${amount} in school fees for ${reminder.studentName} is not paid yet. The ${payment} ${dueVerb(reminder.firstDueDate)} due on ${reminder.firstDueDate}.\n\nYou can see the fees in the portal. If you have already paid, please ignore this message.`,
          }),
          eventId,
          progress,
        );
        break;
      }

      case OutboxEventType.EV_09_FEE_VERSION_APPROVED: {
        if (typeof this.prisma?.userRole?.findMany === 'function' && typeof this.prisma?.feeVersion?.findUnique === 'function') {
          const [fv, financeOfficers] = await Promise.all([
            this.prisma.feeVersion.findUnique({ where: { id: payload.feeVersionId || aggregateId }, select: { id: true, name: true, versionNo: true } }).catch(() => null),
            this.prisma.userRole.findMany({
              where: { revokedAt: null, role: { code: 'ACT-07' }, user: { status: 'Active' } },
              select: { userId: true, user: { select: { id: true, email: true, username: true, person: { select: { firstName: true, lastName: true, primaryEmail: true } } } } },
              take: 15,
            }).catch(() => []),
          ]);
          const targets = financeOfficers.map((r: any) => ({
            userId: r.userId,
            email: r.user?.email || r.user?.person?.primaryEmail,
            name: `${r.user?.person?.firstName ?? ''} ${r.user?.person?.lastName ?? ''}`.trim() || r.user?.username || 'Finance Officer',
          }));
          const vLabel = fv ? `${fv.name} (v${fv.versionNo})` : `Tariff v${payload.versionNo || ''}`;
          await this.deliverUniqueRecipients(
            targets,
            (r) => ({
              type: 'FEE_VERSION_APPROVED',
              templateId: 'FEE_VERSION_APPROVED',
              dedupeKey: `wrk_fv_${payload.feeVersionId || aggregateId}_${r.userId || r.email}`,
              recipientUserId: r.userId,
              recipientEmail: r.email || undefined,
              category: 'Finance',
              title: `School Tariff Approved: ${vLabel}`,
              message: `Dear ${r.name},\n\nThe School Director has approved tariff ${vLabel}. Student billing and portal fee schedules are now active.`,
            }),
            eventId,
            progress,
          );
        }
        break;
      }

      case OutboxEventType.EV_10_APPOINTMENT_STATUS_CHANGED: {
        if (typeof this.prisma?.employee?.findUnique === 'function' && payload.employeeId) {
          const emp = await this.prisma.employee
            .findUnique({
              where: { id: payload.employeeId },
              include: { person: { select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { id: true, email: true } } } } },
            })
            .catch(() => null);
          const acct = emp?.person?.userAccount;
          const email = (acct?.email || emp?.person?.primaryEmail || '').trim();
          const fullName = `${emp?.person?.firstName ?? ''} ${emp?.person?.lastName ?? ''}`.trim() || 'Staff Member';
          if (email || acct?.id) {
            const dedupeKey = `wrk_apt_${payload.appointmentId || aggregateId}_${payload.newStatus || 'Updated'}`;
            if (!(email && (await this.isEmailAlreadyDispatched(dedupeKey)))) {
              await this.deliverOrEnqueue(
                'send-email-sms',
                {
                  type: 'APPOINTMENT_STATUS_CHANGED',
                  templateId: 'APPOINTMENT_STATUS_CHANGED',
                  dedupeKey,
                  recipientUserId: acct?.id,
                  recipientEmail: email || undefined,
                  category: 'Announcement',
                  title: `Leadership Appointment ${payload.newStatus || 'Updated'}`,
                  message: `Dear ${fullName},\n\nYour ${payload.appointmentType || 'leadership'} appointment status has changed from ${payload.previousStatus || 'Draft'} to ${payload.newStatus || 'Active'}.`,
                },
                eventId,
              );
            }
          }
        }
        break;
      }

      case OutboxEventType.EV_04_PARENT_LINK_STATUS_CHANGED: {
        if (typeof this.prisma?.parentStudentLink?.findUnique === 'function') {
          const link = await this.prisma.parentStudentLink
            .findUnique({
              where: { id: payload.linkId || aggregateId },
              include: {
                guardian: { include: { person: { select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { id: true, email: true } } } } } },
                student: { include: { person: { select: { firstName: true, lastName: true } } } },
              },
            })
            .catch(() => null);
          const gp = link?.guardian?.person;
          const email = (gp?.primaryEmail || gp?.userAccount?.email || '').trim();
          const gName = `${gp?.firstName ?? ''} ${gp?.lastName ?? ''}`.trim() || 'Parent / Guardian';
          const sName = `${link?.student?.person?.firstName ?? ''} ${link?.student?.person?.lastName ?? ''}`.trim() || 'your linked student';
          const newStatus = payload.newStatus || link?.verificationStatus || 'Updated';
          if (email || gp?.userAccount?.id) {
            const dedupeKey = `wrk_plink_${payload.linkId || aggregateId}_${newStatus}`;
            if (!(email && (await this.isEmailAlreadyDispatched(dedupeKey)))) {
              await this.deliverOrEnqueue(
                'send-email-sms',
                {
                  type: 'PARENT_LINK_STATUS_CHANGED',
                  templateId: 'PARENT_LINK_STATUS_CHANGED',
                  dedupeKey,
                  recipientUserId: gp?.userAccount?.id,
                  recipientEmail: email || undefined,
                  category: 'Announcement',
                  title: `Guardian Link ${newStatus}`,
                  message: `Dear ${gName},\n\nYour parent/guardian link for ${sName} is now: ${newStatus}.`,
                },
                eventId,
              );
            }
          }
        }
        break;
      }

      case OutboxEventType.EV_05A_MARKS_SUBMITTED: {
        if (typeof this.prisma?.userRole?.findMany === 'function') {
          let deptId: string | null = null;
          if (typeof this.prisma.subject?.findUnique === 'function' && payload.subjectId) {
            const subj = await this.prisma.subject.findUnique({ where: { id: payload.subjectId }, select: { departmentId: true } }).catch(() => null);
            deptId = subj?.departmentId ?? null;
          }
          const dhRoles = await this.prisma.userRole
            .findMany({
              where: {
                revokedAt: null,
                role: { code: 'ACT-09' },
                user: { status: 'Active' },
                ...(deptId ? { user: { status: 'Active', person: { employee: { departmentId: deptId } } } } : {}),
              },
              select: { userId: true, user: { select: { email: true, username: true, person: { select: { firstName: true, lastName: true, primaryEmail: true } } } } },
              take: 10,
            })
            .catch(() => []);
          const subId = payload.markSubmissionId || aggregateId;
          await this.deliverUniqueRecipients(
            dhRoles.map((r: any) => ({
              userId: r.userId,
              email: r.user?.email || r.user?.person?.primaryEmail,
              name: `${r.user?.person?.firstName ?? ''} ${r.user?.person?.lastName ?? ''}`.trim() || r.user?.username || 'Department Head',
            })),
            (r) => ({
              type: 'MARKS_WORKFLOW_NOTICE',
              templateId: 'MARKS_WORKFLOW_NOTICE',
              dedupeKey: `marks_${subId}_Submitted_${r.userId || r.email}`,
              recipientUserId: r.userId,
              recipientEmail: r.email || undefined,
              category: 'Academic',
              title: 'Marks Submitted for Department Review',
              message: `Dear ${r.name},\n\nStudent marks (${payload.studentCount ?? ''} entries) were submitted and await your Department Head review.`,
            }),
            eventId,
            progress,
          );
        }
        break;
      }

      case OutboxEventType.EV_06_RESULTS_PUBLISHED:
      case 'results.published':
        // The API sends the email and the in-app notice. A correction concerns one student: see 'student.news'.
        if (payload.resultPublicationId && payload.examinationId && !payload.correctionRequestId) {
          await addSms((prisma) =>
            enqueueResultsSms(prisma, {
              resultPublicationId: payload.resultPublicationId,
              examinationId: payload.examinationId,
              examinationName: payload.examinationName || 'examination',
              sourceEventId: eventId,
            }),
          );
        }
        if (payload.smsOnly) break;
        if (recipientEmail || recipientUserId) {
          await this.deliverOrEnqueue(
            'send-email-sms',
            {
              notificationId,
              type: 'RESULTS_PUBLISHED',
              recipientEmail,
              recipientUserId,
              category: 'Academic',
              title: 'Academic Results Published',
              message: 'Mafed Academy: Term academic reports have been published on the Student and Parent Portals.',
            },
            eventId,
          );
        }
        break;

      case OutboxEventType.EV_11_ANNOUNCEMENT_OR_ALERT_PUBLISHED:
      case 'announcement.published': {
        if (payload.alertType === 'STUDENT_ABSENCE' || aggregateType === 'attendance_alert' || aggregateType === 'AttendanceRecord') {
          if (recipientEmail || recipientUserId) {
            await this.deliverOrEnqueue(
              'send-email-sms',
              {
                notificationId,
                type: 'ATTENDANCE_ALERT',
                recipientEmail,
                recipientUserId,
                category: 'Attendance',
                title: payload.isCritical ? 'Critical Attendance Alert' : 'Student Attendance Notice',
                message:
                  Array.isArray(payload.alerts) && payload.alerts.length > 0
                    ? payload.alerts.join(' ')
                    : `Mafed Academy Attendance Alert for ${payload.studentCode || payload.attendanceDate || aggregateId}.`,
              },
              eventId,
            );
            break;
          }
          if (Array.isArray(payload.studentEnrollmentIds) && payload.attendanceDate) {
            await addSms((prisma) =>
              enqueueAbsenceSms(prisma, {
                studentEnrollmentIds: payload.studentEnrollmentIds,
                attendanceDate: payload.attendanceDate,
                sourceEventId: eventId,
              }),
            );
          }
          if (payload.smsOnly) break;
          if (Array.isArray(payload.studentEnrollmentIds) && payload.studentEnrollmentIds.length > 0 && typeof this.prisma?.studentEnrollment?.findMany === 'function') {
            const enrollments = await this.prisma.studentEnrollment
              .findMany({
                where: { id: { in: payload.studentEnrollmentIds.slice(0, 50) } },
                include: {
                  student: {
                    include: {
                      person: { select: { firstName: true, lastName: true } },
                      parentStudentLinks: {
                        where: { verificationStatus: 'Verified', notificationAccess: true, isActive: true },
                        include: { guardian: { include: { person: { select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { id: true, email: true } } } } } } },
                      },
                    },
                  },
                },
              })
              .catch(() => []);
            for (const enr of enrollments as any[]) {
              const sName = `${enr.student?.person?.firstName ?? ''} ${enr.student?.person?.lastName ?? ''}`.trim() || enr.student?.studentCode || 'Student';
              const dateStr = payload.attendanceDate || '';
              const periodNo = payload.periodNo ?? '';
              const targets = (enr.student?.parentStudentLinks || []).map((l: any) => ({
                userId: l.guardian?.person?.userAccount?.id,
                email: l.guardian?.person?.primaryEmail || l.guardian?.person?.userAccount?.email,
                name: `${l.guardian?.person?.firstName ?? ''} ${l.guardian?.person?.lastName ?? ''}`.trim() || 'Parent / Guardian',
              }));
              await this.deliverUniqueRecipients(
                targets,
                (r) => ({
                  type: 'ATTENDANCE_ALERT',
                  templateId: 'ATTENDANCE_ALERT',
                  dedupeKey: r.email ? `att_abs_${dateStr}_p${periodNo}_${enr.studentId}_${r.email.toLowerCase()}` : undefined,
                  recipientUserId: r.userId,
                  recipientEmail: r.email || undefined,
                  category: 'Attendance',
                  title: `Student Attendance Notice (${sName})`,
                  message: `Dear ${r.name},\n\n${sName} was recorded absent on ${dateStr} during Period ${periodNo}.`,
                }),
                eventId,
                progress,
              );
            }
          }
        } else if (recipientEmail || recipientUserId) {
          await this.deliverOrEnqueue(
            'send-email-sms',
            {
              notificationId,
              type: 'SCHOOL_ANNOUNCEMENT',
              recipientEmail: recipientEmail || undefined,
              recipientUserId,
              category: 'Announcement',
              title: payload.title || 'Mafed Academy Official Announcement',
              message: payload.title
                ? `Mafed Academy Notice: ${payload.title}`
                : 'A new institutional announcement has been published on Mafed Academy SMIS.',
            },
            eventId,
          );
        } else if (aggregateType === 'Announcement' && this.prisma) {
          const announcement = await readAnnouncement(this.prisma, payload.announcementId || aggregateId);
          if (!announcement) break;
          await addSms((prisma) => enqueueAnnouncementSms(prisma, announcement, eventId));
          if (!payload.smsOnly) await fanOutAnnouncement(this.prisma, announcement);
        }
        break;
      }

      case ANNOUNCEMENT_RECIPIENT_EVENT: {
        const announcement = this.prisma && (await readAnnouncement(this.prisma, aggregateId));
        const user = announcement && (await readAnnouncementReader(this.prisma!, announcement, payload.userId));
        if (!user) break;
        const dedupeKey = `wrk_ann_${announcement.id}_${user.id}`;
        if (await this.isEmailAlreadyDispatched(dedupeKey)) break;
        await this.deliverOrEnqueue(
          'send-email-sms',
          {
            notificationId,
            type: 'SCHOOL_ANNOUNCEMENT',
            templateId: 'SCHOOL_ANNOUNCEMENT',
            dedupeKey,
            recipientUserId: user.id,
            recipientEmail: user.email || user.person?.primaryEmail || undefined,
            category: 'Announcement',
            title: announcement.title,
            message: `Dear ${personName(user.person) || user.username || 'Member'},\n\nA new announcement has been published: "${announcement.title}". Sign in to the Mafed Academy Portal to read the full notice.`,
          },
          eventId,
        );
        break;
      }

      case OutboxEventType.EV_14_ANOMALY_OR_TAMPER_ALERT:
      case 'security.anomaly_or_tamper_alert': {
        const secEmail =
          recipientEmail ||
          process.env.SECURITY_ALERT_EMAIL?.trim() ||
          process.env.SUPER_ADMIN_ALERT_EMAIL?.trim() ||
          '';
        if (!secEmail && !recipientUserId) {
          console.warn(`[OutboxPoller] Skipping EV_14 email for ${aggregateType}:${aggregateId} — no SECURITY_ALERT_EMAIL or SUPER_ADMIN_ALERT_EMAIL configured.`);
          break;
        }
        await this.deliverOrEnqueue(
          'send-security-alert',
          {
            notificationId,
            type: 'SECURITY_ALERT',
            dedupeKey: `wrk_sec_${aggregateId}_${secEmail || recipientUserId || ''}`,
            recipientEmail: secEmail || undefined,
            recipientUserId,
            category: 'Security',
            title: 'Security Anomaly Alert',
            message: `SECURITY ALERT: Anomaly detected on ${aggregateType}:${aggregateId} (${payload.reason || 'review required'})`,
          },
          eventId,
        );
        break;
      }

      default:
        console.info(`[OutboxPoller] No notification route for ${eventType} (${aggregateType}:${aggregateId}).`);
        break;
    }
    if (progress.error) {
      const reason = progress.error instanceof Error ? progress.error.message : String(progress.error);
      throw Object.assign(new Error(reason), { told: progress.told });
    }
    if (smsError) {
      const detail = (smsError as { code?: string; name?: string }).code ?? (smsError as Error).name;
      throw Object.assign(new Error(`SMS not stored for ${eventType}: ${detail}`), { smsOnly: true });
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
          row.id,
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
            payload: payloadForRetry(err, (row.payload as Record<string, any>) || {}),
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
