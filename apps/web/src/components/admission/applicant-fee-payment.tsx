'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle, CreditCard, Loader2, Printer, RefreshCw } from 'lucide-react';
import { checkChapaPayment, closeCheckoutTab, goToChapaCheckout, openCheckoutTab, startChapaCheckout } from '@/lib/chapa-checkout';
import { ChapaPaymentStatus, useChapaPaymentTracker } from '@/components/finance/chapa-payment-tracker';
import { SecuredByChapa } from '@/components/finance/payment-provider-logos';
import { toast } from '@/lib/toast';

interface ApplicantPaymentRow {
  txRef: string;
  provider?: string;
  status: string;
  verified: boolean;
  amountEtb: number;
  paymentMethod: string | null;
  invoiceNumber?: string | null;
  createdAt: string;
  receipt: { receiptNumber: string; issuedAt: string; issuedToName: string; amountEtb: number } | null;
}

interface StageInvoice {
  invoiceNumber: string;
  totalEtb: number;
  paidEtb: number;
  outstandingEtb: number;
  status?: string;
}

interface ApplicantStage {
  stage: 'application' | 'registration';
  label: string;
  required: boolean;
  configured: boolean;
  paid: boolean;
  amountDueEtb: number | null;
  lines: Array<{ description: string; amountEtb: number }>;
  invoice: StageInvoice | null;
  canPayOnline: boolean;
  reason: string | null;
  openAttempt: { txRef: string; amountEtb: number; checkoutUrl: string | null } | null;
  /** Payment deadline (YYYY-MM-DD) from the published tariff or the invoice, while unpaid. */
  dueDate?: string | null;
}

interface ApplicantFeeSummary {
  applicationNumber: string;
  studentName: string | null;
  applicationStatus: string;
  financeStatus: string;
  mode?: string;
  gatewayConfigured: boolean;
  stage?: 'application' | 'registration';
  feeConfigured: boolean;
  amountDueEtb: number | null;
  invoice: StageInvoice | null;
  canPayOnline: boolean;
  reason: string | null;
  openAttempt: { txRef: string; amountEtb: number; checkoutUrl: string | null } | null;
  stages?: ApplicantStage[];
  payments: ApplicantPaymentRow[];
}

/** Session-only (this tab) memory of the applicant's email, so the return page can show the result. */
export const APPLICANT_PAY_EMAIL_KEY = 'mafed.applicantPay.email';

