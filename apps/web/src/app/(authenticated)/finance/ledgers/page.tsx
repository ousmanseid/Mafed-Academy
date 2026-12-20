'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowDownLeft, ArrowUpRight, Calendar, RefreshCw, Search, X } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import {
  billingGet,
  ETB,
  INVOICE_KIND_LABEL,
  INVOICE_STATUS_LABEL,
  INVOICE_STATUS_STYLE,
  type InvoiceDetail,
  type InvoiceRow,
} from '@/components/finance/billing-client';

const PAGE_SIZE = 25;

interface LedgerStudent {
  studentCode: string;
  studentName: string;
  grade: string | null;
}

interface StudentLedger {
  student: LedgerStudent;
  invoices: InvoiceDetail[];
}

function StatusBadge({ status }: { status: string }) {
  return (
    <Badge className={`${INVOICE_STATUS_STYLE[status] ?? INVOICE_STATUS_STYLE.Issued} text-[10px]`}>
      {INVOICE_STATUS_LABEL[status] ?? status}
    </Badge>
  );
}

const fmtDate = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString() : '—');

/**
 * Student obligation ledger. Invoices are searched and paginated on the server
 * (GET /api/v1/finance/billing/invoices); opening a student loads each of their invoices in full
 * (GET /api/v1/finance/billing/invoices/:id) for the billed periods (debits) and payments (credits).
 */
