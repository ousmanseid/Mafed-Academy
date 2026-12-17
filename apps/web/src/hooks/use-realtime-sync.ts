'use client';

import { useEffect, useRef } from 'react';

export type RealtimeSyncDomain =
  | 'admissions'
  | 'finance'
  | 'registrar'
  | 'academics'
  | 'students'
  | 'parents'
  | 'results'
  | 'director'
  /** Sent only to the recipients of a new notification. */
  | 'notifications'
  /** Sent only to the members of a conversation that changed. */
  | 'messages';

type Listener = (domain: string | null) => void;

/**
 * One shared EventSource per browser tab. Every useRealtimeSync instance used to open its own
 * /realtime/stream connection; a page with several panels held 3-5 long-lived requests, and over
 * HTTP/1.1 (6 connections per origin) the remaining API calls of the page queued behind them.
 * Subscribers now share a single stream that opens with the first subscriber and closes with the last
 * (and at sign-out).
 */
const listeners = new Set<Listener>();
let sharedSource: EventSource | null = null;

function openSharedStream() {
  if (sharedSource || typeof window === 'undefined' || typeof EventSource === 'undefined') return;
  try {
    sharedSource = new EventSource('/api/v1/realtime/stream', { withCredentials: true });
    sharedSource.addEventListener('smis_update', (evt) => {
      let domain: string | null = null;
      try {
        domain = JSON.parse((evt as MessageEvent).data)?.domain ?? null;
      } catch {
        domain = null;
      }
      for (const l of [...listeners]) l(domain);
    });
    // The browser reconnects by itself after a dropped connection; events sent while it was down are not
    // replayed, so after a reconnect every subscriber reloads once (the database is the source of truth).
    let dropped = false;
    sharedSource.addEventListener('error', () => {
      dropped = true;
    });
    sharedSource.addEventListener('open', () => {
      if (!dropped) return;
      dropped = false;
      for (const l of [...listeners]) l(null);
    });
  } catch {
    sharedSource = null; // Fallback to focus/visibility refresh when SSE is unavailable in test/SSR
  }
}

function closeSharedStream() {
  if (sharedSource) {
    sharedSource.close();
    sharedSource = null;
  }
}

/**
 * Low-level subscription for code that is not a component (for example the Chapa payment watcher): the
 * listener gets the domain of each update, or null after a reconnect.
 */
export function subscribeRealtime(listener: (domain: string | null) => void): () => void {
  return subscribe(listener);
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  openSharedStream();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) closeSharedStream();
  };
}

if (typeof window !== 'undefined') {
  window.addEventListener('mafed:logout', () => {
    listeners.clear();
    closeSharedStream();
  });
}

/**
 * Subscribes to Server-Sent Events (/api/v1/realtime/stream) and invokes onUpdate()
 * whenever any subscribed domain mutates in PostgreSQL, plus on tab focus/visibility return.
 */
export function useRealtimeSync(
  domains: RealtimeSyncDomain[],
  onUpdate: () => void,
  enabled = true,
) {
  const domainsKey = domains.join(',');
  // Callers pass inline callbacks (a new function every render); the latest one lives in a ref so the
  // subscription survives re-renders.
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const allowed = new Set(domainsKey.split(',').filter(Boolean));
    const MIN_FOCUS_REVALIDATE_MS = 30_000;
    let lastRefreshAt = Date.now();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let active = true;

    const scheduleRefresh = () => {
      if (!active) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        lastRefreshAt = Date.now();
        onUpdateRef.current();
      }, 250);
    };

    const scheduleFocusRefresh = () => {
      if (Date.now() - lastRefreshAt < MIN_FOCUS_REVALIDATE_MS) return;
      scheduleRefresh();
    };

    const unsubscribe = subscribe((domain) => {
      if (!domain || allowed.has(domain)) scheduleRefresh();
    });

    const stop = () => {
      active = false;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        scheduleFocusRefresh();
      }
    };

    window.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', scheduleFocusRefresh);
    window.addEventListener('mafed:logout', stop);

    return () => {
      stop();
      unsubscribe();
      window.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', scheduleFocusRefresh);
      window.removeEventListener('mafed:logout', stop);
    };
  }, [domainsKey, enabled]);
}
