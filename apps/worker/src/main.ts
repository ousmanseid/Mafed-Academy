/**
 * MAFED Academy SMIS — BullMQ & Background Worker Process Entrypoint
 */

import { QueueService } from './queue/queue.service.js';

export async function bootstrapWorker() {
  console.log('[MAFED Worker] Initializing SMIS Background Worker...');
  const queueService = new QueueService();

  await queueService.start();
  console.log('[MAFED Worker] BullMQ / Redis Queue Engine started successfully.');

  const shutdown = async (signal: string) => {
    console.log(`[MAFED Worker] Received ${signal}. Shutting down background workers gracefully...`);
    await queueService.stop();
    console.log('[MAFED Worker] Shutdown complete.');
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  return queueService;
}

if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
  bootstrapWorker().catch((err) => {
    console.error('[MAFED Worker] Fatal error starting worker:', err);
    process.exit(1);
  });
}
