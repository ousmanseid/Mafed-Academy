'use client';

import { useT, type Translate } from '@/lib/i18n';
import { showThenRefresh } from '@/lib/client-cache';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Clock, CreditCard, Receipt, XCircle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { checkChapaPayment } from '@/lib/chapa-checkout';
import { ChapaPaymentStatus, useChapaCheckout } from '@/components/finance/chapa-payment-tracker';
import { ChapaLogo, paidWithChapa, PayWithChapaButton, SecuredByChapa } from '@/components/finance/payment-provider-logos';
import { PROVIDER_LABEL } from '@/components/finance/billing-client';

export interface PayableInvoice {
  invoiceId: string;
  invoiceNumber: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  academicYear: string | null;
  description: string;
  /** 'Re-enrollment' for a returning student's invoice (paid before the Registrar confirms). */
  purpose?: string | null;
  originalAmountEtb: number;
  /** Authorized discounts / exemptions. */
  discountEtb?: number;
  chargesEtb?: number;
  amountPaidEtb: number;
  remainingEtb: number;
  status: string;
  issuedAt: string;
  lines?: Array<{ description: string; amountEtb: number; category?: string | null; dueDate?: string | null }>;
  /** Unpaid periods in settlement order; the payer may pay the first N of them. */
  openPeriods?: Array<{ periodNo: number; label: string; dueDate: string; remainingEtb: number }>;
  openAttempt: { txRef: string; status: string; createdAt: string; amountEtb?: number } | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Amount for the first `n` open periods (display only; the server computes the charge itself). */
function periodsAmount(inv: PayableInvoice, n: number): number {
  return round2((inv.openPeriods ?? []).slice(0, n).reduce((s, p) => s + p.remainingEtb, 0));
}

interface PaymentHistoryRow {
  paymentId: string;
  provider: string;
  transactionReference: string | null;
  paymentMethod: string | null;
  amountEtb: number;
  status: string;
  verified: boolean;
  createdAt: string;
  invoiceNumber: string | null;
  receiptNumber: string | null;
  receiptId: string | null;
}

interface InvoicesResponse {
  /** `returnsToSite`: Chapa can send the payer back to this address after paying. */
  onlinePayment: { available: boolean; returnsToSite: boolean };
  invoices: PayableInvoice[];
  payments: PaymentHistoryRow[];
}

const etb = (n: number) => `${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;

const unwrap = (body: any) => (body && typeof body === 'object' && 'data' in body && !('invoices' in body) ? body.data : body);

function statusBadge(tr: Translate, status: string, verified?: boolean) {
  const s = status.toLowerCase();
  const tone =
    verified || s === 'paid' || s === 'receipted'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : s === 'failed' || s === 'cancelled'
        ? 'bg-rose-50 text-rose-700 border-rose-200'
        : s === 'partiallypaid'
          ? 'bg-amber-50 text-amber-700 border-amber-200'
          : s === 'waived'
            ? 'bg-violet-50 text-violet-700 border-violet-200'
            : 'bg-slate-50 text-slate-700 border-slate-200';
  const label =
    s === 'partiallypaid'
      ? 'Partially paid'
      : s === 'waived'
        ? 'Exempted'
        : s === 'issued'
          ? 'Unpaid'
          : s === 'receipted' || (verified && s !== 'paid')
            ? 'Verified'
            : status;
  return <span className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wide ${tone}`}>{tr(label)}</span>;
}

/**
 * Outstanding fee invoices from PostgreSQL with online payment through Chapa hosted checkout.
 * The browser never sends an amount: the API charges the invoice's remaining balance, and an
 * invoice is only marked paid after the API has verified the transaction with Chapa.
 */
const invoicesUrl = (studentId?: string) =>
  `/api/v1/finance/chapa/invoices${studentId ? `?studentId=${encodeURIComponent(studentId)}` : ''}`;

