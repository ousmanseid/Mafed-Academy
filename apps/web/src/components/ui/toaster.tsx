'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, X, XCircle } from 'lucide-react';
import { dismissToast, subscribeToasts, type ToastItem, type ToastKind } from '@/lib/toast';

/** Each state has its own icon, colour and wording, so it never depends on colour alone. */
const STYLE: Record<ToastKind, { label: string; badge: string; bar: string; icon: React.ReactNode }> = {
  success: {
    label: 'Success',
    badge: 'bg-emerald-50 text-emerald-700',
    bar: 'bg-emerald-600',
    icon: <CheckCircle2 className="h-5 w-5" aria-hidden />,
  },
  error: {
    label: 'Error',
    badge: 'bg-red-50 text-red-700',
    bar: 'bg-red-600',
    icon: <XCircle className="h-5 w-5" aria-hidden />,
  },
  warning: {
    label: 'Warning',
    badge: 'bg-amber-50 text-amber-700',
    bar: 'bg-amber-500',
    icon: <AlertTriangle className="h-5 w-5" aria-hidden />,
  },
  info: {
    label: 'Information',
    badge: 'bg-stitch-primary-50 text-stitch-primary',
    bar: 'bg-stitch-primary',
    icon: <Info className="h-5 w-5" aria-hidden />,
  },
  pending: {
    label: 'In progress',
    badge: 'bg-stitch-gold-50 text-stitch-gold-700',
    bar: 'bg-stitch-gold',
    icon: <Loader2 className="h-5 w-5 animate-spin" aria-hidden />,
  },
};

function ToastCard({ item }: { item: ToastItem }) {
  const [leaving, setLeaving] = useState(false);
  const [entered, setEntered] = useState(false);
  const [paused, setPaused] = useState(false);
  const remaining = useRef(item.durationMs);
  const startedAt = useRef(Date.now());

  useEffect(() => {
    const r = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(r);
  }, []);

  // A replaced toast (same id, new kind) restarts its timer.
  useEffect(() => {
    remaining.current = item.durationMs;
    startedAt.current = Date.now();
    setLeaving(false);
  }, [item.createdAt, item.durationMs]);

  useEffect(() => {
    if (!item.durationMs || paused || leaving) return;
    startedAt.current = Date.now();
    const t = setTimeout(() => setLeaving(true), Math.max(0, remaining.current));
    return () => {
      clearTimeout(t);
      remaining.current -= Date.now() - startedAt.current;
    };
  }, [item.durationMs, item.createdAt, paused, leaving]);

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => dismissToast(item.id), 200);
    return () => clearTimeout(t);
  }, [leaving, item.id]);

  const s = STYLE[item.kind];
  return (
    <div
      role={item.kind === 'error' ? 'alert' : 'status'}
      data-testid={`toast-${item.kind}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        setLeaving(true);
      }}
      className={[
        'pointer-events-auto relative w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-stitch-hover',
        'transition-all duration-200 ease-out',
        entered && !leaving ? 'translate-x-0 opacity-100' : 'translate-x-6 opacity-0',
      ].join(' ')}
    >
      <span className={`absolute inset-x-0 top-0 h-0.5 ${s.bar}`} aria-hidden />
      <div className="flex items-start gap-3 px-3.5 pb-3 pt-3.5">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${s.badge}`}>{s.icon}</span>
        <div className="min-w-0 flex-1">
          <p className="pt-1 text-sm font-semibold leading-snug text-stitch-primary break-words">
            <span className="sr-only">{s.label}: </span>
            {item.title}
          </p>
          {item.description && <p className="mt-1 text-xs leading-relaxed text-slate-600 break-words">{item.description}</p>}
          {item.action && (
            <button
              type="button"
              onClick={() => {
                item.action?.onClick();
                setLeaving(true);
              }}
              className="mt-2 text-xs font-semibold text-stitch-primary hover:underline"
            >
              {item.action.label}
            </button>
          )}
        </div>
        <button
          type="button"
          aria-label="Dismiss notification"
          onClick={() => setLeaving(true)}
          className="shrink-0 rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}

/**
 * Mounted once in the root layout. Bottom-right, above the Keleme launcher, so it never covers the header
 * and stays near where people work.
 */
export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => subscribeToasts(setItems), []);
  if (!items.length) return null;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-24 right-3 z-[120] flex w-[calc(100%-1.5rem)] max-w-sm flex-col gap-2 sm:right-6"
    >
      {items.map((t) => (
        <ToastCard key={t.id} item={t} />
      ))}
    </div>
  );
}
