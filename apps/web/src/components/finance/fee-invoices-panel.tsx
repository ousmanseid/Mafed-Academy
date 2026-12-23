'use client';

import { showThenRefresh } from '@/lib/client-cache';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle, Clock, CreditCard, Loader2, Receipt, XCircle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { checkChapaPayment, closeCheckoutTab, goToChapaCheckout, openCheckoutTab, startChapaCheckout } from '@/lib/chapa-checkout';
import { ChapaPaymentStatus, useChapaPaymentTracker } from '@/components/finance/chapa-payment-tracker';
import { PaymentMethodLogo, PaymentMethodPicker, SecuredByChapa, paymentMethodLabel } from '@/components/finance/payment-provider-logos';
import { toast } from '@/lib/toast';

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

interface ChapaMethod {
  slug: string;
  name: string;
  logo: string | null;
}

interface InvoicesResponse {
  onlinePayment: { available: boolean; mode: 'test'; methods: ChapaMethod[] };
  invoices: PayableInvoice[];
  payments: PaymentHistoryRow[];
}

const etb = (n: number) => `${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;

const unwrap = (body: any) => (body && typeof body === 'object' && 'data' in body && !('invoices' in body) ? body.data : body);

function statusBadge(status: string, verified?: boolean) {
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
  return <span className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wide ${tone}`}>{label}</span>;
}

/**
 * Outstanding fee invoices from PostgreSQL with online payment through Chapa hosted checkout.
 * The browser never sends an amount: the API charges the invoice's remaining balance, and an
 * invoice is only marked paid after the API has verified the transaction with Chapa.
 */
const invoicesUrl = (studentId?: string) =>
  `/api/v1/finance/chapa/invoices${studentId ? `?studentId=${encodeURIComponent(studentId)}` : ''}`;