const etb = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : `${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;

const unwrap = <T,>(body: any): T => (body && typeof body === 'object' && 'data' in body && !('applicationNumber' in body) ? body.data : body);

const STATUS_TEXT: Record<string, string> = {
  Initiated: 'Starting',
  Pending: 'Waiting for confirmation',
  Verified: 'Verified',
  Allocated: 'Verified',
  Receipted: 'Verified · receipt issued',
  Failed: 'Not completed',
  Timeout: 'Expired',
  Refunded: 'Refunded',
};

const PROVIDER_TEXT: Record<string, string> = { chapa: 'Chapa', bank: 'Bank', telebirr: 'telebirr', cbebirr: 'CBE Birr', mpesa: 'M-Pesa', cash: 'Cash' };

/** The registration fee is never refunded, also when the application is not accepted (shown before paying). */
export const REGISTRATION_FEE_POLICY =
  'The registration fee is non-refundable. It is not returned if the application is rejected, withdrawn or not completed.';

/**
 * Applicant pays the admission fees with Chapa: the non-refundable registration fee before the application can be
 * submitted, then the enrollment fees once Admissions approves it. Amounts are what the
 * server computes from the published tariff; this component never sends an amount. A payment counts only after
 * the school's server has verified it with Chapa (or the Finance Office has recorded money paid at its desk).
 *
 * `email` is the proof of ownership on the public status page; a signed-in applicant needs none.
 */
export function ApplicantFeePayment({
  applicationNumber,
  email,
  onSummary,
}: {
  applicationNumber: string;
  email?: string;
  /** Called with every summary loaded (the apply page enables "Submit application" once the fee is verified). */
  onSummary?: (s: { applicationStatus: string; registrationFeePaid: boolean }) => void;
}) {
  const [summary, setSummary] = useState<ApplicantFeeSummary | null>(null);
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [printing, setPrinting] = useState<ApplicantPaymentRow | null>(null);

  const headers = useCallback((): Record<string, string> => (email?.trim() ? { 'x-applicant-email': email.trim() } : {}), [email]);
  const base = `/api/v1/finance/chapa/applications/${encodeURIComponent(applicationNumber)}`;

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(base, { headers: headers(), credentials: 'include', cache: 'no-store' });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message || body?.message || 'Payment details are unavailable.');
      const next = unwrap<ApplicantFeeSummary>(body);
      setSummary(next);
      const appStage = next.stages?.find((st) => st.stage === 'application');
      const hasSettledPayment = Array.isArray(next.payments) && next.payments.some((p) => p.verified);
      const registrationFeePaid = appStage
        ? appStage.paid || (next.financeStatus === 'Verified' && hasSettledPayment)
        : next.financeStatus === 'Verified' && hasSettledPayment;
      onSummary?.({
        applicationStatus: next.applicationStatus,
        registrationFeePaid,
      });
    } catch (e: any) {
      setError(e.message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, headers]);

  useEffect(() => {
    void load();
  }, [load]);

  // Back from Chapa without its redirect: check each open payment with Chapa once, then refresh.
  const checkedRefs = useRef(new Set<string>());
  useEffect(() => {
    const refs = (summary?.stages ?? [])
      .map((st) => st.openAttempt?.txRef)
      .filter((r): r is string => !!r && !checkedRefs.current.has(r));
    if (refs.length === 0) return;
    refs.forEach((r) => checkedRefs.current.add(r));
    void Promise.all(refs.map((r) => checkChapaPayment(`${base}/transactions/${encodeURIComponent(r)}`, headers()))).then((statuses) => {
      if (statuses.some((st) => st && st !== 'Pending' && st !== 'Initiated')) void load();
    });
  }, [summary, base, headers, load]);

  const statusUrl = useCallback((r: string) => `${base}/transactions/${encodeURIComponent(r)}`, [base]);
  const tracker = useChapaPaymentTracker({
    scope: `app:${applicationNumber}`,
    statusUrl,
    headers: headers(),
    // Applicants are often unauthenticated on /admissions/apply and /admissions/status: never open SSE there.
    useRealtime: false,
    onFinal: () => void load(),
  });

  const pay = async (stage: 'application' | 'registration') => {
    if (busy) return;
    // Opened inside the click so it is not blocked as a pop-up; it loads Chapa once the checkout exists.
    const tab = openCheckoutTab();
    setBusy(stage);
    setError(null);
    try {
      const out = await startChapaCheckout(`${base}/checkout`, { stage }, headers());
      try {
        if (email?.trim()) sessionStorage.setItem(APPLICANT_PAY_EMAIL_KEY, email.trim());
      } catch {
        // Private mode: the return page asks for the email again.
      }
      const opened = goToChapaCheckout(out, tab);
      tracker.track(out.txRef, out.checkoutUrl, opened);
      setBusy(null);
      void load();
    } catch (e: any) {
      closeCheckoutTab(tab);
      const msg = e?.message || 'Could not start the payment.';
      setError(msg);
      toast.error('Payment could not be started', { description: msg });
      setBusy(null);
    }
  };

  if (!summary && !error) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500 flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading your admission fees…
      </div>
    );
  }

  // Older API responses carry one stage at the top level.
  const stages: ApplicantStage[] =
    summary?.stages ??
    (summary
      ? [
          {
            stage: 'application',
            label: 'Registration fee (non-refundable)',
            required: summary.feeConfigured,
            configured: summary.feeConfigured,
            paid: summary.financeStatus === 'Verified',
            amountDueEtb: summary.amountDueEtb,
            lines: [],
            invoice: summary.invoice,
            canPayOnline: summary.canPayOnline,
            reason: summary.reason,
            openAttempt: summary.openAttempt,
          },
        ]
      : []);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-sm" aria-labelledby="applicant-fee-heading">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 id="applicant-fee-heading" className="font-bold text-slate-900 flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-indigo-600" /> Admission fees
          </h3>
          <p className="text-[11px] text-slate-500 font-mono">{applicationNumber}</p>
        </div>
        <button type="button" onClick={() => void load()} className="text-[11px] text-slate-500 hover:text-slate-800 flex items-center gap-1">
          <RefreshCw className="w-3 h-3" /> Refresh
        </button>
      </div>

      <ChapaPaymentStatus tracked={tracker.tracked} onCheckNow={() => void tracker.checkNow()} onClose={tracker.clear} />

      {error && (
        <p className="text-xs text-rose-700" role="alert">
          {error}
        </p>
      )}

      {summary &&
        stages.map((st, i) => (
          <div key={st.stage} className="rounded-lg border border-slate-200 p-3 space-y-2" data-testid={`applicant-stage-${st.stage}`}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-800">
                {i + 1}. {st.label}
              </p>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  st.paid ? 'bg-emerald-100 text-emerald-800' : !st.required ? 'bg-slate-100 text-slate-600' : 'bg-amber-100 text-amber-800'
                }`}
              >
                {st.paid ? 'Paid' : !st.required ? 'Not required' : st.invoice || st.canPayOnline ? 'Due' : 'Not yet due'}
              </span>
            </div>
            {st.lines.length > 0 && (
              <ul className="text-[11px] text-slate-600 space-y-0.5">
                {st.lines.map((l, idx) => (
                  <li key={`${l.description}-${idx}`} className="flex justify-between gap-2">
                    <span>{l.description}</span>
                    <span>{etb(l.amountEtb)}</span>
                  </li>
                ))}
              </ul>
            )}
            {st.required && (
              <dl className="grid grid-cols-2 gap-1 text-xs">
                <dt className="text-slate-500">{st.paid ? 'Total' : 'Amount due'}</dt>
                <dd className="text-right font-semibold text-slate-900">
                  {st.paid ? etb(st.invoice?.totalEtb) : st.configured ? etb(st.amountDueEtb) : 'Not set yet'}
                </dd>
                {!st.paid && st.dueDate && (
                  <>
                    <dt className="text-slate-500">Pay by</dt>
                    <dd
                      className={`text-right font-semibold ${
                        st.dueDate < new Date().toISOString().slice(0, 10) ? 'text-rose-700' : 'text-slate-900'
                      }`}
                    >
                      {st.dueDate}
                      {st.dueDate < new Date().toISOString().slice(0, 10) ? ' (overdue)' : ''}
                    </dd>
                  </>
                )}
                {st.invoice && (
                  <>
                    <dt className="text-slate-500">Invoice</dt>
                    <dd className="text-right font-mono">{st.invoice.invoiceNumber}</dd>
                    <dt className="text-slate-500">Paid</dt>
                    <dd className="text-right">{etb(st.invoice.paidEtb)}</dd>
                  </>
                )}
              </dl>
            )}
            {st.paid ? (
              <p className="text-xs text-emerald-700 flex items-center gap-1">
                <CheckCircle className="w-4 h-4" />
                {st.stage === 'application'
                  ? summary?.applicationStatus === 'Draft'
                    ? ' Paid and verified. You can now submit your application.'
                    : ' Paid and verified.'
                  : ' Paid and verified. The Registrar can complete your registration.'}
              </p>
            ) : st.canPayOnline ? (
              <div className="space-y-2">
                {st.stage === 'application' && (
                  <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={policyAccepted}
                      onChange={(e) => setPolicyAccepted(e.target.checked)}
                      data-testid="registration-fee-policy"
                    />
                    <span>{REGISTRATION_FEE_POLICY} I agree.</span>
                  </label>
                )}
                <SecuredByChapa />
                <button
                  type="button"
                  onClick={() => void pay(st.stage)}
                  disabled={busy !== null || (st.stage === 'application' && !policyAccepted)}
                  className="w-full text-xs font-bold px-3 py-2.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {busy === st.stage
                    ? 'Opening Chapa checkout…'
                    : st.openAttempt
                      ? `Continue payment · ${etb(st.openAttempt.amountEtb)}`
                      : `Pay now · ${etb(st.amountDueEtb)}`}
                </button>
              </div>
            ) : (
              st.reason && st.reason !== 'Paid.' && <p className="text-xs text-slate-600">{st.reason}</p>
            )}
          </div>
        ))}

      {summary && summary.payments.length > 0 && (
        <div className="space-y-1">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Payments</p>
          <ul className="text-xs divide-y divide-slate-100">
            {summary.payments.map((p) => (
              <li key={`${p.provider}-${p.txRef}`} className="py-1.5 flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] truncate" title={p.invoiceNumber ?? ''}>
                  {p.txRef}
                </span>
                <span className="text-slate-500">{PROVIDER_TEXT[p.provider ?? 'chapa'] ?? p.provider}</span>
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

      {summary && printing?.receipt && (
        <div className="rounded-lg border border-slate-300 p-3 text-xs space-y-1 print:border-0" data-testid="applicant-receipt">
          <p className="font-bold text-slate-900">MAFED Academy · Payment receipt</p>
          <p>
            Receipt <span className="font-mono">{printing.receipt.receiptNumber}</span> · {String(printing.receipt.issuedAt).slice(0, 10)}
          </p>
          <p>Issued to: {printing.receipt.issuedToName}</p>
          <p>
            Application: {summary.applicationNumber}
            {printing.invoiceNumber ? ` · Invoice ${printing.invoiceNumber}` : ''}
          </p>
          <p>
            Amount: {etb(printing.receipt.amountEtb)} · {PROVIDER_TEXT[printing.provider ?? 'chapa'] ?? printing.provider} reference{' '}
            <span className="font-mono">{printing.txRef}</span>
            {printing.paymentMethod ? ` · ${printing.paymentMethod}` : ''}
          </p>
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
    </section>
  );
}
