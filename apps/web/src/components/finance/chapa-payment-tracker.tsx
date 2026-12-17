'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, ExternalLink, Loader2, RefreshCw, XCircle } from 'lucide-react';
import {
  checkChapaPayment,
  OPEN_PAYMENT_STATUSES,
  PAID_PAYMENT_STATUSES,
  rememberedCheckoutUrl,
  watchChapaPayment,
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

const TRACK_KEY = 'mafed_chapa_tracking';

/**
 * Tracks the payment the payer just started in a Chapa tab, from the original Mafed Academy tab. The page keeps
 * working; the status below updates by itself and a toast reports the verified outcome.
 * The tracked reference survives a reload of this tab (sessionStorage).
 */
export function useChapaPaymentTracker(opts: {
  statusUrl: (txRef: string) => string;
  headers?: Record<string, string>;
  /** Reload the screen's data once the payment is final (paid or failed). */
  onFinal?: (status: string) => void;
  scope: string;
}) {
  const { statusUrl, headers, onFinal, scope } = opts;
  const [tracked, setTracked] = useState<TrackedPayment | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;
  const headersRef = useRef(headers);
  headersRef.current = headers;
  const storageKey = `${TRACK_KEY}:${scope}`;

  const handleStatus = useCallback(
    (txRef: string, status: string) => {
      setTracked((t) => (t && t.txRef === txRef ? { ...t, status } : t));
      if (PAID_PAYMENT_STATUSES.includes(status)) {
        toast.success('Payment completed successfully', {
          id: `pay-${txRef}`,
          description: `Chapa confirmed payment ${txRef}. Your balance and receipt are updated.`,
        });
      } else if (status === 'Failed') {
        toast.error('Payment was not completed', {
          id: `pay-${txRef}`,
          description: 'No money was recorded. You can try again safely.',
        });
      }
      if (!OPEN_PAYMENT_STATUSES.includes(status)) {
        try {
          sessionStorage.removeItem(storageKey);
        } catch {
          /* ignore */
        }
        onFinalRef.current?.(status);
      }
    },
    [storageKey],
  );

  const watch = useCallback(
    (txRef: string) => {
      stopRef.current?.();
      setTracked((t) => (t ? { ...t, watching: true } : t));
      stopRef.current = watchChapaPayment(statusUrl(txRef), txRef, {
        headers: headersRef.current,
        onStatus: (s) => handleStatus(txRef, s),
        onStop: (reason) => {
          setTracked((t) => (t && t.txRef === txRef ? { ...t, watching: false } : t));
          if (reason === 'timeout') {
            toast.warning('Still waiting for Chapa', {
              description: 'The payment has not been confirmed yet. It will be checked again in the background; use "Check now" any time.',
            });
          }
        },
      });
    },
    [statusUrl, handleStatus],
  );

  /** Starts tracking a checkout that was just opened. */
  const track = useCallback(
    (txRef: string, checkoutUrl: string, tabOpened: boolean) => {
      setTracked({ txRef, status: 'Pending', checkoutUrl, tabOpened, watching: true });
      try {
        sessionStorage.setItem(storageKey, txRef);
      } catch {
        /* ignore */
      }
      if (tabOpened) {
        toast.info('Chapa checkout opened in a new tab', {
          id: `pay-${txRef}`,
          description: 'Complete the payment there. This page updates automatically once Chapa confirms it.',
        });
      } else {
        toast.warning('Your browser blocked the checkout tab', {
          id: `pay-${txRef}`,
          description: 'Use "Open Chapa checkout" to continue.',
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
    watch(ref);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  useEffect(() => () => stopRef.current?.(), []);

  const checkNow = useCallback(async () => {
    if (!tracked) return;
    const s = await checkChapaPayment(statusUrl(tracked.txRef), headersRef.current);
    if (s) handleStatus(tracked.txRef, s);
    if (s && OPEN_PAYMENT_STATUSES.includes(s) && !tracked.watching) watch(tracked.txRef);
    if (!s) toast.warning('Could not reach the server to check the payment. Try again in a moment.');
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
              ? 'Paid · verified with Chapa'
              : failed
                ? tracked.status === 'Timeout'
                  ? 'Not confirmed by Chapa'
                  : 'Payment not completed'
                : tracked.tabOpened
                  ? 'Waiting for your payment in the Chapa tab…'
                  : 'Open the Chapa checkout to pay'}
          </strong>
          <span className="font-mono text-[10px] opacity-80">Ref {tracked.txRef}</span>
          {open && (
            <span className="block opacity-80">
              You can keep using this page. The status changes to Paid as soon as Chapa confirms it — no refresh needed.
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
            <ExternalLink className="h-3.5 w-3.5" /> {tracked.tabOpened ? 'Reopen Chapa checkout' : 'Open Chapa checkout'}
          </a>
        )}
        {open && (
          <button type="button" onClick={onCheckNow} className="inline-flex items-center gap-1 rounded-lg border border-current/30 bg-white/70 px-2.5 py-1.5 font-semibold hover:bg-white">
            <RefreshCw className="h-3.5 w-3.5" /> Check now
          </button>
        )}
        {!open && (
          <button type="button" onClick={onClose} className="rounded-lg border border-current/30 bg-white/70 px-2.5 py-1.5 font-semibold hover:bg-white">
            Close
          </button>
        )}
      </span>
    </div>
  );
}
