'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle, Clock, Loader2, XCircle } from 'lucide-react';
import { APPLICANT_PAY_EMAIL_KEY } from '@/components/admission/applicant-fee-payment';

interface AttemptView {
  txRef: string;
  status: string;
  verified: boolean;
  amountEtb: number;
  invoiceNumber: string | null;
  paymentMethod: string | null;
  receiptNumber: string | null;
  receiptId?: string | null;
  receiptIssuedAt?: string | null;
  issuedToName?: string | null;
  applicationNumber?: string | null;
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
  // Applicants (admission fee) are not signed in: they prove the application with its number + email.
  const application = (params.get('application') || '').trim();
  const isApplicant = /^[A-Za-z0-9-]{4,40}$/.test(application);
  const [email, setEmail] = useState(() => {
    try {
      return typeof window !== 'undefined' ? sessionStorage.getItem(APPLICANT_PAY_EMAIL_KEY) || '' : '';
    } catch {
      return '';
    }
  });
  const [emailInput, setEmailInput] = useState('');
  const [needEmail, setNeedEmail] = useState(false);
  const [view, setView] = useState<AttemptView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [polls, setPolls] = useState(0);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!/^[A-Za-z0-9._-]{6,100}$/.test(ref)) {
      setError('This link does not contain a valid payment reference.');
      return;
    }
    const url = isApplicant
      ? `/api/v1/finance/chapa/applications/${encodeURIComponent(application)}/transactions/${encodeURIComponent(ref)}`
      : `/api/v1/finance/chapa/transactions/${encodeURIComponent(ref)}`;
    const headers: Record<string, string> = isApplicant && email ? { 'x-applicant-email': email } : {};
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let count = 0;
    const tick = async () => {
      try {
        const res = await fetch(url, { credentials: 'include', cache: 'no-store', headers });
        const body = await res.json().catch(() => null);
        if (cancelled) return;
        if (isApplicant && res.status === 404 && !email) {
          setNeedEmail(true);
          return;
        }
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
  }, [ref, round, isApplicant, application, email]);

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
        <p className="text-[11px] text-slate-500 text-left">
          If Chapa&apos;s checkout opened in another tab, finish the payment there; this page shows the result once the school has
          verified it with Chapa.
        </p>
        <div className="flex justify-center">{icon}</div>
        <h1 className="text-lg font-bold text-slate-900">
          {error ? 'Payment status unavailable' : view?.verified ? 'Payment verified' : view?.status === 'Failed' ? 'Payment not completed' : 'Confirming your payment…'}
        </h1>
        {error && <p className="text-sm text-rose-700">{error}</p>}
        {needEmail && !view && (
          <form
            className="text-left space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              setNeedEmail(false);
              setEmail(emailInput.trim());
            }}
          >
            <label className="block text-xs font-semibold text-slate-700">
              Enter the email address on application {application} to see this payment
              <input
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-sm font-normal"
              />
            </label>
            <button type="submit" className="text-xs font-bold px-3 py-2 rounded-lg bg-slate-900 text-white">Show payment</button>
          </form>
        )}
        {view && (
          <>
            <p className="text-sm text-slate-600">{view.message}</p>
            <dl className="text-xs text-left bg-slate-50 rounded-lg p-3 space-y-1">
              <div className="flex justify-between"><dt className="text-slate-500">Reference</dt><dd className="font-mono">{view.txRef}</dd></div>
              {view.invoiceNumber && <div className="flex justify-between"><dt className="text-slate-500">Invoice</dt><dd className="font-mono">{view.invoiceNumber}</dd></div>}
              <div className="flex justify-between"><dt className="text-slate-500">Amount</dt><dd>{view.amountEtb.toLocaleString(undefined, { minimumFractionDigits: 2 })} ETB</dd></div>
              {view.paymentMethod && <div className="flex justify-between"><dt className="text-slate-500">Method</dt><dd>{view.paymentMethod}</dd></div>}
              {view.receiptNumber && <div className="flex justify-between"><dt className="text-slate-500">Receipt</dt><dd className="font-mono">{view.receiptNumber}</dd></div>}
              {view.applicationNumber && <div className="flex justify-between"><dt className="text-slate-500">Application</dt><dd className="font-mono">{view.applicationNumber}</dd></div>}
              {view.issuedToName && <div className="flex justify-between"><dt className="text-slate-500">Issued to</dt><dd>{view.issuedToName}</dd></div>}
            </dl>
            {!view.verified && view.status !== 'Failed' && polls >= MAX_POLLS && (
              <p className="text-xs text-slate-500">Still waiting for Chapa. You can leave this page; the invoice updates automatically once Chapa confirms.</p>
            )}
            {view.verified && view.receiptId && !isApplicant && (
              <Link href={`/payments/receipts/${view.receiptId}`} className="inline-block text-xs font-bold px-3 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700">View receipt</Link>
            )}
            {!view.verified && view.status !== 'Failed' && view.status !== 'Timeout' && (
              <button type="button" onClick={() => { setPolls(0); setRound((r) => r + 1); }} className="text-xs font-bold px-3 py-2 rounded-lg border border-slate-300 hover:bg-slate-50">Check again</button>
            )}
          </>
        )}
        {isApplicant && view?.verified && (
          <button type="button" onClick={() => window.print()} className="text-xs font-bold px-3 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700">
            Print receipt
          </button>
        )}
        <div className="flex justify-center gap-2 pt-2">
          {isApplicant ? (
            <>
              <Link
                href={`/admissions/apply?resume=${encodeURIComponent(application)}`}
                className="text-xs font-bold px-3 py-2 rounded-lg bg-[#0B1843] text-white hover:bg-[#07102E]"
                data-testid="return-to-application"
              >
                Continue with your application
              </Link>
              <Link href={`/admissions/status?code=${encodeURIComponent(application)}`} className="text-xs font-bold px-3 py-2 rounded-lg border border-slate-300 hover:bg-slate-50">Application status</Link>
            </>
          ) : (
            <>
              <Link href="/student/finance" className="text-xs font-bold px-3 py-2 rounded-lg border border-slate-300 hover:bg-slate-50">Student finance</Link>
              <Link href="/parent/finance" className="text-xs font-bold px-3 py-2 rounded-lg border border-slate-300 hover:bg-slate-50">Guardian finance</Link>
            </>
          )}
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
