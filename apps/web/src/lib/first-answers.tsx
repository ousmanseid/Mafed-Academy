'use client';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { getCachedSnapshot } from './client-cache';

/** Answers the server sent inside the page (see lib/server/first-answers.ts), for the first drawing only. */
type Holder = { answers: Record<string, unknown>; at: number | null; live: boolean };
const Ctx = createContext<Holder | null>(null);
const LIVE_MS = 10_000;

export function FirstAnswersProvider({ answers, at, children }: { answers: Record<string, unknown>; at: number | null; children: React.ReactNode }) {
  const holder = useRef<Holder>({ answers, at, live: true });
  const pathname = usePathname();
  const first = useRef(pathname);
  useEffect(() => {
    if (pathname !== first.current) holder.current.live = false;
  }, [pathname]);
  useEffect(() => {
    const timer = setTimeout(() => (holder.current.live = false), LIVE_MS);
    return () => clearTimeout(timer);
  }, []);
  return <Ctx.Provider value={holder.current}>{children}</Ctx.Provider>;
}

/**
 * What to show first for `url`: the answer that came with the page, or else the last known one in this browser.
 * Only for a first state. The page still reads the address as always, so it never stays with an old answer.
 */
export function useFirstAnswer<T = any>(url: string): T | undefined {
  const holder = useContext(Ctx);
  const [first] = useState(() => ({ url, answer: (holder?.live ? (holder.answers[url] as T | undefined) : undefined) ?? getCachedSnapshot<T>(url) }));
  return first.url === url ? first.answer : undefined;
}

/** The moment the server drew this page, so both sides write the same time; null when the browser drew it. */
export function useFirstMoment(): number | null {
  const holder = useContext(Ctx);
  const [at] = useState(() => (holder?.live ? holder.at : null));
  return at;
}
