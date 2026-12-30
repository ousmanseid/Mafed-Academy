'use client';

import { invalidateClientCache, markClientCacheWrite } from './client-cache';
import { apiPathOf, CONNECTION_RESTORED_EVENT, createConnectionTracker, createRecoveryProbe } from './connection-recovery';

const CSRF_COOKIE_NAME = 'XSRF-TOKEN';
const CSRF_HEADER_NAME = 'x-csrf-token';
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

let inflightCsrfPromise: Promise<string | null> | null = null;

export function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const cookies = document.cookie ? document.cookie.split(';') : [];
  for (const part of cookies) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const name = part.slice(0, eqIndex).trim();
    if (name === CSRF_COOKIE_NAME) {
      const rawValue = part.slice(eqIndex + 1).trim();
      try {
        return decodeURIComponent(rawValue);
      } catch {
        return rawValue;
      }
    }
  }
  return null;
}

function isSameOriginApiRequest(input: RequestInfo | URL): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const urlStr =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const resolved = new URL(urlStr, window.location.origin);
    return resolved.origin === window.location.origin && resolved.pathname.startsWith('/api/');
  } catch {
    return false;
  }
}

async function fetchFreshCsrfToken(baseFetch: typeof fetch): Promise<string | null> {
  if (inflightCsrfPromise) return inflightCsrfPromise;

  inflightCsrfPromise = (async () => {
    try {
      const res = await baseFetch('/api/v1/auth/csrf', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      // The answer is always read to its end: one left unread keeps its connection open.
      const data = await res.json().catch(() => null);
      const fromCookie = readCsrfCookie();
      if (fromCookie) return fromCookie;
      if (data && typeof data.csrfToken === 'string' && data.csrfToken.length > 0) {
        return data.csrfToken;
      }
      return null;
    } catch {
      return readCsrfCookie();
    }
  })();

  try {
    return await inflightCsrfPromise;
  } finally {
    inflightCsrfPromise = null;
  }
}

/**
 * Installs a lightweight fetch interceptor once on the browser client so every
 * same-origin /api/* mutation automatically attaches the double-submit XSRF-TOKEN
 * header and sends credentials cleanly across all 15 actor portals.
 */
const connectionTracker = createConnectionTracker();

function announceConnectionRestored(): void {
  // Data cached before/while the server was failing must not be shown as current.
  invalidateClientCache('/api/v1');
  window.dispatchEvent(new Event(CONNECTION_RESTORED_EVENT));
}

let recoveryProbe: ReturnType<typeof createRecoveryProbe> | null = null;

function requestUrlOf(input: RequestInfo | URL): string {
  return typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
}

export function installCsrfFetchInterceptor(): void {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  const win = window as Window & {
    __mafedFetchWrapped?: boolean;
    __mafedOriginalFetch?: typeof fetch;
  };
  if (win.__mafedFetchWrapped) return;

  const originalFetch = window.fetch.bind(window);
  win.__mafedOriginalFetch = originalFetch;
  win.__mafedFetchWrapped = true;
  recoveryProbe = createRecoveryProbe({
    tracker: connectionTracker,
    probe: async (url) => {
      try {
        const res = await originalFetch(url, { credentials: 'include', cache: 'no-store' });
        return res.status;
      } catch {
        return null;
      }
    },
    onRestored: announceConnectionRestored,
  });

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (!isSameOriginApiRequest(input)) {
      return originalFetch(input, init);
    }

    const requestMethod = (
      init?.method ||
      (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')
    ).toUpperCase();

    if (!MUTATING_METHODS.has(requestMethod)) {
      const path = apiPathOf(input);
      try {
        const res = await originalFetch(input, {
          ...init,
          credentials: init?.credentials ?? 'include',
        });
        if (connectionTracker.note(requestMethod, path, res.status)) announceConnectionRestored();
        else if (connectionTracker.degraded) recoveryProbe?.failed(requestUrlOf(input));
        return res;
      } catch (error) {
        connectionTracker.note(requestMethod, path, null);
        if (connectionTracker.degraded) recoveryProbe?.failed(requestUrlOf(input));
        throw error;
      }
    }

    // Any write may change what the open reads will return: stop forced refreshes from joining them.
    const writePath = apiPathOf(input);
    markClientCacheWrite(writePath);

    let csrfToken = readCsrfCookie();
    if (!csrfToken) {
      csrfToken = await fetchFreshCsrfToken(originalFetch);
    }

    const headers = new Headers(
      init?.headers ||
        (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined),
    );
    if (csrfToken && !headers.has(CSRF_HEADER_NAME)) {
      headers.set(CSRF_HEADER_NAME, csrfToken);
    }

    const response = await originalFetch(input, {
      ...init,
      headers,
      credentials: init?.credentials ?? 'include',
    });
    markClientCacheWrite(writePath); // and again once it has landed: reads started during the write are stale too

    // Recover seamlessly once if a backend restart rotated or cleared the CSRF cookie
    if (response.status === 403 && !headers.has('x-csrf-retried')) {
      const cloned = response.clone();
      const payload = await cloned.json().catch(() => null);
      if (
        payload?.subCode === 'CSRF_MISSING' ||
        payload?.subCode === 'CSRF_MISMATCH'
      ) {
        const refreshed = await fetchFreshCsrfToken(originalFetch);
        if (refreshed) {
          headers.set(CSRF_HEADER_NAME, refreshed);
          headers.set('x-csrf-retried', '1');
          return originalFetch(input, {
            ...init,
            headers,
            credentials: init?.credentials ?? 'include',
          });
        }
      }
    }

    return response;
  };
}
