'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { RefundsBoard } from '@/components/finance/refunds-board';

/**
 * Finance refund requests (BR-024, SC-06). Finance requests a refund against a verified payment; the Director
 * decides. Fee waivers and discounts are recorded as invoice adjustments on the Student Invoices page.
 */
export default function RefundsAdjustmentsPage() {
  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      <div className="pb-2 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <Link href="/finance" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Back to Finance">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">Refunds</h1>
          <Badge variant="neutral" className="bg-amber-50 text-amber-900 border-amber-200 text-xs">
            BR-024 · SC-06
          </Badge>
        </div>
        <p className="text-sm text-slate-500 mt-1">
          Refunds need the Director’s approval. Approval reverses the payment’s allocations and reopens the invoice
          balance; the original payment and receipt are kept.
        </p>
      </div>
      <RefundsBoard mode="finance" />
    </div>
  );
}
