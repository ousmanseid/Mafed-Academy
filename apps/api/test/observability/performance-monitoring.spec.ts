import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { Histogram, Counter, MetricsRegistry, percentile } from '../../src/observability/metrics-registry.js';
import { PerformanceMetrics, requestPerfContext } from '../../src/observability/performance-metrics.service.js';
import {
  RequestMetricsMiddleware,
  loginOutcomeOf,
  routeTemplateOf,
} from '../../src/observability/request-metrics.middleware.js';
import { connectionLimitOf, instrumentPrismaClient } from '../../src/observability/prisma-instrumentation.js';
import {
  AlertTracker,
  DEFAULT_ALERT_THRESHOLDS,
  evaluateAlertRules,
  sustainedLevel,
  type AlertSignals,
} from '../../src/observability/alert-rules.js';
import { ObservabilityController, normalizePageTemplate } from '../../src/observability/observability.controller.js';
import { PerformanceMonitorService } from '../../src/observability/performance-monitor.service.js';

const config = (env: Record<string, string> = {}) => ({ get: (k: string) => env[k] }) as any;

describe('metrics registry', () => {
  it('nearest-rank percentiles', () => {
    const v = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(v, 50)).toBe(50);
    expect(percentile(v, 95)).toBe(95);
    expect(percentile(v, 99)).toBe(99);
    expect(percentile([], 95)).toBeNull();
  });

  it('rolling window ignores samples older than the window', () => {
    const h = new Histogram('t', 'test');
    h.observe(5000, { route: '/a' }, 1_000);
    for (let i = 0; i < 20; i++) h.observe(100, { route: '/a' }, 600_000 + i);
    const w = h.window(300_000, undefined, 600_100);
    expect(w.count).toBe(20);
    expect(w.p99).toBe(100);
  });

  it('caps label cardinality so unusual URLs cannot grow memory', () => {
    const h = new Histogram('t', 'test', undefined, 3, 8);
    for (let i = 0; i < 50; i++) h.observe(1, { route: `/r${i}` });
    expect(h.seriesCount()).toBe(4); // 3 + overflow
    expect(h.render()).toContain('overflow="true"');
  });

  it('renders Prometheus exposition with buckets, sum and count', () => {
    const r = new MetricsRegistry();
    r.histogram('lat_ms', 'latency').observe(42, { route: '/x' });
    r.counter('req_total', 'requests').inc({ code: '200' });
    const text = r.render();
    expect(text).toContain('# TYPE lat_ms histogram');
    expect(text).toContain('lat_ms_bucket{route="/x",le="50"} 1');
    expect(text).toContain('lat_ms_count{route="/x"} 1');
    expect(text).toContain('req_total{code="200"} 1');
  });

  it('counter windows', () => {
    const c = new Counter('c', 'c');
    c.inc({ outcome: 'failed' }, 1, 1_000);
    c.inc({ outcome: 'failed' }, 1, 500_000);
    expect(c.windowCount(300_000, { outcome: 'failed' }, 600_000)).toBe(1);
    expect(c.total()).toBe(2);
  });
});

function fakeReqRes(route: string | undefined, method = 'GET') {
  const res = new EventEmitter() as any;
  res.statusCode = 200;
  res.headersSent = false;
  const headers: Record<string, string> = {};
  res.setHeader = (k: string, v: string) => (headers[k.toLowerCase()] = v);
  res.getHeader = (k: string) => headers[k.toLowerCase()];
  res.writeHead = vi.fn(() => res);
  const req: any = { method, baseUrl: '', originalUrl: '/api/v1/students/STU-0001?x=1', route: route ? { path: route } : undefined };
  return { req, res, headers };
}

