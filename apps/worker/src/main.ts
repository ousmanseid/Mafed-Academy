/**
 * MAFED Academy SMIS — BullMQ & Background Worker Process Entrypoint
 */

import { writeFileSync } from 'node:fs';
import { usesSmsEthiopia } from './workers/sms-ethiopia.js';
import { QueueService } from './queue/queue.service.js';
import { loadWorkerEnv } from './config/env.js';
import { createWorkerPrisma } from './db/prisma.js';
import { OutboxPollerWorker } from './workers/outbox-poller.worker.js';
import { NotificationDispatcherWorker } from './workers/notification-dispatcher.worker.js';
import { AppointmentExpirySweeperWorker } from './workers/appointment-expiry-sweeper.worker.js';
import { OfferExpirySweeperWorker } from './workers/offer-expiry-sweeper.worker.js';
import { SmsSenderWorker } from './workers/sms-sender.worker.js';
import { smsConfigProblems } from './workers/sms-outbox.js';

const SLOW_TICK_MS = Number(process.env.SLOW_JOB_MS || '30000');

/** Logs a structured warning when a scheduled tick runs longer than SLOW_JOB_MS (no payload data). */
export function reportTickDuration(job: string, startedAt: number, ok: boolean, slowMs = SLOW_TICK_MS): number {
  const durationMs = Date.now() - startedAt;
  if (durationMs >= slowMs) {
    console.warn(JSON.stringify({ event: 'slow_background_job', job, durationMs, ok }));
  }
  return durationMs;
}

