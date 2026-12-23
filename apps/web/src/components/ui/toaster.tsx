'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, X, XCircle } from 'lucide-react';
import { dismissToast, subscribeToasts, type ToastItem, type ToastKind } from '@/lib/toast';

const STYLE: Record<ToastKind, { box: string; icon: React.ReactNode; bar: string }> = {
  success: {
    box: 'border-emerald-200 bg-white',
    icon: <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden />,
    bar: 'bg-emerald-500',
  },
  error: {
    box: 'border-rose-200 bg-white',
    icon: <XCircle className="h-5 w-5 text-rose-600" aria-hidden />,
    bar: 'bg-rose-500',
  },
  warning: {
    box: 'border-amber-200 bg-white',
    icon: <AlertTriangle className="h-5 w-5 text-amber-600" aria-hidden />,
    bar: 'bg-amber-500',
  },
  info: {
    box: 'border-sky-200 bg-white',
    icon: <Info className="h-5 w-5 text-sky-600" aria-hidden />,
    bar: 'bg-sky-500',
  },
  pending: {
    box: 'border-slate-200 bg-white',
    icon: <Loader2 className="h-5 w-5 animate-spin text-slate-500" aria-hidden />,
    bar: 'bg-slate-400',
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
      className={[
        'pointer-events-auto relative w-full overflow-hidden rounded-xl border shadow-lg ring-1 ring-black/5',
        'transition-all duration-200 ease-out',
        entered && !leaving ? 'translate-x-0 opacity-100' : 'translate-x-6 opacity-0',
        s.box,
      ].join(' ')}
    >
      <span className={`absolute inset-y-0 left-0 w-1 ${s.bar}`} aria-hidden />
      <div className="flex items-start gap-3 py-3 pl-4 pr-3">
        <span className="mt-0.5 shrink-0">{s.icon}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900 break-words">{item.title}</p>
          {item.description && <p className="mt-0.5 text-xs text-slate-600 break-words">{item.description}</p>}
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
          className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" />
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
