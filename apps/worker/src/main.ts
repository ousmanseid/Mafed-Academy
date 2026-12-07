/**
 * MAFED Academy SMIS — BullMQ & Background Worker Process Entrypoint
 */

import { QueueService } from './queue/queue.service.js';
import { loadWorkerEnv } from './config/env.js';
import { createWorkerPrisma } from './db/prisma.js';
import { OutboxPollerWorker } from './workers/outbox-poller.worker.js';
import { NotificationDispatcherWorker } from './workers/notification-dispatcher.worker.js';
import { AppointmentExpirySweeperWorker } from './workers/appointment-expiry-sweeper.worker.js';
import { OfferExpirySweeperWorker } from './workers/offer-expiry-sweeper.worker.js';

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
  const outboxPoller = new OutboxPollerWorker(queueService, prisma);
  const appointmentSweeper = new AppointmentExpirySweeperWorker(queueService, prisma);
  const offerSweeper = new OfferExpirySweeperWorker(queueService, prisma);

  await queueService.start();
  console.log(
    `[MAFED Worker] Queue Engine started (${prisma ? 'PostgreSQL connected' : 'no DATABASE_URL configured — queue-only mode'}).`,
  );

  // Guard overlapping interval runs cleanly
  let pollingBusy = false;
  let sweepBusy = false;

  const outboxIntervalMs = Number(process.env.OUTBOX_POLL_INTERVAL_MS || '10000');
  const sweepIntervalMs = Number(process.env.SWEEP_INTERVAL_MS || '300000');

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
      ok = true;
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

  void runOutboxTick();
  void runSweeps();

  const outboxTimer = setInterval(runOutboxTick, outboxIntervalMs);
  const sweepTimer = setInterval(runSweeps, sweepIntervalMs);
  outboxTimer.unref();
  sweepTimer.unref();

  const shutdown = async (signal: string) => {
    console.log(`[MAFED Worker] Received ${signal}. Shutting down background workers gracefully...`);
    clearInterval(outboxTimer);
    clearInterval(sweepTimer);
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