describe('request metrics middleware', () => {
  it('labels by route template, never by concrete URL, and adds Server-Timing', async () => {
    const metrics = new PerformanceMetrics();
    const mw = new RequestMetricsMiddleware(metrics, config());
    const { req, res, headers } = fakeReqRes('/api/v1/students/:id');
    mw.use(req, res, () => {
      const ctx = requestPerfContext.getStore()!;
      ctx.dbQueries += 3;
      ctx.dbMs += 12;
    });
    res.writeHead(200);
    res.emit('finish');
    expect(headers['server-timing']).toMatch(/app;dur=[\d.]+, db;dur=12\.0;desc="3 queries"/);
    const text = metrics.registry.render();
    expect(text).toContain('route="/api/v1/students/:id"');
    expect(text).not.toContain('STU-0001');
    expect(metrics.httpDbQueries.window(60_000).p50).toBe(3);
  });

  it('counts login outcomes and 429s, and logs slow requests without identifiers', () => {
    const metrics = new PerformanceMetrics();
    const mw = new RequestMetricsMiddleware(metrics, config({ SLOW_REQUEST_MS: '1' }));
    const warn = vi.spyOn((mw as any).logger, 'warn').mockImplementation(() => undefined);
    for (const status of [200, 401, 429]) {
      const { req, res } = fakeReqRes('/api/v1/auth/login', 'POST');
      req.body = { identifier: 'someone', password: 'secret-pass' };
      mw.use(req, res, () => undefined);
      res.statusCode = status;
      const t = Date.now();
      while (Date.now() - t < 2) {
        /* exceed SLOW_REQUEST_MS */
      }
      res.emit('finish');
    }
    expect(metrics.authLoginResults.total({ outcome: 'success' })).toBe(1);
    expect(metrics.authLoginResults.total({ outcome: 'failed' })).toBe(1);
    expect(metrics.authLoginResults.total({ outcome: 'rate_limited' })).toBe(1);
    expect(metrics.rateLimited.total()).toBe(1);
    const logged = warn.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).toContain('slow_request');
    expect(logged).not.toMatch(/someone|secret-pass|STU-0001/);
  });

  it('helpers', () => {
    expect(routeTemplateOf({ baseUrl: '', route: undefined } as any)).toBe('unmatched');
    expect(loginOutcomeOf(503)).toBe('error');
  });
});

describe('Prisma instrumentation', () => {
  /** Minimal stand-in for a lazy PrismaPromise: executes only when then() is called. */
  const lazy = (fn: () => Promise<unknown>) => {
    const p: any = { [Symbol.toStringTag]: 'PrismaPromise', then: (a: any, b: any) => fn().then(a, b) };
    return p;
  };
  const makeClient = () => {
    const executed: string[] = [];
    const client: any = {
      student: {
        $name: 'Student',
        findMany: () => lazy(async () => (executed.push('findMany'), [])),
        create: () => lazy(async () => (executed.push('create'), {})),
        update: () =>
          lazy(async () => {
            throw Object.assign(new Error('pool'), { code: 'P2024' });
          }),
      },
      $transaction: async (arg: unknown) => arg,
    };
    return { client, executed };
  };

  it('records duration per model/operation, per-request counts, and keeps PrismaPromise identity', async () => {
    const metrics = new PerformanceMetrics();
    const { client, executed } = makeClient();
    instrumentPrismaClient(client, metrics, { slowQueryMs: 10_000 });
    const pending = client.student.create({ data: { secret: 'x' } });
    expect(pending[Symbol.toStringTag]).toBe('PrismaPromise'); // still usable in batch $transaction([...])
    expect(executed).toEqual([]); // still lazy
    const ctx = { dbQueries: 0, dbMs: 0 };
    await requestPerfContext.run(ctx, async () => {
      await client.student.findMany({ where: { name: 'private' } });
      await pending;
    });
    expect(executed).toEqual(['findMany', 'create']);
    expect(ctx.dbQueries).toBe(1); // `pending` was created outside the request context
    expect(metrics.dbDuration.window(60_000, { model: 'student', operation: 'findMany' }).count).toBe(1);
    expect(metrics.registry.render()).not.toContain('private');
    expect(metrics.dbInFlight).toBe(0);
  });

  it('counts plain `await` on native promises (read-retry wrapper, $transaction), not only .then()', async () => {
    const metrics = new PerformanceMetrics();
    const client: any = {
      academicYear: { $name: 'AcademicYear', findFirst: async () => ({ id: 'y' }) }, // async fn => native Promise
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({}),
    };
    instrumentPrismaClient(client, metrics, { slowQueryMs: 10_000 });
    const ctx = { dbQueries: 0, dbMs: 0 };
    await requestPerfContext.run(ctx, async () => {
      await client.academicYear.findFirst({});
      await client.$transaction(async () => 1);
    });
    expect(ctx.dbQueries).toBe(2);
    expect(metrics.dbDuration.window(60_000, { model: 'academicYear', operation: 'findFirst' }).count).toBe(1);
    expect(metrics.dbDuration.window(60_000, { model: 'client', operation: '$transaction' }).count).toBe(1);
  });

  it('keeps the receiver, so tx.$executeRaw inside an interactive transaction stays in that transaction', async () => {
    // Regression: the wrapper used to apply the original to the base client. Prisma's transaction client
    // is a proxy over the base client, so `tx.$executeRaw` found the wrapper and the statement (an
    // advisory lock) ran outside the transaction, letting concurrent admissions collide.
    const metrics = new PerformanceMetrics();
    const client: any = {
      txId: 'none',
      $executeRaw(this: { txId: string }) {
        return Promise.resolve(this.txId);
      },
    };
    instrumentPrismaClient(client, metrics, { slowQueryMs: 10_000 });
    const tx = Object.create(client, { txId: { value: 'itx-1' } });
    await expect(tx.$executeRaw`SELECT 1`).resolves.toBe('itx-1');
    await expect(client.$executeRaw`SELECT 1`).resolves.toBe('none');
    const { $executeRaw } = client; // detached call falls back to the owner
    await expect($executeRaw`SELECT 1`).resolves.toBe('none');
  });

  it('counts pool timeouts (P2024) and errors by code', async () => {
    const metrics = new PerformanceMetrics();
    const { client } = makeClient();
    instrumentPrismaClient(client, metrics, { slowQueryMs: 10_000 });
    await expect(client.student.update({})).rejects.toThrow('pool');
    expect(metrics.dbPoolTimeouts.total()).toBe(1);
    expect(metrics.dbErrors.total({ code: 'P2024' })).toBe(1);
  });

  it('tracks peak concurrency for pool-pressure alerts and is idempotent', async () => {
    const metrics = new PerformanceMetrics();
    const { client } = makeClient();
    expect(instrumentPrismaClient(client, metrics, { slowQueryMs: 10_000 })).toBeGreaterThan(0);
    expect(instrumentPrismaClient(client, metrics, { slowQueryMs: 10_000 })).toBe(0);
    await Promise.all([client.student.findMany(), client.student.findMany(), client.student.findMany()]);
    expect(metrics.dbInFlightMaxSinceSample).toBe(3);
  });

  it('connection_limit parsing', () => {
    expect(connectionLimitOf('postgresql://u:p@h/db?connection_limit=20')).toBe(20);
    expect(connectionLimitOf('not a url')).toBe(0);
  });
});

