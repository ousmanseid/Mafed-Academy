'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from '@/components/ui/link';
import { isCachedAnswerFresh } from '@/lib/client-cache';
import { useFirstAnswer } from '@/lib/first-answers';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { billingGet, billingUrl, unwrap, ETB, PROVIDER_LABEL, type BillingSummary, type FinanceReport } from '@/components/finance/billing-client';
import { EmptyNote, LoadingLines, MonthColumns, Panel, PanelLink, ValueBars, WorkList, WhenReady } from './parts';

/** One billing figure set, kept current. The last known answer stays on screen while it is read again. */
export function useBilling<T>(path: string): { data: T | null; error: string | null } {
  const first = useFirstAnswer(billingUrl(path));
  const [data, setData] = useState<T | null>(() => (first ? unwrap<T>(first) : null));
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await billingGet<T>(path));
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'The server could not be reached.');
    }
  }, [path]);
  useEffect(() => {
    // The figures came with the page a moment ago: they are not asked for twice.
    if (!isCachedAnswerFresh(billingUrl(path))) void load();
  }, [load, path]);
  useRealtimeSync(['finance'], () => void load());
  return { data, error };
}

const INVOICE_PARTS = [
  { key: 'paid', label: 'Paid', color: '#047857' },
  { key: 'partiallyPaid', label: 'Partly paid', color: '#257de0' },
  { key: 'issued', label: 'Unpaid', color: '#d97706' },
] as const;

