import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ActorCode } from '@mafed/shared';

// F2: the authenticated layout must only treat a genuinely invalid session (401) as signed out.
// Server failures (5xx) and network errors must keep the session and offer recovery; 403 is distinct.

const replace = vi.fn();
const push = vi.fn();
let currentPath = '/director';
// Next's useRouter() returns a stable instance; the mock must too (the layout's effect depends on it).
const stableRouter = { replace, push, refresh: vi.fn(), prefetch: vi.fn(), back: vi.fn() };
vi.mock('next/navigation', () => ({
  usePathname: () => currentPath,
  useRouter: () => stableRouter,
}));

import { AuthenticatedShell } from '../src/components/layout/authenticated-shell';
import { clearAuthMeCache } from '../src/lib/auth-me';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const SESSION_KEY = 'mafed_user_session';
const DIRECTOR = {
  id: 'u-dir',
  username: 'director.user',
  name: 'Director User',
  actorCode: ActorCode.ACT_03,
  roleTitle: 'School Director',
  dashboardUrl: '/director',
  roles: [ActorCode.ACT_03],
  appointments: [],
};

type AuthMeReply = { status: number; body?: unknown } | 'network-error';
let authMeReplies: AuthMeReply[] = [];
let authMeCalls = 0;

// Minimal fetch Response stand-in: resolves synchronously so the test controls timing precisely.
const reply = (status: number, body: unknown = {}) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;

function installFetch() {
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/api/v1/auth/me')) {
      authMeCalls++;
      const next = authMeReplies.length > 1 ? authMeReplies.shift()! : authMeReplies[0];
      if (next === 'network-error') throw new TypeError('Failed to fetch');
      return reply(next.status, next.body ?? {});
    }
    // Shell side requests (notifications, public stats) are irrelevant here.
    return reply(200, {});
  }) as typeof fetch;
}

let container: HTMLDivElement;
let root: Root;
const flush = async (rounds = 8) => {
  for (let i = 0; i < rounds; i++) await act(async () => { await Promise.resolve(); });
};
async function render(first: any = null) {
  await act(async () => {
    root.render(React.createElement(AuthenticatedShell, { first } as any, React.createElement('div', { id: 'protected' }, 'PROTECTED CONTENT')));
  });
  await flush();
}
const text = () => container.textContent || '';

