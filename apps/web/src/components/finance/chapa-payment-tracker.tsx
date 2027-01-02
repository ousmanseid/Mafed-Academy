'use client';

import { useT } from '@/lib/i18n';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, ExternalLink, Loader2, RefreshCw, XCircle } from 'lucide-react';
import {
  checkChapaAttempt,
  closeCheckoutTab,
  goToChapaCheckout,
  openCheckoutTab,
  OPEN_PAYMENT_STATUSES,
  PAID_PAYMENT_STATUSES,
  redirectToChapaCheckout,
  rememberedCheckoutUrl,
  startChapaCheckout,
  TRACK_KEY,
  watchChapaPayment,
  type ChapaCheckoutStart,
} from '@/lib/chapa-checkout';
import { toast } from '@/lib/toast';

export interface TrackedPayment {
  txRef: string;
  status: string;
  /** Chapa checkout link, kept so the payer can reopen it when the tab was blocked or closed. */
  checkoutUrl: string | null;
  /** False when the pop-up was blocked: the payer must open the checkout from the link. */
  tabOpened: boolean;
  watching: boolean;
}

/**
 * Tracks the payment the payer just started in a Chapa tab, from the original Mafed Academy tab. The page keeps
 * working; the status below updates by itself and a toast reports the verified outcome.
 * The tracked reference survives a reload of this tab (sessionStorage).
 */
