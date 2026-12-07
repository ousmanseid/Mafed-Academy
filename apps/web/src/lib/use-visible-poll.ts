'use client';

import { useEffect, useRef } from 'react';

/**
 * Calls `fn` every `intervalMs` while the tab is visible, and immediately when the tab regains
 * focus/visibility. Used for state that changes outside the current user's session (for example a
 * candidate accepting an employment contract from an email link while HR has the docket open).
 */
export function useVisiblePoll(fn: () => unknown, intervalMs = 15_000, enabled = true) {
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    let inFlight = false;
    const run = async () => {
      if (inFlight || document.visibilityState !== 'visible') return;
      inFlight = true;
      try {
        await fnRef.current();
      } catch {
        // Polling is best-effort; the page keeps its last good data.
      } finally {
        inFlight = false;
      }
    };
    const timer = window.setInterval(run, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void run();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [intervalMs, enabled]);
}
