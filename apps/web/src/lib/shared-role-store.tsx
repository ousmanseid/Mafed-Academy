'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { cachedJsonFetch } from './client-cache';
import { onStaleSectionServed } from './route-scope';
import { useRealtimeSync, type RealtimeSyncDomain } from '@/hooks/use-realtime-sync';

/**
 * One role store per role section instead of one per page.
 *
 * Before: every page of a role section (e.g. the 9 Director pages) called its role store hook, and each
 * mount refetched every section of that role (Director 9, HR 11, Teacher 8, ... API calls) — so every
 * sidebar click re-ran the whole dashboard load, showed the loading state again (the student store even
 * cleared its data first), and multiplied API/database load.
 *
 * After: the role's layout mounts a Provider that owns the store; navigation inside the section keeps the
 * loaded data and does not refetch it. Freshness is kept by
 *   - the store's own mechanisms, unchanged (mutations call refresh(); realtime events; student polling),
 *   - revalidating in the background on navigation when the data is older than SHARED_STORE_REVALIDATE_MS.
 * The Provider is lazy: it loads nothing until a page actually uses the store. Outside a Provider the hook
 * behaves exactly as before (its own state, loaded on mount), so other callers keep working.
 */
export const SHARED_STORE_REVALIDATE_MS = 30_000;

/** Returns true when a mounted role store takes care of the page. */
type SectionPrefetcher = (href: string) => boolean;
const sectionPrefetchers = new Set<SectionPrefetcher>();

/**
 * The user points at (or focuses) a sidebar link: start loading that page's data now, so it is usually on
 * screen when the click lands. Only slices that are not loaded yet are requested, and only for a page the
 * user is about to open; a failed prefetch is silent because the page itself loads and reports normally.
 */
export function prefetchSection(href: string): void {
  let handled = false;
  for (const prefetch of [...sectionPrefetchers]) handled = prefetch(href) || handled;
  if (!handled) prefetchPageReads(href);
}

/** The first reads of a page, for the script that starts them with the HTML. */
export function firstPageReads(href: string): string[] {
  return PAGE_READS[href] ?? [];
}

/** Starts the first reads of a page without its store (the page is not mounted yet, e.g. on a reload). */
export function prefetchPageReads(href: string): void {
  for (const url of PAGE_READS[href] ?? []) {
    // A read that is still valid is not repeated; a failure is reported by the page, not here.
    void cachedJsonFetch(url, { ttlMs: 15_000 });
  }
}

/**
 * First reads of a page: role home pages, and pages that load their own list instead of using a role store.
 * The URLs are the ones the pages request with no filter set; a page whose URL differs simply loads as usual.
 */
const PAGE_READS: Record<string, string[]> = {
  '/admin/super': ['/api/v1/superadmin/telemetry'],
  '/admin': ['/api/v1/reports/executive-overview', '/api/v1/admin/facilities', '/api/v1/admin/announcements', '/api/v1/admin/calendar'],
  '/director': ['/api/v1/director/overview'],
  '/hr': ['/api/v1/hr/overview', '/api/v1/hr/employees', '/api/v1/hr/leaves', '/api/v1/hr/hiring-docket'],
  '/teacher': ['/api/v1/teacher/overview'],
  '/teacher/department': ['/api/v1/depthead/overview'],
  '/teacher/grade': ['/api/v1/gradehead/overview'],
  '/it-support': ['/api/v1/itsupport/overview'],
  '/board': ['/api/v1/reports/executive-overview'],
  '/student': ['/api/v1/students/me'],
  '/parent': ['/api/v1/parents/portal'],
  '/registrar': ['/api/v1/registrar/enrollments?view=desk', '/api/v1/academics/departments'],
  '/registrar/admissions': ['/api/v1/registrar/enrollments?view=desk'],
  '/registrar/sections': ['/api/v1/registrar/students?view=catalog'],
  '/registrar/guardians': ['/api/v1/registrar/guardians?limit=100'],
  '/registrar/students': ['/api/v1/registrar/students?view=roster&page=1&pageSize=25'],
  '/registrar/transcripts': ['/api/v1/registrar/students?view=roster&page=1&pageSize=25'],
  '/registrar/id-cards': ['/api/v1/registrar/id-cards'],
  '/registrar/results': ['/api/v1/registrar/registers?pageSize=10'],
  '/registrar/progression': ['/api/v1/registrar/progression/workspace'],
  '/admissions/portal': ['/api/v1/admissions/applications'],
  '/admissions/applicants': ['/api/v1/admissions/applications'],
  '/admissions/documents': ['/api/v1/admissions/applications'],
  '/admissions/decisions': ['/api/v1/admissions/applications'],
  '/admissions/transfers': ['/api/v1/admissions/applications?pathway=Transfer'],
  '/admissions/campaigns': ['/api/v1/admissions/campaigns'],
  '/finance': ['/api/v1/finance/applications'],
  '/finance/receipts': ['/api/v1/finance/receipts'],
  '/finance/payments': ['/api/v1/finance/payments/verify?limit=250'],
  '/finance/invoices': ['/api/v1/finance/billing/reference'],
  '/finance/tariffs': ['/api/v1/finance/billing/reference'],
  '/finance/ledgers': ['/api/v1/finance/billing/reference'],
  '/finance/reports': ['/api/v1/finance/billing/reference'],
  '/director/fees': ['/api/v1/finance/billing/reference'],
  '/teacher/attendance': ['/api/v1/teacher/attendance/assignments', '/api/v1/teacher/attendance/explanations'],
  '/roles': ['/api/v1/superadmin/roles'],
  '/sessions': ['/api/v1/superadmin/sessions', '/api/v1/superadmin/lockouts'],
  '/audit': ['/api/v1/audit?limit=200'],
};

