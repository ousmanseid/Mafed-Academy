'use client';

import { dropEarlyReads, takeEarlyRead } from './early-read';
import { plainMessage } from './display-text';

export type CachedJsonResult<T> =
  | { ok: true; data: T }
  | { ok: false; data: null; error: string; status?: number };

export interface CachedJsonFetchOptions {
  ttlMs?: number;
  force?: boolean;
  fallbackError?: string;
}

interface CacheEntry {
  path: string;
  fetchedAt: number;
  requestedAt: number;
  /** Until then the entry answers a read without a request; afterwards it is only a snapshot. */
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

const DEFAULT_TTL_MS = 30_000;

/**
 * An expired answer is kept this long as a snapshot: a page that is opened again shows it at once and
 * replaces it with the fresh answer it requests at the same time. It never answers a read by itself, it is
 * dropped as soon as this tab writes to the same area, and sign-out clears everything.
 */
const SNAPSHOT_MAX_AGE_MS = 10 * 60_000;
/** Oldest answers go first beyond this many, so a long session does not keep growing in memory. */
const MAX_ENTRIES = 80;

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, InFlightEntry>();
/** Answers that came with the page and that nobody has read yet: the first read takes them, even one that asks for fresh data. */
const seeded = new Set<string>();
let invalidationVersion = 0;
/** What was removed so far (a save, sign-out): the URL prefix, or null for everything. */
const removals: Array<string | null> = [];
const removedSince = (from: number, path: string) =>
  removals.slice(from).some((prefix) => prefix === null || matchesPrefix(path, prefix));
/** Page-speed and error telemetry is sent while pages load and changes nothing a page shows. */
const TELEMETRY_AREA = '/api/v1/observability';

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

