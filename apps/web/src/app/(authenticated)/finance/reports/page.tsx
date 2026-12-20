'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Download, Printer, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  billingGet,
  ETB,
  INVOICE_KIND_LABEL,
  type BillingReference,
  type FinanceReport,
} from '@/components/finance/billing-client';
import { BarChart, DonutChart, monthLabel } from '@/components/finance/report-charts';
import { downloadCsv } from '@/lib/export-csv';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';

const PROVIDER_LABEL: Record<string, string> = {
  chapa: 'Chapa',
  bank: 'Bank transfer / deposit',
  telebirr: 'telebirr',
  cbebirr: 'CBE Birr',
  mpesa: 'M-Pesa',
  cash: 'Cash',
};

const INVOICE_STATUS_LABEL: Record<string, string> = {
  Issued: 'Unpaid',
  PartiallyPaid: 'Partly paid',
  Paid: 'Paid',
  Waived: 'Waived',
};

function reportRows(r: FinanceReport, yearName: string) {
  const rows: unknown[][] = [];
  rows.push(['MAFED Academy financial report', yearName, `Generated ${r.generatedAt}`]);
  rows.push([]);
  rows.push(['Totals']);
  rows.push(['Billed', 'Discounts/exemptions', 'Collected', 'Outstanding', 'Verified revenue', 'Refunded', 'Net revenue', 'Invoices', 'Cancelled invoices']);
  rows.push([r.totals.billedEtb, r.totals.discountsEtb, r.totals.collectedEtb, r.totals.outstandingEtb, r.totals.verifiedRevenueEtb, r.totals.refundedEtb, r.totals.netRevenueEtb, r.totals.invoices, r.totals.cancelledInvoices]);
  const section = (title: string, list: FinanceReport['byKind']) => {
    rows.push([]);
    rows.push([title]);
    rows.push(['', 'Invoices', 'Billed', 'Discounts', 'Collected', 'Outstanding']);
    for (const b of list) rows.push([b.key, b.invoices, b.billedEtb, b.discountsEtb, b.collectedEtb, b.outstandingEtb]);
  };
  section('By invoice kind', r.byKind);
  section('By grade', r.byGrade);
  rows.push([]);
  rows.push(['Billed by fee category']);
  for (const c of r.billedByCategory) rows.push([c.category, c.billedEtb]);
  rows.push([]);
  rows.push(['Verified collections by channel', 'Payments', 'Amount']);
  for (const c of r.collectionsByChannel) rows.push([PROVIDER_LABEL[c.provider] ?? c.provider, c.count, c.amountEtb]);
  rows.push([]);
  rows.push(['Verified collections by month', 'Amount']);
  for (const m of r.collectionsByMonth) rows.push([m.month, m.amountEtb]);
  rows.push([]);
  rows.push(['Payment attempts by channel and status', 'Status', 'Count', 'Amount']);
  for (const p of r.paymentStates) rows.push([PROVIDER_LABEL[p.provider] ?? p.provider, p.status, p.count, p.amountEtb]);
  rows.push([]);
  rows.push(['Refunds', 'Count', 'Amount']);
  for (const f of r.refunds) rows.push([f.status, f.count, f.amountEtb]);
  return rows;
}

