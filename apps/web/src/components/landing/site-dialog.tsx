'use client';

import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export interface SiteDialogProps {
  title: string;
  /** Small line above the title. */
  eyebrow?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'small' | 'large';
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex="0"]';

/**
 * Dialog for the public website, built on the browser's own modal <dialog>: the page behind it is inert and
 * Escape closes it. Tab stays inside, and focus goes back to the control that opened it.
 * Render it only while it is open.
 */
export const SiteDialog: React.FC<SiteDialogProps> = ({ title, eyebrow, onClose, children, footer, size = 'small' }) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    const opener = document.activeElement as HTMLElement | null;
    const previousOverflow = document.documentElement.style.overflow;
    dialog?.showModal();
    titleRef.current?.focus();
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = previousOverflow;
      dialog?.close();
      opener?.focus();
    };
  }, []);

  const keepFocusInside = (event: React.KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== 'Tab') return;
    const controls = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (!first || !last) return;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === titleRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  // In <body>, so the spacing rules of whatever opened it do not apply to it.
  return createPortal(
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={keepFocusInside}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      className={`m-auto w-[calc(100%-2rem)] ${
        size === 'large' ? 'max-w-3xl' : 'max-w-md'
      } max-h-[calc(100dvh-2rem)] overflow-hidden rounded-2xl bg-white p-0 font-sans text-left text-slate-700 shadow-2xl backdrop:bg-[#07102E]/70 motion-safe:animate-fade-in-up`}
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
        <div className="flex items-start justify-between gap-4 border-b-4 border-[#540518] bg-[#0B1843] px-5 py-4 sm:px-7">
          <div className="min-w-0">
            {eyebrow && <p className="text-xs font-bold text-[#DFB478]">{eyebrow}</p>}
            <h2
              ref={titleRef}
              id={titleId}
              tabIndex={-1}
              className="font-serif text-[22px] font-bold leading-snug text-white focus:outline-none sm:text-2xl"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#DFB478]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div
          tabIndex={size === 'large' ? 0 : undefined}
          role={size === 'large' ? 'region' : undefined}
          aria-label={size === 'large' ? `${title}, full text` : undefined}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#B07D4F] sm:px-7 sm:py-6"
        >
          {children}
        </div>
        {footer && <div className="border-t border-slate-200 bg-[#FAF9F6] px-5 py-3.5 sm:px-7">{footer}</div>}
      </div>
    </dialog>,
    document.body,
  );
};
