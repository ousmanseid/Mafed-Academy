/**
 * MAFED Academy SMIS — BullMQ & Background Worker Queue Infrastructure
 * Manages job dispatching, concurrency, Redis connection lifecycle, and DLQ handling
 */

export type JobStatus = 'waiting' | 'active' | 'completed' | 'failed' | 'delayed';

export interface JobOptions {
  attempts?: number;
  backoffMs?: number;
  delayMs?: number;
  jobId?: string;
  removeOnComplete?: boolean;
}

export interface Job<T = any> {
  id: string;
  name: string;
  data: T;
  status: JobStatus;
  attemptsMade: number;
  maxAttempts: number;
  backoffMs: number;
  delayMs: number;
  error?: string;
  createdAt: Date;
  processedAt?: Date;
  completedAt?: Date;
}

export type JobProcessor<T = any, R = any> = (job: Job<T>) => Promise<R>;

/** Dead-letter jobs kept for inspection; older ones are dropped so memory stays bounded. */
export const MAX_DEAD_LETTER_JOBS = 500;
/** Jobs slower than this are logged as `slow_background_job` (override with SLOW_JOB_MS). */
export const DEFAULT_SLOW_JOB_MS = 30_000;

export interface JobTiming {
  queue: string;
  name: string;
  durationMs: number;
  ok: boolean;
  at: number;
}

export class QueueService {
  private isRunning = false;
  private isPaused = false;
  private readonly queues = new Map<string, Job[]>();
  private readonly deadLetterQueue: Job[] = [];
  private readonly processors = new Map<string, JobProcessor>();
  private readonly pollIntervals = new Map<string, NodeJS.Timeout>();
  private readonly retryTimers = new Set<NodeJS.Timeout>();
  private readonly redisUrl: string;
  /** Jobs enqueued with removeOnComplete: false stay in the queue after completing. */
  private readonly retainCompleted = new WeakSet<Job>();
  private readonly counters = new Map<string, { completed: number; failed: number }>();
  private readonly timings: JobTiming[] = [];
  private readonly slowJobMs = Number(process.env.SLOW_JOB_MS || DEFAULT_SLOW_JOB_MS);

  constructor(redisUrl: string = process.env.REDIS_URL || 'redis://localhost:6379') {
    this.redisUrl = redisUrl;
  }

  public getRedisConfig() {
    return {
      url: this.redisUrl,
      connected: this.isRunning,
      isPaused: this.isPaused,
    };
  }

  /**
   * Start worker queue engine
   */
  public async start(): Promise<void> {
    this.isRunning = true;
    this.isPaused = false;
    // Start processing active queues
    for (const queueName of this.processors.keys()) {
      this.startQueueProcessing(queueName);
    }
  }

  /**
   * Pause processing (e.g. during maintenance or rate-limit windows)
   */
  public pause(): void {
    this.isPaused = true;
  }

  /**
   * Resume processing
   */
  public resume(): void {
    this.isPaused = false;
  }

  /**
   * Graceful shutdown of all workers and active job dispatchers
   */
  public async stop(): Promise<void> {
    this.isRunning = false;
    for (const timer of this.retryTimers) {
      clearTimeout(timer);
    }
    this.retryTimers.clear();
    for (const interval of this.pollIntervals.values()) {
      clearInterval(interval);
    }
    this.pollIntervals.clear();
  }

  /**
   * Register a job processor for a given queue
   */
  public registerWorker<T, R>(queueName: string, processor: JobProcessor<T, R>): void {
    this.processors.set(queueName, processor);
    if (!this.queues.has(queueName)) {
      this.queues.set(queueName, []);
    }
    if (this.isRunning) {
      this.startQueueProcessing(queueName);
    }
  }