function Table({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
            {head.map((h, i) => (
              <th key={h} className={`py-2 px-3 ${i > 0 ? 'text-right' : ''}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={head.length} className="py-6 text-center text-slate-400">
                Nothing recorded.
              </td>
            </tr>
          ) : (
            rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (
                  <td key={j} className={`py-2 px-3 ${j > 0 ? 'text-right font-mono' : 'font-semibold text-slate-800'}`}>
                    {c}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Financial report for an academic year (REP-FIN-01), read from the ledger: billed, discounts, collected,
 * outstanding, verified revenue by channel and month, online payment states and refunds. Revenue is verified
 * money only; pending online payments never count. Export as CSV or print to PDF.
 */
export default function FinancialReportsPage() {
  const [ref, setRef] = useState<BillingReference | null>(null);
  const [yearId, setYearId] = useState('');
  const [report, setReport] = useState<FinanceReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    billingGet<BillingReference>('reference')
      .then((r) => {
        setRef(r);
        setYearId(r.academicYears.find((y) => y.isCurrent)?.id ?? r.academicYears[0]?.id ?? '');
      })
      .catch((e) => setError(e.message));
  }, []);

  const load = useCallback(async () => {
    if (!yearId) return;
    setLoading(true);
    setError(null);
    try {
      setReport(await billingGet<FinanceReport>('report', { academicYearId: yearId }));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [yearId]);

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimeSync(['finance', 'director'], () => void load());

  const yearName = ref?.academicYears.find((y) => y.id === yearId)?.name ?? '';

  const download = () => {
    if (!report) return;
    downloadCsv(`mafed-financial-report-${yearName || 'year'}.csv`, null, reportRows(report, yearName));
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/finance" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 print:hidden" aria-label="Back to Finance">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">Financial report</h1>
            <Badge variant="neutral" className="bg-emerald-50 text-emerald-900 border-emerald-200 text-xs">
              REP-FIN-01
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            From the ledger. Revenue counts verified payments only; pending online payments are listed apart.
          </p>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <select
            value={yearId}
            onChange={(e) => setYearId(e.target.value)}
            aria-label="Academic year"
            className="text-xs px-2 py-2 rounded-lg border border-slate-300 bg-white"
          >
            {(ref?.academicYears ?? []).map((y) => (
              <option key={y.id} value={y.id}>
                {y.name}
                {y.isCurrent ? ' (current)' : ''}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => void load()} className="p-2 rounded-lg border border-slate-300 text-slate-600" aria-label="Refresh report">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={download}
            disabled={!report}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg bg-stitch-primary text-white disabled:opacity-50"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={!report}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 text-slate-700 disabled:opacity-50"
          >
            <Printer className="w-4 h-4" /> Print / PDF
          </button>
        </div>
      </div>

      {error && (
        <p className="text-sm text-rose-700" role="alert">
          {error}
        </p>
      )}
      {!report && !error && <p className="text-sm text-slate-500">Loading the report…</p>}

      {report && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              ['Billed', report.totals.billedEtb],
              ['Discounts & exemptions', report.totals.discountsEtb],
              ['Collected (allocated)', report.totals.collectedEtb],
              ['Outstanding', report.totals.outstandingEtb],
              ['Verified revenue', report.totals.verifiedRevenueEtb],
              ['Refunded', report.totals.refundedEtb],
              ['Net revenue', report.totals.netRevenueEtb],
            ].map(([label, v]) => (
              <Card key={label as string} className="p-4">
                <p className="text-[11px] uppercase tracking-wide text-slate-500 font-semibold">{label}</p>
                <p className="text-lg font-bold text-slate-900 font-mono mt-1">{ETB(v as number)}</p>
              </Card>
            ))}
            <Card className="p-4">
              <p className="text-[11px] uppercase tracking-wide text-slate-500 font-semibold">Invoices</p>
              <p className="text-lg font-bold text-slate-900 mt-1">
                {report.totals.invoices}
                <span className="text-xs font-normal text-slate-500"> · {report.totals.cancelledInvoices} cancelled</span>
              </p>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-4">
              <DonutChart
                title="Billed by fee category"
                explanation="How the year's billed amount splits across fee categories: the bigger the slice, the larger that category's share of all fees billed."
                slices={report.billedByCategory.map((c) => ({ label: c.category, value: c.billedEtb }))}
                emptyText="No fees billed for this year yet."
              />
            </Card>
            <Card className="p-4">
              <DonutChart
                title="Verified collections by channel"
                explanation="Where verified money came in from (bank, Chapa, cash and so on); pending or failed attempts are not counted."
                slices={report.collectionsByChannel.map((c) => ({
                  label: PROVIDER_LABEL[c.provider] ?? c.provider,
                  value: c.amountEtb,
                  note: `${c.count} payment${c.count === 1 ? '' : 's'}`,
                }))}
                emptyText="No verified payments for this year yet."
              />
            </Card>
            <Card className="p-4">
              <DonutChart
                title="Invoices by status"
                explanation="How many of this year's invoices are paid, partly paid, still unpaid or waived (cancelled invoices are left out)."
                slices={report.byInvoiceStatus.map((st) => ({ label: INVOICE_STATUS_LABEL[st.status] ?? st.status, value: st.count }))}
                format={(n) => `${n.toLocaleString()} invoice${n === 1 ? '' : 's'}`}
                centerLabel="Invoices"
                emptyText="No invoices for this year yet."
              />
            </Card>
            <Card className="p-4">
              <BarChart
                title="Verified collections by month"
                explanation="Verified money received in each month (by the date it was verified), so you can see when fees come in."
                bars={report.collectionsByMonth.map((m) => ({ label: monthLabel(m.month), value: m.amountEtb }))}
              />
            </Card>
            <Card className="p-4">
              <DonutChart
                title="Outstanding balance by grade"
                explanation="Unpaid amounts still owed for this academic year broken down by grade level."
                slices={report.byGrade
                  .filter((g) => g.outstandingEtb > 0)
                  .map((g) => ({
                    label: g.key,
                    value: g.outstandingEtb,
                    note: `${g.invoices} invoice${g.invoices === 1 ? '' : 's'}`,
                  }))}
                emptyText="No outstanding balances for this year."
              />
            </Card>
            <Card className="p-4">
              <DonutChart
                title="Refunds by status"
                explanation="Refund requests grouped by workflow state (Pending, Approved, Processed, Rejected) by total ETB."
                slices={report.refunds.map((f) => ({
                  label: f.status,
                  value: f.amountEtb,
                  note: `${f.count} request${f.count === 1 ? '' : 's'}`,
                }))}
                emptyText="No refund requests recorded for this year."
              />
            </Card>
          </div>

          <Card className="p-4 space-y-2">
            <h2 className="text-sm font-bold text-slate-800">By invoice kind</h2>
            <Table
              head={['Kind', 'Invoices', 'Billed', 'Discounts', 'Collected', 'Outstanding']}
              rows={report.byKind.map((b) => [INVOICE_KIND_LABEL[b.key] ?? b.key, b.invoices, ETB(b.billedEtb), ETB(b.discountsEtb), ETB(b.collectedEtb), ETB(b.outstandingEtb)])}
            />
          </Card>

          <Card className="p-4 space-y-2">
            <h2 className="text-sm font-bold text-slate-800">Outstanding balances by grade</h2>
            <Table
              head={['Grade', 'Invoices', 'Billed', 'Discounts', 'Collected', 'Outstanding']}
              rows={report.byGrade.map((b) => [b.key, b.invoices, ETB(b.billedEtb), ETB(b.discountsEtb), ETB(b.collectedEtb), ETB(b.outstandingEtb)])}
            />
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="p-4 space-y-2">
              <h2 className="text-sm font-bold text-slate-800">Billed by fee category</h2>
              <Table head={['Category', 'Billed']} rows={report.billedByCategory.map((c) => [c.category, ETB(c.billedEtb)])} />
            </Card>
            <Card className="p-4 space-y-2">
              <h2 className="text-sm font-bold text-slate-800">Verified collections by channel</h2>
              <Table
                head={['Channel', 'Payments', 'Amount']}
                rows={report.collectionsByChannel.map((c) => [PROVIDER_LABEL[c.provider] ?? c.provider, c.count, ETB(c.amountEtb)])}
              />
            </Card>
            <Card className="p-4 space-y-2">
              <h2 className="text-sm font-bold text-slate-800">Verified collections by month</h2>
              <Table head={['Month', 'Amount']} rows={report.collectionsByMonth.map((m) => [m.month, ETB(m.amountEtb)])} />
            </Card>
            <Card className="p-4 space-y-2">
              <h2 className="text-sm font-bold text-slate-800">Payment attempts (pending, failed, verified)</h2>
              <Table
                head={['Channel', 'Status', 'Count', 'Amount']}
                rows={report.paymentStates.map((p) => [PROVIDER_LABEL[p.provider] ?? p.provider, p.status, p.count, ETB(p.amountEtb)])}
              />
            </Card>
            <Card className="p-4 space-y-2">
              <h2 className="text-sm font-bold text-slate-800">Invoice status</h2>
              <Table head={['Status', 'Invoices']} rows={report.byInvoiceStatus.map((s) => [s.status, s.count])} />
            </Card>
            <Card className="p-4 space-y-2">
              <h2 className="text-sm font-bold text-slate-800">Refunds</h2>
              <Table head={['Status', 'Count', 'Amount']} rows={report.refunds.map((f) => [f.status, f.count, ETB(f.amountEtb)])} />
            </Card>
          </div>
          <p className="text-[11px] text-slate-400">Generated {new Date(report.generatedAt).toLocaleString()} · {yearName}</p>
        </>
      )}
    </div>
  );
}
