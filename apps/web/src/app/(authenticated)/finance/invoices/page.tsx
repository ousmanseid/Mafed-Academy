'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { readable } from '@/lib/display-text';
import { FilterBar, useFilters } from '@/components/ui/filter-bar';
import { Pager } from '@/components/ui/pager';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import Link from 'next/link';
import { ArrowLeft, RefreshCw, Search, FilePlus2, X, Layers } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import {
  billingGet, billingShow, billingReference,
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
    dueDate?: string | null;
    alreadyInvoiced: boolean;
    invoiceNumber: string | null;
  }>;
}

const INVOICE_PAGE = 100;
const STATUS_OPTIONS = [
  { value: 'Outstanding', label: 'Outstanding' },
  { value: 'Unpaid', label: 'Unpaid' },
  { value: 'PartiallyPaid', label: 'Partially paid' },
  { value: 'Paid', label: 'Paid' },
  { value: 'Waived', label: 'Exempted' },
  { value: 'Cancelled', label: 'Cancelled' },
];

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

/**
 * Catch-up billing for one enrolled student from the published school tariff. Finance cannot pick fees or type
 * amounts here: the student is billed every fee of the published tariff that applies to their grade and is not
 * billed yet, at the tariff amounts. Discounts and exemptions are recorded afterwards on the invoice.
 */
