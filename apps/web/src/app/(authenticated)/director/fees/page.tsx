'use client';

import React from 'react';
import { Badge } from '@/components/ui/badge';
import { TariffBoard } from '@/components/finance/tariff-board';

/**
 * Director approval of fee tariffs (BR-023, SC-06). Finance proposes; the Director approves. Approval
 * makes the tariff billable for the academic year and locks it against changes.
 */
export default function DirectorFeeApprovalsPage() {
  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      <div className="pb-2 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">Fee Tariff Approvals</h1>
          <Badge variant="neutral" className="bg-blue-50 text-blue-900 border-blue-200 text-xs">
            BR-023 · SC-06
          </Badge>
        </div>
        <p className="text-sm text-slate-500 mt-1">
          Review the fees Finance proposes for each academic year. Once approved, a tariff is the only source of
          the amounts students and guardians are billed, and it cannot be changed.
        </p>
      </div>
      <TariffBoard mode="director" />
    </div>
  );
}
