import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cachedJsonFetch,
  getCachedSnapshot,
  invalidateClientCache,
} from '../src/lib/client-cache';

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function setSession(id: string, actorCode = 'ACT-07') {
  localStorage.setItem('mafed_user_session', JSON.stringify({ id, actorCode }));
}

describe('shared client API cache', () => {
  beforeEach(() => {
    localStorage.clear();
    invalidateClientCache('/');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('caches successful JSON responses for the active authenticated user', async () => {
    setSession('finance-user');
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ success: true, count: 2 }));
    vi.stubGlobal('fetch', fetchMock);

    const first = await cachedJsonFetch<{ success: boolean; count: number }>(
      '/api/v1/finance/applications',
      { ttlMs: 30_000 },
    );
    const second = await cachedJsonFetch<{ success: boolean; count: number }>(
      '/api/v1/finance/applications',
      { ttlMs: 30_000 },
    );

    expect(first).toEqual({ ok: true, data: { success: true, count: 2 } });
    expect(second).toEqual(first);
    expect(getCachedSnapshot('/api/v1/finance/applications')).toEqual({
      success: true,
      count: 2,
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/finance/applications',
      expect.objectContaining({
        credentials: 'include',
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it('isolates cached responses between user identities', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ user: 'one' }))
      .mockResolvedValueOnce(jsonResponse({ user: 'two' }));
    vi.stubGlobal('fetch', fetchMock);

    setSession('user-one', 'ACT-08');
    const one = await cachedJsonFetch<{ user: string }>('/api/v1/teacher/attendance/roster');
    setSession('user-two', 'ACT-08');
    const two = await cachedJsonFetch<{ user: string }>('/api/v1/teacher/attendance/roster');

    expect(one).toEqual({ ok: true, data: { user: 'one' } });
    expect(two).toEqual({ ok: true, data: { user: 'two' } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not cache authenticated data when the browser has no known user session', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ attempt: 1 }))
      .mockResolvedValueOnce(jsonResponse({ attempt: 2 }));
    vi.stubGlobal('fetch', fetchMock);

    const first = await cachedJsonFetch<{ attempt: number }>('/api/v1/finance/applications');
    const second = await cachedJsonFetch<{ attempt: number }>('/api/v1/finance/applications');

    expect(first).toEqual({ ok: true, data: { attempt: 1 } });
    expect(second).toEqual({ ok: true, data: { attempt: 2 } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('invalidates matching prefixes without evicting other workflow data', async () => {
    setSession('finance-user');
    let requestCount = 0;
    const fetchMock = vi.fn(async (url: string) => {
      requestCount += 1;
      return jsonResponse({ url, version: requestCount });
    });
    vi.stubGlobal('fetch', fetchMock);

    await cachedJsonFetch('/api/v1/finance/applications');
    await cachedJsonFetch('/api/v1/admissions/status');
    invalidateClientCache('/api/v1/finance/');

    await cachedJsonFetch('/api/v1/finance/applications');
    await cachedJsonFetch('/api/v1/admissions/status');

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(getCachedSnapshot('/api/v1/finance/applications')).toEqual({
      url: '/api/v1/finance/applications',
      version: 3,
    });
    expect(getCachedSnapshot('/api/v1/admissions/status')).toEqual({
      url: '/api/v1/admissions/status',
      version: 2,
    });
  });

  it('returns server errors explicitly and does not cache failed responses', async () => {
    setSession('finance-user');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: { message: 'Finance permission required.' } }, 403))
      .mockResolvedValueOnce(jsonResponse({ message: 'Still unavailable.' }, 503));
    vi.stubGlobal('fetch', fetchMock);

    const first = await cachedJsonFetch('/api/v1/finance/applications');
    const second = await cachedJsonFetch('/api/v1/finance/applications');

    expect(first).toEqual({
      ok: false,
      data: null,
      error: 'Finance permission required.',
    });
    expect(second).toEqual({
      ok: false,
      data: null,
      error: 'Still unavailable.',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('forces a fresh request even while a successful response is cached', async () => {
    setSession('finance-user');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ version: 1 }))
      .mockResolvedValueOnce(jsonResponse({ version: 2 }));
    vi.stubGlobal('fetch', fetchMock);

    await cachedJsonFetch('/api/v1/finance/applications');
    const refreshed = await cachedJsonFetch<{ version: number }>(
      '/api/v1/finance/applications',
      { force: true },
    );

    expect(refreshed).toEqual({ ok: true, data: { version: 2 } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(getCachedSnapshot('/api/v1/finance/applications')).toEqual({ version: 2 });
  });

  it('a forced request joins an identical request that has only just started', async () => {
    setSession('director-user');
    let resolve!: (r: Response) => void;
    const fetchMock = vi.fn().mockImplementationOnce(() => new Promise<Response>((r) => { resolve = r; }));
    vi.stubGlobal('fetch', fetchMock);

    const first = cachedJsonFetch('/api/v1/director/overview');
    const forced = cachedJsonFetch('/api/v1/director/overview', { force: true });
    resolve(jsonResponse({ version: 1 }));

    expect(await forced).toEqual({ ok: true, data: { version: 1 } });
    expect(await first).toEqual({ ok: true, data: { version: 1 } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('a forced request after an invalidation does not join the older request', async () => {
    setSession('director-user');
    const resolvers: Array<(r: Response) => void> = [];
    const fetchMock = vi.fn().mockImplementation(() => new Promise<Response>((r) => resolvers.push(r)));
    vi.stubGlobal('fetch', fetchMock);

    const first = cachedJsonFetch('/api/v1/director/overview');
    invalidateClientCache('/api/v1/director/');
    const forced = cachedJsonFetch<{ version: number }>('/api/v1/director/overview', { force: true });
    resolvers[0]!(jsonResponse({ version: 1 }));
    resolvers[1]!(jsonResponse({ version: 2 }));

    expect(await forced).toEqual({ ok: true, data: { version: 2 } });
    await first;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