const healthy: AlertSignals = {
  requests: 500,
  apiP95Ms: 300,
  serverErrors: 0,
  dbP95Ms: 20,
  dbOperations: 2000,
  poolTimeouts: 0,
  poolPeak: 4,
  poolLimit: 20,
  eventLoopP99Ms: 30,
  heapUsedRatio: 0.3,
  failedLogins: 2,
  rateLimited: 0,
  lcpP95Ms: 1800,
  lcpSamples: 50,
};

describe('performance alert rules', () => {
  it('healthy signals breach nothing', () => {
    expect(evaluateAlertRules(healthy).filter((r) => r.breached)).toEqual([]);
  });

  it('a single latency spike does not alert; sustained degradation does, then resolves', () => {
    const tracker = new AlertTracker({ ...DEFAULT_ALERT_THRESHOLDS, sustainFor: 3, clearAfter: 2 });
    const slow = evaluateAlertRules({ ...healthy, apiP95Ms: 4000 });
    const ok = evaluateAlertRules(healthy);
    expect(tracker.update(slow)).toEqual([]);
    expect(tracker.update(ok)).toEqual([]);
    expect(tracker.update(slow)).toEqual([]);
    expect(tracker.update(slow)).toEqual([]);
    const fired = tracker.update(slow);
    expect(fired.map((t) => `${t.type}:${t.result.rule}`)).toEqual(['fired:api_latency_p95_high']);
    expect(tracker.update(ok)).toEqual([]);
    expect(tracker.update(ok).map((t) => t.type)).toEqual(['resolved']);
  });

  it('pool timeouts fire immediately; low traffic never triggers latency/error rules', () => {
    const tracker = new AlertTracker();
    expect(tracker.update(evaluateAlertRules({ ...healthy, poolTimeouts: 1 })).map((t) => t.result.rule)).toEqual([
      'db_pool_timeouts',
    ]);
    const quiet = evaluateAlertRules({ ...healthy, requests: 5, apiP95Ms: 9000, serverErrors: 5 });
    expect(quiet.find((r) => r.rule === 'api_latency_p95_high')!.breached).toBe(false);
    expect(quiet.find((r) => r.rule === 'api_error_rate_high')!.breached).toBe(false);
  });

  it('every rule carries an operator action', () => {
    for (const r of evaluateAlertRules(healthy)) expect(r.action.length).toBeGreaterThan(20);
  });

  it('a single burst of queued queries does not count as sustained pool saturation', () => {
    // 20 samples (5 min at 15 s): one spike to 44 in-flight on a limit of 20, otherwise ~6.
    const oneSpike = [...Array(19).fill(6), 44];
    expect(sustainedLevel(oneSpike)).toBe(6);
    const poolPeak = sustainedLevel(oneSpike);
    expect(evaluateAlertRules({ ...healthy, poolPeak, poolLimit: 20 }).find((r) => r.rule === 'db_pool_saturation')?.breached).toBe(false);
    // Saturated for most of the window -> breached.
    const mostly = [...Array(12).fill(19), ...Array(8).fill(5)];
    expect(evaluateAlertRules({ ...healthy, poolPeak: sustainedLevel(mostly), poolLimit: 20 }).find((r) => r.rule === 'db_pool_saturation')?.breached).toBe(true);
    expect(sustainedLevel([])).toBe(0);
  });
});

