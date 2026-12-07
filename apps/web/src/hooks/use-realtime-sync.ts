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
  | 'director';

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
  // Callers pass inline callbacks (a new function every render). Keeping the latest one in a ref means
  // the EventSource lives as long as the domains/enabled flag stay the same, instead of being closed and
  // reopened on every render (each reopen was a new /realtime/stream request and session check, and
  // events published during the reconnect gap were lost).
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const allowed = new Set(domainsKey.split(',').filter(Boolean));
    const MIN_FOCUS_REVALIDATE_MS = 30_000;
    let lastRefreshAt = Date.now();
    let timer: ReturnType<typeof setTimeout> | null = null;

    const scheduleRefresh = () => {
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

    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/v1/realtime/stream', { withCredentials: true });
      es.addEventListener('smis_update', (evt) => {
        try {
          const parsed = JSON.parse((evt as MessageEvent).data);
          if (!parsed?.domain || allowed.has(parsed.domain)) {
            scheduleRefresh();
          }
        } catch {
          scheduleRefresh();
        }
      });
    } catch {
      // Fallback to focus/visibility refresh when SSE is unavailable in test/SSR
    }

    const closeStream = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (es) {
        es.close();
        es = null;
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        scheduleFocusRefresh();
      }
    };

    window.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', scheduleFocusRefresh);
    window.addEventListener('mafed:logout', closeStream);

    return () => {
      closeStream();
      window.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', scheduleFocusRefresh);
      window.removeEventListener('mafed:logout', closeStream);
    };
  }, [domainsKey, enabled]);
}