export function FeeInvoicesPanel({ studentId, payerLabel }: { studentId?: string; payerLabel?: string }) {
  const [data, setData] = useState<InvoicesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<PayableInvoice | null>(null);
  const [method, setMethod] = useState<string>('');
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  /** The payment reference once the server has created the attempt (shown while leaving for Chapa). */
  const [startedRef, setStartedRef] = useState<string | null>(null);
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
      if (id === requestId.current) setError('Unable to reach the server. Check your connection and try again.');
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
  const tracker = useChapaPaymentTracker({ scope: `fees:${studentId ?? 'me'}`, statusUrl, onFinal: () => void load() });

  // Back from Chapa without its redirect (no public return address): check each open payment with Chapa once,
  // then reload, so a completed payment shows as paid without waiting for the background check.
  const checkedRefs = useRef(new Set<string>());
  useEffect(() => {
    const refs = (data?.invoices ?? [])
      .map((i) => i.openAttempt?.txRef)
      .filter((r): r is string => !!r && !checkedRefs.current.has(r));
    if (refs.length === 0) return;
    refs.forEach((r) => checkedRefs.current.add(r));
    void Promise.all(refs.map((r) => checkChapaPayment(`/api/v1/finance/chapa/transactions/${encodeURIComponent(r)}`))).then((statuses) => {
      if (statuses.some((st) => st && st !== 'Pending' && st !== 'Initiated')) void load();
    });
  }, [data, load]);

  const openPay = (inv: PayableInvoice) => {
    setSelected(inv);
    setPayError(null);
    setMethod(data?.onlinePayment.methods[0]?.slug ?? '');
    // Continuing an open checkout: keep its amount, so the same transaction is reused.
    const open = inv.openPeriods ?? [];
    let n = 0;
    if (inv.openAttempt?.amountEtb !== undefined && inv.openAttempt.amountEtb < inv.remainingEtb) {
      for (let i = 1; i < open.length; i++) if (periodsAmount(inv, i) === round2(inv.openAttempt.amountEtb)) n = i;
    }
    setPeriods(n);
  };

  const startCheckout = async () => {
    if (!selected || paying) return;
    // Opened inside the click, before any await, so the browser does not block it as a pop-up.
    const tab = openCheckoutTab();
    setPaying(true);
    setPayError(null);
    setStartedRef(null);
    try {
      // No amount is sent: the server charges the balance, or the first N unpaid periods.
      const out = await startChapaCheckout('/api/v1/finance/chapa/checkout', {
        invoiceId: selected.invoiceId,
        method: method || undefined,
        periods: periods > 0 ? periods : undefined,
      });
      setStartedRef(out.txRef);
      const opened = goToChapaCheckout(out, tab);
      tracker.track(out.txRef, out.checkoutUrl, opened);
      setSelected(null);
      setPaying(false);
      void load();
    } catch (e: any) {
      closeCheckoutTab(tab);
      const msg = e?.message || 'The payment could not be started.';
      setPayError(msg);
      toast.error('Payment could not be started', { description: msg });
      setPaying(false);
    }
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
              <CreditCard className="w-4 h-4 text-stitch-primary" /> Fee invoices {payerLabel ? `· ${payerLabel}` : ''}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {loading && !data
                ? 'Loading invoices…'
                : `${outstanding.length} outstanding · ${etb(totalDue)} due`}
            </p>
          </div>
          {online && (
            <div className="text-[11px] text-slate-600">
              {online.available ? (
                <span className="flex flex-wrap items-center gap-1.5">
                  Pay online with Chapa:
                  {online.methods.map((m) => (
                    <span key={m.slug} title={paymentMethodLabel(m.slug, m.name)}>
                      <PaymentMethodLogo slug={m.slug} name={m.name} logo={m.logo} size="sm" />
                    </span>
                  ))}
                </span>
              ) : (
                <span>Online payment is not available right now. Pay at the Finance Office.</span>
              )}
            </div>
          )}
        </div>

        <ChapaPaymentStatus tracked={tracker.tracked} onCheckNow={() => void tracker.checkNow()} onClose={tracker.clear} />

        {error && (
          <div className="flex items-center justify-between gap-3 text-xs bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-3">
            <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4" /> {error}</span>
            <Button variant="outline" className="text-xs h-7" onClick={() => { setLoading(true); void load(); }}>Retry</Button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-100">
                <th className="py-2 pr-3">Student</th>
                <th className="py-2 pr-3">Invoice</th>
                <th className="py-2 pr-3">Academic year</th>
                <th className="py-2 pr-3">Fees</th>
                <th className="py-2 pr-3 text-right">Original</th>
                <th className="py-2 pr-3 text-right">Paid</th>
                <th className="py-2 pr-3 text-right">Balance</th>
                <th className="py-2 pr-3">Next due</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2" />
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
                <tr><td colSpan={10} className="py-6 text-center text-slate-500">No fees billed yet.</td></tr>
              )}
              {invoices.map((inv) => (
                <tr key={inv.invoiceId} className="border-b border-slate-50 align-top">
                  <td className="py-2.5 pr-3">
                    <div className="font-semibold text-slate-800">{inv.studentName}</div>
                    <div className="text-[10px] text-slate-500">{inv.studentCode}</div>
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[11px]">{inv.invoiceNumber}</td>
                  <td className="py-2.5 pr-3">{inv.academicYear ?? '—'}</td>
                  <td className="py-2.5 pr-3 max-w-[260px]">
                    {(inv.lines ?? []).length > 0 ? (
                      <ul className="space-y-1" data-testid="invoice-fee-lines">
                        {(inv.lines ?? []).map((l, i) => (
                          <li key={i}>
                            <span className="font-semibold text-slate-800">{l.description}</span>
                            <span className="text-slate-500">
                              {l.category && l.category !== l.description ? ` · ${l.category}` : ''} · {etb(l.amountEtb)}
                              {l.dueDate ? ` · due ${l.dueDate}` : ''}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      inv.description
                    )}
                    {inv.purpose && (
                      <span className="ml-1 inline-block rounded border border-indigo-200 bg-indigo-50 px-1.5 text-[10px] font-semibold text-indigo-800">
                        {inv.purpose}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">
                    {etb(inv.originalAmountEtb)}
                    {(inv.discountEtb ?? 0) > 0 && (
                      <div className="text-[10px] text-violet-700">discount −{etb(inv.discountEtb ?? 0)}</div>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{etb(inv.amountPaidEtb)}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums font-bold">{etb(inv.remainingEtb)}</td>
                  <td className="py-2.5 pr-3 whitespace-nowrap">
                    {(() => {
                      const next = inv.remainingEtb > 0 ? inv.openPeriods?.[0] : undefined;
                      if (!next) return '—';
                      const overdue = next.dueDate < new Date().toISOString().slice(0, 10);
                      return (
                        <span className={overdue ? 'text-rose-700 font-semibold' : ''}>
                          {next.dueDate}
                          {overdue ? ' · overdue' : ''}
                          <span className="block text-[10px] text-slate-500 font-normal">{etb(next.remainingEtb)}</span>
                        </span>
                      );
                    })()}
                  </td>
                  <td className="py-2.5 pr-3">
                    {statusBadge(inv.status)}
                    {inv.openAttempt && inv.remainingEtb > 0 && (
                      <div className="mt-1 text-[10px] text-amber-700 flex items-center gap-1"><Clock className="w-3 h-3" /> Payment being confirmed</div>
                    )}
                  </td>
                  <td className="py-2.5 text-right">
                    {inv.remainingEtb > 0 && online?.available && (
                      <Button className="h-7 text-[11px] font-bold bg-stitch-primary text-white hover:bg-stitch-primary-700" onClick={() => openPay(inv)}>
                        {inv.openAttempt ? 'Continue payment' : 'Pay now'}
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
          <Receipt className="w-4 h-4 text-stitch-primary" /> Payment history
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-100">
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Invoice</th>
                <th className="py-2 pr-3">Reference</th>
                <th className="py-2 pr-3">Method</th>
                <th className="py-2 pr-3 text-right">Amount</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Receipt</th>
              </tr>
            </thead>
            <tbody>
              {(data?.payments ?? []).length === 0 && (
                <tr><td colSpan={7} className="py-5 text-center text-slate-500">{loading && !data ? 'Loading…' : 'No payments recorded yet.'}</td></tr>
              )}
              {(data?.payments ?? []).map((p) => (
                <tr key={p.paymentId} className="border-b border-slate-50">
                  <td className="py-2 pr-3">{new Date(p.createdAt).toLocaleDateString()}</td>
                  <td className="py-2 pr-3 font-mono text-[11px]">{p.invoiceNumber ?? '—'}</td>
                  <td className="py-2 pr-3 font-mono text-[11px]">{p.transactionReference ?? '—'}</td>
                  <td className="py-2 pr-3">{p.provider === 'chapa' ? `Chapa${p.paymentMethod ? ` · ${paymentMethodLabel(p.paymentMethod)}` : ''}` : p.provider}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{etb(p.amountEtb)}</td>
                  <td className="py-2 pr-3">{statusBadge(p.status, p.verified)}</td>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true">
          <Card className="w-full max-w-md p-6 rounded-2xl bg-white space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Pay invoice {selected.invoiceNumber}</h3>
              <p className="text-xs text-slate-500 mt-1">{selected.studentName} · {selected.description}</p>
            </div>
            {(selected.lines ?? []).length > 0 && (
              <ul className="text-[11px] text-slate-600 border border-slate-100 rounded-lg divide-y divide-slate-100">
                {(selected.lines ?? []).map((l, i) => (
                  <li key={i} className="px-2.5 py-1 flex justify-between">
                    <span>{l.description}</span>
                    <span className="tabular-nums">{etb(l.amountEtb)}</span>
                  </li>
                ))}
              </ul>
            )}
            {(selected.openPeriods ?? []).length > 1 && (
              <fieldset className="space-y-1.5 text-xs">
                <legend className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">How much to pay</legend>
                <label className="flex items-center gap-2">
                  <input type="radio" name="pay-scope" checked={periods === 0} onChange={() => setPeriods(0)} />
                  Whole balance · <strong className="tabular-nums">{etb(selected.remainingEtb)}</strong>
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="pay-scope" checked={periods > 0} onChange={() => setPeriods(1)} />
                  Next
                  <select
                    aria-label="Number of periods to pay"
                    className="border border-slate-200 rounded px-1 py-0.5"
                    value={periods || 1}
                    onChange={(e) => setPeriods(Number(e.target.value))}
                  >
                    {(selected.openPeriods ?? []).slice(0, -1).map((p, i) => (
                      <option key={p.periodNo} value={i + 1}>
                        {i + 1} period{i ? 's' : ''} (to {p.label})
                      </option>
                    ))}
                  </select>
                  · <strong className="tabular-nums">{etb(periodsAmount(selected, periods || 1))}</strong>
                </label>
              </fieldset>
            )}
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs flex justify-between">
              <span>Amount to pay now</span>
              <strong className="tabular-nums">{etb(periods > 0 ? periodsAmount(selected, periods) : selected.remainingEtb)}</strong>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Payment method</legend>
              <PaymentMethodPicker methods={online?.methods ?? []} value={method} onChange={setMethod} />
            </fieldset>
            <SecuredByChapa />
            <p className="text-[11px] text-slate-500">Chapa opens in a new tab. This page stays open and the invoice updates once Chapa confirms the payment.</p>
            {paying && (
              <div className="text-xs bg-sky-50 border border-sky-200 text-sky-900 rounded-lg p-2.5 flex gap-2" role="status" aria-live="polite">
                <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                <span>{startedRef ? 'Opening Chapa checkout…' : 'Starting payment…'}</span>
              </div>
            )}
            {payError && <div className="text-xs bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-2.5 flex gap-2"><XCircle className="w-4 h-4 shrink-0" /> {payError}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" className="text-xs" disabled={paying} onClick={() => setSelected(null)}>Cancel</Button>
              <Button className="text-xs font-bold bg-stitch-primary text-white hover:bg-stitch-primary-700" disabled={paying || !method} onClick={() => void startCheckout()}>
                {paying ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> {startedRef ? 'Opening Chapa…' : 'Starting payment…'}</> : <><CheckCircle className="w-3.5 h-3.5 mr-1.5" /> Pay now</>}
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
