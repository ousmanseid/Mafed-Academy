import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

// F2 (dashboard): /dashboard only routes a verified user to their workspace. A genuinely invalid
// session (401) goes to /login; 403 shows the restriction; server failures (5xx) and network errors
// keep the session and offer recovery instead of a false sign-out.

const replace = vi.fn();
const stableRouter = { replace, push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), back: vi.fn() };
vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  useRouter: () => stableRouter,
}));

import DashboardRedirectPage from '../src/app/(authenticated)/dashboard/page';
import { clearAuthMeCache } from '../src/lib/auth-me';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const SESSION_KEY = 'mafed_user_session';
const USER = { id: 'u-dir', username: 'director.user', actorCode: 'ACT-03', dashboardUrl: '/director' };

type AuthMeReply = { status: number; body?: unknown } | 'network-error';
let authMeReplies: AuthMeReply[] = [];
let authMeCalls = 0;
const reply = (status: number, body: unknown = {}) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;

function installFetch() {
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    if (String(input).includes('/api/v1/auth/me')) {
      authMeCalls++;
      const next = authMeReplies.length > 1 ? authMeReplies.shift()! : authMeReplies[0];
      if (next === 'network-error') throw new TypeError('Failed to fetch');
      return reply(next.status, next.body ?? {});
    }
    return reply(200, {});
  }) as typeof fetch;
}

let container: HTMLDivElement;
let root: Root;
const flush = async (rounds = 8) => {
  for (let i = 0; i < rounds; i++) await act(async () => { await Promise.resolve(); });
};
async function render() {
  await act(async () => { root.render(React.createElement(DashboardRedirectPage)); });
  await flush();
}
const text = () => container.textContent || '';
const clickRetry = async () => {
  const btn = Array.from(container.querySelectorAll('button')).find((b) => /Retry now/.test(b.textContent || ''));
  expect(btn).toBeTruthy();
  await act(async () => { btn!.click(); });
  await flush();
};

beforeEach(() => {
  clearAuthMeCache();
  replace.mockClear();
  authMeCalls = 0;
  localStorage.clear();
  localStorage.setItem(SESSION_KEY, JSON.stringify(USER));
  installFetch();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe('/dashboard workspace routing (F2)', () => {
  it('200: routes the verified user to their server-assigned workspace', async () => {
    authMeReplies = [{ status: 200, body: { user: USER } }];
    await render();
    expect(replace).toHaveBeenCalledWith('/director');
  });

  it('401: genuinely invalid session goes to /login and the cached profile is cleared', async () => {
    authMeReplies = [{ status: 401, body: { error: { message: 'Session expired' } } }];
    await render();
    expect(replace).toHaveBeenCalledWith('/login');
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it('403: shows the access restriction from the server, no redirect, no workspace', async () => {
    authMeReplies = [{ status: 403, body: { error: { message: 'Account is inactive.' } } }];
    await render();
    expect(replace).not.toHaveBeenCalled();
    expect(text()).toContain('Account access restricted');
    expect(text()).toContain('Account is inactive.');
  });

  for (const status of [500, 502, 503]) {
    it(`${status}: keeps the session, does not redirect to /login, shows a recoverable error`, async () => {
      authMeReplies = [{ status }];
      await render();
      expect(replace).not.toHaveBeenCalled();
      expect(localStorage.getItem(SESSION_KEY)).not.toBeNull();
      expect(text()).toContain('Unable to reach the server');
      expect(text()).toContain(`HTTP ${status}`);
      expect(text()).toContain('You have not been signed out');
    });
  }

  it('network error: keeps the session, no redirect, recoverable error', async () => {
    authMeReplies = ['network-error'];
    await render();
    expect(replace).not.toHaveBeenCalled();
    expect(localStorage.getItem(SESSION_KEY)).not.toBeNull();
    expect(text()).toContain('Unable to reach the server');
  });

  it('Retry now: once the server answers, the user continues to their workspace without signing in again', async () => {
    authMeReplies = [{ status: 503 }, { status: 200, body: { user: USER } }];
    await render();
    expect(replace).not.toHaveBeenCalled();
    await clickRetry();
    expect(replace).toHaveBeenCalledWith('/director');
    expect(replace).not.toHaveBeenCalledWith('/login');
  });

  it('retries automatically after a server failure', async () => {
    vi.useFakeTimers();
    authMeReplies = [{ status: 502 }, { status: 200, body: { user: USER } }];
    await render();
    expect(authMeCalls).toBe(1);
    await act(async () => { vi.advanceTimersByTime(3000); });
    await flush();
    expect(authMeCalls).toBe(2);
    expect(replace).toHaveBeenCalledWith('/director');
  });

  it('a 401 after a server failure still signs the user out', async () => {
    authMeReplies = [{ status: 503 }, { status: 401 }];
    await render();
    await clickRetry();
    expect(replace).toHaveBeenCalledWith('/login');
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it('mustChangePassword is still enforced', async () => {
    authMeReplies = [{ status: 200, body: { user: { ...USER, mustChangePassword: true } } }];
    await render();
    expect(replace).toHaveBeenCalledWith('/change-password');
  });

  it('a role with no mapped workspace still shows the resolution error', async () => {
    authMeReplies = [{ status: 200, body: { user: { ...USER, dashboardUrl: '/dashboard' } } }];
    await render();
    expect(replace).not.toHaveBeenCalled();
    expect(text()).toContain('No institutional workspace is mapped for your role.');
  });
});
