import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_DEAD_LETTER_JOBS, QueueService } from '../src/queue/queue.service.js';
import { reportTickDuration } from '../src/main.js';

const settle = (ms = 150) => new Promise((r) => setTimeout(r, ms));

describe('worker queue memory stays bounded', () => {
  let q: QueueService;
  afterEach(async () => q?.stop());

  it('completed jobs leave memory but are still counted', async () => {
    q = new QueueService('redis://unused');
    q.registerWorker('notification-queue', async () => undefined);
    await q.start();
    for (let i = 0; i < 5; i++) await q.add('notification-queue', 'send-email-sms', { body: `message ${i}` });
    await settle(400);
    expect(q.getStats('notification-queue').completed).toBe(5);
    expect(q.getRetainedJobCount('notification-queue')).toBe(0);
    expect(q.getRecentJobTimings().filter((t) => t.ok)).toHaveLength(5);
  });

  it('removeOnComplete: false keeps the job', async () => {
    q = new QueueService('redis://unused');
    q.registerWorker('keep', async () => undefined);
    await q.start();
    await q.add('keep', 'audit', {}, { removeOnComplete: false });
    await settle();
    expect(q.getRetainedJobCount('keep')).toBe(1);
  });

  it('failed jobs move to a capped dead-letter list', async () => {
    q = new QueueService('redis://unused');
    q.registerWorker('fail', async () => {
      throw new Error('boom');
    });
    await q.start();
    await q.add('fail', 'x', {}, { attempts: 1 });
    await settle();
    expect(q.getStats('fail').failed).toBe(1);
    expect(q.getRetainedJobCount('fail')).toBe(0);
    expect(q.getDeadLetterJobs()).toHaveLength(1);
    expect(MAX_DEAD_LETTER_JOBS).toBeGreaterThan(0);
  });

  it('slow ticks are reported without payload data', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(reportTickDuration('outbox-poll', Date.now() - 50, true, 10)).toBeGreaterThanOrEqual(50);
    const line = JSON.parse(String(warn.mock.calls[0]?.[0]));
    expect(line).toMatchObject({ event: 'slow_background_job', job: 'outbox-poll', ok: true });
    expect(Object.keys(line).sort()).toEqual(['durationMs', 'event', 'job', 'ok']);
    reportTickDuration('outbox-poll', Date.now(), true, 10_000);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
