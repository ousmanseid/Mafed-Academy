import { describe, expect, it } from 'vitest';
import { apiPathOf, createConnectionTracker, createRecoveryProbe } from '../src/lib/connection-recovery';

// Regression (Stage 3 browser test): after a DB outage the banner cleared but the registrar student
// list kept showing "No students match" until the user navigated away. Recovery is now detected.
describe('connection recovery detection', () => {
  it('fires once when a successful API read follows failed reads', () => {
    const t = createConnectionTracker();
    expect(t.note('GET', '/api/v1/registrar/students', 503)).toBe(false);
    expect(t.note('GET', '/api/v1/auth/me', null)).toBe(false);
    expect(t.degraded).toBe(true);
    expect(t.note('GET', '/api/v1/auth/me', 200)).toBe(true);
    expect(t.note('GET', '/api/v1/registrar/students', 200)).toBe(false);
  });

  it('ignores mutations, non-outage errors and endpoints that work without the database', () => {
    const t = createConnectionTracker();
    expect(t.note('POST', '/api/v1/finance/payments/initiate', 503)).toBe(false);
    expect(t.degraded).toBe(false);
    t.note('GET', '/api/v1/teacher/overview', 404);
    t.note('GET', '/api/v1/teacher/overview', 403);
    expect(t.degraded).toBe(false);
    t.note('GET', '/api/v1/teacher/overview', 503);
    // A web-vitals beacon or the realtime stream succeeding is not proof the database is back.
    expect(t.note('GET', '/api/v1/observability/web-vitals', 200)).toBe(false);
    expect(t.note('GET', '/api/v1/realtime/stream', 200)).toBe(false);
    expect(t.degraded).toBe(true);
  });

  it('extracts the path from strings, URLs and Requests', () => {
    expect(apiPathOf('/api/v1/auth/me?x=1')).toBe('/api/v1/auth/me');
    expect(apiPathOf(new URL('http://h/api/v1/a'))).toBe('/api/v1/a');
  });
});

describe('createRecoveryProbe', () => {
  function harness(statuses: Array<number | null>) {
    const tracker = createConnectionTracker();
    const timers: Array<() => void> = [];
    const probed: string[] = [];
    let restored = 0;
    const probe = createRecoveryProbe({
      tracker,
      probe: async (url) => {
        probed.push(url);
        return statuses.length ? statuses.shift()! : 200;
      },
      onRestored: () => restored++,
      isHidden: () => false,
      setTimer: (fn) => timers.push(fn),
    });
    const tick = async () => {
      const fn = timers.shift();
      if (fn) await fn();
    };
    return { tracker, probe, timers, probed, tick, restored: () => restored };
  }

  it('re-issues the failed read until it succeeds, then announces recovery once', async () => {
    const h = harness([503, null, 200]);
    h.tracker.note('GET', '/api/v1/registrar/guardians', 503);
    h.probe.failed('/api/v1/registrar/guardians?limit=300');
    h.probe.failed('/api/v1/registrar/guardians?limit=300'); // second failure does not start a second loop
    expect(h.timers).toHaveLength(1);
    await h.tick();
    await h.tick();
    await h.tick();
    expect(h.probed).toEqual(Array(3).fill('/api/v1/registrar/guardians?limit=300'));
    expect(h.restored()).toBe(1);
    expect(h.tracker.degraded).toBe(false);
    expect(h.timers).toHaveLength(0);
  });

  it('stops without probing when another read already succeeded', async () => {
    const h = harness([]);
    h.tracker.note('GET', '/api/v1/teacher/students', 504);
    h.probe.failed('/api/v1/teacher/students');
    h.tracker.note('GET', '/api/v1/teacher/students', 200);
    await h.tick();
    expect(h.probed).toHaveLength(0);
    expect(h.timers).toHaveLength(0);
  });

  it('gives up after the attempt cap', async () => {
    const h = harness(Array(200).fill(503));
    h.tracker.note('GET', '/api/v1/x', 503);
    h.probe.failed('/api/v1/x');
    for (let i = 0; i < 100 && h.timers.length; i++) await h.tick();
    expect(h.probed).toHaveLength(64);
    expect(h.restored()).toBe(0);
  });
});