  /**
   * Enqueue a new background job
   */
  public async add<T>(queueName: string, jobName: string, data: T, options?: JobOptions): Promise<Job<T>> {
    const job: Job<T> = {
      id: options?.jobId || `${queueName}-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      name: jobName,
      data,
      status: options?.delayMs ? 'delayed' : 'waiting',
      attemptsMade: 0,
      maxAttempts: options?.attempts || 3,
      backoffMs: options?.backoffMs || 1000,
      delayMs: options?.delayMs || 0,
      createdAt: new Date(),
    };

    if (!this.queues.has(queueName)) {
      this.queues.set(queueName, []);
    }

    if (options?.delayMs && options.delayMs > 0) {
      setTimeout(() => {
        job.status = 'waiting';
      }, options.delayMs);
    }

    if (options?.removeOnComplete === false) this.retainCompleted.add(job);
    this.queues.get(queueName)!.push(job);
    return job;
  }

  /**
   * Get queue statistics
   */
  public getStats(queueName: string) {
    const queue = this.queues.get(queueName) || [];
    const totals = this.counters.get(queueName) ?? { completed: 0, failed: 0 };
    return {
      waiting: queue.filter((j) => j.status === 'waiting').length,
      active: queue.filter((j) => j.status === 'active').length,
      completed: totals.completed,
      failed: totals.failed,
      delayed: queue.filter((j) => j.status === 'delayed').length,
      deadLetterTotal: this.deadLetterQueue.length,
    };
  }

  public getDeadLetterJobs(): Job[] {
    return [...this.deadLetterQueue];
  }

  /** Recent job durations (last 200) for health reporting. */
  public getRecentJobTimings(): JobTiming[] {
    return [...this.timings];
  }

  /** Jobs still held in memory for a queue (waiting, active or delayed). */
  public getRetainedJobCount(queueName: string): number {
    return (this.queues.get(queueName) || []).length;
  }

  private recordTiming(queueName: string, job: Job, startedAt: number, ok: boolean): void {
    const durationMs = Date.now() - startedAt;
    this.timings.push({ queue: queueName, name: job.name, durationMs, ok, at: Date.now() });
    if (this.timings.length > 200) this.timings.splice(0, this.timings.length - 200);
    if (durationMs >= this.slowJobMs) {
      console.warn(JSON.stringify({ event: 'slow_background_job', queue: queueName, job: job.name, durationMs, ok }));
    }
  }

  /**
   * Finished jobs leave the in-memory queue. Previously completed and failed jobs (with their full
   * payloads, e.g. notification bodies) stayed in the array forever, so memory and the per-tick
   * linear scans grew with every notification sent. Totals are kept as counters instead.
   */
  private retire(queueName: string, job: Job, outcome: 'completed' | 'failed', keep: boolean): void {
    const totals = this.counters.get(queueName) ?? { completed: 0, failed: 0 };
    totals[outcome] += 1;
    this.counters.set(queueName, totals);
    if (keep) return;
    const queue = this.queues.get(queueName);
    const idx = queue ? queue.indexOf(job) : -1;
    if (queue && idx >= 0) queue.splice(idx, 1);
  }

  private startQueueProcessing(queueName: string): void {
    if (this.pollIntervals.has(queueName)) return;

    const interval = setInterval(async () => {
      if (!this.isRunning || this.isPaused) return;

      const queue = this.queues.get(queueName) || [];
      const waitingJob = queue.find((j) => j.status === 'waiting');
      if (!waitingJob) return;

      const processor = this.processors.get(queueName);
      if (!processor) return;

      const startedAt = Date.now();
      waitingJob.status = 'active';
      waitingJob.processedAt = new Date();
      waitingJob.attemptsMade += 1;

      try {
        await processor(waitingJob);
        waitingJob.status = 'completed';
        waitingJob.completedAt = new Date();
        this.recordTiming(queueName, waitingJob, startedAt, true);
        this.retire(queueName, waitingJob, 'completed', this.retainCompleted.has(waitingJob));
      } catch (err: any) {
        waitingJob.error = err?.message || String(err);
        if (waitingJob.attemptsMade >= waitingJob.maxAttempts) {
          waitingJob.status = 'failed';
          this.deadLetterQueue.push(waitingJob);
          if (this.deadLetterQueue.length > MAX_DEAD_LETTER_JOBS) {
            this.deadLetterQueue.splice(0, this.deadLetterQueue.length - MAX_DEAD_LETTER_JOBS);
          }
          this.recordTiming(queueName, waitingJob, startedAt, false);
          this.retire(queueName, waitingJob, 'failed', false);
        } else {
          // Exponential backoff retry
          waitingJob.status = 'delayed';
          const backoff = waitingJob.backoffMs * Math.pow(2, waitingJob.attemptsMade - 1);
          const timer = setTimeout(() => {
            this.retryTimers.delete(timer);
            if (this.isRunning) waitingJob.status = 'waiting';
          }, backoff);
          timer.unref?.();
          this.retryTimers.add(timer);
        }
      }
    }, 20);

    this.pollIntervals.set(queueName, interval);
  }
}