interface SharedEntry<T> {
  store: T;
  activate: () => void;
}

export interface SharedStoreLiveOptions<T> {
  /** Live-stream domains whose events refetch this role's data (e.g. 'notifications' for a new notice). */
  domains: RealtimeSyncDomain[];
  /** Refetches quietly: the current data stays on screen while it reloads. */
  refresh: (store: T) => void;
}

export function createSharedRoleStore<T>(
  useStoreState: (enabled: boolean) => T,
  revalidate: (store: T) => void,
  live?: SharedStoreLiveOptions<T>,
  /** Section root (e.g. '/director') of a store whose refresh(force, quiet, prefetchPath) can load a page not yet open. */
  prefetchUnder?: string,
) {
  const liveDomains = live?.domains ?? [];
  const Ctx = createContext<SharedEntry<T> | null>(null);

  function Provider({ children }: { children: React.ReactNode }) {
    const [active, setActive] = useState(false);
    const loadedAt = useRef<number | null>(null);
    const storeRef = useRef<T | null>(null);

    // A section shown from its last known answer is confirmed with the server right away (one reload for all).
    // Declared before the store: its first read must already find this listener.
    useEffect(() => {
      if (!active) return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const stop = onStaleSectionServed(() => {
        timer ??= setTimeout(() => {
          timer = undefined;
          loadedAt.current = Date.now();
          revalidate(storeRef.current as T);
        }, 0);
      });
      return () => {
        stop();
        clearTimeout(timer);
      };
    }, [active]);

    const store = useStoreState(active);
    storeRef.current = store;
    const pathname = usePathname();

    useEffect(() => {
      if (active && loadedAt.current === null) loadedAt.current = Date.now();
    }, [active]);

    useEffect(() => {
      if (loadedAt.current === null) return;
      if (Date.now() - loadedAt.current >= SHARED_STORE_REVALIDATE_MS) {
        loadedAt.current = Date.now();
        revalidate(storeRef.current as T);
      }
    }, [pathname]);

    // Live refresh once the section has loaded: data another user changed appears without reloading the page.
    useRealtimeSync(liveDomains, () => live?.refresh(storeRef.current as T), Boolean(live) && active);

    useEffect(() => {
      if (!active) return;
      const prefetch: SectionPrefetcher = (href) => {
        if (!prefetchUnder || (href !== prefetchUnder && !href.startsWith(`${prefetchUnder}/`))) return false;
        const refresh = (storeRef.current as { refresh?: unknown } | null)?.refresh;
        if (typeof refresh !== 'function') return false;
        void refresh(false, true, href);
        return true;
      };
      sectionPrefetchers.add(prefetch);
      return () => {
        sectionPrefetchers.delete(prefetch);
      };
    }, [active]);

    const activate = useCallback(() => setActive(true), []);
    return <Ctx.Provider value={{ store, activate }}>{children}</Ctx.Provider>;
  }

  function useStore(): T {
    const shared = useContext(Ctx);
    const local = useStoreState(shared === null);
    const activate = shared?.activate;
    useEffect(() => {
      activate?.();
    }, [activate]);
    return shared ? shared.store : local;
  }

  return { Provider, useStore };
}
