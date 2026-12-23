'use client';

import { usePathname } from 'next/navigation';
import { cachedJsonFetch, getCachedSnapshot, isCachedAnswerFresh, type CachedJsonFetchOptions } from './client-cache';

/**
 * Reads the current Next.js pathname safely, returning null when called outside
 * an App Router context (e.g., isolated unit tests) so stores can fall back cleanly.
 */
export function useOptionalPathname(): string | null {
  try {
    return usePathname() || null;
  } catch {
    return null;
  }
}

type StaleListener = () => void;
const staleListeners = new Set<StaleListener>();

/** Runs `listener` when a role store was given a last known answer that must be confirmed with the server. */
export function onStaleSectionServed(listener: StaleListener): () => void {
  staleListeners.add(listener);
  return () => {
    staleListeners.delete(listener);
  };
}

/**
 * Reads one section of a role store. When its reuse time has passed but the last answer is still in memory (the
 * user came back from Messages or Profile), that answer is returned at once and the mounted store is told to
 * reload it quietly. Without a mounted shared store to do that, the server is always asked.
 */
export async function cachedSectionJson<T = unknown>(
  url: string,
  options: CachedJsonFetchOptions = {},
): Promise<{ ok: boolean; data: T | null; error?: string }> {
  if (!options.force && staleListeners.size > 0 && !isCachedAnswerFresh(url)) {
    const snapshot = getCachedSnapshot<T>(url);
    if (snapshot !== undefined) {
      for (const listener of [...staleListeners]) listener();
      return { ok: true, data: snapshot };
    }
  }
  const res = await cachedJsonFetch<T>(url, { ttlMs: 15_000, ...options });
  return res.ok ? { ok: true, data: res.data } : { ok: false, data: null, error: res.error };
}
