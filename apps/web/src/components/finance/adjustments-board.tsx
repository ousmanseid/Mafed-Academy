'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { readable } from '@/lib/display-text';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Plus, RefreshCw, Search } from 'lucide-react';
import { FilterBar, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { billingShow, ETB } from '@/components/finance/billing-client';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { toast } from '@/lib/toast';

interface AdjustmentRow {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  invoiceStatus: string;
  periodLabel: string | null;
  adjustmentType: string;
  amountEtb: number;
  reason: string;
  approvedByName: string | null;
  createdAt: string;
  studentName: string | null;
  studentCode: string | null;
  applicationNumber: string | null;
}

interface AdjustmentPage {
  items: AdjustmentRow[];
  total: number | null;
  totalEtb: number;
  limit: number;
  offset: number;
}

const PAGE = 25;
const TYPE_LABEL: Record<string, string> = { Credit: 'Discount', Waiver: 'Exemption', Debit: 'Charge' };

/**
 * Register of discounts and exemptions recorded on invoices (BR-025: append-only, audited). New adjustments are
 * recorded from the invoice itself (Student Invoices → open the invoice → "Authorized discount or exemption"), so
 * the amount is checked against that invoice's outstanding balance.
 */
export function AdjustmentsBoard({ canCreate = true }: { canCreate?: boolean }) {
  const [page, setPage] = useState<AdjustmentPage | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [offset, setOffset] = useState(0);
  const filters = useFilters({ search: '', type: '', from: '', to: '' }, () => setOffset(0));
  const { search, type, from, to } = filters.applied;

  const seq = useRef(0);
  const load = useCallback(
    async (quiet = false) => {
      const mine = ++seq.current;
      if (!quiet) setLoadFailed(false);
      try {
        await billingShow<AdjustmentPage>('adjustments', {
          type: type || undefined,
          from: from || undefined,
          to: to || undefined,
          q: search.trim() || undefined,
          limit: PAGE,
          offset,
        }, (data) => {
          if (mine !== seq.current) return;
          setPage(data);
          setLoadFailed(false);
        });
      } catch (e: any) {
        if (mine !== seq.current || quiet) return;
        setLoadFailed(true);
        toast.error(e.message);
      }
    },
    [type, from, to, search, offset],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimeSync(['finance', 'director'], () => void load(true));

  const rows = page?.items ?? [];
  const total = page?.total ?? null;
  const hasNext = total != null ? offset + PAGE < total : rows.length === PAGE;

  return (
    <Card className="p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-800">Discounts and exemptions</h2>
          <p className="text-xs text-slate-500">
            Every reduction recorded on an invoice, newest first. Records are never edited or deleted.
            {page && page.total != null && page.total > 0 && (
              <>
                {' '}
                {page.total} in this view, {ETB(page.totalEtb)} in total.
              </>
            )}
          </p>
        </div>
        {canCreate && (
          <Link
            href="/finance/invoices"
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg bg-stitch-primary text-white"
            title="Open the invoice, then use “Authorized discount or exemption”"
          >
            <Plus className="w-4 h-4" /> Record a discount or exemption
          </Link>
        )}
      </div>
      {canCreate && (
        <p className="text-[11px] text-slate-500">
          To record one, open the student’s invoice on Student Invoices and use “Authorized discount or exemption”: the amount is checked
          against what is still owed on that invoice.
        </p>
      )}
      <FilterBar
        filters={filters}
        resultCount={page?.total ?? undefined}
        fields={[
          { id: 'search', type: 'search', label: 'Search', placeholder: 'Student, code, invoice, reason' },
          {
            id: 'type',
            type: 'select',
            label: 'Type',
            allLabel: 'All types',
            options: [
              { value: 'Credit', label: 'Discount' },
              { value: 'Waiver', label: 'Exemption' },
            ],
          },
          { id: 'from', type: 'date', label: 'From' },
          { id: 'to', type: 'date', label: 'To' },
        ]}
      >
        <button type="button" onClick={() => void load()} className="p-1.5 rounded-lg border border-slate-300" aria-label="Refresh adjustments">
          <RefreshCw className="w-4 h-4" />
        </button>
      </FilterBar>
      {!page && !loadFailed && <p className="text-xs text-slate-500">Loading…</p>}
      {loadFailed && !page && <p className="text-xs text-rose-600">Adjustments could not be loaded. Use refresh to try again.</p>}
      {page && rows.length === 0 && <p className="text-xs text-slate-500 py-4 text-center">No discounts or exemptions match.</p>}
      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2 px-3">Recorded</th>
                <th className="py-2 px-3">Student / payer</th>
                <th className="py-2 px-3">Invoice</th>
                <th className="py-2 px-3">Type</th>
                <th className="py-2 px-3 text-right">Amount</th>
                <th className="py-2 px-3">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((a) => (
                <tr key={a.id} className="align-top">
                  <td className="py-2 px-3 whitespace-nowrap">
                    <div>{new Date(a.createdAt).toLocaleDateString()}</div>
                    <div className="text-slate-500">{a.approvedByName ?? '—'}</div>
                  </td>
                  <td className="py-2 px-3">
                    <div className="font-semibold text-slate-800">{a.studentName ?? '—'}</div>
                    <div className="text-slate-500">{a.studentCode ?? a.applicationNumber ?? ''}</div>
                  </td>
                  <td className="py-2 px-3">
                    <div className="font-mono">{a.invoiceNumber}</div>
                    <div className="text-slate-500">
                      {a.periodLabel ? `${a.periodLabel} · ` : ''}
                      {readable(a.invoiceStatus)}
                    </div>
                  </td>
                  <td className="py-2 px-3">
                    <Badge variant="neutral" className="text-[10px]">
                      {TYPE_LABEL[a.adjustmentType] ?? a.adjustmentType}
                    </Badge>
                  </td>
                  <td className="py-2 px-3 text-right font-mono font-semibold">{ETB(a.amountEtb)}</td>
                  <td className="py-2 px-3 max-w-xs whitespace-pre-wrap">{a.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {page && (offset > 0 || hasNext) && (
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            {offset + 1}–{offset + rows.length}
            {total != null ? ` of ${total}` : ''}
          </span>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => setOffset((o) => Math.max(0, o - PAGE))}
              disabled={offset === 0}
              className="p-1 rounded border border-slate-300 disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setOffset((o) => o + PAGE)}
              disabled={!hasNext}
              className="p-1 rounded border border-slate-300 disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}
