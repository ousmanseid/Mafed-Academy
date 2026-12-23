'use client';

import { startTransition, useEffect, useState } from 'react';

/**
 * Rows of a long table: the first ones are drawn with the page, the rest follow right after in interruptible
 * steps, so opening a page with hundreds of rows does not freeze it. Every row ends up on the page (search in the
 * browser and printing keep working); the caller still filters and counts the full list.
 */
export function useProgressiveRows<T>(rows: T[], first = 40): T[] {
  const [count, setCount] = useState(first);
  const pending = rows.length > count;
  useEffect(() => {
    if (!pending) return;
    const grow = () => startTransition(() => setCount((c) => c * 3));
    let timer = setTimeout(grow, 0);
    // A click or key press comes first: opening another page must not wait for rows it is about to leave.
    const yieldToUser = () => {
      clearTimeout(timer);
      timer = setTimeout(grow, 600);
    };
    const events = ['pointerdown', 'click', 'keydown'] as const;
    for (const e of events) window.addEventListener(e, yieldToUser, { capture: true, passive: true });
    return () => {
      clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, yieldToUser, { capture: true });
    };
  }, [pending, count]);
  return pending ? rows.slice(0, count) : rows;
}
