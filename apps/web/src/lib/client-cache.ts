'use client';

export type CachedJsonResult<T> =
  | { ok: true; data: T }
  | { ok: false; data: null; error: string };

export interface CachedJsonFetchOptions {
  ttlMs?: number;
  force?: boolean;
  fallbackError?: string;
}

interface CacheEntry {
  path: string;
  expiresAt: number;
  data: unknown;
}

interface InFlightEntry {
  path: string;
  promise: Promise<CachedJsonResult<unknown>>;
  startedAt: number;
  version: number;
}

/**
 * A forced fetch joins an identical request that started this recently (and after the last
 * invalidation): that request's answer is already fresh. Without this, navigation in the role stores
 * issued refresh(false) and refresh(true) back to back and every slice was requested twice.
 */
const FORCE_JOIN_WINDOW_MS = 1_500;

const DEFAULT_TTL_MS = 15_000;
const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, InFlightEntry>();
let invalidationVersion = 0;

function normalizeUrl(url: string): { path: string; key: string } {
  const parsed = new URL(url, 'http://mafed-cache.invalid');
  return {
    path: parsed.pathname,
    key: `${parsed.pathname}${parsed.search}`,
  };
}

function getCacheScope(path: string): string | null {
  if (typeof window === 'undefined') return null;

  if (
    path.endsWith('/admissions/status') ||
    path.endsWith('/reports/public-stats') ||
    path.endsWith('/academics/grades') ||
    path.endsWith('/academics/years') ||
    path.endsWith('/academics/streams') ||
    path.endsWith('/academics/subjects') ||
    path.endsWith('/communications/announcements/feed')
  ) {
    return 'public';
  }

  try {
    const stored = window.localStorage.getItem('mafed_user_session');
    if (!stored) return null;

    const session = JSON.parse(stored) as {
      id?: string;
      actorCode?: string;
      roles?: string[];
    };
    if (!session.id || !session.actorCode) return null;

    const roles = Array.isArray(session.roles) ? [...session.roles].sort().join(',') : '';
    return `${session.id}:${session.actorCode}:${roles}`;
  } catch {
    return null;
  }
}

function cacheKey(scope: string, urlKey: string): string {
  return `${scope}\u0000${urlKey}`;
}

function responseError(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;

  const body = payload as {
    message?: unknown;
    error?: unknown;
  };
  if (typeof body.message === 'string' && body.message.trim()) return body.message;
  if (typeof body.error === 'string' && body.error.trim()) return body.error;
  if (
    body.error &&
    typeof body.error === 'object' &&
    'message' in body.error &&
    typeof body.error.message === 'string' &&
    body.error.message.trim()
  ) {
    return body.error.message;
  }
  return null;
}

function matchesPrefix(path: string, prefix: string): boolean {
  return (
    path === prefix ||
    (prefix.endsWith('/') ? path.startsWith(prefix) : path.startsWith(`${prefix}/`))
  );
}

export async function cachedJsonFetch<T>(
  url: string,
  options: CachedJsonFetchOptions = {},
): Promise<CachedJsonResult<T>> {
  const { path, key: urlKey } = normalizeUrl(url);
  const scope = getCacheScope(path);
  const key = scope ? cacheKey(scope, urlKey) : null;
  const ttlMs = Math.max(0, options.ttlMs ?? DEFAULT_TTL_MS);

  if (key && !options.force) {
    const cached = cache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return { ok: true, data: cached.data as T };
    }
    if (cached) cache.delete(key);

    const pending = inFlight.get(key);
    if (pending) return pending.promise as Promise<CachedJsonResult<T>>;
  } else if (key) {
    const pending = inFlight.get(key);
    if (
      pending &&
      pending.version === invalidationVersion &&
      Date.now() - pending.startedAt < FORCE_JOIN_WINDOW_MS
    ) {
      return pending.promise as Promise<CachedJsonResult<T>>;
    }
  }

  const requestVersion = invalidationVersion;
  const promise: Promise<CachedJsonResult<T>> = (async () => {
    try {
      const controller = new AbortController();
      let timedOut = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let response: Response;
      try {
        response = await Promise.race([
          fetch(url, { credentials: 'include', signal: controller.signal }),
          new Promise<Response>((_, reject) => {
            timer = setTimeout(() => {
              timedOut = true;
              controller.abort();
              reject(new Error('The server did not respond within 45 seconds.'));
            }, 45_000);
          }),
        ]);
      } catch (err) {
        if (timedOut) {
          return {
            ok: false,
            data: null,
            error: 'The server did not respond within 45 seconds.',
          };
        }
        throw err;
      } finally {
        if (timer !== undefined) {
          clearTimeout(timer);
        }
      }
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          data: null,
          error: options.fallbackError || 'The server returned an invalid JSON response.',
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          data: null,
          error:
            responseError(payload) ||
            options.fallbackError ||
            `Request failed with status ${response.status}.`,
        };
      }

      const result: CachedJsonResult<T> = { ok: true, data: payload as T };
      if (key && ttlMs > 0 && requestVersion === invalidationVersion) {
        cache.set(key, {
          path,
          expiresAt: Date.now() + ttlMs,
          data: result.data,
        });
      }
      return result;
    } catch (error) {
      return {
        ok: false,
        data: null,
        error:
          (error instanceof Error && error.message) ||
          options.fallbackError ||
          'Unable to reach the server.',
      };
    }
  })();

  if (key) {
    inFlight.set(key, {
      path,
      promise: promise as Promise<CachedJsonResult<unknown>>,
      startedAt: Date.now(),
      version: requestVersion,
    });
  }

  try {
    return await promise;
  } finally {
    if (key && inFlight.get(key)?.promise === promise) {
      inFlight.delete(key);
    }
  }
}

export function getCachedSnapshot<T = unknown>(url: string): T | undefined {
  const { path, key: urlKey } = normalizeUrl(url);
  const scope = getCacheScope(path);
  if (!scope) return undefined;

  const key = cacheKey(scope, urlKey);
  const entry = cache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) cache.delete(key);
    return undefined;
  }
  return entry.data as T;
}

export function invalidateClientCache(urlPrefix: string): void {
  const { path: prefix } = normalizeUrl(urlPrefix);
  invalidationVersion += 1;

  for (const [key, entry] of cache) {
    if (matchesPrefix(entry.path, prefix)) cache.delete(key);
  }
  for (const [key, entry] of inFlight) {
    if (matchesPrefix(entry.path, prefix)) inFlight.delete(key);
  }
}

/** Called for every same-origin write: forced refreshes after it never join reads started before it. */
export function markClientCacheWrite(): void {
  invalidationVersion += 1;
}

/**
 * Drops cached private (per-user) reads matching the given URL prefixes (or all private reads when omitted),
 * keeping public reference data (grades, years, subjects).
 */
export function invalidatePrivateClientCache(prefixes?: string[]): void {
  invalidationVersion += 1;
  const shouldDrop = (key: string, path: string) => {
    if (key.startsWith('public\u0000')) return false;
    if (!prefixes || prefixes.length === 0) return true;
    return prefixes.some((p) => matchesPrefix(path, p));
  };
  for (const [key, entry] of cache) {
    if (shouldDrop(key, entry.path)) cache.delete(key);
  }
  for (const [key, entry] of inFlight) {
    if (shouldDrop(key, entry.path)) inFlight.delete(key);
  }
}

export function clearAllClientCaches(): void {
  invalidationVersion += 1;
  cache.clear();
  inFlight.clear();
}
