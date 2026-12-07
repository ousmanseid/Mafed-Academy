'use client';

import { usePathname } from 'next/navigation';
import { cachedJsonFetch, type CachedJsonFetchOptions } from './client-cache';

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

export async function cachedSectionJson<T = unknown>(
  url: string,
  options: CachedJsonFetchOptions = {},
): Promise<{ ok: boolean; data: T | null; error?: string }> {
  const res = await cachedJsonFetch<T>(url, { ttlMs: 15_000, ...options });
  return res.ok ? { ok: true, data: res.data } : { ok: false, data: null, error: res.error };
}
