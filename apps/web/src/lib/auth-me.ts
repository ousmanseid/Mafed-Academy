'use client';

import { dropEarlyReads, takeEarlyRead } from './early-read';

/**
 * Shared client access to GET /api/v1/auth/me.
 *
 * The authenticated layout verifies the session on every navigation, and several pages and
 * stores also read the current user when they mount. On a first load the layout's check gates
 * rendering, so a page's own /auth/me call used to start only after the layout's had finished:
 * two full, sequential round trips before any portal data could load.
 *
 * - Concurrent callers share one in-flight request.
 * - A successful answer is reused for a few seconds, so a page that mounts right after the
 *   layout's verification does not repeat it. Failures are never reused.
 * - The server stays the authority: every API call is still authorised by the session cookie,
 *   and the cache is cleared on login, logout and password change.
 */
export interface AuthMeResult {
  ok: boolean;
  status: number;
  data: any | null;
}

/**
 * True when somebody signed in with this browser and did not sign out. Public pages ask the server who is signed in
 * only then: for every other visitor the answer is always "nobody", at the price of a request and an error.
 * It decides nothing about access; the signed-in pages always ask the server.
 */
export function mayBeSignedIn(): boolean {
  try {
    return Boolean(window.localStorage.getItem('mafed_user_session'));
  } catch {
    return true;
  }
}

const REUSE_WINDOW_MS = 20_000;

let inFlight: Promise<AuthMeResult> | null = null;
let lastSuccess: { at: number; result: AuthMeResult } | null = null;
let generation = 0;

export function clearAuthMeCache(): void {
  dropEarlyReads();
  generation += 1;
  inFlight = null;
  lastSuccess = null;
}

/**
 * Seeds the shared client session cache directly from a fresh login response so the
 * subsequent redirect into the authenticated shell renders immediately without blocking
 * on a redundant GET /auth/me round-trip.
 */
export function primeAuthMeCache(user: unknown): void {
  dropEarlyReads();
  generation += 1;
  inFlight = null;
  const u = user as { actorCode?: string; studentStatus?: string } | null | undefined;
  // The sign-in answer does not say whether a student has left the school, which decides their portal: ask once.
  const complete = u && (u.actorCode !== 'ACT-11' || u.studentStatus);
  lastSuccess = complete
    ? {
        at: Date.now(),
        result: {
          ok: true,
          status: 200,
          data: { authenticated: true, user },
        },
      }
    : null;
}

/** The complete answer of /auth/me that the server read a moment ago and sent inside the page. */
export function primeAuthMeAnswer(data: unknown): void {
  lastSuccess = { at: Date.now(), result: { ok: true, status: 200, data } };
}

export const setAuthMeCache = primeAuthMeCache;

export function fetchAuthMe(options: { force?: boolean } = {}): Promise<AuthMeResult> {
  if (!options.force) {
    if (lastSuccess && Date.now() - lastSuccess.at < REUSE_WINDOW_MS) {
      return Promise.resolve(lastSuccess.result);
    }
    if (inFlight) return inFlight;
  }

  const requestGeneration = generation;
  const request: Promise<AuthMeResult> = (async () => {
    const early = options.force ? undefined : takeEarlyRead('/api/v1/auth/me');
    const res = await (early ?? fetch('/api/v1/auth/me', { cache: 'no-store', credentials: 'include' }));
    let data: any = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    const result: AuthMeResult = { ok: res.ok, status: res.status, data };
    if (result.ok && requestGeneration === generation) {
      lastSuccess = { at: Date.now(), result };
    }
    return result;
  })();

  inFlight = request;
  const clear = () => {
    if (inFlight === request) inFlight = null;
  };
  request.then(clear, clear);
  return request;
}
