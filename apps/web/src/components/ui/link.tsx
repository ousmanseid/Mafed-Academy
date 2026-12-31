'use client';

import NextLink from 'next/link';
import { forwardRef, useSyncExternalStore, type ComponentProps } from 'react';

/**
 * A next/link that waits with its background downloads until the opened page is ready.
 *
 * next/link downloads the code of every page it links to as soon as the link is on screen. A dashboard has many
 * links, so on a phone those downloads competed with the dashboard's own figures. Here they start shortly after the
 * page has finished loading, and stay off for people who asked their browser to save data. Moving between pages
 * after that is as quick as before.
 *
 * `true` asks for the whole page. Signed-in pages are made per request, and by default next/link would fetch only
 * their frame, so opening one would need another trip to the server.
 */
const WAIT_AFTER_LOAD_MS = 2500;

let ready = false;
let started = false;
const listeners = new Set<() => void>();

function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData) return;
  const open = () => {
    ready = true;
    listeners.forEach((notify) => notify());
  };
  const later = () =>
    setTimeout(() => {
      if ('requestIdleCallback' in window) window.requestIdleCallback(open, { timeout: 3000 });
      else open();
    }, WAIT_AFTER_LOAD_MS);
  if (document.readyState === 'complete') later();
  else window.addEventListener('load', later, { once: true });
}

function subscribe(notify: () => void) {
  start();
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

const Link = forwardRef<HTMLAnchorElement, ComponentProps<typeof NextLink>>(function Link({ prefetch, ...props }, ref) {
  const mayPrefetch = useSyncExternalStore(subscribe, () => ready, () => false);
  return <NextLink ref={ref} prefetch={mayPrefetch ? (prefetch ?? true) : false} {...props} />;
});

export default Link;
