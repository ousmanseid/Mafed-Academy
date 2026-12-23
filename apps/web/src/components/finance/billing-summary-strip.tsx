'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { billingGet, ETB, type BillingSummary } from './billing-client';

/**
 * Finance dashboard figures for the current academic year, read from the billing API. Verified money is
 * revenue; pending Chapa TEST checkouts are shown apart and never counted.
 */
export function BillingSummaryStrip({ onSummary }: { onSummary?: (s: BillingSummary) => void }) {
  const [s, setS] = useState<BillingSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await billingGet<BillingSummary>('summary');
      setS(next);
      setError(null);
      onSummary?.(next);
    } catch (e: any) {
      setError(e.message);
    }
  }, [onSummary]);

  useEffect(() => {
    void load();
  }, [load]);
  useRealtimeSync(['finance'], () => void load());

  if (error) return <p className="text-xs text-rose-700">Billing figures unavailable: {error}</p>;
  if (!s) return null;

  const tariffLine = Object.entries(s.tariffs)
    .map(([k, v]) => `${v} ${k === 'Active' ? 'approved' : k.toLowerCase()}`)
    .join(' · ');

  return (
    <Card className="p-5 border-slate-200 bg-white" data-testid="billing-summary">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div>
          <h2 className="text-base font-bold text-slate-900">Fees, invoices &amp; online payments</h2>
          <p className="text-xs text-slate-500">
            Tariffs: {tariffLine || 'none'} · {s.billableFeeItems} billable fee(s) · {s.invoices.feesAssigned} fee assignment(s)
          </p>
        </div>
        <div className="flex gap-3 text-xs font-semibold">
          <Link href="/finance/tariffs" className="underline text-slate-700">
            Tariffs
          </Link>
          <Link href="/finance/invoices" className="underline text-slate-700">
            Invoices
          </Link>
        </div>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 2xl:grid-cols-8 gap-3 mt-4 text-xs">
        {[
          ['Invoices', String(s.invoices.total - s.invoices.cancelled)],
          ['Unpaid', String(s.invoices.issued)],
          ['Partially paid', String(s.invoices.partiallyPaid)],
          ['Paid', String(s.invoices.paid)],
          ['Billed', ETB(s.amounts.billedEtb)],
          ['Collected', ETB(s.amounts.collectedEtb)],
          ['Outstanding', ETB(s.amounts.outstandingEtb)],
          ['Receipts', String(s.receipts)],
        ].map(([k, v]) => (
          <div key={k} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
            <p className="text-slate-500">{k}</p>
            <p className="font-mono font-bold text-slate-900">{v}</p>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <Badge className="bg-indigo-50 text-indigo-900 border-indigo-200 text-[10px]">Chapa online</Badge>
        <span className="text-emerald-800">
          {s.chapaTest.verifiedCount} verified · {ETB(s.chapaTest.verifiedEtb)}
        </span>
        <span className="text-amber-800">
          {s.chapaTest.pendingCount} pending · {ETB(s.chapaTest.pendingEtb)} (not revenue)
        </span>
        <span className="text-rose-700">{s.chapaTest.failedCount} failed / cancelled</span>
        <span className="text-slate-500 ml-auto">
          Verified revenue, all channels: <strong className="font-mono text-slate-900">{ETB(s.payments.verifiedRevenueEtb)}</strong>
        </span>
      </div>
    </Card>
  );
}
