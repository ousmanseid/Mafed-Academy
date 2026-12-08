'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, RefreshCw, Search, FilePlus2, X, Layers } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import {
  billingGet,
  billingPost,
  ETB,
  INVOICE_STATUS_LABEL,
  INVOICE_STATUS_STYLE,
  INVOICE_KIND_LABEL,
  type BillingReference,
  type BillingSummary,
  type InvoiceDetail,
  type InvoiceRow,
  type ManualPaymentResult,
} from '@/components/finance/billing-client';

interface EnrollmentRow {
  studentEnrollmentId: string;
  studentCode: string;
  studentName: string;
  grade: string | null;
  enrollmentStatus: string;
  invoiceCount: number;
  outstandingEtb: number;
}

interface AssignableFees {
  studentEnrollmentId: string;
  studentCode: string;
  studentName: string;
  grade: string | null;
  academicYear: string | null;
  billable: boolean;
  feeVersion: { id: string; name: string; versionNo: number; periodCount: number } | null;
  fees: Array<{
    feeItemId: string;
    label: string;
    amountEtb: number;
    annualAmountEtb: number;
    isRecurringPeriodized: boolean;
    alreadyInvoiced: boolean;
    invoiceNumber: string | null;
  }>;
}

type Msg = { tone: 'ok' | 'error'; text: string } | null;

