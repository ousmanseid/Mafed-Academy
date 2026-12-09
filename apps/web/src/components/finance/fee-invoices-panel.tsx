'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle, Clock, CreditCard, Loader2, Receipt, XCircle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';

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
export function FeeInvoicesPanel({ studentId, payerLabel }: { studentId?: string; payerLabel?: string }) {
  const [data, setData] = useState<InvoicesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<PayableInvoice | null>(null);
  const [method, setMethod] = useState<string>('');
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  /** 0 = whole balance; N = the first N unpaid periods. */
  const [periods, setPeriods] = useState(0);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const qs = studentId ? `?studentId=${encodeURIComponent(studentId)}` : '';
      const res = await fetch(`/api/v1/finance/chapa/invoices${qs}`, { credentials: 'include', cache: 'no-store' });
      const body = await res.json().catch(() => null);
      if (id !== requestId.current) return; // a newer request (e.g. ward switch) superseded this one
      if (!res.ok) {
        setError(body?.error?.message || body?.message || 'Unable to load fee invoices.');
        return;
      }
      setData(unwrap(body) as InvoicesResponse);
      setError(null);
    } catch {
      if (id === requestId.current) setError('Unable to reach the server. Check your connection and try again.');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  useRealtimeSync(['finance'], () => void load());

  const openPay = (inv: PayableInvoice) => {
    setSelected(inv);
    setPayError(null);
    setMethod(data?.onlinePayment.methods[0]?.slug ?? '');
    // Continuing an open checkout: keep its amount, so the same TEST transaction is reused.
    const open = inv.openPeriods ?? [];
    let n = 0;
    if (inv.openAttempt?.amountEtb !== undefined && inv.openAttempt.amountEtb < inv.remainingEtb) {
      for (let i = 1; i < open.length; i++) if (periodsAmount(inv, i) === round2(inv.openAttempt.amountEtb)) n = i;
    }
    setPeriods(n);
  };

  const startCheckout = async () => {
    if (!selected || paying) return;
    setPaying(true);
    setPayError(null);
    // Opened synchronously in the click so browsers allow it; used only when Chapa cannot redirect
    // back to this site (no public HTTPS return URL, e.g. local development).
    const checkoutTab = typeof window !== 'undefined' ? window.open('', '_blank') : null;
    try {
      const res = await fetch('/api/v1/finance/chapa/checkout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        // No amount is sent: the server charges the balance, or the first N unpaid periods.
        body: JSON.stringify({ invoiceId: selected.invoiceId, method: method || undefined, periods: periods > 0 ? periods : undefined }),
      });
      const body = await res.json().catch(() => null);
      const out = unwrap(body);
      if (!res.ok || typeof out?.checkoutUrl !== 'string') {
        checkoutTab?.close();
        setPayError(body?.error?.message || body?.message || 'The payment could not be started.');
        setPaying(false);
        return;
      }
      const statusPage = `/payments/chapa/return?ref=${encodeURIComponent(out.txRef)}`;
      if (out.returnsToSite === false && checkoutTab) {
        // Chapa TEST checkout in the new tab; this tab shows the server-verified status.
        checkoutTab.location.href = out.checkoutUrl;
        window.location.assign(statusPage);
        return;
      }
      checkoutTab?.close();
      // Leave for Chapa's hosted checkout; the return page verifies the result with the server.
      window.location.assign(out.checkoutUrl);
    } catch {
      checkoutTab?.close();
      setPayError('Unable to reach the server. Nothing was charged.');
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
                <span>
                  Chapa TEST payment: <strong>{online.methods.map((m) => m.name).join(', ')}</strong>
                  <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold" title="Chapa sandbox: no real money is charged">TEST PAYMENT · no real money</span>
                </span>
              ) : (
                <span>Online payment is not available right now. Pay at the Finance Office.</span>
              )}
            </div>
          )}
        </div>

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
                <tr><td colSpan={10} className="py-6 text-center text-slate-500">No fees have been billed yet. Fees appear here as soon as the School Director approves them.</td></tr>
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
                      <div className="mt-1 text-[10px] text-amber-700 flex items-center gap-1"><Clock className="w-3 h-3" /> Payment awaiting confirmation</div>
                    )}
                  </td>
                  <td className="py-2.5 text-right">
                    {inv.remainingEtb > 0 && online?.available && (
                      <Button className="h-7 text-[11px] font-bold bg-stitch-primary text-white hover:bg-stitch-primary-700" onClick={() => openPay(inv)}>
                        {inv.openAttempt ? 'Continue TEST payment' : 'Pay with Chapa (TEST)'}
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
                  <td className="py-2 pr-3">{p.provider === 'chapa' ? `Chapa${p.paymentMethod ? ` · ${p.paymentMethod}` : ''}` : p.provider}</td>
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
              <div className="mb-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                <strong>TEST PAYMENT (Chapa sandbox).</strong> No real money is charged. On Chapa&apos;s test page use a{' '}
                <a className="underline" href="https://docs.chapa.global/docs/v2/testing/testing-mobile" target="_blank" rel="noreferrer">Chapa test phone number</a>
                , for example 251900000000 for a successful payment.
              </div>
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
              {(online?.methods ?? []).map((m) => (
                <label key={m.slug} className={`flex items-center gap-2.5 p-2.5 rounded-lg border cursor-pointer text-xs ${method === m.slug ? 'border-stitch-primary bg-stitch-primary/5' : 'border-slate-200'}`}>
                  <input type="radio" name="chapa-method" value={m.slug} checked={method === m.slug} onChange={() => setMethod(m.slug)} />
                  <span className="font-semibold">{m.name}</span>
                </label>
              ))}
            </fieldset>
            <p className="text-[11px] text-slate-500">
              You will complete the test payment on Chapa&apos;s sandbox page. The invoice is updated only after the school verifies the transaction with Chapa.
            </p>
            {payError && <div className="text-xs bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-2.5 flex gap-2"><XCircle className="w-4 h-4 shrink-0" /> {payError}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" className="text-xs" disabled={paying} onClick={() => setSelected(null)}>Cancel</Button>
              <Button className="text-xs font-bold bg-stitch-primary text-white hover:bg-stitch-primary-700" disabled={paying || !method} onClick={() => void startCheckout()}>
                {paying ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Opening Chapa…</> : <><CheckCircle className="w-3.5 h-3.5 mr-1.5" /> Continue to Chapa TEST checkout</>}
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
