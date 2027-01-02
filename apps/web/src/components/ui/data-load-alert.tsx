'use client';

import React, { useEffect, useState } from 'react';
import { CloudOff } from 'lucide-react';
import { DATA_LOAD_EVENT, DATA_RETRY_EVENT, type DataLoadEventDetail } from '@/lib/section-loader';

/**
 * Global, non-blocking notice for dashboard sections that failed to load (see lib/section-loader).
 * A store announces its failed sections after every refresh; an empty list clears its notice.
 * Retry asks that store to refresh again. Nothing is rendered while every section loaded.
 */
export function DataLoadAlert() {
  const [failures, setFailures] = useState<Record<string, string[]>>({});

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<DataLoadEventDetail>).detail;
      if (!detail?.source) return;
      setFailures((current) => {
        const next = { ...current };
        if (detail.failedSections.length) next[detail.source] = detail.failedSections;
        else delete next[detail.source];
        return next;
      });
    };
    window.addEventListener(DATA_LOAD_EVENT, handler);
    return () => window.removeEventListener(DATA_LOAD_EVENT, handler);
  }, []);

  const entries = Object.entries(failures);
  if (!entries.length) return null;

  const dismiss = (source: string) =>
    setFailures((current) => {
      const next = { ...current };
      delete next[source];
      return next;
    });

  return (
    <div
      data-print-hide
      data-above-tabs className="fixed bottom-4 left-4 right-24 z-[100] flex max-w-md flex-col gap-2 sm:left-1/2 sm:right-auto sm:w-full sm:-translate-x-1/2"
      aria-live="polite"
    >
      {entries.map(([source, sections]) => (
        <div
          key={source}
          role="alert"
          data-testid={`data-load-alert-${source}`}
          className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-stitch-hover"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
            <CloudOff className="h-4 w-4" aria-hidden />
          </span>
          <div className="min-w-0">
          <p className="font-semibold text-stitch-primary">Some information could not be loaded</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {sections.join(', ')}. The values shown for these sections may be empty or out of date.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className="rounded-lg bg-stitch-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-stitch-primary-700"
              onClick={() => {
                dismiss(source);
                window.dispatchEvent(new CustomEvent(DATA_RETRY_EVENT, { detail: { source } }));
              }}
            >
              Retry
            </button>
            <button
              type="button"
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              onClick={() => dismiss(source)}
            >
              Dismiss
            </button>
          </div>
          </div>
        </div>
      ))}
    </div>
  );
}