/** Paid, partly paid and unpaid invoices as one bar; the numbers stand beside their names. */
function InvoiceBar({ invoices }: { invoices: BillingSummary['invoices'] }) {
  const total = INVOICE_PARTS.reduce((n, p) => n + invoices[p.key], 0);
  return (
    <div>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded bg-slate-100" aria-hidden="true">
        {total > 0 && INVOICE_PARTS.filter((p) => invoices[p.key] > 0).map((p) => <span key={p.key} style={{ width: `${(invoices[p.key] / total) * 100}%`, background: p.color }} />)}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-700">
        {INVOICE_PARTS.map((p) => (
          <li key={p.key} className="inline-flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} aria-hidden="true" />
            {p.label} <strong className="tabular-nums text-slate-900">{invoices[p.key].toLocaleString()}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Share of the money due that has been collected, whole per cent; null when nothing is due. */
export function collectedShare(amounts: Pick<BillingSummary['amounts'], 'collectedEtb' | 'outstandingEtb'>): number | null {
  const due = amounts.collectedEtb + amounts.outstandingEtb;
  if (due <= 0) return null;
  const share = Math.round((amounts.collectedEtb / due) * 100);
  // "100%" only when nothing is left to pay.
  return amounts.outstandingEtb > 0 ? Math.min(99, share) : 100;
}

export interface FailedPayment {
  id: string;
  amount: number;
  who: string;
  reference: string;
  when: string;
  status: string;
}

export function FinanceMoney({ applicantsWaiting, returningWaiting, failedPayments }: { applicantsWaiting: number | null; returningWaiting: number | null; failedPayments: FailedPayment[] }) {
  const { data: summary, error } = useBilling<BillingSummary>('summary');
  const { data: report, error: reportError } = useBilling<FinanceReport>('report');
  const share = summary ? collectedShare(summary.amounts) : null;
  const tariffLine = summary
    ? Object.entries(summary.tariffs).map(([k, v]) => `${v} ${k === 'Active' ? 'approved' : k.toLowerCase()}`).join(' · ') || 'none'
    : '';

  return (
    <WhenReady ready={Boolean((summary || error) && (report || reportError))}>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <section className="min-w-0 rounded-xl border border-stitch-border bg-white p-5 shadow-stitch-card sm:p-6" data-testid="billing-summary">
          <h2 className="text-sm font-semibold text-slate-600">Collected this academic year</h2>
          {error && !summary ? (
            <p className="mt-3 text-sm text-rose-700">Billing figures unavailable: {error}</p>
          ) : !summary ? (
            <div className="mt-4"><LoadingLines rows={3} /></div>
          ) : (
            <>
              <p className="mt-1 text-3xl font-extrabold text-slate-900 sm:text-5xl">{ETB(summary.amounts.collectedEtb)}</p>
              <div className="mt-5 h-4 overflow-hidden rounded bg-slate-200" role="img" aria-label={share === null ? 'Nothing is due yet' : `${share}% of the money due is collected`}>
                <div className="h-full bg-[#047857]" style={{ width: `${share ?? 0}%` }} />
              </div>
              <div className="mt-2 flex flex-wrap justify-between gap-x-6 gap-y-1 text-sm text-slate-700">
                <span>{share === null ? 'Nothing is due yet' : <><strong className="text-slate-900">{share}%</strong> of the money due</>}</span>
                <span>Still unpaid <strong className="tabular-nums text-slate-900">{ETB(summary.amounts.outstandingEtb)}</strong></span>
              </div>
              <div className="mt-6 border-t border-slate-100 pt-5">
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">{(summary.invoices.total - summary.invoices.cancelled).toLocaleString()} invoices, {ETB(summary.amounts.billedEtb)} billed</h3>
                  <PanelLink href="/finance/invoices">Invoices</PanelLink>
                </div>
                <InvoiceBar invoices={summary.invoices} />
              </div>
              <p className="mt-4 text-xs text-slate-600">
                Verified revenue, all channels: <strong className="text-slate-900">{ETB(summary.payments.verifiedRevenueEtb)}</strong> · Receipts: <strong className="text-slate-900">{summary.receipts.toLocaleString()}</strong> · Tariffs: {tariffLine}
              </p>
            </>
          )}
        </section>

        <Panel title="Needs your attention">
          <WorkList
            items={[
              { key: 'applicants', label: 'Applicants to clear', detail: 'Admission fee', count: applicantsWaiting, href: '#admission-fees' },
              { key: 'returning', label: 'Returning students to clear', detail: 'Re-enrollment fee', count: returningWaiting, href: '#returning-fees' },
              { key: 'pending', label: 'Online payments not finished', detail: summary && summary.chapaTest.pendingCount > 0 ? ETB(summary.chapaTest.pendingEtb) : 'Chapa', count: summary?.chapaTest.pendingCount ?? null, href: '/finance/payments' },
              { key: 'failed', label: 'Online payments failed or cancelled', detail: 'Chapa', count: summary?.chapaTest.failedCount ?? null, href: '/finance/payments' },
            ]}
          />
          {failedPayments.length > 0 && (
            <div className="mt-4 border-t border-slate-100 pt-4">
              <h3 className="text-sm font-bold text-slate-900">Latest failed payments</h3>
              <ul className="mt-2 space-y-2">
                {failedPayments.map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-3 text-sm">
                    <span className="min-w-0">
                      <span className="block text-slate-800">{p.who}</span>
                      <span className="block break-all text-xs text-slate-500">{p.when} · {p.reference}</span>
                    </span>
                    <span className="shrink-0 text-right font-semibold tabular-nums text-slate-900">{ETB(p.amount)}<span className="block text-xs font-medium text-rose-700">{p.status}</span></span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Panel title="Money collected each month (ETB)" action={<PanelLink href="/finance/reports">Financial report</PanelLink>}>
          {report ? <MonthColumns rows={report.collectionsByMonth} /> : reportError ? <EmptyNote>The monthly figures could not be loaded: {reportError}</EmptyNote> : <LoadingLines rows={4} />}
        </Panel>
        <Panel title="How people paid">
          {report ? (
            report.collectionsByChannel.length === 0 ? (
              <EmptyNote>No verified payment this academic year yet.</EmptyNote>
            ) : (
              <ValueBars
                rows={[...report.collectionsByChannel].sort((a, b) => b.amountEtb - a.amountEtb).map((c) => ({ label: PROVIDER_LABEL[c.provider] ?? c.provider, value: c.amountEtb, note: `${c.count} payment${c.count === 1 ? '' : 's'}` }))}
                format={ETB}
              />
            )
          ) : reportError ? <EmptyNote>The payment channels could not be loaded.</EmptyNote> : <LoadingLines />}
          {summary && (
            <p className="mt-4 text-xs text-slate-600">
              Chapa online: {summary.chapaTest.verifiedCount} verified, {ETB(summary.chapaTest.verifiedEtb)}. <Link href="/finance/receipts" className="font-bold text-[#0B1843] hover:underline">Receipts</Link>
            </p>
          )}
        </Panel>
      </div>
    </WhenReady>
  );
}
