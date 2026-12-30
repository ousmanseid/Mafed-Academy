'use client';

import { useEffect } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const visible = (e: HTMLElement) => e.getClientRects().length > 0;

/** The window's own way out: its Close or Cancel button. Null when it has none or it is switched off while saving. */
function closeButton(dialog: HTMLElement): HTMLButtonElement | null {
  const buttons = [...dialog.querySelectorAll<HTMLButtonElement>('button:not([disabled])')].filter(visible);
  return (
    buttons.find((b) => /^close\b/i.test(b.getAttribute('aria-label') ?? '')) ??
    buttons.find((b) => /^(close|cancel|back)$/i.test((b.textContent ?? '').trim())) ??
    null
  );
}

/**
 * Keyboard use of every window marked `data-dialog`: Escape presses the window's own Close or Cancel button, and
 * Tab stays inside the window. One listener for the whole page, so a window only needs the mark.
 */
export function useDialogKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (e.key !== 'Escape' && e.key !== 'Tab')) return;
      const open = [...document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"], [role="alertdialog"]')].filter(visible);
      const top = open[open.length - 1];
      if (!top || !top.hasAttribute('data-dialog')) return; // a window with its own key handling
      if (e.key === 'Escape') {
        const close = closeButton(top);
        if (close) {
          e.preventDefault();
          close.click();
        }
        return;
      }
      const items = [...top.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible);
      if (items.length === 0) return;
      const at = document.activeElement as HTMLElement | null;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (!at || !top.contains(at)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && at === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}
