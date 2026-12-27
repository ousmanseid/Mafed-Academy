'use client';

import React, { useEffect, useState } from 'react';
import { Pager } from '@/components/ui/pager';

/**
 * A long list one page at a time. Hundreds of rows on screen at once make every click on the page, and leaving it,
 * wait for the browser's layout. The caller still filters, counts and selects over the full list; `resetKey` is
 * what the list was filtered by, and a change of it starts again at the first page.
 */
export function usePagedRows<T>(rows: T[], resetKey: string, pageSize = 25): { shown: T[]; pager: React.ReactNode } {
  const [offset, setOffset] = useState(0);
  useEffect(() => setOffset(0), [resetKey]);
  // The list can get shorter after a save: stay on a page that exists.
  const start = Math.min(offset, Math.max(0, Math.ceil(rows.length / pageSize) - 1) * pageSize);
  const shown = rows.slice(start, start + pageSize);
  return {
    shown,
    pager: rows.length > pageSize ? <Pager offset={start} pageSize={pageSize} shown={shown.length} total={rows.length} onChange={setOffset} /> : null,
  };
}
