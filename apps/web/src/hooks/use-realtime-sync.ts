'use client';

import { useEffect, useRef } from 'react';
import { invalidatePrivateClientCache } from '@/lib/client-cache';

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
  | 'messages'
  /** Staff, vacancies, hiring, contracts and leave. */
  | 'hr'
  /** Accounts, roles, sessions and system configuration. */
  | 'admin';

type Listener = (domain: string | null) => void;

/**
 * One shared EventSource per browser tab. Every useRealtimeSync instance used to open its own
 * /realtime/stream connection; a page with several panels held 3-5 long-lived requests, and over
 * HTTP/1.1 (6 connections per origin) the remaining API calls of the page queued behind them.
 * Subscribers now share a single stream that opens with the first subscriber and closes with the last
 * (and at sign-out).
 *
 * A tab in the background holds no stream. The browser allows six connections per site for ALL its tabs together, so
 * six open dashboards used to keep every one of them and the seventh tab could never load anything. A hidden tab
 * gives its connection back after a moment; when it is shown again it reconnects and every subscriber reloads once,
 * as after any dropped connection.
 */
const HIDDEN_STREAM_GRACE_MS = 3_000;
const listeners = new Set<Listener>();
const focusListeners = new Set<() => void>();
let sharedSource: EventSource | null = null;
let windowListenersAttached = false;
let hiddenTimer: ReturnType<typeof setTimeout> | null = null;
/** Set while the stream is closed because the tab is hidden: changes may have been missed. */
let missedWhileHidden = false;

const isHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

function handleStreamVisibility() {
  if (hiddenTimer) {
    clearTimeout(hiddenTimer);
    hiddenTimer = null;
  }
  if (!isHidden()) {
    if (listeners.size > 0) openSharedStream();
    return;
  }
  hiddenTimer = setTimeout(() => {
    hiddenTimer = null;
    if (!isHidden() || !sharedSource) return;
    missedWhileHidden = true;
    closeSharedStream();
  }, HIDDEN_STREAM_GRACE_MS);
}

function handleGlobalVisibility() {
  if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
    for (const fn of [...focusListeners]) fn();
  }
}

function handleGlobalFocus() {
  for (const fn of [...focusListeners]) fn();
}

function attachGlobalFocusListeners() {
  if (windowListenersAttached || typeof window === 'undefined') return;
  windowListenersAttached = true;
  window.addEventListener('visibilitychange', handleGlobalVisibility);
  window.addEventListener('focus', handleGlobalFocus);
}

function detachGlobalFocusListeners() {
  if (!windowListenersAttached || typeof window === 'undefined') return;
  windowListenersAttached = false;
  window.removeEventListener('visibilitychange', handleGlobalVisibility);
  window.removeEventListener('focus', handleGlobalFocus);
}

const DOMAIN_CACHE_PREFIXES: Record<string, string[]> = {
  admissions: ['/api/v1/admissions/', '/api/v1/registrar/', '/api/v1/finance/', '/api/v1/director/'],
  finance: ['/api/v1/finance/', '/api/v1/students/', '/api/v1/parents/', '/api/v1/admissions/', '/api/v1/director/'],
  registrar: ['/api/v1/registrar/', '/api/v1/students/', '/api/v1/parents/', '/api/v1/academics/', '/api/v1/admissions/', '/api/v1/student-services/'],
  academics: ['/api/v1/academics/', '/api/v1/teacher/', '/api/v1/depthead/', '/api/v1/gradehead/', '/api/v1/students/', '/api/v1/parents/', '/api/v1/registrar/'],
  students: ['/api/v1/students/', '/api/v1/parents/', '/api/v1/registrar/', '/api/v1/teacher/', '/api/v1/gradehead/'],
  parents: ['/api/v1/parents/', '/api/v1/registrar/'],
  results: ['/api/v1/examinations/', '/api/v1/students/', '/api/v1/parents/', '/api/v1/teacher/', '/api/v1/depthead/', '/api/v1/gradehead/', '/api/v1/registrar/'],
  director: ['/api/v1/director/', '/api/v1/finance/', '/api/v1/hr/'],
  notifications: ['/api/v1/notifications', '/api/v1/communications/notifications'],
  messages: ['/api/v1/messaging/', '/api/v1/messages'],
  hr: ['/api/v1/hr/', '/api/v1/staff/', '/api/v1/depthead/', '/api/v1/director/'],
  admin: ['/api/v1/superadmin/', '/api/v1/audit'],
};

