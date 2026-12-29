'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle, Clock, Loader2, XCircle } from 'lucide-react';
import { APPLICANT_PAY_EMAIL_KEY } from '@/components/admission/applicant-fee-payment';
import { ChapaLogo, paidWithChapa } from '@/components/finance/payment-provider-logos';
import { announceChapaStatus, forgetTrackedPayment, rememberedCheckoutUrl } from '@/lib/chapa-checkout';
import { SchoolStamp } from '@/components/signatures/school-stamp';

interface AttemptView {
  txRef: string;
  status: string;
  verified: boolean;
  /** The payer cancelled at Chapa. */
  cancelled?: boolean;
  amountEtb: number;
  invoiceNumber: string | null;
  paymentMethod: string | null;
  receiptNumber: string | null;
  receiptId?: string | null;
  receiptIssuedAt?: string | null;
  issuedToName?: string | null;
  applicationNumber?: string | null;
  applicationStatus?: string | null;
  applicationFinanceStatus?: string | null;
  workflowSynced?: boolean;
  message: string;
}

const POLL_MS = 3000;
const MAX_POLLS = 40; // ~2 minutes; the server keeps reconciling afterwards
/** One status request may take this long before it counts as a temporary failure. */
const REQUEST_TIMEOUT_MS = 20_000;
/** Consecutive network failures retried automatically before the payer is asked to check again. */
const MAX_NETWORK_RETRIES = 5;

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
  /** A temporary network problem while checking (retrying, or given up until "Check again"). */
  const [networkIssue, setNetworkIssue] = useState<'retrying' | 'stopped' | null>(null);
  const [checkoutLink, setCheckoutLink] = useState<string | null>(null);

  /** Where the signed-in payer pays fees from (read after mounting: it is kept in this browser). */
  const [feesPage, setFeesPage] = useState<string | null>(null);
  useEffect(() => {
    try {
      const actor = JSON.parse(localStorage.getItem('mafed_user_session') || '{}')?.actorCode;
      setFeesPage(actor === 'ACT-12' ? '/parent/finance' : actor === 'ACT-11' ? '/student/finance' : null);
    } catch {
      setFeesPage(null);
    }
  }, []);

  useEffect(() => {
    if (ref) setCheckoutLink(rememberedCheckoutUrl(ref));
  }, [ref]);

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
    let failures = 0;
    let controller: AbortController | null = null;
    const tick = async () => {
      controller = new AbortController();
      const abort = setTimeout(() => controller?.abort(), REQUEST_TIMEOUT_MS);
      try {
        const res = await fetch(url, { credentials: 'include', cache: 'no-store', headers, signal: controller.signal });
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
        // Tell the MAFED Academy tab this checkout was opened from (it re-checks with the server itself).
        if (v?.txRef) announceChapaStatus(v.txRef, v.status);
        setError(null);
        setNetworkIssue(null);
        failures = 0;
        if (v.verified || v.status === 'Failed' || v.status === 'Timeout') forgetTrackedPayment(v.txRef);
        const open = !v.verified && v.status !== 'Failed' && v.status !== 'Timeout';
        // Verified but the receipt or application status update is still finishing: keep checking briefly.
        const awaitingSync = v.verified && (!v.receiptNumber || v.workflowSynced === false);
        count += 1;
        setPolls(count);
        if ((open || awaitingSync) && count < MAX_POLLS) timer = setTimeout(tick, POLL_MS);
      } catch {
        if (cancelled) return;
        // Network problem or a request that took too long: retry a few times with growing pauses, then stop.
        failures += 1;
        if (failures > MAX_NETWORK_RETRIES) {
          setNetworkIssue('stopped');
          return;
        }
        setNetworkIssue('retrying');
        timer = setTimeout(tick, POLL_MS * Math.min(2 ** failures, 8));
      } finally {
        clearTimeout(abort);
      }
    };
    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      controller?.abort();
    };
  }, [ref, round, isApplicant, application, email]);

  const icon = view?.verified ? (
    <CheckCircle className="w-12 h-12 text-emerald-600" />
  ) : view?.status === 'Failed' || view?.status === 'Timeout' ? (
    <XCircle className="w-12 h-12 text-rose-600" />
  ) : view ? (
    <Clock className="w-12 h-12 text-amber-600" />
  ) : (
    <Loader2 className="w-12 h-12 text-slate-400 animate-spin" />
  );

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center space-y-4">
        <div className="flex justify-center"><ChapaLogo className="h-6" /></div>
        <div className="flex justify-center">{icon}</div>
        <h1 className="text-lg font-bold text-slate-900">
          {error
            ? 'Payment status unavailable'
            : view?.verified
              ? 'Payment verified'
              : view?.cancelled
                ? 'Payment cancelled'
              : view?.status === 'Failed'
                ? 'Payment not completed'
                : view?.status === 'Timeout'
                  ? 'Payment not confirmed'
                  : view
                    ? 'Waiting for Chapa to confirm'
                    : 'Checking your payment…'}
        </h1>
        {error && <p className="text-sm text-rose-700">{error}</p>}
        {networkIssue === 'retrying' && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2" role="status">
            Temporary network problem while checking the payment. Retrying…
          </p>
        )}
        {networkIssue === 'stopped' && (
          <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2 space-y-2" role="status">
            <p>Network problem. The school keeps checking this payment with Chapa.</p>
            <button type="button" onClick={() => { setNetworkIssue(null); setPolls(0); setRound((r) => r + 1); }} className="font-bold px-3 py-1.5 rounded-lg border border-amber-300 bg-white">Check again</button>
          </div>
        )}
        {checkoutLink && view && !view.verified && view.status !== 'Failed' && view.status !== 'Timeout' && (
          <a
            href={checkoutLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block text-xs font-bold px-3 py-2 rounded-lg bg-[#0B1843] text-white hover:bg-[#07102E]"
            data-testid="open-chapa-checkout"
          >
            Open Chapa checkout
          </a>
        )}
        {needEmail && !view && (
          <form
            className="text-left space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              const clean = emailInput.trim().toLowerCase();
              try {
                if (clean) sessionStorage.setItem(APPLICANT_PAY_EMAIL_KEY, clean);
              } catch {
                /* storage unavailable */
              }
              setNeedEmail(false);
              setEmail(clean);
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
              {view.paymentMethod && <div className="flex justify-between"><dt className="text-slate-500">Method</dt><dd>{paidWithChapa(view.paymentMethod)}</dd></div>}
              {view.receiptNumber ? (
                <div className="flex justify-between"><dt className="text-slate-500">Receipt</dt><dd className="font-mono">{view.receiptNumber}</dd></div>
              ) : view.verified ? (
                <div className="flex justify-between"><dt className="text-slate-500">Receipt</dt><dd className="text-slate-500">Being issued…</dd></div>
              ) : null}
              {view.applicationNumber && <div className="flex justify-between"><dt className="text-slate-500">Application</dt><dd className="font-mono">{view.applicationNumber}</dd></div>}
              {view.issuedToName && <div className="flex justify-between"><dt className="text-slate-500">Issued to</dt><dd>{view.issuedToName}</dd></div>}
            </dl>
            {isApplicant && view.verified && view.receiptNumber && <p className="text-xs text-slate-500">Issued automatically by the Finance Office after the online payment was verified.</p>}
            {view.verified && view.receiptNumber && <SchoolStamp />}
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
              <Link href={feesPage ?? '/login'} className="text-xs font-bold px-3 py-2 rounded-lg bg-[#0B1843] text-white hover:bg-[#07102E]" data-testid="back-to-fees">
                {!feesPage ? 'Sign in' : view?.status === 'Failed' || view?.status === 'Timeout' ? 'Back to fees to try again' : 'Back to fees'}
              </Link>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

export default function ChapaReturnPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-8 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin" /> Checking your payment…
          </div>
        </main>
      }
    >
      <ReturnInner />
    </Suspense>
  );
}