function AssignFees({ yearId, onDone }: { yearId: string; onDone: (msg: string) => void }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<EnrollmentRow[]>([]);
  const [searching, setSearching] = useState(false);
  const [fees, setFees] = useState<AssignableFees | null>(null);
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
    try {
      setFees(await billingGet<AssignableFees>(`enrollments/${id}/fees`));
    } catch (e: any) {
      setMsg({ tone: 'error', text: e.message });
    }
  };

  const unbilled = fees ? fees.fees.filter((f) => !f.alreadyInvoiced) : [];
  const unbilledTotal = unbilled.reduce((s, f) => s + f.annualAmountEtb, 0);

  const assign = async () => {
    if (!fees) return;
    setBusy(true);
    setMsg(null);
    try {
      const out = await billingPost<{ invoiceNumber: string }>('assign', { studentEnrollmentId: fees.studentEnrollmentId });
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
        <h2 className="text-base font-bold text-slate-900">Bill one student from the published tariff</h2>
      </div>
      <p className="text-[11px] text-slate-500">
        Students are billed automatically when a tariff is published and when they enroll. Use this only to catch up one
        student (for example after a late enrollment): every fee of the published tariff for their grade that is not billed yet
        is invoiced at the tariff amount.
      </p>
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
                      {r.studentCode} · {r.grade} · {readable(r.enrollmentStatus)}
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
              Select a student to see the fees of the published tariff for their grade.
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
                  No published tariff for this academic year. <Link href="/finance/tariffs" className="underline">Create and submit one</Link>.
                </p>
              ) : (
                <>
                  <ul className="border border-slate-100 rounded-lg divide-y divide-slate-100">
                    {fees.fees.map((f) => (
                      <li key={f.feeItemId} className="px-3 py-2 flex items-center justify-between text-xs">
                        <span className="flex flex-col">
                          <span className={f.alreadyInvoiced ? 'text-slate-400' : 'text-slate-800 font-semibold'}>{f.label}</span>
                          <span className="text-[10px] text-slate-400">
                            {f.alreadyInvoiced ? `already billed on ${f.invoiceNumber}` : 'to bill'}
                            {f.dueDate ? ` · due ${String(f.dueDate).slice(0, 10)}` : ''}
                          </span>
                        </span>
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
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-600">
                      To bill now <strong className="font-mono text-slate-900">{ETB(unbilledTotal)}</strong>
                      {unbilled.length === 0 && <span className="ml-1 text-slate-400">(everything is already billed)</span>}
                    </span>
                    <Button size="sm" onClick={() => void assign()} disabled={busy || unbilled.length === 0 || !fees.billable}>
                      Bill from published tariff
                    </Button>
                  </div>
                  <p className="text-[10px] text-slate-400">
                    Amounts come only from the published tariff and are computed by the server; a fee already invoiced to this student is
                    never billed twice. Authorized discounts and exemptions are recorded on the invoice afterwards (audited).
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
      onChanged();
      await load();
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
                <span className="text-[11px] text-amber-700">{d.pendingOnlinePayments} online payment(s) pending verification (not revenue)</span>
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
                      <td className="py-1 text-right">{readable(o.status)}</td>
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
                  <p className="font-bold text-slate-700">Authorized discount or exemption</p>
                  <p className="text-[10px] text-slate-500">
                    Lowers what this payer still owes (audited). Extra charges are never typed here: add the fee to the school tariff and publish it.
                  </p>
                  <select value={adj.type} onChange={(e) => setAdj({ ...adj, type: e.target.value })} className="w-full px-2 py-1.5 border border-slate-200 rounded-lg" aria-label="Adjustment type">
                    <option value="Credit">Discount</option>
                    <option value="Waiver">Exemption (waiver)</option>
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
  const [skip, setSkip] = useState(0);
  const filters = useFilters({ search: '', status: '' }, () => setSkip(0));
  const { search: q, status } = filters.applied;
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<Msg>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Reference first (once), then one invoices + summary request per filter change. load() used to set
  // ref/yearId itself, which re-triggered the effect and fetched both lists twice on every visit.
  useEffect(() => {
    let cancelled = false;
    billingReference()
      .then((r) => {
        if (cancelled) return;
        setRef(r);
        setYearId((cur) => cur || r.academicYears.find((a) => a.isCurrent)?.id || r.academicYears[0]?.id || '');
      })
      .catch((e: any) => {
        if (cancelled) return;
        setMsg({ tone: 'error', text: e.message });
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Only the newest request may fill the table: filters can change while one is on its way.
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!yearId) return;
    const mine = ++seq.current;
    setLoading(true);
    try {
      // The list and the totals appear as each arrives; neither waits for the other.
      await Promise.all([
        billingShow<{ total: number; rows: InvoiceRow[] }>(
          'invoices',
          { academicYearId: yearId, gradeId, status, q: q.trim(), take: INVOICE_PAGE, skip: skip || undefined },
          (list) => {
            if (mine !== seq.current) return;
            setRows(list.rows);
            setTotal(list.total);
            setLoading(false);
          },
        ),
        billingShow<BillingSummary>('summary', { academicYearId: yearId }, (s) => mine === seq.current && setSummary(s)),
      ]);
    } catch (e: any) {
      if (mine === seq.current) setMsg({ tone: 'error', text: e.message });
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [yearId, gradeId, status, q, skip]);

  useEffect(() => {
    void load();
  }, [load]);
  useRealtimeSync(['finance'], () => void load());

  const bulk = async () => {
    const yearName = ref?.academicYears.find((y) => y.id === yearId)?.name;
    const gradeName = ref?.grades.find((g) => g.id === gradeId)?.name ?? 'all grades';
    const go = await confirmDialog({
      title: 'Apply the published tariff?',
      message: `Every pending or active student of ${yearName} (${gradeName}) is billed for the fees they have not been billed yet.`,
      confirmLabel: 'Apply tariff',
    });
    if (!go) return;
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
      <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/finance" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Back to finance">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">Student Invoices &amp; Billing</h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Invoices billed from the published school tariff to applicants and students, and their balances.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Academic year" value={yearId} onChange={(e) => {
              setSkip(0);
              setYearId(e.target.value);
            }} className="text-xs py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            {(ref?.academicYears ?? []).map((y) => (
              <option key={y.id} value={y.id}>
                {y.name}
              </option>
            ))}
          </select>
          <select aria-label="Grade" value={gradeId} onChange={(e) => {
              setSkip(0);
              setGradeId(e.target.value);
            }} className="text-xs py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg">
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
            <Layers className="w-3.5 h-3.5 mr-1" /> Apply tariff to all students
          </Button>
        </div>
      </div>

      <Notice msg={msg} onClose={() => setMsg(null)} />

      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-3 2xl:grid-cols-6 gap-3">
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
        </div>
        <FilterBar
          className="mt-4"
          filters={filters}
          resultCount={loading ? undefined : total}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Student, code, application or invoice number' },
            { id: 'status', type: 'select', label: 'Status', allLabel: 'All statuses', options: STATUS_OPTIONS },
          ]}
        />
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
                      {r.pendingOnlinePayments > 0 && <span className="block text-[10px] text-amber-700 mt-0.5">Online payment pending</span>}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pager offset={skip} pageSize={INVOICE_PAGE} shown={rows.length} total={total} loading={loading} onChange={setSkip} />
      </Card>

      {open && <InvoicePanel invoiceId={open} onClose={() => setOpen(null)} onChanged={() => void load()} />}
    </div>
  );
}
