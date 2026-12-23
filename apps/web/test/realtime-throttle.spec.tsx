import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useRealtimeSync } from '../src/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot } from '../src/lib/client-cache';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let host: HTMLElement | null = null;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

function setup() {
  const instances: any[] = [];
  class FakeEventSource {
    listeners: Record<string, (e: any) => void> = {};
    constructor(public url: string) { instances.push(this); }
    addEventListener(type: string, fn: (e: any) => void) { this.listeners[type] = fn; }
    close() {}
  }
  vi.stubGlobal('EventSource', FakeEventSource);
  return instances;
}

describe('live updates', () => {
  it('keep refreshing during a continuous burst of events (throttled, never starved)', async () => {
    const instances = setup();
    vi.useFakeTimers();
    let calls = 0;
    function Sub() {
      useRealtimeSync(['hr'], () => { calls++; });
      return null;
    }
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => root!.render(<Sub />));
    // One event every 100 ms for 5 s: a restarting debounce would never fire.
    for (let t = 0; t < 50; t++) {
      await act(async () => {
        instances[0].listeners.smis_update({ data: JSON.stringify({ domain: 'hr' }) });
        vi.advanceTimersByTime(100);
      });
    }
    expect(calls).toBeGreaterThanOrEqual(3);
    expect(calls).toBeLessThanOrEqual(5); // at most one refresh per 1.5 s
    // Events for other domains do not refresh this subscriber.
    await act(async () => { vi.advanceTimersByTime(2000); }); // the trailing refresh of the burst
    const before = calls;
    await act(async () => {
      instances[0].listeners.smis_update({ data: JSON.stringify({ domain: 'finance' }) });
      vi.advanceTimersByTime(2000);
    });
    expect(calls).toBe(before);
  });

  it('drops cached private reads when a change arrives, so the refetch reads fresh data', async () => {
    const instances = setup();
    window.localStorage.setItem('mafed_user_session', JSON.stringify({ id: 'u1', actorCode: 'ACT-06', roles: ['ACT-06'] }));
    let n = 0;
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ n: ++n }), { status: 200, headers: { 'content-type': 'application/json' } })));
    await cachedJsonFetch('/api/v1/hr/vacancies', { ttlMs: 60_000 });
    expect(getCachedSnapshot('/api/v1/hr/vacancies')).toEqual({ n: 1 });
    function Sub() {
      useRealtimeSync(['hr'], () => undefined);
      return null;
    }
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => root!.render(<Sub />));
    await act(async () => instances[0].listeners.smis_update({ data: JSON.stringify({ domain: 'hr' }) }));
    // The old rows may stay on screen as a snapshot, but no read is answered from them any more.
    expect(getCachedSnapshot('/api/v1/hr/vacancies')).toEqual({ n: 1 });
    const refetched = await cachedJsonFetch('/api/v1/hr/vacancies', { ttlMs: 60_000 });
    expect(refetched).toEqual({ ok: true, data: { n: 2 } });
    expect(getCachedSnapshot('/api/v1/hr/vacancies')).toEqual({ n: 2 });
  });
});
