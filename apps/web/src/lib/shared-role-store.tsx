'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';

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

interface SharedEntry<T> {
  store: T;
  activate: () => void;
}

export function createSharedRoleStore<T>(
  useStoreState: (enabled: boolean) => T,
  revalidate: (store: T) => void,
) {
  const Ctx = createContext<SharedEntry<T> | null>(null);

  function Provider({ children }: { children: React.ReactNode }) {
    const [active, setActive] = useState(false);
    const store = useStoreState(active);
    const pathname = usePathname();
    const loadedAt = useRef<number | null>(null);
    const storeRef = useRef(store);
    storeRef.current = store;

    useEffect(() => {
      if (active && loadedAt.current === null) loadedAt.current = Date.now();
    }, [active]);

    useEffect(() => {
      if (loadedAt.current === null) return;
      if (Date.now() - loadedAt.current >= SHARED_STORE_REVALIDATE_MS) {
        loadedAt.current = Date.now();
        revalidate(storeRef.current);
      }
    }, [pathname]);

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