describe('monitor service end to end (in-process)', () => {
  it('turns recorded metrics into signals, fires a PERF_ALERT log and exposes a summary', async () => {
    const metrics = new PerformanceMetrics();
    const monitor = new PerformanceMonitorService(metrics, config({ ALERT_SUSTAIN_EVALUATIONS: '1' }));
    const err = vi.spyOn((monitor as any).logger, 'error').mockImplementation(() => undefined);
    for (let i = 0; i < 40; i++) metrics.httpDuration.observe(3000, { method: 'GET', route: '/api/v1/x', status: '2xx' });
    const transitions = await monitor.evaluate();
    expect(transitions.map((t) => t.result.rule)).toContain('api_latency_p95_high');
    expect(JSON.parse(String(err.mock.calls[0]![0]))).toMatchObject({ event: 'PERF_ALERT', rule: 'api_latency_p95_high' });
    const summary = monitor.summary();
    expect(summary.http.slowestRoutes[0]).toMatchObject({ count: 40, p95: 3000 });
    expect(summary.alerts.firing.map((f) => f.rule)).toContain('api_latency_p95_high');
  });
});

describe('observability endpoints', () => {
  const make = (env: Record<string, string> = {}) => {
    const metrics = new PerformanceMetrics();
    const monitor = new PerformanceMonitorService(metrics, config());
    return { c: new ObservabilityController(metrics, monitor, config(env)), metrics };
  };
  const res = () => {
    const r: any = { type: vi.fn(() => r), send: vi.fn(() => r) };
    return r;
  };

  it('page templates drop ids, codes and query strings', () => {
    expect(normalizePageTemplate('/registrar/students/3f2a1c9e-8a4b-4c1d-9e2f-0a1b2c3d4e5f?tab=docs')).toBe(
      '/registrar/students/:id',
    );
    expect(normalizePageTemplate('/verify/receipt/RCP-2026-000123')).toBe('/verify/receipt/:id');
    expect(normalizePageTemplate('/admissions/status')).toBe('/admissions/status');
  });

  it('web vitals: valid metrics recorded by template; invalid input ignored; CLS scaled', () => {
    const { c, metrics } = make();
    c.recordWebVital({ name: 'LCP', value: 1500, page: '/student/report-card/STU-2026-0001' }, '1.1.1.1');
    c.recordWebVital({ name: 'CLS', value: 0.12, page: '/student' }, '1.1.1.1');
    c.recordWebVital({ name: 'evil', value: 1, page: '/x' }, '1.1.1.1');
    c.recordWebVital({ name: 'LCP', value: -5, page: '/x' }, '1.1.1.1');
    const text = metrics.registry.render();
    expect(text).toContain('page="/student/report-card/:id"');
    expect(text).not.toContain('STU-2026');
    expect(metrics.webVitals.window(60_000, { metric: 'CLS', page: '/student' }).max).toBe(120);
    expect(metrics.webVitals.window(60_000).count).toBe(2);
  });

  it('scrape endpoint is 404 without METRICS_TOKEN and requires the exact bearer token', () => {
    expect(() => make().c.getMetricsForScraper('Bearer anything', res())).toThrow();
    const { c } = make({ METRICS_TOKEN: 'scrape-token-123' });
    expect(() => c.getMetricsForScraper('Bearer wrong-token-12', res())).toThrow();
    const r = res();
    c.getMetricsForScraper('Bearer scrape-token-123', r);
    expect(r.send).toHaveBeenCalledWith(expect.stringContaining('smis_http_request_duration_ms'));
  });

  it('operator endpoints are limited to Super Admin and IT Support', () => {
    const meta = (name: string) =>
      Reflect.getMetadata('requiredActors', (ObservabilityController.prototype as any)[name]) ??
      Reflect.getMetadataKeys((ObservabilityController.prototype as any)[name])
        .map((k: string) => Reflect.getMetadata(k, (ObservabilityController.prototype as any)[name]))
        .find((v: unknown) => Array.isArray(v));
    expect(meta('getSummary')).toEqual([ActorCode.ACT_01, ActorCode.ACT_14]);
    expect(meta('getMetricsForOperator')).toEqual([ActorCode.ACT_01, ActorCode.ACT_14]);
  });
});
