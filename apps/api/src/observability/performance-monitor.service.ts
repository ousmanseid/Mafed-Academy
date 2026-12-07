import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService, buildPooledDatabaseUrl } from '../database/prisma.service.js';
import { PerformanceMetrics } from './performance-metrics.service.js';
import { connectionLimitOf, instrumentPrismaClient } from './prisma-instrumentation.js';
import { ProcessSampler } from './process-sampler.js';
import {
  AlertTracker,
  DEFAULT_ALERT_THRESHOLDS,
  evaluateAlertRules,
  sustainedLevel,
  type AlertSignals,
  type AlertThresholds,
  type AlertTransition,
} from './alert-rules.js';

function num(config: ConfigService, key: string, fallback: number): number {
  const raw = config.get<string | number>(key);
  const n = Number(raw);
  return raw === undefined || raw === '' || !Number.isFinite(n) ? fallback : n;
}

/**
 * Wires runtime performance monitoring: instruments the Prisma client, samples process health and
 * evaluates alert rules every 30 s. Firing/resolved alerts are written as structured `PERF_ALERT`
 * log lines (picked up by the hosting platform's log alerting) and, if ALERT_WEBHOOK_URL is set,
 * POSTed as JSON. Alert payloads contain only metric names and numbers.
 */
@Injectable()
export class PerformanceMonitorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('PerformanceMonitor');
  readonly sampler: ProcessSampler;
  readonly thresholds: AlertThresholds;
  readonly tracker: AlertTracker;
  private timer: NodeJS.Timeout | null = null;
  private readonly webhookUrl: string;
  private readonly slowQueryMs: number;
  private readonly enabled: boolean;

  constructor(
    private readonly metrics: PerformanceMetrics,
    private readonly config: ConfigService,
    @Optional() private readonly prisma?: PrismaService,
  ) {
    this.sampler = new ProcessSampler(metrics);
    this.thresholds = {
      ...DEFAULT_ALERT_THRESHOLDS,
      apiP95Ms: num(config, 'ALERT_API_P95_MS', DEFAULT_ALERT_THRESHOLDS.apiP95Ms),
      apiErrorRate: num(config, 'ALERT_API_ERROR_RATE', DEFAULT_ALERT_THRESHOLDS.apiErrorRate),
      dbP95Ms: num(config, 'ALERT_DB_P95_MS', DEFAULT_ALERT_THRESHOLDS.dbP95Ms),
      poolSaturation: num(config, 'ALERT_POOL_SATURATION', DEFAULT_ALERT_THRESHOLDS.poolSaturation),
      eventLoopP99Ms: num(config, 'ALERT_EVENT_LOOP_P99_MS', DEFAULT_ALERT_THRESHOLDS.eventLoopP99Ms),
      heapUsedRatio: num(config, 'ALERT_HEAP_USED_RATIO', DEFAULT_ALERT_THRESHOLDS.heapUsedRatio),
      lcpP95Ms: num(config, 'ALERT_LCP_P95_MS', DEFAULT_ALERT_THRESHOLDS.lcpP95Ms),
      sustainFor: num(config, 'ALERT_SUSTAIN_EVALUATIONS', DEFAULT_ALERT_THRESHOLDS.sustainFor),
    };
    this.tracker = new AlertTracker(this.thresholds);
    this.webhookUrl = String(config.get('ALERT_WEBHOOK_URL') ?? '').trim();
    this.slowQueryMs = num(config, 'SLOW_QUERY_MS', 500);
    this.enabled = String(config.get('PERF_MONITORING_ENABLED') ?? 'true') !== 'false';
  }

  onModuleInit(): void {
    if (!this.enabled) return;
    this.metrics.dbConnectionLimit = connectionLimitOf(buildPooledDatabaseUrl(this.config.get<string>('DATABASE_URL')));
    if (this.prisma) {
      instrumentPrismaClient(this.prisma, this.metrics, { slowQueryMs: this.slowQueryMs, logger: this.logger });
    }
    if (this.config.get('NODE_ENV') === 'test') return;
    this.sampler.start(15_000);
    this.timer = setInterval(() => void this.evaluate(), 30_000);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.sampler.stop();
  }

  signals(now = Date.now()): AlertSignals {
    const w = this.thresholds.windowMs;
    const http = this.metrics.httpDuration.window(w, undefined, now);
    const db = this.metrics.dbDuration.window(w, undefined, now);
    const lcpOnly = this.metrics.webVitals
      .windowBySeries(w, now)
      .filter((s) => s.labels.includes('metric="LCP"'));
    const lcpValues = lcpOnly.length ? Math.max(...lcpOnly.map((s) => s.p95 ?? 0)) : null;
    const recent = this.sampler.history.filter((s) => s.at >= now - w);
    return {
      requests: http.count,
      apiP95Ms: http.p95,
      serverErrors: this.metrics.httpRequests.windowCountWhere(w, (l) => /code="5\d\d"/.test(l), now),
      dbP95Ms: db.p95,
      dbOperations: db.count,
      poolTimeouts: this.metrics.dbPoolTimeouts.windowCount(w, undefined, now),
      poolPeak: recent.length ? sustainedLevel(recent.map((s) => s.dbInFlightPeak)) : this.metrics.dbInFlight,
      poolLimit: this.metrics.dbConnectionLimit,
      eventLoopP99Ms: recent.length ? sustainedLevel(recent.map((s) => s.eventLoopP99Ms)) : null,
      heapUsedRatio: this.sampler.latest()?.heapUsedRatio ?? null,
      failedLogins: this.metrics.authLoginResults.windowCount(w, { outcome: 'failed' }, now),
      rateLimited: this.metrics.rateLimited.windowCount(w, undefined, now),
      lcpP95Ms: lcpValues,
      lcpSamples: lcpOnly.reduce((a, s) => a + s.count, 0),
    };
  }

  async evaluate(now = Date.now()): Promise<AlertTransition[]> {
    const results = evaluateAlertRules(this.signals(now), this.thresholds);
    const transitions = this.tracker.update(results, now);
    for (const r of results) {
      this.metrics.alertsFiring.set(this.tracker.firing().some((f) => f.rule === r.rule) ? 1 : 0, { rule: r.rule });
    }
    for (const t of transitions) {
      const payload = {
        event: t.type === 'fired' ? 'PERF_ALERT' : 'PERF_ALERT_RESOLVED',
        rule: t.result.rule,
        severity: t.result.severity,
        value: t.result.value,
        threshold: t.result.threshold,
        summary: t.result.summary,
        action: t.result.action,
        at: new Date(now).toISOString(),
      };
      if (t.type === 'fired') this.logger.error(JSON.stringify(payload));
      else this.logger.log(JSON.stringify(payload));
      if (this.webhookUrl) {
        try {
          await fetch(this.webhookUrl, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(5000),
          });
        } catch {
          this.logger.warn('Alert webhook delivery failed');
        }
      }
    }
    return transitions;
  }

  /** Operator view: rolling P50/P95/P99 per route, DB, pool, process, vitals and active alerts. */
  summary(windowMs = this.thresholds.windowMs, now = Date.now()) {
    const routes = this.metrics.httpDuration
      .windowBySeries(windowMs, now)
      .sort((a, b) => (b.p95 ?? 0) - (a.p95 ?? 0))
      .slice(0, 50);
    const dbOps = this.metrics.dbDuration
      .windowBySeries(windowMs, now)
      .sort((a, b) => (b.p95 ?? 0) - (a.p95 ?? 0))
      .slice(0, 25);
    return {
      windowSeconds: Math.round(windowMs / 1000),
      generatedAt: new Date(now).toISOString(),
      http: { overall: this.metrics.httpDuration.window(windowMs, undefined, now), slowestRoutes: routes },
      db: {
        overall: this.metrics.dbDuration.window(windowMs, undefined, now),
        slowestOperations: dbOps,
        inFlight: this.metrics.dbInFlight,
        connectionLimit: this.metrics.dbConnectionLimit,
        poolTimeoutsInWindow: this.metrics.dbPoolTimeouts.windowCount(windowMs, undefined, now),
      },
      auth: {
        loginSuccess: this.metrics.authLoginResults.windowCount(windowMs, { outcome: 'success' }, now),
        loginFailed: this.metrics.authLoginResults.windowCount(windowMs, { outcome: 'failed' }, now),
        rateLimited: this.metrics.rateLimited.windowCount(windowMs, undefined, now),
      },
      webVitals: this.metrics.webVitals.windowBySeries(windowMs, now),
      process: this.sampler.latest() ?? null,
      alerts: {
        firing: this.tracker.firing().map((s) => ({ rule: s.rule, since: s.since, last: s.last })),
        thresholds: this.thresholds,
      },
    };
  }
}
