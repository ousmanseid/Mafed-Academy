'use client';

import React, { useEffect, useState } from 'react';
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
    <div className="fixed bottom-4 right-4 z-[100] flex max-w-md flex-col gap-2" aria-live="polite">
      {entries.map(([source, sections]) => (
        <div
          key={source}
          role="alert"
          data-testid={`data-load-alert-${source}`}
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800 shadow-lg"
        >
          <p className="font-semibold">Some information could not be loaded</p>
          <p className="mt-1">
            {sections.join(', ')}. The values shown for these sections may be empty or out of date.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className="rounded-md bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
              onClick={() => {
                dismiss(source);
                window.dispatchEvent(new CustomEvent(DATA_RETRY_EVENT, { detail: { source } }));
              }}
            >
              Retry
            </button>
            <button
              type="button"
              className="rounded-md border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100"
              onClick={() => dismiss(source)}
            >
              Dismiss
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
