import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  fetchSection,
  createSectionLoader,
  DATA_LOAD_EVENT,
  DATA_RETRY_EVENT,
  SECTION_READ_TIMEOUT_MS,
  type DataLoadEventDetail,
} from '../src/lib/section-loader';
import { DataLoadAlert } from '../src/components/ui/data-load-alert';
import { useDirectorStore } from '../src/lib/use-director-store';
import { useHrStore } from '../src/lib/use-hr-store';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** fetch stub: `reply(path)` decides each response; a 'hang' reply never settles until aborted. */
function stubFetch(reply: (path: string) => Response | 'hang' | 'network-error') {
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
    calls.push(url);
    const r = reply(url);
    if (r === 'network-error') return Promise.reject(new TypeError('Failed to fetch'));
    if (r === 'hang') {
      return new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    }
    return Promise.resolve(r);
  }));
  return calls;
}

function captureLoadEvents() {
  const events: DataLoadEventDetail[] = [];
  const h = (e: Event) => events.push((e as CustomEvent<DataLoadEventDetail>).detail);
  window.addEventListener(DATA_LOAD_EVENT, h);
  return { events, stop: () => window.removeEventListener(DATA_LOAD_EVENT, h) };
}

let root: Root | null = null;
let host: HTMLElement | null = null;
async function render(el: React.ReactElement) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(el); });
}
async function flush() { for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve(); }); }

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null; host = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('fetchSection: bounded section reads', () => {
  it('turns a read that never answers into a 504 response once the bound elapses', async () => {
    stubFetch(() => 'hang');
    const res = await fetchSection('/api/v1/director/overview', 20);
    expect(res.status).toBe(504);
    expect((await res.json()).message).toMatch(/did not respond/);
  });

  it('turns a network error into a 503 response and passes real responses through untouched', async () => {
    stubFetch((p) => (p.endsWith('/down') ? 'network-error' : json(403, { message: 'Forbidden' })));
    expect((await fetchSection('/x/down')).status).toBe(503);
    const passthrough = await fetchSection('/x/forbidden');
    expect(passthrough.status).toBe(403);
    expect((await passthrough.json()).message).toBe('Forbidden');
  });

  it('uses a 45 s default bound', () => {
    expect(SECTION_READ_TIMEOUT_MS).toBe(45_000);
  });
});

describe('createSectionLoader: failed sections are reported, not hidden', () => {
  it('announces exactly the labels whose responses were not ok', async () => {
    stubFetch((p) => (p.includes('bad') ? json(500, {}) : json(200, {})));
    const cap = captureLoadEvents();
    const loader = createSectionLoader('demo');
    await Promise.all([loader.fetch('/a', 'Alpha'), loader.fetch('/bad', 'Beta'), loader.fetch('/c', 'Gamma')]);
    expect(await loader.report()).toEqual(['Beta']);
    expect(cap.events).toEqual([{ source: 'demo', failedSections: ['Beta'] }]);
    cap.stop();
  });
});

function DirectorProbe({ onState }: { onState: (s: ReturnType<typeof useDirectorStore>) => void }) {
  const s = useDirectorStore();
  onState(s);
  return null;
}

