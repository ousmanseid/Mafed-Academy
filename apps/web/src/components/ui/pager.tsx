'use client';

import { useT } from '@/lib/i18n';
import React from 'react';
import { Button } from '@/components/ui/button';

/**
 * Previous / Next for a list that the server pages. Give `total` when the server reports it; without it a full
 * page means there may be more. Draws nothing while everything fits on the first page.
 */
export function Pager({
  offset,
  pageSize,
  shown,
  total,
  loading = false,
  onChange,
}: {
  offset: number;
  pageSize: number;
  /** Rows on this page. */
  shown: number;
  total?: number | null;
  loading?: boolean;
  onChange: (offset: number) => void;
}) {
  const tr = useT();
  const hasNext = total != null ? offset + shown < total : shown >= pageSize;
  if (offset === 0 && !hasNext) return null;
  return (
    <nav aria-label={tr('Pages')} className="flex items-center justify-between gap-3 px-1 pt-3 text-xs text-slate-600">
      <span aria-live="polite">
        {shown ? tr('{0} to {1}', [offset + 1, offset + shown]) : tr('No rows on this page')}
        {total != null ? tr(' of {0}', [total]) : ''}
      </span>
      <span className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="text-xs"
          disabled={loading || offset === 0}
          onClick={() => onChange(Math.max(0, offset - pageSize))}
        >
          {tr('Previous')}
        </Button>
        <Button type="button" variant="outline" size="sm" className="text-xs" disabled={loading || !hasNext} onClick={() => onChange(offset + pageSize)}>
          {tr('Next')}
        </Button>
      </span>
    </nav>
  );
}