    // An account always holds at least its main role: a profile stored without a role list must give the same key as
    // the one the console stores a moment later, or everything already loaded is asked for a second time.
    const roles = [...new Set(session.roles?.length ? session.roles : [session.actorCode])].sort().join(',');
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
  if (typeof body.message === 'string' && body.message.trim()) return plainMessage(body.message);
  if (typeof body.error === 'string' && body.error.trim()) return plainMessage(body.error);
  if (
    body.error &&
    typeof body.error === 'object' &&
    'message' in body.error &&
    typeof body.error.message === 'string' &&
    body.error.message.trim()
  ) {
    return plainMessage(body.error.message);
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

  if (key && seeded.delete(key)) {
    const sent = cache.get(key);
    if (sent && sent.expiresAt > Date.now()) return { ok: true, data: sent.data as T };
  }

  if (key && !options.force) {
    const cached = cache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return { ok: true, data: cached.data as T };
    }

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
  const removalsBefore = removals.length;
  const requestedAt = Date.now();
  const promise: Promise<CachedJsonResult<T>> = (async () => {
    try {
      const controller = new AbortController();
      let timedOut = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let response: Response;
      try {
        response = await Promise.race([
          // A forced read never uses an answer that was asked for earlier.
          (options.force ? undefined : takeEarlyRead(url)) ?? fetch(url, { credentials: 'include', signal: controller.signal }),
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
          status: response.status,
          error:
            responseError(payload) ||
            options.fallbackError ||
            `Request failed with status ${response.status}.`,
        };
      }

      const result: CachedJsonResult<T> = { ok: true, data: payload as T };
      // An answer overtaken by a live update is still kept as the last known one, already out of date; one read
      // before a save or sign-out, or before an answer already stored, is not kept at all.
      const newerStored = key ? (cache.get(key)?.requestedAt ?? 0) > requestedAt : false;
      if (key && ttlMs > 0 && !removedSince(removalsBefore, path) && !newerStored) {
        cache.delete(key); // re-insert last: the map order is the eviction order
        cache.set(key, {
          path,
          fetchedAt: Date.now(),
          requestedAt,
          expiresAt: requestVersion === invalidationVersion ? Date.now() + ttlMs : 0,
          data: result.data,
        });
        while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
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

/**
 * The last known answer for this user, to show while the fresh one loads. It may be past its reuse time,
 * so the caller must also read the URL (`cachedJsonFetch`), never treat the snapshot as the final answer.
 */
export function getCachedSnapshot<T = unknown>(url: string): T | undefined {
  const { path, key: urlKey } = normalizeUrl(url);
  const scope = getCacheScope(path);
  if (!scope) return undefined;

  const key = cacheKey(scope, urlKey);
  const entry = cache.get(key);
  if (!entry || Date.now() - entry.fetchedAt > SNAPSHOT_MAX_AGE_MS) {
    if (entry) cache.delete(key);
    return undefined;
  }
  return entry.data as T;
}

/** Keeps an answer the server sent inside the page, as if this browser had just read it. */
export function seedClientCache(url: string, data: unknown, ttlMs = 15_000): void {
  const { path, key: urlKey } = normalizeUrl(url);
  const scope = getCacheScope(path);
  if (!scope) return;
  const now = Date.now();
  seeded.add(cacheKey(scope, urlKey));
  cache.set(cacheKey(scope, urlKey), { path, fetchedAt: now, requestedAt: now, expiresAt: now + ttlMs, data });
}

/** Whether a read of this URL would be answered from memory without asking the server. */
export function isCachedAnswerFresh(url: string): boolean {
  const { path, key: urlKey } = normalizeUrl(url);
  const scope = getCacheScope(path);
  const entry = scope ? cache.get(cacheKey(scope, urlKey)) : undefined;
  return Boolean(entry && entry.expiresAt > Date.now());
}

export function invalidateClientCache(urlPrefix: string): void {
  dropEarlyReads();
  const { path: prefix } = normalizeUrl(urlPrefix);
  invalidationVersion += 1;
  removals.push(prefix);

  for (const [key, entry] of cache) {
    if (matchesPrefix(entry.path, prefix)) cache.delete(key);
  }
  for (const [key, entry] of inFlight) {
    if (matchesPrefix(entry.path, prefix)) inFlight.delete(key);
  }
}

/**
 * A role is about to reload its data quietly: answers under the prefix stop answering requests but stay as
 * snapshots, so a page opened next shows its last rows while the fresh ones load. After a save use
 * `invalidateClientCache`, which removes them.
 */
export function expireClientCache(urlPrefix: string): void {
  const { path: prefix } = normalizeUrl(urlPrefix);
  invalidationVersion += 1;
  for (const entry of cache.values()) {
    if (matchesPrefix(entry.path, prefix)) entry.expiresAt = 0;
  }
  for (const [key, entry] of inFlight) {
    if (matchesPrefix(entry.path, prefix)) inFlight.delete(key);
  }
}

/**
 * Shows the last known answer at once (when there is one), then the fresh one if it differs. `show` runs once or twice;
 * a failed read leaves what is on screen and is reported in the result.
 */
export async function showThenRefresh<T>(
  url: string,
  show: (data: T) => void,
  options: CachedJsonFetchOptions & {
    /** Always ask the server, even when a cached answer is still within its reuse time. */
    fresh?: boolean;
  } = {},
): Promise<CachedJsonResult<T>> {
  const snapshot = options.force ? undefined : getCachedSnapshot<T>(url);
  if (snapshot !== undefined) show(snapshot);
  const result = await cachedJsonFetch<T>(url, { ...options, force: options.force || options.fresh });
  // An unchanged answer is not shown again: redrawing a long table for nothing would freeze the page.
  if (result.ok && (snapshot === undefined || JSON.stringify(snapshot) !== JSON.stringify(result.data))) show(result.data);
  return result;
}

/**
 * Called for every same-origin write: forced refreshes after it never join reads started before it, and
 * snapshots of the area written to (`/api/v1/<area>/...`) are dropped, so a page opened after a save never
 * shows the values from before it.
 */
export function markClientCacheWrite(writePath?: string): void {
  const area = writePath ? /^\/api\/v1\/[^/?]+/.exec(writePath)?.[0] : undefined;
  if (area === TELEMETRY_AREA) return;
  invalidationVersion += 1;
  removals.push(area ?? null);
  if (!area) return;
  for (const [key, entry] of cache) {
    if (!key.startsWith('public\u0000') && matchesPrefix(entry.path, area)) cache.delete(key);
  }
}

/**
 * Another user changed something: cached private (per-user) reads stop answering requests but stay as
 * snapshots, so the page keeps its rows while the fresh ones load. Applies to reads matching the given URL prefixes (or all private reads when omitted),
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
    if (shouldDrop(key, entry.path)) entry.expiresAt = 0;
  }
  for (const [key, entry] of inFlight) {
    if (shouldDrop(key, entry.path)) inFlight.delete(key);
  }
}

export function clearAllClientCaches(): void {
  invalidationVersion += 1;
  removals.push(null);
  cache.clear();
  seeded.clear();
  inFlight.clear();
}