beforeEach(() => {
  clearAuthMeCache();
  replace.mockClear();
  push.mockClear();
  authMeCalls = 0;
  currentPath = '/director';
  localStorage.clear();
  localStorage.setItem(SESSION_KEY, JSON.stringify(DIRECTOR));
  installFetch();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('Authenticated layout session verification (F2)', () => {
  it('HTTP 200: renders the console for the verified user', async () => {
    authMeReplies = [{ status: 200, body: { user: DIRECTOR } }];
    await render();
    expect(text()).toContain('PROTECTED CONTENT');
    expect(replace).not.toHaveBeenCalled();
  });

  it('HTTP 401: clears the cached session and redirects to sign-in', async () => {
    authMeReplies = [{ status: 401, body: { error: { message: 'Authentication required.' } } }];
    await render();
    expect(replace).toHaveBeenCalledWith('/login');
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
    expect(text()).not.toContain('PROTECTED CONTENT');
  });

  it('HTTP 403: shows an access-restricted state (not a sign-out redirect) and renders nothing protected', async () => {
    authMeReplies = [{ status: 403, body: { error: { message: 'User account is not in an active state (WF-10).' } } }];
    await render();
    expect(text()).toContain('Account access restricted');
    expect(text()).toContain('User account is not in an active state');
    expect(replace).not.toHaveBeenCalledWith('/login');
    expect(text()).not.toContain('PROTECTED CONTENT');
  });

  it.each([500, 502, 503])('HTTP %i on first load: keeps the session, no redirect, recoverable error, nothing protected', async (status) => {
    authMeReplies = [{ status, body: { error: { message: 'Database connection temporarily unavailable' } } }];
    await render();
    expect(replace).not.toHaveBeenCalled();
    expect(localStorage.getItem(SESSION_KEY)).not.toBeNull();
    expect(text()).toContain('Unable to reach the server');
    expect(text()).toContain(`HTTP ${status}`);
    expect(text()).toContain('You have not been signed out');
    expect(text()).not.toContain('PROTECTED CONTENT');
  });

  it('network error: keeps the session, no redirect, recoverable error', async () => {
    authMeReplies = ['network-error'];
    await render();
    expect(replace).not.toHaveBeenCalled();
    expect(localStorage.getItem(SESSION_KEY)).not.toBeNull();
    expect(text()).toContain('Unable to reach the server');
    expect(text()).not.toContain('PROTECTED CONTENT');
  });

  it('recovers after a server failure once the server answers again (Retry now)', async () => {
    authMeReplies = [{ status: 503 }, { status: 200, body: { user: DIRECTOR } }];
    await render();
    expect(text()).toContain('Unable to reach the server');
    const retry = [...container.querySelectorAll('button')].find((b) => b.textContent?.includes('Retry now'))!;
    await act(async () => retry.click());
    await flush();
    expect(text()).toContain('PROTECTED CONTENT');
    expect(text()).not.toContain('Unable to reach the server');
    expect(replace).not.toHaveBeenCalled();
  });

  it('retries automatically with backoff while the server is unavailable, then recovers', async () => {
    vi.useFakeTimers();
    try {
      authMeReplies = [{ status: 500 }, { status: 200, body: { user: DIRECTOR } }];
      await render();
      expect(authMeCalls).toBe(1);
      await act(async () => { vi.advanceTimersByTime(3_000); });
      await flush();
      expect(authMeCalls).toBe(2);
      expect(text()).toContain('PROTECTED CONTENT');
    } finally {
      vi.useRealTimers();
    }
  });

  it('server failure during a later route change keeps the user signed in and shows a banner over the page', async () => {
    authMeReplies = [{ status: 200, body: { user: DIRECTOR } }];
    await render();
    expect(text()).toContain('PROTECTED CONTENT');

    // Next navigation's verification hits a database outage.
    clearAuthMeCache();
    authMeReplies = [{ status: 503 }];
    currentPath = '/director/appeals';
    await render();

    expect(replace).not.toHaveBeenCalled();
    expect(localStorage.getItem(SESSION_KEY)).not.toBeNull();
    expect(text()).toContain('PROTECTED CONTENT');
    expect(text()).toContain('Connection to the server was interrupted');
    expect(text()).toContain('You are still');
  });

  it('a 401 during a later route change still signs the user out (expiry is honoured)', async () => {
    authMeReplies = [{ status: 200, body: { user: DIRECTOR } }];
    await render();
    clearAuthMeCache();
    authMeReplies = [{ status: 401 }];
    currentPath = '/director/appeals';
    await render();
    expect(replace).toHaveBeenCalledWith('/login');
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it('mustChangePassword still routes to the password change flow', async () => {
    authMeReplies = [{ status: 200, body: { user: { ...DIRECTOR, mustChangePassword: true } } }];
    await render();
    expect(replace).toHaveBeenCalledWith('/change-password');
  });

  it('route authorization is still enforced for a verified user (director on a super-admin route)', async () => {
    authMeReplies = [{ status: 200, body: { user: DIRECTOR } }];
    currentPath = '/admin/super';
    await render();
    expect(text()).toContain('Unauthorized Role Access');
    expect(text()).not.toContain('PROTECTED CONTENT');
  });

  // Regression: '/teacher/grade' (Head of Grade desk) used to match '/teacher/gradebook' by plain prefix,
  // so an ordinary teacher was refused their own Classroom Gradebook.
  const TEACHER = { ...DIRECTOR, id: 'u-t', actorCode: ActorCode.ACT_08, roleTitle: 'Teacher', dashboardUrl: '/teacher', roles: [ActorCode.ACT_08] };

  it('an ordinary teacher can open the Classroom Gradebook', async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(TEACHER));
    authMeReplies = [{ status: 200, body: { user: TEACHER } }];
    currentPath = '/teacher/gradebook';
    await render();
    expect(text()).toContain('PROTECTED CONTENT');
    expect(text()).not.toContain('Unauthorized Role Access');
  });

  it('an ordinary teacher is still refused the Head of Grade desk', async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(TEACHER));
    authMeReplies = [{ status: 200, body: { user: TEACHER } }];
    currentPath = '/teacher/grade/academics';
    await render();
    expect(text()).toContain('Unauthorized Role Access');
    expect(text()).not.toContain('PROTECTED CONTENT');
  });

  it('a page the server already filled in is shown at once, without asking who is signed in again', async () => {
    authMeReplies = [{ status: 500 }];
    await render({ session: { authenticated: true, user: DIRECTOR }, answers: {}, at: Date.now(), phone: true });
    expect(text()).toContain('PROTECTED CONTENT');
    expect(authMeCalls).toBe(0);
    expect(JSON.parse(localStorage.getItem(SESSION_KEY)!).id).toBe('u-dir');
  });

  it('a page the server filled in still follows the access rules', async () => {
    currentPath = '/admin/super';
    await render({ session: { authenticated: true, user: DIRECTOR }, answers: {}, at: Date.now(), phone: true });
    expect(text()).toContain('Unauthorized Role Access');
    expect(text()).not.toContain('PROTECTED CONTENT');
  });
});
