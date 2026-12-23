import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';

let currentPath = '/director';
vi.mock('next/navigation', () => ({ usePathname: () => currentPath, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

import { useRealtimeSync } from '../src/hooks/use-realtime-sync';
import { DirectorStoreProvider, useDirectorStore } from '../src/lib/use-director-store';
import { prefetchSection, SHARED_STORE_REVALIDATE_MS } from '../src/lib/shared-role-store';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;
async function render(el: React.ReactElement) {
  if (!root) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  }
  await act(async () => { root!.render(el); });
}
async function flush() { for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve(); }); }

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null; host = null;
  currentPath = '/director';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('useRealtimeSync keeps one connection across re-renders', () => {
  it('opens a single EventSource however often the component re-renders, and calls the latest callback', async () => {
    const instances: any[] = [];
    class FakeEventSource {
      listeners: Record<string, (e: any) => void> = {};
      closed = false;
      constructor(public url: string) { instances.push(this); }
      addEventListener(type: string, fn: (e: any) => void) { this.listeners[type] = fn; }
      close() { this.closed = true; }
    }
    vi.stubGlobal('EventSource', FakeEventSource);
    vi.useFakeTimers();
    const calls: number[] = [];
    let bump: () => void = () => undefined;
    function Subscriber() {
      const [n, setN] = useState(0);
      bump = () => setN((x) => x + 1);
      useRealtimeSync(['parents'], () => calls.push(n)); // inline callback: a new function every render
      return null;
    }
    await render(<Subscriber />);
    for (let i = 0; i < 5; i++) await act(async () => { bump(); });
    expect(instances).toHaveLength(1); // before the fix: 6 (one per render)
    expect(instances[0].closed).toBe(false);
    await act(async () => { instances[0].listeners.smis_update({ data: JSON.stringify({ domain: 'parents' }) }); });
    await act(async () => { vi.advanceTimersByTime(300); });
    expect(calls).toEqual([5]); // the callback from the latest render
    vi.useRealTimers();
  });
});

const overviewBody = { director: null, institutionalMetrics: {}, dockets: { totalPendingApprovals: 2 }, pendingHiringPreview: [], pendingCorrectionsPreview: [] };
function stubDirectorApi() {
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    calls.push(url);
    const body = url.endsWith('/circulars') || url.endsWith('/requests') ? [] : url.endsWith('/overview') ? overviewBody : {};
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  }));
  return calls;
}

const seen: { page: string; loading: boolean; hasOverview: boolean }[] = [];
function PageA() { const s = useDirectorStore(); seen.push({ page: 'A', loading: s.loading, hasOverview: !!s.overview }); return null; }
function PageB() { const s = useDirectorStore(); seen.push({ page: 'B', loading: s.loading, hasOverview: !!s.overview }); return null; }
function PageWithoutStore() { return null; }

