'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle, Clock, Loader2, XCircle } from 'lucide-react';

interface AttemptView {
  txRef: string;
  status: string;
  verified: boolean;
  amountEtb: number;
  invoiceNumber: string | null;
  paymentMethod: string | null;
  receiptNumber: string | null;
  receiptId?: string | null;
  message: string;
}

const POLL_MS = 3000;
const MAX_POLLS = 40; // ~2 minutes; the server keeps reconciling afterwards

/**
 * Landing page after Chapa's hosted checkout. Reaching this URL proves nothing: the page only
 * shows what the server reports after verifying the transaction with Chapa.
 */
function ReturnInner() {
  const params = useSearchParams();
  const ref = params.get('ref') || params.get('merchant_reference') || params.get('tx_ref') || '';
  const [view, setView] = useState<AttemptView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [polls, setPolls] = useState(0);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!/^[A-Za-z0-9._-]{6,100}$/.test(ref)) {
      setError('This link does not contain a valid payment reference.');
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let count = 0;
    const tick = async () => {
      try {
        const res = await fetch(`/api/v1/finance/chapa/transactions/${encodeURIComponent(ref)}`, { credentials: 'include', cache: 'no-store' });
        const body = await res.json().catch(() => null);
        if (cancelled) return;
        if (res.status === 401) {
          setError('Please sign in again to see the result of this payment.');
          return;
        }
        if (!res.ok) {
          setError(body?.error?.message || body?.message || 'Payment not found.');
          return;
        }
        const v: AttemptView = body?.data && !('txRef' in body) ? body.data : body;
        setView(v);
        setError(null);
        const open = !v.verified && v.status !== 'Failed' && v.status !== 'Timeout';
        count += 1;
        setPolls(count);
        if (open && count < MAX_POLLS) timer = setTimeout(tick, POLL_MS);
      } catch {
        if (!cancelled) timer = setTimeout(tick, POLL_MS * 2);
      }
    };
    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [ref, round]);

  const icon = view?.verified ? (
    <CheckCircle className="w-12 h-12 text-emerald-600" />
  ) : view?.status === 'Failed' ? (
    <XCircle className="w-12 h-12 text-rose-600" />
  ) : view ? (
    <Clock className="w-12 h-12 text-amber-600" />
  ) : (
    <Loader2 className="w-12 h-12 text-slate-400 animate-spin" />
  );

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center space-y-4">
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-900 text-left">
          <strong>TEST PAYMENT (Chapa sandbox).</strong> No real money is charged. If Chapa&apos;s test checkout opened in another tab,
          finish there; this page shows the result once the school has verified it with Chapa.
        </div>
        <div className="flex justify-center">{icon}</div>
        <h1 className="text-lg font-bold text-slate-900">
          {error ? 'Payment status unavailable' : view?.verified ? 'Payment verified' : view?.status === 'Failed' ? 'Payment not completed' : 'Confirming your payment…'}
        </h1>
        {error && <p className="text-sm text-rose-700">{error}</p>}
        {view && (
          <>
            <p className="text-sm text-slate-600">{view.message}</p>
            <dl className="text-xs text-left bg-slate-50 rounded-lg p-3 space-y-1">
              <div className="flex justify-between"><dt className="text-slate-500">Reference</dt><dd className="font-mono">{view.txRef}</dd></div>
              {view.invoiceNumber && <div className="flex justify-between"><dt className="text-slate-500">Invoice</dt><dd className="font-mono">{view.invoiceNumber}</dd></div>}
              <div className="flex justify-between"><dt className="text-slate-500">Amount</dt><dd>{view.amountEtb.toLocaleString(undefined, { minimumFractionDigits: 2 })} ETB</dd></div>
              {view.paymentMethod && <div className="flex justify-between"><dt className="text-slate-500">Method</dt><dd>{view.paymentMethod}</dd></div>}
              {view.receiptNumber && <div className="flex justify-between"><dt className="text-slate-500">Receipt</dt><dd className="font-mono">{view.receiptNumber}</dd></div>}
            </dl>
            {!view.verified && view.status !== 'Failed' && polls >= MAX_POLLS && (
              <p className="text-xs text-slate-500">Still waiting for Chapa. You can leave this page; the invoice updates automatically once Chapa confirms.</p>
            )}
            {view.verified && view.receiptId && (
              <Link href={`/payments/receipts/${view.receiptId}`} className="inline-block text-xs font-bold px-3 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700">View receipt</Link>
            )}
            {!view.verified && view.status !== 'Failed' && view.status !== 'Timeout' && (
              <button type="button" onClick={() => { setPolls(0); setRound((r) => r + 1); }} className="text-xs font-bold px-3 py-2 rounded-lg border border-slate-300 hover:bg-slate-50">Check again</button>
            )}
          </>
        )}
        <div className="flex justify-center gap-2 pt-2">
          <Link href="/student/finance" className="text-xs font-bold px-3 py-2 rounded-lg border border-slate-300 hover:bg-slate-50">Student finance</Link>
          <Link href="/parent/finance" className="text-xs font-bold px-3 py-2 rounded-lg border border-slate-300 hover:bg-slate-50">Guardian finance</Link>
        </div>
      </div>
    </main>
  );
}

export default function ChapaReturnPage() {
  return (
    <Suspense fallback={null}>
      <ReturnInner />
    </Suspense>
  );
}
