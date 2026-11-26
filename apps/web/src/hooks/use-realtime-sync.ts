'use client';

import { useEffect } from 'react';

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

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const allowed = new Set(domainsKey.split(',').filter(Boolean));
    let timer: ReturnType<typeof setTimeout> | null = null;

    const scheduleRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        onUpdate();
      }, 250);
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

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        scheduleRefresh();
      }
    };

    window.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', scheduleRefresh);

    return () => {
      if (timer) clearTimeout(timer);
      if (es) es.close();
      window.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', scheduleRefresh);
    };
  }, [domainsKey, onUpdate, enabled]);
}
