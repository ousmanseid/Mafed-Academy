'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { TariffBoard } from '@/components/finance/tariff-board';

/**
 * Fee tariffs (BR-023, PR-04): Finance proposes a tariff per academic year and adds its fees
 * (registration, tuition, grade-specific and other fees). The School Director approves it; only an
 * approved tariff can be billed, and an approved tariff can no longer be changed.
 */
export default function FeeTariffsPage() {
  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/finance" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Back to finance">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">Fee Tariffs &amp; Schedules</h1>
            <Badge variant="neutral" className="bg-blue-50 text-blue-900 border-blue-200 text-xs">
              BR-023 · PR-04
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Propose the fees for an academic year. The School Director approves the tariff; then assign the fees to
            students on <Link href="/finance/invoices" className="underline">Student Invoices</Link>.
          </p>
        </div>
      </div>
      <TariffBoard mode="finance" />
    </div>
  );
}
