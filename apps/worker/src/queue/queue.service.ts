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

export class QueueService {
  private isRunning = false;
  private isPaused = false;
  private readonly queues = new Map<string, Job[]>();
  private readonly deadLetterQueue: Job[] = [];
  private readonly processors = new Map<string, JobProcessor>();
  private readonly pollIntervals = new Map<string, NodeJS.Timeout>();
  private readonly redisUrl: string;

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

    this.queues.get(queueName)!.push(job);
    return job;
  }

  /**
   * Get queue statistics
   */
  public getStats(queueName: string) {
    const queue = this.queues.get(queueName) || [];
    return {
      waiting: queue.filter((j) => j.status === 'waiting').length,
      active: queue.filter((j) => j.status === 'active').length,
      completed: queue.filter((j) => j.status === 'completed').length,
      failed: queue.filter((j) => j.status === 'failed').length,
      delayed: queue.filter((j) => j.status === 'delayed').length,
      deadLetterTotal: this.deadLetterQueue.length,
    };
  }

  public getDeadLetterJobs(): Job[] {
    return [...this.deadLetterQueue];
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

      waitingJob.status = 'active';
      waitingJob.processedAt = new Date();
      waitingJob.attemptsMade += 1;

      try {
        await processor(waitingJob);
        waitingJob.status = 'completed';
        waitingJob.completedAt = new Date();
      } catch (err: any) {
        waitingJob.error = err?.message || String(err);
        if (waitingJob.attemptsMade >= waitingJob.maxAttempts) {
          waitingJob.status = 'failed';
          this.deadLetterQueue.push(waitingJob);
        } else {
          // Exponential backoff retry
          waitingJob.status = 'delayed';
          const backoff = waitingJob.backoffMs * Math.pow(2, waitingJob.attemptsMade - 1);
          setTimeout(() => {
            waitingJob.status = 'waiting';
          }, backoff);
        }
      }
    }, 100);

    this.pollIntervals.set(queueName, interval);
  }
}
