import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('next/navigation', () => ({ usePathname: () => '/director', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

import { DirectorStoreProvider, useDirectorStore } from '../src/lib/use-director-store';
import { NotificationDrawer } from '../src/components/layout/notification-drawer';
import { NOTIFICATIONS_CHANGED_EVENT } from '../src/lib/notification-badge';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;
async function render(el: React.ReactElement) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(el); });
}
async function settle(ms = 0) {
  await act(async () => { await new Promise((r) => setTimeout(r, ms)); });
  for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve(); });
}

const sources: any[] = [];
class FakeEventSource {
  listeners: Record<string, (e: any) => void> = {};
  closed = false;
  constructor(public url: string) { sources.push(this); }
  addEventListener(type: string, fn: (e: any) => void) { this.listeners[type] = fn; }
  close() { this.closed = true; }
}
async function emit(domain: string) {
  const live = sources.filter((s) => !s.closed);
  await act(async () => { live.forEach((s) => s.listeners.smis_update?.({ data: JSON.stringify({ domain }) })); });
  await settle(350); // the hook debounces by 250 ms
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null; host = null; sources.length = 0;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Role sections refresh live without hiding their data', () => {
  it('a new notification for the Director refetches the dashboard quietly', async () => {
    vi.stubGlobal('EventSource', FakeEventSource);
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      calls.push(url);
      const body = url.endsWith('/circulars') || url.endsWith('/requests') ? [] : url.endsWith('/overview')
        ? { director: null, institutionalMetrics: {}, dockets: { totalPendingApprovals: calls.length }, pendingHiringPreview: [], pendingCorrectionsPreview: [] }
        : {};
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    }));
    const seen: { loading: boolean; pending: number | undefined }[] = [];
    function Page() {
      const s = useDirectorStore();
      seen.push({ loading: s.loading, pending: (s.overview as any)?.dockets?.totalPendingApprovals });
      return null;
    }
    await render(<DirectorStoreProvider><Page /></DirectorStoreProvider>);
    await settle(20);
    const overviewCalls = () => calls.filter((u) => u.endsWith('/overview')).length;
    expect(overviewCalls()).toBe(1);
    const before = seen.length;

    await emit('notifications');

    expect(overviewCalls()).toBe(2);
    const after = seen.slice(before);
    // The data stayed on screen: no render after the event showed the loading state without data.
    expect(after.every((r) => !r.loading || r.pending !== undefined)).toBe(true);
    expect(after.some((r) => r.loading)).toBe(false);

    await emit('finance'); // not a Director live domain: no refetch
    expect(overviewCalls()).toBe(2);
  });
});

describe('Notification drawer', () => {
  function stubNotifications(list: any[]) {
    const posts: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        posts.push(url);
        return new Response('{}', { status: 200 });
      }
      return new Response(JSON.stringify(list), { status: 200, headers: { 'content-type': 'application/json' } });
    }));
    return posts;
  }

  it('marks one notification read on click and tells the bell', async () => {
    vi.stubGlobal('EventSource', FakeEventSource);
    const posts = stubNotifications([
      { id: 'n1', category: 'Academic', title: 'Your marks were published', body: 'Grade 9', readAt: null, createdAt: new Date().toISOString() },
    ]);
    const bell = vi.fn();
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, bell);
    await render(<NotificationDrawer isOpen onClose={() => undefined} />);
    await settle(10);
    const item = document.body.querySelector('[aria-label^="Mark"]') as HTMLElement;
    expect(item).toBeTruthy();
    await act(async () => { item.click(); });
    await settle(10);
    expect(posts).toEqual(['/api/v1/notifications/n1/read']);
    expect(bell).toHaveBeenCalledTimes(1);
    expect(document.body.querySelector('[aria-label^="Mark"]')).toBeNull();
    window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, bell);
  });

  it('shows a notification that arrives while it is open', async () => {
    vi.stubGlobal('EventSource', FakeEventSource);
    const list: any[] = [];
    stubNotifications(list);
    await render(<NotificationDrawer isOpen onClose={() => undefined} />);
    await settle(10);
    expect(document.body.textContent).toContain('No notifications');
    list.push({ id: 'n2', category: 'Academic', title: 'New results', body: 'Semester 1', readAt: null, createdAt: new Date().toISOString() });
    await emit('notifications');
    expect(document.body.textContent).toContain('New results');
  });
});
