'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { CONNECTION_RESTORED_EVENT } from '@/lib/connection-recovery';

const MIN_REMOUNT_INTERVAL_MS = 5_000;

/**
 * After a temporary outage ends, remounts the page tree once so every page re-runs its data loading
 * (the client cache was already cleared). Only happens after an API read actually failed, so normal
 * use never remounts. The authenticated layout's own retry banner is left unchanged.
 */
export function ConnectionRecoveryBoundary({ children }: { children: React.ReactNode }) {
  const [epoch, setEpoch] = useState(0);
  const lastRemount = useRef(0);

  useEffect(() => {
    const onRestored = () => {
      const now = Date.now();
      if (now - lastRemount.current < MIN_REMOUNT_INTERVAL_MS) return;
      lastRemount.current = now;
      setEpoch((n) => n + 1);
    };
    window.addEventListener(CONNECTION_RESTORED_EVENT, onRestored);
    return () => window.removeEventListener(CONNECTION_RESTORED_EVENT, onRestored);
  }, []);

  return <Fragment key={epoch}>{children}</Fragment>;
}