export function useChapaPaymentTracker(opts: {
  statusUrl: (txRef: string) => string;
  headers?: Record<string, string>;
  /** Subscribe to authenticated SSE updates; keep false on public applicant pages. */
  useRealtime?: boolean;
  /** Reload the screen's data once the payment is final (paid or failed). */
  onFinal?: (status: string) => void;
  scope: string;
}) {
  const tr = useT();
  const { statusUrl, headers, useRealtime = true, onFinal, scope } = opts;
  const [tracked, setTracked] = useState<TrackedPayment | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;
  const headersRef = useRef(headers);
  headersRef.current = headers;
  const storageKey = `${TRACK_KEY}:${scope}`;

  const handleStatus = useCallback(
    (txRef: string, status: string, snap?: { receiptNumber?: string | null; workflowSynced?: boolean }) => {
      const paid = PAID_PAYMENT_STATUSES.includes(status);
      const settled = !paid && !OPEN_PAYMENT_STATUSES.includes(status);
      const fullySynced = !paid || (snap ? Boolean(snap.receiptNumber) && snap.workflowSynced !== false : true);
      setTracked((t) => (t && t.txRef === txRef ? { ...t, status, watching: OPEN_PAYMENT_STATUSES.includes(status) || (paid && !fullySynced) } : t));
      if (paid && fullySynced) {
        toast.success(tr('Payment completed successfully'), {
          id: `pay-${txRef}`,
          description: tr('Chapa confirmed payment {0}. Your balance and receipt are updated.', [txRef]),
        });
      } else if (status === 'Failed') {
        toast.error(tr('Payment was not completed'), {
          id: `pay-${txRef}`,
          description: tr('No money was recorded. You can try again safely.'),
        });
      }
      if (settled || (paid && fullySynced)) {
        try {
          sessionStorage.removeItem(storageKey);
        } catch {
          /* ignore */
        }
        onFinalRef.current?.(status);
      } else if (paid) {
        // Still issuing receipt or syncing application status: refresh data without dropping the watch.
        onFinalRef.current?.(status);
      }
    },
    [storageKey],
  );

  const watch = useCallback(
    (txRef: string, checkFirst = false) => {
      stopRef.current?.();
      setTracked((t) => (t ? { ...t, watching: true } : t));
      stopRef.current = watchChapaPayment(statusUrl(txRef), txRef, {
        headers: headersRef.current,
        useRealtime,
        checkFirst,
        onStatus: (s, snap) => handleStatus(txRef, s, snap),
        onStop: (reason) => {
          setTracked((t) => (t && t.txRef === txRef ? { ...t, watching: false } : t));
          if (reason === 'timeout') {
            toast.warning(tr('Still waiting for Chapa'), {
              description: tr('The payment has not been confirmed yet. It will be checked again in the background; use "Check now" any time.'),
            });
          }
        },
      });
    },
    [statusUrl, handleStatus, useRealtime],
  );

  /** Starts tracking a checkout that was just opened. */
  const track = useCallback(
    (txRef: string, checkoutUrl: string, tabOpened: boolean, announce = true) => {
      setTracked({ txRef, status: 'Pending', checkoutUrl, tabOpened, watching: true });
      try {
        sessionStorage.setItem(storageKey, txRef);
      } catch {
        /* ignore */
      }
      if (!announce) {
        // This page is leaving for Chapa.
      } else if (tabOpened) {
        toast.info(tr('Chapa checkout opened in a new tab'), {
          id: `pay-${txRef}`,
          description: tr('Complete the payment there.'),
        });
      } else {
        toast.warning(tr('Your browser blocked the checkout tab'), {
          id: `pay-${txRef}`,
          description: tr('Use "Open Chapa checkout" to continue.'),
          durationMs: 10000,
        });
      }
      watch(txRef);
    },
    [storageKey, watch],
  );

  // Resume after a reload of this tab.
  useEffect(() => {
    let ref: string | null = null;
    try {
      ref = sessionStorage.getItem(storageKey);
    } catch {
      ref = null;
    }
    if (!ref) return;
    setTracked({ txRef: ref, status: 'Pending', checkoutUrl: rememberedCheckoutUrl(ref), tabOpened: true, watching: true });
    // It may have been completed meanwhile: ask at once rather than showing "waiting" first.
    watch(ref, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  useEffect(() => () => stopRef.current?.(), []);

  const checkNow = useCallback(async () => {
    if (!tracked) return;
    const snap = await checkChapaAttempt(statusUrl(tracked.txRef), headersRef.current);
    if (snap) handleStatus(tracked.txRef, snap.status, snap);
    if (snap && (OPEN_PAYMENT_STATUSES.includes(snap.status) || (PAID_PAYMENT_STATUSES.includes(snap.status) && !snap.workflowSynced)) && !tracked.watching) {
      watch(tracked.txRef);
    }
    if (!snap) toast.warning(tr('Could not reach the server to check the payment. Try again in a moment.'));
  }, [tracked, statusUrl, handleStatus, watch]);

  const clear = useCallback(() => {
    stopRef.current?.();
    setTracked(null);
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      /* ignore */
    }
  }, [storageKey]);

  return { tracked, track, checkNow, clear };
}

/**
 * Starts a Chapa checkout from a Pay button and tracks it. Repeated clicks start one request. `start` resolves
 * with the checkout, or null when it could not be started (the reason is in `error`).
 */
export function useChapaCheckout(
  opts: Parameters<typeof useChapaPaymentTracker>[0] & {
    /** Chapa can send the payer back here: this page goes to Chapa. Otherwise Chapa opens in a new tab. */
    returnsToSite: boolean;
  },
) {
  const tr = useT();
  const { returnsToSite, headers } = opts;
  const tracker = useChapaPaymentTracker(opts);
  const [startingKey, setStartingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  const track = tracker.track;

  const release = useCallback(() => {
    running.current = false;
    setStartingKey(null);
  }, []);

  // Back from Chapa with the browser's Back button: the page is shown as it was left, with its button busy.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) release();
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, [release]);

  const start = async (key: string, url: string, payload: Record<string, unknown>): Promise<ChapaCheckoutStart | null> => {
    if (running.current) return null;
    running.current = true;
    // Opened inside the click, before any await, so the browser does not block it as a pop-up.
    const tab = returnsToSite ? null : openCheckoutTab();
    setStartingKey(key);
    setError(null);
    try {
      const out = await startChapaCheckout(url, payload, headers);
      if (returnsToSite) {
        track(out.txRef, out.checkoutUrl, true, false);
        // The button stays busy until the browser has left for Chapa.
        if (redirectToChapaCheckout(out)) return out;
      }
      track(out.txRef, out.checkoutUrl, goToChapaCheckout(out, tab));
      release();
      return out;
    } catch (e: any) {
      closeCheckoutTab(tab);
      const message = e?.message || 'The payment could not be started.';
      setError(tr(message));
      toast.error(tr('Payment could not be started'), { description: tr(message) });
      release();
      return null;
    }
  };

  return { ...tracker, start, startingKey, error, clearError: () => setError(null) };
}

/** Non-blocking status strip for the tracked payment. */
export function ChapaPaymentStatus({
  tracked,
  onCheckNow,
  onClose,
}: {
  tracked: TrackedPayment | null;
  onCheckNow: () => void;
  onClose: () => void;
}) {
  const tr = useT();
  if (!tracked) return null;
  const paid = PAID_PAYMENT_STATUSES.includes(tracked.status);
  const open = OPEN_PAYMENT_STATUSES.includes(tracked.status);
  const failed = !paid && !open;
  const tone = paid
    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
    : failed
      ? 'border-rose-200 bg-rose-50 text-rose-900'
      : 'border-sky-200 bg-sky-50 text-sky-900';
  return (
    <div className={`flex flex-col gap-2 rounded-xl border p-3 text-xs sm:flex-row sm:items-center ${tone}`} role="status" aria-live="polite" data-testid="chapa-payment-status" data-status={tracked.status}>
      <span className="flex flex-1 items-start gap-2">
        {paid ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
        ) : failed ? (
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
        ) : (
          <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" />
        )}
        <span>
          <strong className="block">
            {paid
              ? tr('Paid · verified with Chapa')
              : failed
                ? tracked.status === 'Timeout'
                  ? tr('Not confirmed by Chapa')
                  : tr('Payment not completed')
                : tracked.tabOpened
                  ? tr('Waiting for Chapa to confirm your payment…')
                  : tr('Open the Chapa checkout to pay')}
          </strong>
          <span className="font-mono text-[10px] opacity-80">{tr('Ref {0}', [tracked.txRef])}</span>
          {open && (
            <span className="block opacity-80">
              {tr('This updates automatically once Chapa confirms.')}
            </span>
          )}
        </span>
      </span>
      <span className="flex shrink-0 flex-wrap gap-2">
        {open && tracked.checkoutUrl && (
          <a
            href={tracked.checkoutUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg bg-stitch-primary px-2.5 py-1.5 font-semibold text-white hover:bg-stitch-primary-700"
          >
            <ExternalLink className="h-3.5 w-3.5" /> {tracked.tabOpened ? tr('Reopen Chapa checkout') : tr('Open Chapa checkout')}
          </a>
        )}
        {open && (
          <button type="button" onClick={onCheckNow} className="inline-flex items-center gap-1 rounded-lg border border-current/30 bg-white/70 px-2.5 py-1.5 font-semibold hover:bg-white">
            <RefreshCw className="h-3.5 w-3.5" />{' '}{tr('Check now')}
          </button>
        )}
        {!open && (
          <button type="button" onClick={onClose} className="rounded-lg border border-current/30 bg-white/70 px-2.5 py-1.5 font-semibold hover:bg-white">
            {tr('Close')}
          </button>
        )}
      </span>
    </div>
  );
}