describe('useDirectorStore with section loading', () => {
  const overviewBody = { director: null, institutionalMetrics: {}, dockets: { totalPendingApprovals: 3 }, pendingHiringPreview: [], pendingCorrectionsPreview: [] };

  it('keeps the sections that loaded, reports the failed one, and finishes loading', async () => {
    const calls = stubFetch((p) => {
      if (p.endsWith('/director/analytics')) return json(503, { message: 'pool' });
      if (p.endsWith('/director/overview')) return json(200, overviewBody);
      if (p.endsWith('/director/circulars') || p.endsWith('/director/requests')) return json(200, []);
      return json(200, {});
    });
    const cap = captureLoadEvents();
    let state: any;
    await render(<DirectorProbe onState={(s) => (state = s)} />);
    await flush();
    expect(calls).toHaveLength(9);
    expect(state.loading).toBe(false);
    expect(state.overview).toEqual(overviewBody);
    expect(state.analytics).toBeNull(); // not replaced with invented data
    expect(cap.events.at(-1)).toEqual({ source: 'director', failedSections: ['Analytics'] });
    cap.stop();
  });

  it('clears its notice when every section loads, and Retry refreshes the store', async () => {
    const calls = stubFetch((p) => (p.endsWith('/circulars') || p.endsWith('/requests') ? json(200, []) : json(200, overviewBody)));
    const cap = captureLoadEvents();
    await render(<DirectorProbe onState={() => undefined} />);
    await flush();
    expect(cap.events.at(-1)).toEqual({ source: 'director', failedSections: [] });
    expect(calls).toHaveLength(9);
    await act(async () => { window.dispatchEvent(new CustomEvent(DATA_RETRY_EVENT, { detail: { source: 'hr' } })); });
    await flush();
    expect(calls).toHaveLength(9); // another store's retry is ignored
    await act(async () => { window.dispatchEvent(new CustomEvent(DATA_RETRY_EVENT, { detail: { source: 'director' } })); });
    await flush();
    expect(calls).toHaveLength(18);
    cap.stop();
  });

  it('ends the loading state when a section never answers (bounded instead of an endless spinner)', async () => {
    vi.useFakeTimers();
    stubFetch((p) => (p.endsWith('/director/overview') ? 'hang' : json(200, {})));
    const cap = captureLoadEvents();
    let state: any;
    await render(<DirectorProbe onState={(s) => (state = s)} />);
    await flush();
    expect(state.loading).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(SECTION_READ_TIMEOUT_MS + 10); });
    await flush();
    expect(state.loading).toBe(false);
    expect(state.overview).toBeNull();
    expect(state.error).toMatch(/did not respond/);
    expect(cap.events.at(-1)?.failedSections).toContain('Executive overview');
    cap.stop();
  });
});

function HrProbe({ onState }: { onState: (s: any) => void }) { onState(useHrStore()); return null; }

describe('the same contract in another role store (HR)', () => {
  it('reports failed HR sections by name', async () => {
    stubFetch((p) => (p.endsWith('/hr/leaves') || p.endsWith('/hr/hiring-docket') ? json(500, {}) : json(200, p.endsWith('/overview') || p.endsWith('/profile') ? {} : [])));
    const cap = captureLoadEvents();
    let state: any;
    await render(<HrProbe onState={(s) => (state = s)} />);
    await flush();
    expect(state.loading).toBe(false);
    expect(cap.events.at(-1)).toEqual({ source: 'hr', failedSections: ['Hiring docket', 'Leaves'] });
    cap.stop();
  });
});

describe('DataLoadAlert', () => {
  it('shows failed sections, retries the right store, and disappears when that store recovers', async () => {
    await render(<DataLoadAlert />);
    expect(host!.textContent).toBe('');
    await act(async () => { window.dispatchEvent(new CustomEvent(DATA_LOAD_EVENT, { detail: { source: 'director', failedSections: ['Analytics', 'Faculty'] } })); });
    expect(host!.querySelector('[role="alert"]')?.textContent).toContain('Analytics, Faculty');
    const retries: string[] = [];
    const h = (e: Event) => retries.push((e as CustomEvent).detail.source);
    window.addEventListener(DATA_RETRY_EVENT, h);
    const retry = [...host!.querySelectorAll('button')].find((b) => b.textContent === 'Retry')!;
    await act(async () => { retry.click(); });
    expect(retries).toEqual(['director']);
    window.removeEventListener(DATA_RETRY_EVENT, h);
    await act(async () => { window.dispatchEvent(new CustomEvent(DATA_LOAD_EVENT, { detail: { source: 'teacher', failedSections: ['Lessons'] } })); });
    await act(async () => { window.dispatchEvent(new CustomEvent(DATA_LOAD_EVENT, { detail: { source: 'teacher', failedSections: [] } })); });
    expect(host!.querySelector('[role="alert"]')).toBeNull();
  });
});