export async function bootstrapWorker() {
  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    loadWorkerEnv();
  }
  console.log('[MAFED Worker] Initializing SMIS Background Worker...');
  const prisma = await createWorkerPrisma();
  const queueService = new QueueService();

  const notificationDispatcher = new NotificationDispatcherWorker(queueService, prisma);
  const outboxPoller = new OutboxPollerWorker(queueService, prisma, notificationDispatcher);
  const appointmentSweeper = new AppointmentExpirySweeperWorker(queueService, prisma);
  const offerSweeper = new OfferExpirySweeperWorker(queueService, prisma);
  const smsSender = new SmsSenderWorker(prisma);

  await queueService.start();
  console.log(
    `[MAFED Worker] Queue Engine started (${prisma ? 'PostgreSQL connected' : 'no DATABASE_URL configured — queue-only mode'}).`,
  );

  // Guard overlapping interval runs cleanly
  let pollingBusy = false;
  let sweepBusy = false;
  let smsBusy = false;

  const outboxIntervalMs = Number(process.env.OUTBOX_POLL_INTERVAL_MS || '10000');
  const sweepIntervalMs = Number(process.env.SWEEP_INTERVAL_MS || '300000');

  const writeHeartbeat = async (lastProcessed: number, lastFailed: number) => {
    if (!prisma?.systemConfig?.upsert) return;
    await prisma.systemConfig
      .upsert({
        where: { key: 'email.worker.heartbeat' },
        update: {
          valueJson: {
            lastBeatAt: new Date().toISOString(),
            status: 'online',
            pollIntervalMs: outboxIntervalMs,
            lastBatchProcessed: lastProcessed,
            lastBatchFailed: lastFailed,
            deadLetterJobs: queueService.getDeadLetterJobs().length,
            smtpConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS),
            sms: { problems: smsConfigProblems(), senderId: usesSmsEthiopia() ? null : process.env.SMS_SENDER_ID?.trim() || null },
          },
          category: 'EmailSync',
        },
        create: {
          key: 'email.worker.heartbeat',
          valueJson: {
            lastBeatAt: new Date().toISOString(),
            status: 'online',
            pollIntervalMs: outboxIntervalMs,
            lastBatchProcessed: lastProcessed,
            lastBatchFailed: lastFailed,
            deadLetterJobs: queueService.getDeadLetterJobs().length,
            smtpConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS),
            sms: { problems: smsConfigProblems(), senderId: usesSmsEthiopia() ? null : process.env.SMS_SENDER_ID?.trim() || null },
          },
          category: 'EmailSync',
        },
      })
      .catch(() => undefined);
  };

  // The container's health check looks at the age of this file (see Dockerfile).
  const aliveFile = process.env.WORKER_ALIVE_FILE;
  const markAlive = () => {
    if (aliveFile) writeFileSync(aliveFile, new Date().toISOString());
  };

  let lastBeatMs = 0;
  const runOutboxTick = async () => {
    if (!prisma || pollingBusy) return;
    pollingBusy = true;
    const startedAt = Date.now();
    let ok = false;
    try {
      const res = await outboxPoller.pollAndProcess();
      if (res.processedCount > 0) {
        console.log(
          `[MAFED Worker] Outbox batch processed=${res.processedCount} ok=${res.successCount} failed=${res.failureCount} dlq=${res.deadLetterCount}`,
        );
      }
      if (res.processedCount > 0 || Date.now() - lastBeatMs >= 30_000) {
        lastBeatMs = Date.now();
        await writeHeartbeat(res.processedCount, res.failureCount);
      }
      ok = true;
      markAlive();
    } catch (err) {
      console.error('[MAFED Worker] Outbox poll tick failed:', err);
    } finally {
      reportTickDuration('outbox-poll', startedAt, ok);
      pollingBusy = false;
    }
  };

  const runSweeps = async () => {
    if (!prisma || sweepBusy) return;
    sweepBusy = true;
    const startedAt = Date.now();
    let ok = false;
    try {
      const appts = await appointmentSweeper.sweepExpiredAppointments();
      const offers = await offerSweeper.sweepExpiredOffers();
      if (appts.expiredCount > 0 || offers.expiredCount > 0) {
        console.log(
          `[MAFED Worker] Sweeps completed: expiredAppointments=${appts.expiredCount} expiredOffers=${offers.expiredCount} seatsReleased=${offers.seatsReleased}`,
        );
      }
      ok = true;
    } catch (err) {
      console.error('[MAFED Worker] Expiry sweep tick failed:', err);
    } finally {
      reportTickDuration('expiry-sweeps', startedAt, ok);
      sweepBusy = false;
    }
  };

  // A tick of its own: a slow SMS provider never holds up email and in-app notices.
  const runSmsTick = async () => {
    if (!prisma || smsBusy) return;
    smsBusy = true;
    const startedAt = Date.now();
    let ok = false;
    try {
      const res = await smsSender.sendDue();
      await smsSender.checkDelivery();
      if (res.accepted + res.retrying + res.failed + res.unknown > 0) {
        console.log(
          `[MAFED Worker] SMS accepted=${res.accepted} retrying=${res.retrying} failed=${res.failed} unknown=${res.unknown}`,
        );
      }
      ok = true;
    } catch (err: any) {
      console.error(`[MAFED Worker] SMS tick failed: ${err?.code || err?.name || 'error'}`);
    } finally {
      reportTickDuration('sms-send', startedAt, ok);
      smsBusy = false;
    }
  };

  void runOutboxTick();
  void runSweeps();
  void runSmsTick();

  const outboxTimer = setInterval(runOutboxTick, outboxIntervalMs);
  const sweepTimer = setInterval(runSweeps, sweepIntervalMs);
  const smsTimer = setInterval(runSmsTick, outboxIntervalMs);
  smsTimer.unref();
  outboxTimer.unref();
  sweepTimer.unref();

  const shutdown = async (signal: string) => {
    console.log(`[MAFED Worker] Received ${signal}. Shutting down background workers gracefully...`);
    clearInterval(outboxTimer);
    clearInterval(sweepTimer);
    clearInterval(smsTimer);
    const deadline = Date.now() + 5_000;
    while ((pollingBusy || sweepBusy || smsBusy) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
    }
    notificationDispatcher.close();
    await queueService.stop();
    if (prisma?.$disconnect) {
      await prisma.$disconnect();
    }
    console.log('[MAFED Worker] Shutdown complete.');
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  return {
    queueService,
    prisma,
    notificationDispatcher,
    outboxPoller,
    appointmentSweeper,
    offerSweeper,
  };
}

if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
  bootstrapWorker().catch((err) => {
    console.error('[MAFED Worker] Fatal error starting worker:', err);
    process.exit(1);
  });
}
