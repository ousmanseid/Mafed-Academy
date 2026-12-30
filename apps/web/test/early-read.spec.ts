import { afterEach, describe, expect, it, vi } from 'vitest';
import { dropEarlyReads, earlyReadScript, takeEarlyRead } from '../src/lib/early-read';
import { clearAuthMeCache, fetchAuthMe } from '../src/lib/auth-me';

const ME = '/api/v1/auth/me';
const run = (script: string) => new Function(script)();
afterEach(() => {
  clearAuthMeCache();
  window.localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const server = () => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ user: { actorCode: 'ACT-11' } }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

describe('reads started with the HTML', () => {
  it('asks nothing in a browser where nobody is signed in', () => {
    const fetchMock = server();
    run(earlyReadScript([ME], true));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(takeEarlyRead(ME)).toBeUndefined();
  });

  it('is picked up once by the session check, and the next check asks the server again', async () => {
    const fetchMock = server();
    window.localStorage.setItem('mafed_user_session', '{}');
    run(earlyReadScript([ME], true));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await fetchAuthMe()).ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await fetchAuthMe({ force: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('is never used when it is old, or after signing in or out', () => {
    server();
    vi.useFakeTimers();
    run(earlyReadScript([ME], false));
    vi.advanceTimersByTime(10_001);
    expect(takeEarlyRead(ME)).toBeUndefined();
    run(earlyReadScript([ME], false));
    dropEarlyReads();
    expect(takeEarlyRead(ME)).toBeUndefined();
  });

  it('cannot break out of the script it is written into', () => {
    expect(earlyReadScript(['</script><b>'], false)).not.toContain('</script>');
  });
});
