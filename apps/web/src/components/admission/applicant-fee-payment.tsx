'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle, CreditCard, Loader2, Printer, RefreshCw } from 'lucide-react';

interface ApplicantPaymentRow {
  txRef: string;
  status: string;
  verified: boolean;
  amountEtb: number;
  paymentMethod: string | null;
  createdAt: string;
  receipt: { receiptNumber: string; issuedAt: string; issuedToName: string; amountEtb: number } | null;
}

interface ApplicantFeeSummary {
  applicationNumber: string;
  studentName: string | null;
  applicationStatus: string;
  financeStatus: string;
  mode: 'test';
  gatewayConfigured: boolean;
  feeConfigured: boolean;
  amountDueEtb: number | null;
  invoice: { invoiceNumber: string; totalEtb: number; paidEtb: number; outstandingEtb: number } | null;
  canPayOnline: boolean;
  reason: string | null;
  openAttempt: { txRef: string; amountEtb: number; checkoutUrl: string | null } | null;
  payments: ApplicantPaymentRow[];
}

/** Session-only (this tab) memory of the applicant's email, so the return page can show the result. */
export const APPLICANT_PAY_EMAIL_KEY = 'mafed.applicantPay.email';

const etb = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : `${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;

const unwrap = <T,>(body: any): T => (body && typeof body === 'object' && 'data' in body && !('applicationNumber' in body) ? body.data : body);

const STATUS_TEXT: Record<string, string> = {
  Initiated: 'Starting',
  Pending: 'Waiting for Chapa',
  Verified: 'Verified',
  Allocated: 'Verified',
  Receipted: 'Verified · receipt issued',
  Failed: 'Not completed',
  Timeout: 'Not confirmed by Chapa',
};

/**
 * Applicant pays the application fee with Chapa (TEST mode). The amount is what the server computes
 * from the approved tariff; this component never sends an amount. A payment counts only after the
 * school's server has verified it with Chapa.
 *
 * `email` is the proof of ownership on the public status page; a signed-in applicant needs none.
 */
export function ApplicantFeePayment({ applicationNumber, email }: { applicationNumber: string; email?: string }) {
  const [summary, setSummary] = useState<ApplicantFeeSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [printing, setPrinting] = useState<ApplicantPaymentRow | null>(null);

  const headers = useCallback((): Record<string, string> => (email?.trim() ? { 'x-applicant-email': email.trim() } : {}), [email]);
  const base = `/api/v1/finance/chapa/applications/${encodeURIComponent(applicationNumber)}`;

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(base, { headers: headers(), credentials: 'include', cache: 'no-store' });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message || body?.message || 'Payment details are unavailable.');
      setSummary(unwrap<ApplicantFeeSummary>(body));
    } catch (e: any) {
      setError(e.message);
    }
  }, [base, headers]);

  useEffect(() => {
    void load();
  }, [load]);

  const pay = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${base}/checkout`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers() },
        credentials: 'include',
        body: JSON.stringify({}),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message || body?.message || 'Could not start the payment.');
      const out = unwrap<{ txRef: string; checkoutUrl: string; returnsToSite: boolean }>(body);
      try {
        if (email?.trim()) sessionStorage.setItem(APPLICANT_PAY_EMAIL_KEY, email.trim());
      } catch {
        // Private mode: the return page asks for the email again.
      }
      if (out.returnsToSite) {
        window.location.assign(out.checkoutUrl);
      } else {
        // No HTTPS return URL (local development): Chapa cannot send the payer back, so open it in a new tab.
        window.open(out.checkoutUrl, '_blank', 'noopener');
        window.location.assign(
          `/payments/chapa/return?ref=${encodeURIComponent(out.txRef)}&application=${encodeURIComponent(applicationNumber)}`,
        );
      }
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };

  if (!summary && !error) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500 flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading the application fee…
      </div>
    );
  }

  const receipts = (summary?.payments ?? []).filter((p) => p.receipt);
  const paid = summary?.financeStatus === 'Verified' || ['PaymentVerified', 'RegistrationProcessing', 'Enrolled'].includes(summary?.applicationStatus ?? '');

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-sm" aria-labelledby="applicant-fee-heading">
      <div className="flex items-center justify-between gap-2">
        <h3 id="applicant-fee-heading" className="font-bold text-slate-900 flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-indigo-600" /> Application fee
        </h3>
        <button type="button" onClick={() => void load()} className="text-[11px] text-slate-500 hover:text-slate-800 flex items-center gap-1">
          <RefreshCw className="w-3 h-3" /> Refresh
        </button>
      </div>

      <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-900">
        <strong>TEST PAYMENT (Chapa sandbox).</strong> Online payment runs in Chapa TEST mode: no real money is charged.
      </div>

      {error && (
        <p className="text-xs text-rose-700" role="alert">
          {error}
        </p>
      )}

      {summary && (
        <>
          <dl className="grid grid-cols-2 gap-2 text-xs">
            <dt className="text-slate-500">Amount due</dt>
            <dd className="text-right font-semibold text-slate-900">{summary.feeConfigured ? etb(summary.amountDueEtb) : 'Not set yet'}</dd>
            {summary.invoice && (
              <>
                <dt className="text-slate-500">Invoice</dt>
                <dd className="text-right font-mono">{summary.invoice.invoiceNumber}</dd>
                <dt className="text-slate-500">Paid</dt>
                <dd className="text-right">{etb(summary.invoice.paidEtb)}</dd>
              </>
            )}
          </dl>

          {paid ? (
            <p className="text-xs text-emerald-700 flex items-center gap-1">
              <CheckCircle className="w-4 h-4" /> Application fee paid and verified. Your application is with the Registrar.
            </p>
          ) : summary.canPayOnline ? (
            <button
              type="button"
              onClick={() => void pay()}
              disabled={busy}
              className="w-full text-xs font-bold px-3 py-2.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {busy
                ? 'Opening Chapa…'
                : summary.openAttempt
                  ? `Continue TEST payment of ${etb(summary.openAttempt.amountEtb)} with Chapa`
                  : `Pay ${etb(summary.amountDueEtb)} with Chapa (TEST)`}
            </button>
          ) : (
            <p className="text-xs text-slate-600">{summary.reason ?? (summary.gatewayConfigured ? '' : 'Online payment is not available right now.')}</p>
          )}

          {summary.payments.length > 0 && (
            <div className="space-y-1">
              <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Online payments</p>
              <ul className="text-xs divide-y divide-slate-100">
                {summary.payments.map((p) => (
                  <li key={p.txRef} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] truncate">{p.txRef}</span>
                    <span className="text-slate-600">{etb(p.amountEtb)}</span>
                    <span className={p.verified ? 'text-emerald-700' : p.status === 'Failed' ? 'text-rose-700' : 'text-amber-700'}>
                      {STATUS_TEXT[p.status] ?? p.status}
                    </span>
                    {p.receipt && (
                      <button type="button" onClick={() => setPrinting(p)} className="text-[11px] text-indigo-700 hover:underline flex items-center gap-1">
                        <Printer className="w-3 h-3" /> Receipt
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {printing?.receipt && (
            <div className="rounded-lg border border-slate-300 p-3 text-xs space-y-1 print:border-0" data-testid="applicant-receipt">
              <p className="font-bold text-slate-900">MAFED Academy · Payment receipt (TEST)</p>
              <p>
                Receipt <span className="font-mono">{printing.receipt.receiptNumber}</span> ·{' '}
                {String(printing.receipt.issuedAt).slice(0, 10)}
              </p>
              <p>Issued to: {printing.receipt.issuedToName}</p>
              <p>Application: {summary.applicationNumber}</p>
              <p>
                Amount: {etb(printing.receipt.amountEtb)} · Chapa reference <span className="font-mono">{printing.txRef}</span>
                {printing.paymentMethod ? ` · ${printing.paymentMethod}` : ''}
              </p>
              <p className="text-amber-800">Chapa TEST mode: no real money was charged.</p>
              <div className="flex gap-2 pt-1 print:hidden">
                <button type="button" onClick={() => window.print()} className="px-2 py-1 rounded border border-slate-300">
                  Print / save as PDF
                </button>
                <button type="button" onClick={() => setPrinting(null)} className="px-2 py-1 rounded border border-slate-300">
                  Close
                </button>
              </div>
            </div>
          )}
          {receipts.length === 0 && paid && (
            <p className="text-[11px] text-slate-500">The receipt for a payment verified by the Finance Office is shown in your application timeline.</p>
          )}
        </>
      )}
    </section>
  );
}