const PUBLIC_ROUTE_PREFIXES = [
  '/admissions/apply',
  '/admissions/status',
  '/admissions/track',
  '/payments/chapa/return',
  '/vacancies',
  '/login',
  '/activate',
  '/reset-password',
  '/forgot-password',
  '/contact',
  '/about',
];

function isPublicPathname(pathname: string): boolean {
  if (!pathname) return false;
  return PUBLIC_ROUTE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function openSharedStream() {
  if (sharedSource || typeof window === 'undefined' || typeof EventSource === 'undefined') return;
  // Never open an authenticated SSE stream on unauthenticated public routes (e.g. /admissions/apply),
  // otherwise a 401 from /realtime/stream would redirect active applicants to /login?reason=session_ended.
  if (isPublicPathname(window.location.pathname)) return;
  if (isHidden()) {
    missedWhileHidden = true; // opened when the tab is shown
    return;
  }
  try {
    sharedSource = new EventSource('/api/v1/realtime/stream', { withCredentials: true });
    let lastErrorAt = 0;
    sharedSource.addEventListener('smis_update', (evt) => {
      let domain: string | null = null;
      try {
        domain = JSON.parse((evt as MessageEvent).data)?.domain ?? null;
      } catch {
        domain = null;
      }
      // Drop only the cache prefixes affected by this domain so unrelated tabs keep warm snapshots.
      invalidatePrivateClientCache(domain ? DOMAIN_CACHE_PREFIXES[domain] : undefined);
      for (const l of [...listeners]) l(domain);
    });
    // The browser reconnects by itself after a dropped connection; events sent while it was down are not
    // replayed, so after a reconnect every subscriber reloads once (the database is the source of truth).
    let dropped = missedWhileHidden;
    missedWhileHidden = false;
    sharedSource.addEventListener('error', () => {
      dropped = true;
      const now = Date.now();
      if (now - lastErrorAt > 5_000) {
        lastErrorAt = now;
        if (isPublicPathname(window.location.pathname)) {
          closeSharedStream();
          return;
        }
        // Confirm the session is still valid (kicked/revoked sessions close SSE immediately and fail /auth/me with 401).
        void fetch('/api/v1/auth/me', { credentials: 'include', cache: 'no-store' })
          .then((res) => {
            if (res.status === 401) {
              closeSharedStream();
              window.dispatchEvent(new Event('mafed:logout'));
              if (!isPublicPathname(window.location.pathname)) {
                window.location.replace('/login?reason=session_ended');
              }
            }
          })
          .catch(() => { });
      }
    });
    sharedSource.addEventListener('open', () => {
      if (!dropped) return;
      dropped = false;
      invalidatePrivateClientCache();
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
  if (listeners.size === 0) document.addEventListener('visibilitychange', handleStreamVisibility);
  listeners.add(listener);
  openSharedStream();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) stopStream();
  };
}

/** Nobody is listening any more (or signed out). */
function stopStream() {
  document.removeEventListener('visibilitychange', handleStreamVisibility);
  if (hiddenTimer) clearTimeout(hiddenTimer);
  hiddenTimer = null;
  missedWhileHidden = false;
  closeSharedStream();
}

if (typeof window !== 'undefined') {
  window.addEventListener('mafed:logout', () => {
    listeners.clear();
    focusListeners.clear();
    detachGlobalFocusListeners();
    stopStream();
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

    // Throttled, not debounced: a burst of events (a bulk import, many teachers saving) gives one refresh soon
    // after the first event and at most one per MIN_EVENT_REFRESH_GAP_MS afterwards. A debounce that restarts on
    // every event would never refresh while events keep arriving.
    const MIN_EVENT_REFRESH_GAP_MS = 1_500;
    let lastEventRefreshAt = 0; // the first event after mounting refreshes after 250 ms
    const scheduleRefresh = () => {
      if (!active || timer) return;
      const wait = Math.max(250, lastEventRefreshAt + MIN_EVENT_REFRESH_GAP_MS - Date.now());
      timer = setTimeout(() => {
        timer = null;
        lastRefreshAt = Date.now();
        lastEventRefreshAt = lastRefreshAt;
        onUpdateRef.current();
      }, wait);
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

    focusListeners.add(scheduleFocusRefresh);
    attachGlobalFocusListeners();
    window.addEventListener('mafed:logout', stop);

    return () => {
      stop();
      unsubscribe();
      focusListeners.delete(scheduleFocusRefresh);
      if (focusListeners.size === 0) detachGlobalFocusListeners();
      window.removeEventListener('mafed:logout', stop);
    };
  }, [domainsKey, enabled]);
}