function Notice({ msg, onClose }: { msg: Msg; onClose: () => void }) {
  if (!msg) return null;
  return (
    <div
      role={msg.tone === 'error' ? 'alert' : 'status'}
      className={`p-3 rounded-xl text-xs font-semibold border flex items-start justify-between gap-3 ${
        msg.tone === 'error' ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
      }`}
    >
      <span>{msg.text}</span>
      <button type="button" onClick={onClose} aria-label="Dismiss" className="opacity-60 hover:opacity-100">
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  return (
    <Badge className={`${INVOICE_STATUS_STYLE[status] ?? INVOICE_STATUS_STYLE.Issued} text-[10px]`}>
      {INVOICE_STATUS_LABEL[status] ?? status}
    </Badge>
  );
}

/** Fee assignment for one enrollment: fees and amounts come from the approved tariff only. */
function AssignFees({ yearId, onDone }: { yearId: string; onDone: (msg: string) => void }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<EnrollmentRow[]>([]);
  const [searching, setSearching] = useState(false);
  const [fees, setFees] = useState<AssignableFees | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [discount, setDiscount] = useState({ kind: 'None', amountEtb: '', reason: '' });
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);

  const search = useCallback(async () => {
    setSearching(true);
    try {
      const r = await billingGet<{ rows: EnrollmentRow[] }>('enrollments', { academicYearId: yearId, q: q.trim(), take: 25 });
      setRows(r.rows);
    } catch (e: any) {
      setMsg({ tone: 'error', text: e.message });
    } finally {
      setSearching(false);
    }
  }, [q, yearId]);

  useEffect(() => {
    if (yearId) void search();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yearId]);

  const open = async (id: string) => {
    setMsg(null);
    setPicked(new Set());
    setDiscount({ kind: 'None', amountEtb: '', reason: '' });
    try {
      const f = await billingGet<AssignableFees>(`enrollments/${id}/fees`);
      setFees(f);
      setPicked(new Set(f.fees.filter((x) => !x.alreadyInvoiced).map((x) => x.feeItemId)));
    } catch (e: any) {
      setMsg({ tone: 'error', text: e.message });
    }
  };

  const selectedTotal = fees ? fees.fees.filter((f) => picked.has(f.feeItemId)).reduce((s, f) => s + f.annualAmountEtb, 0) : 0;

  const assign = async () => {
    if (!fees) return;
    setBusy(true);
    setMsg(null);
    try {
      const out = await billingPost<{ invoiceNumber: string }>('assign', {
        studentEnrollmentId: fees.studentEnrollmentId,
        feeItemIds: [...picked],
        discount:
          discount.kind !== 'None' && Number(discount.amountEtb) > 0
            ? { kind: discount.kind, amountEtb: Number(discount.amountEtb), reason: discount.reason }
            : undefined,
      });
      onDone(`Invoice ${out.invoiceNumber} issued to ${fees.studentName} (${fees.studentCode}).`);
      await open(fees.studentEnrollmentId);
      await search();
    } catch (e: any) {
      setMsg({ tone: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5 border-slate-200 bg-white space-y-4">
      <div className="flex items-center gap-2">
        <FilePlus2 className="w-4 h-4 text-slate-700" />
        <h2 className="text-base font-bold text-slate-900">Assign fees to a student</h2>
      </div>
      <Notice msg={msg} onClose={() => setMsg(null)} />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void search();
            }}
            className="flex gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Student name or code"
                aria-label="Search enrolled students"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <Button type="submit" size="sm" variant="outline" className="text-xs" disabled={searching}>
              Search
            </Button>
          </form>
          <div className="mt-3 max-h-80 overflow-y-auto border border-slate-100 rounded-lg divide-y divide-slate-100">
            {rows.length === 0 ? (
              <p className="p-4 text-xs text-slate-400 text-center">{searching ? 'Searching...' : 'No enrolled students found.'}</p>
            ) : (
              rows.map((r) => (
                <button
                  type="button"
                  key={r.studentEnrollmentId}
                  onClick={() => void open(r.studentEnrollmentId)}
                  className={`w-full text-left px-3 py-2 text-xs hover:bg-slate-50 flex justify-between gap-2 ${
                    fees?.studentEnrollmentId === r.studentEnrollmentId ? 'bg-slate-100' : ''
                  }`}
                >
                  <span>
                    <span className="font-semibold text-slate-900 block">{r.studentName || r.studentCode}</span>
                    <span className="text-[10px] text-slate-500">
                      {r.studentCode} · {r.grade} · {r.enrollmentStatus}
                    </span>
                  </span>
                  <span className="text-right text-[10px] text-slate-500">
                    {r.invoiceCount} invoice(s)
                    <span className="block font-mono text-slate-800">{ETB(r.outstandingEtb)} due</span>
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        <div>
          {!fees ? (
            <p className="text-xs text-slate-400 p-4 border border-dashed border-slate-200 rounded-lg">
              Select a student to see the fees of the approved tariff for their grade.
            </p>
          ) : (
            <div className="space-y-3">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {fees.studentName} <span className="font-mono text-xs text-slate-500">{fees.studentCode}</span>
                </p>
                <p className="text-xs text-slate-500">
                  {fees.academicYear} · {fees.grade} · tariff {fees.feeVersion ? `${fees.feeVersion.name} (v${fees.feeVersion.versionNo})` : 'none approved'}
                </p>
              </div>
              {!fees.feeVersion ? (
                <p className="text-xs text-amber-700">
                  No approved tariff for this academic year. <Link href="/finance/tariffs" className="underline">Propose one</Link>.
                </p>
              ) : (
                <>
                  <ul className="border border-slate-100 rounded-lg divide-y divide-slate-100">
                    {fees.fees.map((f) => (
                      <li key={f.feeItemId} className="px-3 py-2 flex items-center justify-between text-xs">
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            disabled={f.alreadyInvoiced}
                            checked={picked.has(f.feeItemId)}
                            onChange={(e) => {
                              const next = new Set(picked);
                              if (e.target.checked) next.add(f.feeItemId);
                              else next.delete(f.feeItemId);
                              setPicked(next);
                            }}
                          />
                          <span className={f.alreadyInvoiced ? 'text-slate-400' : 'text-slate-800 font-semibold'}>{f.label}</span>
                          {f.alreadyInvoiced && <span className="text-[10px] text-slate-400">already on {f.invoiceNumber}</span>}
                        </label>
                        <span className="font-mono text-slate-700">
                          {ETB(f.annualAmountEtb)}
                          {f.isRecurringPeriodized && (
                            <span className="block text-[10px] text-slate-400 text-right">
                              {ETB(f.amountEtb)} × {fees.feeVersion!.periodCount}
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <select
                      aria-label="Discount or exemption"
                      value={discount.kind}
                      onChange={(e) => setDiscount({ ...discount, kind: e.target.value })}
                      className="px-2 py-1.5 border border-slate-200 rounded-lg"
                    >
                      <option value="None">No discount</option>
                      <option value="Discount">Authorized discount</option>
                      <option value="Exemption">Exemption (waiver)</option>
                    </select>
                    {discount.kind !== 'None' && (
                      <>
                        <input
                          type="number"
                          min={0.01}
                          step={0.01}
                          placeholder="Amount ETB"
                          aria-label="Discount amount in ETB"
                          value={discount.amountEtb}
                          onChange={(e) => setDiscount({ ...discount, amountEtb: e.target.value })}
                          className="px-2 py-1.5 border border-slate-200 rounded-lg"
                        />
                        <input
                          placeholder="Reason / approval reference"
                          aria-label="Discount reason"
                          value={discount.reason}
                          onChange={(e) => setDiscount({ ...discount, reason: e.target.value })}
                          className="px-2 py-1.5 border border-slate-200 rounded-lg"
                        />
                      </>
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-600">
                      Invoice total <strong className="font-mono text-slate-900">{ETB(selectedTotal)}</strong>
                      {discount.kind !== 'None' && Number(discount.amountEtb) > 0 && (
                        <> · after {discount.kind.toLowerCase()} <strong className="font-mono">{ETB(selectedTotal - Number(discount.amountEtb))}</strong></>
                      )}
                    </span>
                    <Button size="sm" onClick={() => void assign()} disabled={busy || picked.size === 0 || !fees.billable}>
                      Issue invoice
                    </Button>
                  </div>
                  <p className="text-[10px] text-slate-400">
                    The server recomputes every amount from the approved tariff; a fee already invoiced to this student is never billed twice.
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

function InvoicePanel({ invoiceId, onClose, onChanged }: { invoiceId: string; onClose: () => void; onChanged: () => void }) {
  const [d, setD] = useState<InvoiceDetail | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [adj, setAdj] = useState({ type: 'Credit', amountEtb: '', reason: '' });
  const [cancelReason, setCancelReason] = useState('');
  const [manual, setManual] = useState({ provider: 'bank', providerReference: '', amountEtb: '', notes: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setD(await billingGet<InvoiceDetail>(`invoices/${invoiceId}`));
    } catch (e: any) {
      setMsg({ tone: 'error', text: e.message });
    }
  }, [invoiceId]);
  useEffect(() => {
    void load();
  }, [load]);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ tone: 'ok', text: ok });
      await load();
      onChanged();
    } catch (e: any) {
      setMsg({ tone: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30" role="dialog" aria-modal="true" aria-label="Invoice detail">
      <div className="w-full max-w-2xl h-full overflow-y-auto bg-white shadow-xl p-6 space-y-4">
        <div className="flex items-start justify-between">
          <div>
            <p className="font-mono text-xs text-slate-500">{d?.invoiceNumber}</p>
            <h2 className="text-lg font-bold text-slate-900">{d?.studentName}</h2>
            <p className="text-xs text-slate-500">
              {d?.studentCode} · {d?.grade} · {d?.academicYear} · {d?.tariff}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>
        <Notice msg={msg} onClose={() => setMsg(null)} />
        {d && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
              {[
                ['Original', d.originalAmountEtb],
                ['Discounts', d.discountEtb],
                ['Paid (verified)', d.amountPaidEtb],
                ['Outstanding', d.outstandingEtb],
              ].map(([k, v]) => (
                <div key={k as string} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <p className="text-slate-500">{k}</p>
                  <p className="font-mono font-bold text-slate-900">{ETB(v as number)}</p>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={d.status} />
              {d.pendingOnlinePayments > 0 && (
                <span className="text-[11px] text-amber-700">{d.pendingOnlinePayments} online TEST payment(s) pending verification (not revenue)</span>
              )}
            </div>

            <section>
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">Fees</h3>
              <ul className="text-xs divide-y divide-slate-100 border border-slate-100 rounded-lg">
                {d.lines.map((l, i) => (
                  <li key={i} className="px-3 py-1.5 flex justify-between">
                    <span>{l.description}</span>
                    <span className="font-mono">{ETB(l.amountEtb)}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section>
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">Periods</h3>
              <table className="w-full text-xs">
                <thead className="text-[10px] text-slate-500 uppercase">
                  <tr>
                    <th className="text-left py-1">Period</th>
                    <th className="text-left py-1">Due</th>
                    <th className="text-right py-1">Due amount</th>
                    <th className="text-right py-1">Paid</th>
                    <th className="text-right py-1">Remaining</th>
                    <th className="text-right py-1">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {d.obligations.map((o) => (
                    <tr key={o.id}>
                      <td className="py-1">{o.label}</td>
                      <td className="py-1">{String(o.dueDate).slice(0, 10)}</td>
                      <td className="py-1 text-right font-mono">{ETB(o.amountDueEtb)}</td>
                      <td className="py-1 text-right font-mono">{ETB(o.amountPaidEtb)}</td>
                      <td className="py-1 text-right font-mono">{ETB(o.remainingEtb)}</td>
                      <td className="py-1 text-right">{o.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section>
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">Payment history</h3>
              {d.payments.length === 0 ? (
                <p className="text-xs text-slate-400">No payments yet.</p>
              ) : (
                <ul className="text-xs divide-y divide-slate-100 border border-slate-100 rounded-lg">
                  {d.payments.map((p) => (
                    <li key={p.paymentId} className="px-3 py-2 flex justify-between gap-2">
                      <span>
                        <span className="font-semibold">{p.provider === 'chapa' ? 'Chapa' : p.provider}</span>
                        {p.testMode && <Badge className="ml-1 bg-amber-100 text-amber-900 border-amber-300 text-[9px]">TEST</Badge>}
                        <span className="block font-mono text-[10px] text-slate-500">{p.reference}</span>
                        {p.failureReason && <span className="block text-[10px] text-rose-600">{p.failureReason}</span>}
                      </span>
                      <span className="text-right">
                        <span className="font-mono block">{ETB(p.amountEtb)}</span>
                        <span className={`text-[10px] ${p.verified ? 'text-emerald-700' : p.status === 'Failed' ? 'text-rose-600' : 'text-amber-700'}`}>
                          {p.verified ? 'Verified' : p.status}
                        </span>
                        {p.receiptId && (
                          <Link href={`/payments/receipts/${p.receiptId}`} className="block text-[10px] underline text-slate-700">
                            {p.receiptNumber}
                          </Link>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {d.adjustments.length > 0 && (
              <section>
                <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">Adjustments</h3>
                <ul className="text-xs divide-y divide-slate-100 border border-slate-100 rounded-lg">
                  {d.adjustments.map((a) => (
                    <li key={a.id} className="px-3 py-1.5 flex justify-between gap-2">
                      <span>
                        {a.adjustmentType === 'Credit' ? 'Discount' : a.adjustmentType === 'Waiver' ? 'Exemption' : 'Charge'} · {a.reason}
                      </span>
                      <span className="font-mono">{ETB(a.amountEtb)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {d.status !== 'Cancelled' && d.outstandingEtb > 0 && (
              <section className="pt-2 border-t border-slate-100">
                <form
                  className="grid grid-cols-1 md:grid-cols-5 gap-2 text-xs items-end"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act(async () => {
                      const r = await billingPost<ManualPaymentResult>(`invoices/${invoiceId}/payments`, {
                        provider: manual.provider,
                        providerReference: manual.providerReference,
                        amountEtb: Number(manual.amountEtb),
                        notes: manual.notes || undefined,
                      });
                      setManual({ provider: 'bank', providerReference: '', amountEtb: '', notes: '' });
                      return r;
                    }, 'Payment recorded and receipt issued.');
                  }}
                >
                  <div className="md:col-span-5">
                    <p className="font-bold text-slate-700">Record a verified bank or mobile-money payment</p>
                    <p className="text-[10px] text-slate-500">
                      Only after checking the money arrived. Online (Chapa) payments are confirmed by the server with Chapa and are never recorded here.
                    </p>
                  </div>
                  <select value={manual.provider} onChange={(e) => setManual({ ...manual, provider: e.target.value })} className="px-2 py-1.5 border border-slate-200 rounded-lg" aria-label="Payment channel">
                    <option value="bank">Bank transfer / deposit</option>
                    <option value="telebirr">telebirr</option>
                    <option value="cbebirr">CBE Birr</option>
                    <option value="mpesa">M-Pesa</option>
                    <option value="cash">Cash at the Finance Office</option>
                  </select>
                  <input required minLength={3} maxLength={120} placeholder="Transaction reference" aria-label="Transaction reference" value={manual.providerReference} onChange={(e) => setManual({ ...manual, providerReference: e.target.value })} className="px-2 py-1.5 border border-slate-200 rounded-lg" />
                  <input required type="number" min={0.01} max={d.outstandingEtb} step={0.01} placeholder={`Amount (max ${d.outstandingEtb})`} aria-label="Amount received" value={manual.amountEtb} onChange={(e) => setManual({ ...manual, amountEtb: e.target.value })} className="px-2 py-1.5 border border-slate-200 rounded-lg" />
                  <input placeholder="Notes (optional)" aria-label="Payment notes" value={manual.notes} onChange={(e) => setManual({ ...manual, notes: e.target.value })} className="px-2 py-1.5 border border-slate-200 rounded-lg" />
                  <Button type="submit" size="sm" disabled={busy || d.pendingOnlinePayments > 0}>
                    Record payment
                  </Button>
                  {d.pendingOnlinePayments > 0 && (
                    <p className="md:col-span-5 text-[10px] text-amber-700">An online payment is open for this invoice; wait until it is confirmed or fails.</p>
                  )}
                </form>
              </section>
            )}

            {d.status !== 'Cancelled' && (
              <section className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <form
                  className="space-y-2 text-xs"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act(
                      () => billingPost('adjustments', { invoiceId, adjustmentType: adj.type, amountEtb: Number(adj.amountEtb), reason: adj.reason }),
                      'Adjustment recorded.',
                    );
                  }}
                >
                  <p className="font-bold text-slate-700">Discount, exemption or charge</p>
                  <select value={adj.type} onChange={(e) => setAdj({ ...adj, type: e.target.value })} className="w-full px-2 py-1.5 border border-slate-200 rounded-lg" aria-label="Adjustment type">
                    <option value="Credit">Discount</option>
                    <option value="Waiver">Exemption (waiver)</option>
                    <option value="Debit">Additional charge</option>
                  </select>
                  <input required type="number" min={0.01} step={0.01} placeholder="Amount ETB" aria-label="Adjustment amount" value={adj.amountEtb} onChange={(e) => setAdj({ ...adj, amountEtb: e.target.value })} className="w-full px-2 py-1.5 border border-slate-200 rounded-lg" />
                  <input required minLength={10} placeholder="Reason (at least 10 characters)" aria-label="Adjustment reason" value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} className="w-full px-2 py-1.5 border border-slate-200 rounded-lg" />
                  <Button type="submit" size="sm" variant="outline" disabled={busy}>
                    Record adjustment
                  </Button>
                </form>
                <form
                  className="space-y-2 text-xs"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act(() => billingPost(`invoices/${invoiceId}/cancel`, { reason: cancelReason }), 'Invoice cancelled.');
                  }}
                >
                  <p className="font-bold text-slate-700">Cancel a wrong invoice</p>
                  <p className="text-[10px] text-slate-500">Only possible while no money has been received or is being paid online.</p>
                  <input required minLength={10} placeholder="Reason (at least 10 characters)" aria-label="Cancellation reason" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} className="w-full px-2 py-1.5 border border-slate-200 rounded-lg" />
                  <Button type="submit" size="sm" variant="danger" disabled={busy || d.amountPaidEtb > 0}>
                    Cancel invoice
                  </Button>
                </form>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function StudentInvoicesPage() {
  const [ref, setRef] = useState<BillingReference | null>(null);
  const [yearId, setYearId] = useState('');
  const [gradeId, setGradeId] = useState('');
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<Msg>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = ref ?? (await billingGet<BillingReference>('reference'));
      if (!ref) setRef(r);
      const y = yearId || r.academicYears.find((a) => a.isCurrent)?.id || r.academicYears[0]?.id || '';
      if (!yearId && y) setYearId(y);
      const [list, s] = await Promise.all([
        billingGet<{ total: number; rows: InvoiceRow[] }>('invoices', { academicYearId: y, gradeId, status, q: q.trim(), take: 100 }),
        billingGet<BillingSummary>('summary', { academicYearId: y }),
      ]);
      setRows(list.rows);
      setTotal(list.total);
      setSummary(s);
    } catch (e: any) {
      setMsg({ tone: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, [ref, yearId, gradeId, status, q]);

  useEffect(() => {
    void load();
    // Reload when filters change; the search box reloads on submit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, yearId, gradeId, status]);
  useRealtimeSync(['finance'], () => void load());

  const bulk = async () => {
    const yearName = ref?.academicYears.find((y) => y.id === yearId)?.name;
    const gradeName = ref?.grades.find((g) => g.id === gradeId)?.name ?? 'all grades';
    if (!window.confirm(`Invoice every pending or active student of ${yearName} (${gradeName}) for the approved fees they have not been billed yet?`)) return;
    setBulkBusy(true);
    setMsg(null);
    try {
      const r = await billingPost<{ enrollments: number; invoicesCreated: number; alreadyInvoiced: number; failed: Array<{ reason: string }> }>(
        'generate',
        { academicYearId: yearId, gradeId: gradeId || undefined },
      );
      setMsg({
        tone: r.failed.length ? 'error' : 'ok',
        text: `${r.invoicesCreated} invoice(s) issued for ${r.enrollments} enrolled student(s); ${r.alreadyInvoiced} already fully billed${
          r.failed.length ? `; ${r.failed.length} failed: ${r.failed[0]?.reason ?? ''}` : ''
        }.`,
      });
      await load();
    } catch (e: any) {
      setMsg({ tone: 'error', text: e.message });
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/finance" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Back to finance">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">Student Invoices &amp; Billing</h1>
            <Badge variant="neutral" className="bg-blue-50 text-blue-900 border-blue-200 text-xs">
              UC-30 · IC-12
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">Assign approved fees to students, issue invoices and follow their balances.</p>
        </div>
        <div className="flex items-center gap-2">
          <select aria-label="Academic year" value={yearId} onChange={(e) => setYearId(e.target.value)} className="text-xs py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            {(ref?.academicYears ?? []).map((y) => (
              <option key={y.id} value={y.id}>
                {y.name}
              </option>
            ))}
          </select>
          <select aria-label="Grade" value={gradeId} onChange={(e) => setGradeId(e.target.value)} className="text-xs py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            <option value="">All grades</option>
            {(ref?.grades ?? []).map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
          <Button variant="outline" size="sm" onClick={() => void load()} className="text-xs">
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          <Button size="sm" className="text-xs" onClick={() => void bulk()} disabled={bulkBusy || !yearId}>
            <Layers className="w-3.5 h-3.5 mr-1" /> Bill all students
          </Button>
        </div>
      </div>

      <Notice msg={msg} onClose={() => setMsg(null)} />

      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          {[
            ['Invoices', String(summary.invoices.total - summary.invoices.cancelled)],
            ['Unpaid', String(summary.invoices.issued)],
            ['Partially paid', String(summary.invoices.partiallyPaid)],
            ['Paid', String(summary.invoices.paid)],
            ['Billed', ETB(summary.amounts.billedEtb)],
            ['Outstanding', ETB(summary.amounts.outstandingEtb)],
          ].map(([k, v]) => (
            <Card key={k} className="p-3 border-slate-200 bg-white">
              <p className="text-[11px] text-slate-500 font-semibold">{k}</p>
              <p className="text-base font-bold font-mono text-slate-900">{v}</p>
            </Card>
          ))}
        </div>
      )}

      {yearId && <AssignFees yearId={yearId} onDone={(text) => { setMsg({ tone: 'ok', text }); void load(); }} />}

      <Card className="p-5 border-slate-200 bg-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">Invoices ({total})</h2>
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void load();
            }}
          >
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Student, code or INV-..."
                aria-label="Search invoices"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg w-56"
              />
            </div>
            <select aria-label="Invoice status" value={status} onChange={(e) => setStatus(e.target.value)} className="text-xs py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg">
              <option value="">All statuses</option>
              <option value="Outstanding">Outstanding</option>
              <option value="Unpaid">Unpaid</option>
              <option value="PartiallyPaid">Partially paid</option>
              <option value="Paid">Paid</option>
              <option value="Waived">Exempted</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </form>
        </div>
        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Invoice</th>
                <th className="py-2.5 px-3">Student</th>
                <th className="py-2.5 px-3">Fees</th>
                <th className="py-2.5 px-3 text-right">Original</th>
                <th className="py-2.5 px-3 text-right">Paid</th>
                <th className="py-2.5 px-3 text-right">Outstanding</th>
                <th className="py-2.5 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    {loading ? 'Loading invoices...' : 'No invoices match.'}
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.invoiceId} className="hover:bg-slate-50/70 cursor-pointer" onClick={() => setOpen(r.invoiceId)}>
                    <td className="py-3 px-3">
                      <button type="button" className="font-mono font-bold text-slate-900 hover:underline" onClick={() => setOpen(r.invoiceId)}>
                        {r.invoiceNumber}
                      </button>
                      <span className="block text-[10px] text-slate-400">
                        {r.academicYear} · {String(r.issuedAt).slice(0, 10)}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-semibold text-slate-800 block">{r.studentName}</span>
                      <span className="text-[10px] text-slate-500">
                        {r.studentCode} · {r.grade}
                        {r.kind && r.kind !== 'Student' && (
                          <span className="ml-1 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {INVOICE_KIND_LABEL[r.kind] ?? r.kind}
                            {r.applicationStatus ? ` · ${r.applicationStatus}` : ''}
                            {r.returningCaseCode ? ` · ${r.returningCaseCode}` : ''}
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="py-3 px-3 max-w-[220px] truncate" title={r.description}>
                      {r.description}
                    </td>
                    <td className="py-3 px-3 text-right font-mono">
                      {ETB(r.originalAmountEtb)}
                      {r.discountEtb > 0 && <span className="block text-[10px] text-violet-700">−{ETB(r.discountEtb)}</span>}
                    </td>
                    <td className="py-3 px-3 text-right font-mono">{ETB(r.amountPaidEtb)}</td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-slate-900">{ETB(r.outstandingEtb)}</td>
                    <td className="py-3 px-3">
                      <StatusBadge status={r.status} />
                      {r.pendingOnlinePayments > 0 && <span className="block text-[10px] text-amber-700 mt-0.5">TEST payment pending</span>}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {open && <InvoicePanel invoiceId={open} onClose={() => setOpen(null)} onChanged={() => void load()} />}
    </div>
  );
}
