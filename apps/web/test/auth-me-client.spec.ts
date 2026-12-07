import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAuthMeCache, fetchAuthMe } from '@/lib/auth-me';

/**
 * The authenticated layout and the pages it renders both read /api/v1/auth/me. They must share
 * one request (no back-to-back duplicate round trips) without ever reusing a failed or
 * pre-logout answer.
 */
describe('fetchAuthMe (shared /auth/me client)', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  const jsonResponse = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  beforeEach(() => {
    clearAuthMeCache();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('shares one in-flight request between concurrent callers', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { user: { id: 'u1' } }));

    const [a, b] = await Promise.all([fetchAuthMe(), fetchAuthMe()]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a.data.user.id).toBe('u1');
    expect(b).toBe(a);
  });

  it('reuses a successful answer briefly, then verifies with the server again', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(async () => jsonResponse(200, { user: { id: 'u1' } }));

    await fetchAuthMe();
    await fetchAuthMe();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await fetchAuthMe({ force: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(21_000);
    await fetchAuthMe();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('never reuses a failed answer', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401, { message: 'Invalid or expired session.' }))
      .mockResolvedValueOnce(jsonResponse(200, { user: { id: 'u1' } }));

    const first = await fetchAuthMe();
    const second = await fetchAuthMe();

    expect(first.ok).toBe(false);
    expect(first.status).toBe(401);
    expect(second.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('forgets the previous identity on clearAuthMeCache (logout / login / password change)', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { user: { id: 'previous-user' } }))
      .mockResolvedValueOnce(jsonResponse(200, { user: { id: 'next-user' } }));

    await fetchAuthMe();
    clearAuthMeCache();
    const next = await fetchAuthMe();

    expect(next.data.user.id).toBe('next-user');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not cache a response that was in flight when the cache was cleared', async () => {
    let resolveFirst!: (r: Response) => void;
    fetchMock
      .mockImplementationOnce(() => new Promise<Response>((r) => (resolveFirst = r)))
      .mockResolvedValueOnce(jsonResponse(200, { user: { id: 'next-user' } }));

    const stale = fetchAuthMe();
    clearAuthMeCache();
    resolveFirst(jsonResponse(200, { user: { id: 'previous-user' } }));
    await stale;

    const fresh = await fetchAuthMe();
    expect(fresh.data.user.id).toBe('next-user');
  });
});