describe('one Director store per section (DirectorStoreProvider in director/layout.tsx)', () => {
  it('navigating between Director pages lazy-loads only the active route and reuses cached overview data', async () => {
    const calls = stubDirectorApi();
    seen.length = 0;
    await render(<DirectorStoreProvider><PageA /></DirectorStoreProvider>);
    await flush();
    expect(calls).toEqual(['/api/v1/director/overview']);

    currentPath = '/director/analytics';
    seen.length = 0;
    await render(<DirectorStoreProvider><PageB /></DirectorStoreProvider>);
    await flush();
    expect(calls).toEqual(['/api/v1/director/overview', '/api/v1/director/analytics']);
    expect(seen[0]).toEqual({ page: 'B', loading: false, hasOverview: true });

    // Navigating back to /director within the cache window reuses the cached overview with zero extra fetches.
    currentPath = '/director';
    seen.length = 0;
    await render(<DirectorStoreProvider><PageA /></DirectorStoreProvider>);
    await flush();
    expect(calls).toHaveLength(2);
    expect(seen[0]).toEqual({ page: 'A', loading: false, hasOverview: true });
  });

  it('is lazy: a section page that does not use the store loads nothing', async () => {
    const calls = stubDirectorApi();
    await render(<DirectorStoreProvider><PageWithoutStore /></DirectorStoreProvider>);
    await flush();
    expect(calls).toHaveLength(0);
  });

  it('revalidates on navigation once the data is older than the revalidation window', async () => {
    const calls = stubDirectorApi();
    let now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    await render(<DirectorStoreProvider><PageA /></DirectorStoreProvider>);
    await flush();
    expect(calls).toEqual(['/api/v1/director/overview']);

    currentPath = '/director/faculty';
    await render(<DirectorStoreProvider><PageB /></DirectorStoreProvider>);
    await flush();
    expect(calls).toEqual(['/api/v1/director/overview', '/api/v1/director/faculty']);

    // Revisiting /director before SHARED_STORE_REVALIDATE_MS elapses serves cached overview without refetching.
    now += SHARED_STORE_REVALIDATE_MS - 1000;
    currentPath = '/director';
    await render(<DirectorStoreProvider><PageA /></DirectorStoreProvider>);
    await flush();
    expect(calls).toHaveLength(2); // still fresh

    // Once past SHARED_STORE_REVALIDATE_MS, navigation triggers a background refresh for the active section.
    now += 2000;
    currentPath = '/director/faculty';
    await render(<DirectorStoreProvider><PageB /></DirectorStoreProvider>);
    await flush();
    expect(calls).toHaveLength(3); // stale -> one background refresh
    expect(calls[2]).toBe('/api/v1/director/faculty');
    expect(SHARED_STORE_REVALIDATE_MS).toBe(30_000);
  });

  it('outside a Provider the hook still loads its route slice on its own (previous behaviour for other callers)', async () => {
    const calls = stubDirectorApi();
    await render(<PageA />);
    await flush();
    expect(calls).toEqual(['/api/v1/director/overview']);
  });

  it('a save is acknowledged by the server answer: no loading state, no wait for the reload, then fresh data', async () => {
    let overviewVersion = 0;
    let releaseReload: () => void = () => undefined;
    const reloadGate = new Promise<void>((resolve) => { releaseReload = resolve; });
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
      if (init?.method === 'POST') return json({ ok: true });
      overviewVersion += 1;
      const version = overviewVersion;
      if (version > 1) await reloadGate;
      return json({ ...overviewBody, version });
    }));
    let store: any = null;
    const loadingSeen: boolean[] = [];
    function Page() { store = useDirectorStore(); loadingSeen.push(store.loading); return null; }
    await render(<DirectorStoreProvider><Page /></DirectorStoreProvider>);
    await flush();
    expect(store.overview.version).toBe(1);

    loadingSeen.length = 0;
    let saved = false;
    await act(async () => { await store.createCircular({ title: 'T', body: 'C', audienceScope: 'ALL' }); saved = true; });
    expect(saved).toBe(true); // resolved while the reload is still held back
    expect(store.overview.version).toBe(1);
    releaseReload();
    await flush();
    expect(store.overview.version).toBe(2);
    expect(loadingSeen).not.toContain(true);
  });

  it('pointing at a link loads that page before it is opened, once, and only inside the section', async () => {
    const calls = stubDirectorApi();
    await render(<DirectorStoreProvider><PageA /></DirectorStoreProvider>);
    await flush();
    await act(async () => { prefetchSection('/hr/employees'); prefetchSection('/director/analytics'); });
    await flush();
    expect(calls).toEqual(['/api/v1/director/overview', '/api/v1/director/analytics']);

    currentPath = '/director/analytics';
    seen.length = 0;
    await render(<DirectorStoreProvider><PageB /></DirectorStoreProvider>);
    await flush();
    expect(calls).toHaveLength(2);
    expect(seen.some((s) => s.loading)).toBe(false);
  });

  it('coming back to a section after its reuse time shows the last answer at once and confirms it once', async () => {
    const calls = stubDirectorApi();
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    await render(<DirectorStoreProvider><PageA /></DirectorStoreProvider>);
    await flush();
    await render(<div />); // e.g. Messages: the section is unmounted
    now += 60_000;
    let store: any = null;
    const withoutData: boolean[] = [];
    function Page() { store = useDirectorStore(); return null; }
    await render(<DirectorStoreProvider><Page /></DirectorStoreProvider>);
    withoutData.push(!store.overview);
    await flush();
    expect(withoutData).toEqual([false]);
    expect(store.loading).toBe(false);
    expect(calls).toEqual(['/api/v1/director/overview', '/api/v1/director/overview']);
  });
});
