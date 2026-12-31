'use client';

import React, { Suspense } from 'react';

/**
 * A part of a public page further down. It arrives complete in the page's HTML and its links work at once; its code
 * starts only when the reader comes near it, or uses the keyboard. So a phone does not start the whole page at once.
 */
const open = new Set<string>();
const waiting = new Map<string, Promise<void>>();

function wait(id: string, el: Element): Promise<void> {
  const known = waiting.get(id);
  if (known) return known;
  const promise = new Promise<void>((resolve) => {
    const done = () => {
      open.add(id);
      seen.disconnect();
      window.removeEventListener('keydown', done);
      resolve();
    };
    const seen = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && done(), { rootMargin: '500px 0px' });
    seen.observe(el);
    window.addEventListener('keydown', done, { once: true });
  });
  waiting.set(id, promise);
  return promise;
}

function Gate({ id }: { id: string }) {
  if (typeof window === 'undefined' || open.has(id)) return null;
  const el = document.querySelector(`[data-when-seen="${id}"]`);
  // Not in the HTML: this browser is drawing the page itself, so there is nothing to wait for.
  if (!el || typeof IntersectionObserver === 'undefined') {
    open.add(id);
    return null;
  }
  throw wait(id, el);
}

export function WhenSeen({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div data-when-seen={name}>
      <Suspense>
        <Gate id={name} />
        {children}
      </Suspense>
    </div>
  );
}
