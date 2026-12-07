import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ESM script without type declarations
import { assertSafeTarget, endpointTemplate, parseServerTiming, pct } from '../../../../scripts/perf/lib.mjs';
// @ts-expect-error plain ESM script without type declarations
import { evaluate } from '../../../../scripts/perf/check-budgets.mjs';
// @ts-expect-error plain ESM script without type declarations
import { ACTORS, userMix } from '../../../../scripts/perf/actors.mjs';

describe('performance harness helpers', () => {
  it('percentiles and Server-Timing parsing', () => {
    expect(pct([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(pct([], 95)).toBeNull();
    expect(parseServerTiming('app;dur=12.5, db;dur=3.2;desc="7 queries"')).toEqual({ appMs: 12.5, dbMs: 3.2, queries: 7 });
    expect(parseServerTiming(null)).toBeNull();
  });

  it('endpoint templates hide ids and receipt/application codes', () => {
    expect(endpointTemplate('/api/v1/finance/receipts/3f2a1c9e-8a4b-4c1d-9e2f-0a1b2c3d4e5f')).toBe('/api/v1/finance/receipts/:id');
    expect(endpointTemplate('/api/v1/admissions/applications/APP-2026-0042?x=1')).toBe('/api/v1/admissions/applications/:id');
  });

  it('refuses production-looking targets; writes need opt-in outside localhost', () => {
    expect(() => assertSafeTarget('http://127.0.0.1:4000', { writes: true, env: {} })).not.toThrow();
    expect(() => assertSafeTarget('https://staging.mafed.example', { env: {} })).not.toThrow();
    expect(() => assertSafeTarget('https://staging.mafed.example', { writes: true, env: {} })).toThrow(/PERF_ALLOW_WRITES/);
    expect(() => assertSafeTarget('https://api.mafedacademy.example', { env: {} })).toThrow(/Refusing/);
    expect(() => assertSafeTarget('https://myapp.onrender.com', { env: {} })).toThrow(/Refusing/);
  });

  it('covers 15 signed-in actors and a realistic mix', () => {
    expect(Object.keys(ACTORS)).toHaveLength(15);
    expect(Object.keys(ACTORS)).not.toContain('ACT-13');
    const mix = userMix(60);
    expect(mix).toHaveLength(60);
    expect(mix.filter((m: any) => m.actor === 'ACT-11')).toHaveLength(30);
  });
});

describe('budget evaluation', () => {
  const budgets = {
    warnAt: 0.8,
    minSamples: 3,
    global: { loginToDashboardP95Ms: 1000, apiP95Ms: 500, maxErrorRate: 0.01, minLoginSuccessRatio: 1 },
    defaultEndpoint: { p95Ms: 800, maxQueries: 20 },
    endpoints: { 'GET /api/v1/registrar/guardians': { p95Ms: 1200, maxQueries: 8 } },
  };
  const result = {
    users: 10,
    login: { succeeded: 10 },
    loginToDashboard: { p95: 850 },
    api: { p95: 300, errorRate: 0 },
    endpoints: [
      { ep: 'GET /api/v1/registrar/guardians', n: 5, p95: 900, queriesMax: 7 },
      { ep: 'GET /api/v1/teacher/students', n: 5, p95: 950, queriesMax: 30 },
    ],
  };

  it('PASS/WARN/FAIL with evidence; N+1 growth caught by query budget', () => {
    const rows = evaluate(result, budgets);
    const by = (c: string) => rows.find((r: any) => r.check === c)?.status;
    expect(by('login -> dashboard p95')).toBe('WARN');
    expect(by('API p95')).toBe('PASS');
    expect(by('GET /api/v1/registrar/guardians p95')).toBe('PASS');
    expect(by('GET /api/v1/teacher/students p95')).toBe('FAIL');
    expect(by('GET /api/v1/teacher/students DB queries/request')).toBe('FAIL');
    expect(by('logins succeeded')).toBe('PASS');
  });

  it('relative regression against a baseline run', () => {
    const baseline = { endpoints: [{ ep: 'GET /api/v1/registrar/guardians', n: 5, p95: 500, queriesMax: 7 }] };
    const rows = evaluate(result, budgets, baseline);
    expect(rows.find((r: any) => r.check === 'GET /api/v1/registrar/guardians p95 vs baseline')?.status).toBe('FAIL');
  });
});