export function FeeInvoicesPanel({ studentId, payerLabel }: { studentId?: string; payerLabel?: string }) {
  const tr = useT();
  const [data, setData] = useState<InvoicesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<PayableInvoice | null>(null);
  /** 0 = whole balance; N = the first N unpaid periods. */
  const [periods, setPeriods] = useState(0);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    try {
      // The fees as last seen in this tab first, then always the server's current answer.
      const res = await showThenRefresh<any>(
        invoicesUrl(studentId),
        (body) => {
          if (id !== requestId.current) return; // a newer request (e.g. ward switch) superseded this one
          setData(unwrap(body) as InvoicesResponse);
          setLoading(false);
        },
        { fresh: true, fallbackError: 'Unable to load fee invoices.' },
      );
      if (id === requestId.current) setError(res.ok ? null : res.error);
    } catch {
      if (id === requestId.current) setError(tr('Unable to reach the server. Check your connection and try again.'));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    // Another child's fees never stay on screen while this one's load.
    setData(null);
    setSelected(null);
    setLoading(true);
    void load();
  }, [load]);

  useRealtimeSync(['finance'], () => void load());

  const statusUrl = useCallback((r: string) => `/api/v1/finance/chapa/transactions/${encodeURIComponent(r)}`, []);
  const checkout = useChapaCheckout({
    scope: `fees:${studentId ?? 'me'}`,
    statusUrl,
    onFinal: () => void load(),
    returnsToSite: data?.onlinePayment.returnsToSite ?? false,
  });
  const trackedRef = checkout.tracked?.txRef;

  // Back from Chapa without its redirect (no public return address): check each open payment with Chapa once,
  // then reload (the payment tracked above is already being checked), so a completed payment shows as paid without waiting for the background check.
  const checkedRefs = useRef(new Set<string>());
  useEffect(() => {
    const refs = (data?.invoices ?? [])
      .map((i) => i.openAttempt?.txRef)
      .filter((r): r is string => !!r && r !== trackedRef && !checkedRefs.current.has(r));
    if (refs.length === 0) return;
    refs.forEach((r) => checkedRefs.current.add(r));
    void Promise.all(refs.map((r) => checkChapaPayment(statusUrl(r)))).then((statuses) => {
      if (statuses.some((st) => st && st !== 'Pending' && st !== 'Initiated')) void load();
    });
  }, [data, load, statusUrl, trackedRef]);

  const openPay = (inv: PayableInvoice) => {
    setSelected(inv);
    checkout.clearError();
    // Continuing an open checkout: keep its amount, so the same transaction is reused.
    const open = inv.openPeriods ?? [];
    let n = 0;
    if (inv.openAttempt?.amountEtb !== undefined && inv.openAttempt.amountEtb < inv.remainingEtb) {
      for (let i = 1; i < open.length; i++) if (periodsAmount(inv, i) === round2(inv.openAttempt.amountEtb)) n = i;
    }
    setPeriods(n);
  };

  // Sent here to pay one invoice (?pay=<invoice id>): its payment opens once, when the invoices are known.
  const askedFor = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (askedFor.current === undefined) askedFor.current = new URLSearchParams(window.location.search).get('pay');
    const inv = askedFor.current && data?.onlinePayment.available ? data.invoices.find((i) => i.invoiceId === askedFor.current) : undefined;
    if (!inv) return;
    askedFor.current = null;
    window.history.replaceState(window.history.state, '', window.location.pathname);
    if (inv.remainingEtb > 0) openPay(inv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const pay = async () => {
    if (!selected) return;
    const { invoiceId } = selected;
    // No amount is sent: the server charges the balance, or the first N unpaid periods.
    const out = await checkout.start(invoiceId, '/api/v1/finance/chapa/checkout', { invoiceId, periods: periods > 0 ? periods : undefined });
    if (!out) return;
    // Only this invoice changed, and what changed is already known: the list is not fetched again.
    setData((d) =>
      d && {
        ...d,
        invoices: d.invoices.map((i) =>
          i.invoiceId === invoiceId
            ? { ...i, openAttempt: { txRef: out.txRef, status: 'Pending', createdAt: new Date().toISOString(), amountEtb: out.amountEtb } }
            : i,
        ),
      },
    );
    // When this page is leaving for Chapa the dialog stays, with its busy button, until it has left.
    if (!data?.onlinePayment.returnsToSite) setSelected(null);
  };

  const online = data?.onlinePayment;
  const invoices = data?.invoices ?? [];
  const outstanding = invoices.filter((i) => i.remainingEtb > 0);
  const totalDue = outstanding.reduce((s, i) => s + i.remainingEtb, 0);

  return (
    <div className="space-y-6">
      <Card className="p-5 sm:p-6 rounded-2xl border border-stitch-border bg-white shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-heading flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-stitch-primary" />{' '}{tr('Fee invoices {0}', [payerLabel ? `· ${payerLabel}` : ''])}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {loading && !data
                ? tr('Loading invoices…')
                : tr('{0} outstanding · {1} due', [outstanding.length, etb(totalDue)])}
            </p>
          </div>
          {online &&
            (online.available ? (
              <span className="flex items-center gap-2 text-[11px] text-slate-600">
                {tr('Pay online with')}{' '}<ChapaLogo className="h-5" />
              </span>
            ) : (
              <span className="text-[11px] text-slate-600">{tr('Online payment is not available right now. Pay at the Finance Office.')}</span>
            ))}
        </div>

        <ChapaPaymentStatus tracked={checkout.tracked} onCheckNow={() => void checkout.checkNow()} onClose={checkout.clear} />

        {error && (
          <div className="flex items-center justify-between gap-3 text-xs bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-3">
            <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4" /> {tr(error)}</span>
            <Button variant="outline" className="text-xs h-7" onClick={() => { setLoading(true); void load(); }}>{tr('Retry')}</Button>
          </div>
        )}

        {/* Phones: one card per invoice, so the amount and the Pay button are on screen. */}
        <ul className="space-y-3 md:hidden" data-testid="invoice-cards">
          {loading && !data && <li className="h-20 rounded-xl bg-slate-100 animate-pulse" />}
          {!loading && invoices.length === 0 && !error && <li className="py-4 text-center text-xs text-slate-500">{tr('No fees billed yet.')}</li>}
          {invoices.map((inv) => {
            const next = inv.remainingEtb > 0 ? inv.openPeriods?.[0] : undefined;
            const overdue = !!next && next.dueDate < new Date().toISOString().slice(0, 10);
            return (
              <li key={inv.invoiceId} className="rounded-xl border border-slate-200 p-3.5 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block font-semibold text-slate-800">{tr(inv.description)}</span>
                    <span className="block text-[11px] text-slate-500">
                      {inv.studentName} · <span className="font-mono">{inv.invoiceNumber}</span>
                    </span>
                  </span>
                  {statusBadge(tr, inv.status)}
                </div>
                <div className="flex items-end justify-between gap-2">
                  <span className="text-slate-500">
                    {tr('Balance')}
                    <strong className="block whitespace-nowrap text-base text-slate-900 tabular-nums">{tr(etb(inv.remainingEtb))}</strong>
                  </span>
                  <span className="text-right text-[11px] text-slate-500 tabular-nums">
                    {tr('Paid {0} of {1}', [etb(inv.amountPaidEtb), etb(inv.originalAmountEtb)])}
                    {next && (
                      <span className={`block ${overdue ? 'font-semibold text-rose-700' : ''}`}>
                        {overdue ? tr('Overdue since') : tr('Next due')} {next.dueDate}
                      </span>
                    )}
                  </span>
                </div>
                {inv.openAttempt && inv.remainingEtb > 0 && (
                  <p className="flex items-center gap-1 text-[11px] text-amber-700"><Clock className="w-3 h-3" />{' '}{tr('Payment being confirmed')}</p>
                )}
                {inv.remainingEtb > 0 && online?.available && (
                  <Button className="w-full min-h-[44px] text-xs font-bold bg-stitch-primary text-white hover:bg-stitch-primary-700" onClick={() => openPay(inv)}>
                    {inv.openAttempt ? tr('Continue payment') : tr('Pay now')}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>

        <div className="hidden overflow-x-auto md:block" tabIndex={0} role="group" aria-label={tr('Table, scrolls sideways')}>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-100">
                <th className="py-2 pr-3">{tr('Student')}</th>
                <th className="py-2 pr-3">{tr('Invoice')}</th>
                <th className="py-2 pr-3">{tr('Academic year')}</th>
                <th className="py-2 pr-3">{tr('Fees')}</th>
                <th className="py-2 pr-3 text-right">{tr('Original')}</th>
                <th className="py-2 pr-3 text-right">{tr('Paid')}</th>
                <th className="py-2 pr-3 text-right">{tr('Balance')}</th>
                <th className="py-2 pr-3">{tr('Next due')}</th>
                <th className="py-2 pr-3">{tr('Status')}</th>
                <th className="py-2"><span className="sr-only">{tr('Actions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {loading && !data &&
                [0, 1, 2].map((k) => (
                  <tr key={k} className="border-b border-slate-50">
                    <td colSpan={10} className="py-3"><div className="h-3 rounded bg-slate-100 animate-pulse" /></td>
                  </tr>
                ))}
              {!loading && invoices.length === 0 && !error && (
                <tr><td colSpan={10} className="py-6 text-center text-slate-500">{tr('No fees billed yet.')}</td></tr>
              )}
              {invoices.map((inv) => (
                <tr key={inv.invoiceId} className="border-b border-slate-50 align-top">
                  <td className="py-2.5 pr-3">
                    <div className="font-semibold text-slate-800">{inv.studentName}</div>
                    <div className="text-[10px] text-slate-500">{inv.studentCode}</div>
                  </td>
                  <td className="py-2.5 pr-3 whitespace-nowrap font-mono text-[11px]">{inv.invoiceNumber}</td>
                  <td className="py-2.5 pr-3">{tr(inv.academicYear) ?? '—'}</td>
                  <td className="py-2.5 pr-3 min-w-[190px] max-w-[260px]">
                    {(inv.lines ?? []).length > 0 ? (
                      <ul className="space-y-1" data-testid="invoice-fee-lines">
                        {(inv.lines ?? []).map((l, i) => (
                          <li key={i}>
                            <span className="font-semibold text-slate-800">{tr(l.description)}</span>
                            <span className="text-slate-500">
                              {l.category && l.category !== l.description && !['DocumentProcessing', 'TranscriptProcessing'].includes(l.category) ? ` · ${tr(l.category)}` : ''} · {tr(etb(l.amountEtb))}
                              {l.dueDate ? tr(' · due {0}', [l.dueDate]) : ''}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      tr(inv.description)
                    )}
                    {inv.purpose && (
                      <span className="ml-1 inline-block rounded border border-indigo-200 bg-indigo-50 px-1.5 text-[10px] font-semibold text-indigo-800">
                        {tr(inv.purpose)}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">
                    {tr(etb(inv.originalAmountEtb))}
                    {(inv.discountEtb ?? 0) > 0 && (
                      <div className="text-[10px] text-violet-700">{tr('discount −{0}', [etb(inv.discountEtb ?? 0)])}</div>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{tr(etb(inv.amountPaidEtb))}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums font-bold">{tr(etb(inv.remainingEtb))}</td>
                  <td className="py-2.5 pr-3 whitespace-nowrap">
                    {(() => {
                      const next = inv.remainingEtb > 0 ? inv.openPeriods?.[0] : undefined;
                      if (!next) return '—';
                      const overdue = next.dueDate < new Date().toISOString().slice(0, 10);
                      return (
                        <span className={overdue ? 'text-rose-700 font-semibold' : ''}>
                          {next.dueDate}
                          {overdue ? tr(' · overdue') : ''}
                          <span className="block text-[10px] text-slate-500 font-normal">{tr(etb(next.remainingEtb))}</span>
                        </span>
                      );
                    })()}
                  </td>
                  <td className="py-2.5 pr-3">
                    {statusBadge(tr, inv.status)}
                    {inv.openAttempt && inv.remainingEtb > 0 && (
                      <div className="mt-1 text-[10px] text-amber-700 flex items-center gap-1"><Clock className="w-3 h-3" />{' '}{tr('Payment being confirmed')}</div>
                    )}
                  </td>
                  <td className="py-2.5 text-right">
                    {inv.remainingEtb > 0 && online?.available && (
                      <Button className="h-7 whitespace-nowrap text-[11px] font-bold bg-stitch-primary text-white hover:bg-stitch-primary-700" onClick={() => openPay(inv)}>
                        {inv.openAttempt ? tr('Continue payment') : tr('Pay now')}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-5 sm:p-6 rounded-2xl border border-stitch-border bg-white shadow-xs space-y-3">
        <h2 className="text-base font-bold text-slate-900 font-heading flex items-center gap-2">
          <Receipt className="w-4 h-4 text-stitch-primary" />{' '}{tr('Payment history')}
        </h2>
        <div className="overflow-x-auto" tabIndex={0} role="group" aria-label={tr('Table, scrolls sideways')}>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-100">
                <th className="py-2 pr-3">{tr('Date')}</th>
                <th className="py-2 pr-3">{tr('Invoice')}</th>
                <th className="py-2 pr-3">{tr('Reference')}</th>
                <th className="py-2 pr-3">{tr('Method')}</th>
                <th className="py-2 pr-3 text-right">{tr('Amount')}</th>
                <th className="py-2 pr-3">{tr('Status')}</th>
                <th className="py-2">{tr('Receipt')}</th>
              </tr>
            </thead>
            <tbody>
              {(data?.payments ?? []).length === 0 && (
                <tr><td colSpan={7} className="py-5 text-center text-slate-500">{loading && !data ? tr('Loading…') : tr('No payments recorded yet.')}</td></tr>
              )}
              {(data?.payments ?? []).map((p) => (
                <tr key={p.paymentId} className="border-b border-slate-50">
                  <td className="py-2 pr-3">{tr(new Date(p.createdAt).toLocaleDateString())}</td>
                  <td className="py-2 pr-3 whitespace-nowrap font-mono text-[11px]">{p.invoiceNumber ?? '—'}</td>
                  <td className="py-2 pr-3 font-mono text-[11px]">{p.transactionReference ?? '—'}</td>
                  <td className="py-2 pr-3">{p.provider === 'chapa' ? paidWithChapa(p.paymentMethod) : (tr(PROVIDER_LABEL[p.provider]) ?? p.provider)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{tr(etb(p.amountEtb))}</td>
                  <td className="py-2 pr-3">{statusBadge(tr, p.status, p.verified)}</td>
                  <td className="py-2 font-mono text-[11px]">
                    {p.receiptNumber && p.receiptId ? (
                      <a href={`/payments/receipts/${p.receiptId}`} className="text-stitch-primary underline hover:no-underline">{p.receiptNumber}</a>
                    ) : (
                      p.receiptNumber ?? '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-label={tr('Pay invoice {0}', [selected.invoiceNumber])} data-dialog>
          <Card className="w-full max-w-md max-h-[calc(100vh-2rem)] overflow-y-auto p-6 rounded-2xl bg-white space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">{tr('Pay invoice {0}', [selected.invoiceNumber])}</h3>
              <p className="text-xs text-slate-500 mt-1">
                {selected.studentName} · {selected.studentCode} · {tr(selected.description)}
              </p>
              <p className="mt-2">{statusBadge(tr, selected.status)}</p>
            </div>
            {(selected.lines ?? []).length > 0 && (
              <ul className="text-[11px] text-slate-600 border border-slate-100 rounded-lg divide-y divide-slate-100">
                {(selected.lines ?? []).map((l, i) => (
                  <li key={i} className="px-2.5 py-1 flex justify-between">
                    <span>{tr(l.description)}</span>
                    <span className="tabular-nums">{tr(etb(l.amountEtb))}</span>
                  </li>
                ))}
              </ul>
            )}
            {(selected.openPeriods ?? []).length > 1 && (
              <fieldset className="min-w-0 space-y-1.5 text-xs">
                <legend className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">{tr('How much to pay')}</legend>
                <label className="flex items-center gap-2">
                  <input type="radio" name="pay-scope" checked={periods === 0} onChange={() => setPeriods(0)} />
                  {tr('Whole balance ·')}{' '}<strong className="tabular-nums">{tr(etb(selected.remainingEtb))}</strong>
                </label>
                <label className="flex flex-wrap items-center gap-2">
                  <input type="radio" name="pay-scope" checked={periods > 0} onChange={() => setPeriods(1)} />
                  {tr('Next')}
                  <select
                    aria-label={tr('Number of periods to pay')}
                    className="min-w-0 max-w-full border border-slate-200 rounded px-1 py-0.5"
                    value={periods || 1}
                    onChange={(e) => setPeriods(Number(e.target.value))}
                  >
                    {(selected.openPeriods ?? []).slice(0, -1).map((p, i) => (
                      <option key={p.periodNo} value={i + 1}>
                        {tr('{0} period{1} (to {2})', [i + 1, i ? 's' : '', tr(p.label)])}
                      </option>
                    ))}
                  </select>
                  · <strong className="tabular-nums">{tr(etb(periodsAmount(selected, periods || 1)))}</strong>
                </label>
              </fieldset>
            )}
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs flex justify-between">
              <span>{tr('Amount to pay now')}</span>
              <strong className="tabular-nums">{tr(etb(periods > 0 ? periodsAmount(selected, periods) : selected.remainingEtb))}</strong>
            </div>
            {checkout.error && (
              <div className="text-xs bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-2.5 flex gap-2" role="alert">
                <XCircle className="w-4 h-4 shrink-0" /> {checkout.error}
              </div>
            )}
            <PayWithChapaButton
              amount={tr(etb(periods > 0 ? periodsAmount(selected, periods) : selected.remainingEtb))}
              busy={checkout.startingKey !== null}
              resume={!!selected.openAttempt}
              onClick={() => void pay()}
            />
            <SecuredByChapa />
            <Button variant="outline" className="w-full text-xs" disabled={checkout.startingKey !== null} onClick={() => setSelected(null)}>
              {tr('Cancel')}
            </Button>
          </Card>
        </div>
      )}
    </div>
  );
}