export default function StudentObligationLedgersPage() {
  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [skip, setSkip] = useState(0);
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [ledger, setLedger] = useState<StudentLedger | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerError, setLedgerError] = useState<string | null>(null);

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const out = await billingGet<{ total: number; rows: InvoiceRow[] }>('invoices', {
        q: appliedQuery || undefined,
        take: PAGE_SIZE,
        skip,
      });
      setRows(out.rows ?? []);
      setTotal(out.total ?? 0);
    } catch (e) {
      setRows([]);
      setTotal(0);
      setListError(e instanceof Error ? e.message : 'Could not load invoices.');
    } finally {
      setLoading(false);
    }
  }, [appliedQuery, skip]);

  useEffect(() => {
    void loadInvoices();
  }, [loadInvoices]);

  useRealtimeSync(['finance'], () => void loadInvoices());

  const openLedger = async (row: InvoiceRow) => {
    const student: LedgerStudent = { studentCode: row.studentCode, studentName: row.studentName, grade: row.grade };
    setLedger(null);
    setLedgerError(null);
    setLedgerLoading(true);
    try {
      let ids: string[] = [row.invoiceId];
      if (row.studentCode && row.studentCode.trim()) {
        const all = await billingGet<{ total: number; rows: InvoiceRow[] }>('invoices', { q: row.studentCode.trim(), take: 200 });
        const mine = (all.rows ?? []).filter((r) => r.studentCode === row.studentCode);
        if (mine.length > 0) ids = mine.map((r) => r.invoiceId);
      }
      const invoices = await Promise.all(ids.map((id) => billingGet<InvoiceDetail>(`invoices/${id}`)));
      setLedger({ student, invoices });
    } catch (e) {
      setLedgerError(e instanceof Error ? e.message : 'Could not load the student ledger.');
    } finally {
      setLedgerLoading(false);
    }
  };

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSkip(0);
    setAppliedQuery(query.trim());
  };

  const live = ledger ? ledger.invoices.filter((i) => i.status !== 'Cancelled') : [];
  const totalBilled = live.reduce((s, i) => s + i.originalAmountEtb + i.chargesEtb, 0);
  const totalReductions = live.reduce((s, i) => s + i.discountEtb, 0);
  const totalPaid = live.reduce((s, i) => s + i.amountPaidEtb, 0);
  const totalOutstanding = live.reduce((s, i) => s + i.outstandingEtb, 0);
  const debitLines = ledger
    ? live.flatMap((inv) =>
        inv.obligations.length > 0
          ? inv.obligations.map((o) => ({
              key: o.id,
              invoiceNumber: inv.invoiceNumber,
              label: o.label,
              dueDate: o.dueDate,
              amountEtb: o.amountDueEtb,
              paidEtb: o.amountPaidEtb,
              status: o.status,
            }))
          : [
              {
                key: inv.invoiceId,
                invoiceNumber: inv.invoiceNumber,
                label: inv.description || inv.tariff,
                dueDate: inv.issuedAt,
                amountEtb: inv.originalAmountEtb + inv.chargesEtb - inv.discountEtb,
                paidEtb: inv.amountPaidEtb,
                status: inv.status,
              },
            ],
      )
    : [];
  const creditLines = ledger
    ? live.flatMap((inv) => inv.payments.map((p) => ({ ...p, invoiceNumber: inv.invoiceNumber })))
    : [];

  const pageEnd = Math.min(skip + PAGE_SIZE, total);

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/finance" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">Student Obligation Ledgers</h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Billed obligations (debits) and recorded payments (credits) per student, from the finance ledger.
          </p>
        </div>

        <form onSubmit={submitSearch} className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Student code, name, application or INV- number"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-stitch-primary w-72"
            />
          </div>
          <Button type="submit" className="text-xs h-8 px-3">
            Search
          </Button>
          <button
            type="button"
            onClick={() => void loadInvoices()}
            aria-label="Refresh"
            className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </form>
      </div>

      {listError && (
        <div role="alert" className="p-3 rounded-xl text-xs font-semibold border bg-rose-50 border-rose-200 text-rose-800">
          {listError}
        </div>
      )}

      <Card className="p-0 border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-bold uppercase text-[10px]">
            <tr>
              <th className="py-2.5 px-4">Student / Applicant</th>
              <th className="py-2.5 px-3">Invoice</th>
              <th className="py-2.5 px-3 text-right">Billed</th>
              <th className="py-2.5 px-3 text-right">Paid</th>
              <th className="py-2.5 px-3 text-right">Outstanding</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-4 text-right">Ledger</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-6 text-center text-slate-400">
                  Loading invoices…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-6 text-center text-slate-400">
                  {appliedQuery ? `No invoices match "${appliedQuery}".` : 'No invoices have been issued yet.'}
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.invoiceId} className="hover:bg-slate-50/80">
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-slate-800">{r.studentName || '—'}</div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {r.studentCode} {r.grade ? `· ${r.grade}` : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-mono font-bold text-slate-800">{r.invoiceNumber}</div>
                    <div className="text-[11px] text-slate-500">
                      {r.kind ? INVOICE_KIND_LABEL[r.kind] ?? r.kind : ''} {r.academicYear ? `· ${r.academicYear}` : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono">{ETB(r.originalAmountEtb + r.chargesEtb - r.discountEtb)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-emerald-700">{ETB(r.amountPaidEtb)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-amber-700">{ETB(r.outstandingEtb)}</td>
                  <td className="py-2.5 px-3">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => void openLedger(r)}
                      className="text-[11px] font-bold text-stitch-primary hover:underline"
                    >
                      Open ledger
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <div className="flex items-center justify-between px-4 py-2.5 border-t border-slate-100 text-[11px] text-slate-500">
          <span>{total > 0 ? `${skip + 1}–${pageEnd} of ${total}` : '0 invoices'}</span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="text-[11px] h-7 px-2.5"
              disabled={loading || skip === 0}
              onClick={() => setSkip(Math.max(0, skip - PAGE_SIZE))}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              className="text-[11px] h-7 px-2.5"
              disabled={loading || pageEnd >= total}
              onClick={() => setSkip(skip + PAGE_SIZE)}
            >
              Next
            </Button>
          </div>
        </div>
      </Card>

      {ledgerError && (
        <div role="alert" className="p-3 rounded-xl text-xs font-semibold border bg-rose-50 border-rose-200 text-rose-800">
          {ledgerError}
        </div>
      )}
      {ledgerLoading && <p className="text-xs text-slate-500">Loading student ledger…</p>}

      {ledger && (
        <>
          <Card className="p-5 border-slate-200 bg-white">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-stitch-primary/10 border border-stitch-primary/20 flex items-center justify-center text-stitch-primary font-bold text-lg">
                  {ledger.student.studentName ? ledger.student.studentName.charAt(0) : '?'}
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 font-serif">{ledger.student.studentName || '—'}</h2>
                  <p className="text-xs text-slate-500 font-mono">
                    {ledger.student.studentCode}
                    {ledger.student.grade ? ` · ${ledger.student.grade}` : ''} · {ledger.invoices.length} invoice
                    {ledger.invoices.length === 1 ? '' : 's'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-right">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Outstanding balance</div>
                  <div className="text-xl font-bold font-mono">
                    {totalOutstanding > 0 ? (
                      <span className="text-amber-700">{ETB(totalOutstanding)} due</span>
                    ) : (
                      <span className="text-emerald-700">{ETB(0)} (settled)</span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLedger(null)}
                  aria-label="Close ledger"
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-4 text-xs">
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <div className="text-slate-500 flex items-center gap-1">
                  <ArrowUpRight className="w-3.5 h-3.5 text-blue-600" />
                  <span>Total billed</span>
                </div>
                <div className="text-base font-mono font-bold text-slate-900 mt-1">{ETB(totalBilled)}</div>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <div className="text-slate-500">Discounts / exemptions</div>
                <div className="text-base font-mono font-bold text-slate-900 mt-1">{ETB(totalReductions)}</div>
              </div>
              <div className="p-3 bg-emerald-50/60 rounded-lg border border-emerald-200">
                <div className="text-emerald-800 flex items-center gap-1 font-medium">
                  <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Total paid</span>
                </div>
                <div className="text-base font-mono font-bold text-emerald-900 mt-1">{ETB(totalPaid)}</div>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <div className="text-slate-500 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-purple-600" />
                  <span>Billed periods</span>
                </div>
                <div className="text-base font-mono font-bold text-slate-900 mt-1">{debitLines.length}</div>
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-5 border-slate-200 bg-white">
              <h3 className="font-serif font-bold text-slate-900 text-sm pb-2 border-b border-slate-100 flex items-center justify-between">
                <span>Billed obligations (debits)</span>
                <span className="text-xs font-mono text-slate-500">{debitLines.length} entries</span>
              </h3>
              <div className="divide-y divide-slate-100 mt-2">
                {debitLines.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">No billed obligations for this student.</p>
                ) : (
                  debitLines.map((d) => (
                    <div key={d.key} className="py-3 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-mono font-bold text-slate-800">{d.invoiceNumber}</div>
                        <div className="text-slate-500 text-[11px]">
                          {d.label} · Due {fmtDate(d.dueDate)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono font-bold text-slate-900">{ETB(d.amountEtb)}</div>
                        <div className="text-[10px] text-slate-500">Paid {ETB(d.paidEtb)}</div>
                        <Badge variant="neutral" className="text-[9px] mt-0.5">
                          {INVOICE_STATUS_LABEL[d.status] ?? d.status}
                        </Badge>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>

            <Card className="p-5 border-slate-200 bg-white">
              <h3 className="font-serif font-bold text-slate-900 text-sm pb-2 border-b border-slate-100 flex items-center justify-between">
                <span>Payments (credits)</span>
                <span className="text-xs font-mono text-slate-500">{creditLines.length} entries</span>
              </h3>
              <div className="divide-y divide-slate-100 mt-2">
                {creditLines.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">No payments on record.</p>
                ) : (
                  creditLines.map((p) => (
                    <div key={`${p.invoiceNumber}-${p.paymentId}`} className="py-3 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-mono font-bold text-emerald-900">{p.receiptNumber ?? 'No receipt yet'}</div>
                        <div className="text-slate-500 text-[11px]">
                          {p.provider}
                          {p.testMode ? ' (test)' : ''} · Ref: {p.reference ?? '—'} · {p.invoiceNumber}
                        </div>
                        <div className="text-slate-400 text-[10px]">{fmtDate(p.verifiedAt ?? p.createdAt)}</div>
                      </div>
                      <div className="text-right">
                        <div className={`font-mono font-bold ${p.verified ? 'text-emerald-700' : 'text-slate-500'}`}>
                          {ETB(p.amountEtb)}
                        </div>
                        <Badge
                          className={`text-[9px] mt-0.5 ${
                            p.verified
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          {p.status}
                        </Badge>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
