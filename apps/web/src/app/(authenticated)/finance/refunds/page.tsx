'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { RefundsBoard } from '@/components/finance/refunds-board';
import { AdjustmentsBoard } from '@/components/finance/adjustments-board';

const TABS = [
  { key: 'refunds', label: 'Refunds' },
  { key: 'adjustments', label: 'Discounts & exemptions' },
] as const;

/**
 * Refunds & Adjustments (BR-024, BR-025, SC-06). Finance requests a refund against a verified payment; the Director
 * decides; Finance marks the approved refund as paid out. Discounts and exemptions recorded on invoices are listed
 * on the second tab (recorded from the invoice itself on Student Invoices).
 */
export default function RefundsAdjustmentsPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('refunds');
  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      <div className="pb-2 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <Link href="/finance" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Back to Finance">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">Refunds &amp; Adjustments</h1>
          <Badge variant="neutral" className="bg-amber-50 text-amber-900 border-amber-200 text-xs">
            BR-024 · BR-025 · SC-06
          </Badge>
        </div>
        <p className="text-sm text-slate-500 mt-1">
          Refunds need the Director’s approval. Approval reverses the payment’s allocations and reopens the invoice
          balance; the original payment and receipt are kept. Discounts and exemptions lower what a payer still owes.
        </p>
      </div>
      <div role="tablist" aria-label="Refunds and adjustments" className="flex gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`tab-${t.key}`}
            aria-selected={tab === t.key}
            aria-controls={`panel-${t.key}`}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2 text-sm font-semibold -mb-px border-b-2 ${
              tab === t.key ? 'border-stitch-primary text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'refunds' ? <RefundsBoard mode="finance" /> : <AdjustmentsBoard />}
      </div>
    </div>
  );
}
