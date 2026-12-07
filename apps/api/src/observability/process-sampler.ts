import { monitorEventLoopDelay } from 'node:perf_hooks';

type IntervalHistogram = ReturnType<typeof monitorEventLoopDelay>;
import { getHeapStatistics } from 'node:v8';
import type { PerformanceMetrics } from './performance-metrics.service.js';

export interface ProcessSample {
  at: number;
  cpuPercent: number;
  rssMb: number;
  heapUsedMb: number;
  heapLimitMb: number;
  heapUsedRatio: number;
  eventLoopP99Ms: number;
  eventLoopMaxMs: number;
  dbInFlightPeak: number;
  dbConnectionLimit: number;
}

const MB = 1024 * 1024;

/**
 * Samples process health every `intervalMs`: CPU, memory/heap headroom, event-loop delay and the
 * peak number of concurrent DB operations (pool pressure). Keeps a bounded history for alert rules.
 */
export class ProcessSampler {
  readonly history: ProcessSample[] = [];
  private loop: IntervalHistogram | null = null;
  private timer: NodeJS.Timeout | null = null;
  private lastCpu = process.cpuUsage();
  private lastAt = Date.now();

  constructor(
    private readonly metrics: PerformanceMetrics,
    private readonly maxHistory = 120,
  ) {
    metrics.registry.gauge('smis_process_cpu_percent', 'Process CPU use over the last sample (100 = one core)', () => [
      { value: this.latest()?.cpuPercent ?? 0 },
    ]);
    metrics.registry.gauge('smis_process_resident_memory_mb', 'Resident set size in MB', () => [
      { value: process.memoryUsage().rss / MB },
    ]);
    metrics.registry.gauge('smis_process_heap_used_ratio', 'V8 heap used / heap size limit', () => {
      const used = process.memoryUsage().heapUsed;
      return [{ value: used / getHeapStatistics().heap_size_limit }];
    });
    metrics.registry.gauge('smis_event_loop_delay_p99_ms', 'Event-loop delay p99 over the last sample', () => [
      { value: this.latest()?.eventLoopP99Ms ?? 0 },
    ]);
    metrics.registry.gauge('smis_db_in_flight', 'Prisma operations in flight now', () => [{ value: metrics.dbInFlight }]);
    metrics.registry.gauge('smis_db_connection_limit', 'connection_limit of the Prisma pool', () => [
      { value: metrics.dbConnectionLimit },
    ]);
  }

  start(intervalMs = 15000): void {
    if (this.timer) return;
    this.loop = monitorEventLoopDelay({ resolution: 20 });
    this.loop.enable();
    this.lastCpu = process.cpuUsage();
    this.lastAt = Date.now();
    this.timer = setInterval(() => this.sample(), intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.loop?.disable();
    this.loop = null;
  }

  latest(): ProcessSample | undefined {
    return this.history[this.history.length - 1];
  }

  sample(now = Date.now()): ProcessSample {
    const cpu = process.cpuUsage(this.lastCpu);
    const elapsedMs = Math.max(1, now - this.lastAt);
    this.lastCpu = process.cpuUsage();
    this.lastAt = now;
    const mem = process.memoryUsage();
    const heapLimit = getHeapStatistics().heap_size_limit;
    const p99 = this.loop ? this.loop.percentile(99) / 1e6 : 0;
    const max = this.loop ? this.loop.max / 1e6 : 0;
    this.loop?.reset();

    const peak = this.metrics.dbInFlightMaxSinceSample;
    this.metrics.dbInFlightMaxSinceSample = this.metrics.dbInFlight;
    this.metrics.dbInFlightPeak.observe(peak, undefined, now);

    const s: ProcessSample = {
      at: now,
      cpuPercent: ((cpu.user + cpu.system) / 1000 / elapsedMs) * 100,
      rssMb: mem.rss / MB,
      heapUsedMb: mem.heapUsed / MB,
      heapLimitMb: heapLimit / MB,
      heapUsedRatio: mem.heapUsed / heapLimit,
      eventLoopP99Ms: Number.isFinite(p99) ? p99 : 0,
      eventLoopMaxMs: Number.isFinite(max) ? max : 0,
      dbInFlightPeak: peak,
      dbConnectionLimit: this.metrics.dbConnectionLimit,
    };
    this.history.push(s);
    if (this.history.length > this.maxHistory) this.history.splice(0, this.history.length - this.maxHistory);
    return s;
  }
}
