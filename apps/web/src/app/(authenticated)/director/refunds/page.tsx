'use client';

import React from 'react';
import { Badge } from '@/components/ui/badge';
import { RefundsBoard } from '@/components/finance/refunds-board';

/** Director decision on refunds Finance has requested (BR-024, SC-06, SC-29). */
export default function DirectorRefundApprovalsPage() {
  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      <div className="pb-2 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">Refund Approvals</h1>
          <Badge variant="neutral" className="bg-blue-50 text-blue-900 border-blue-200 text-xs">
            BR-024 · SC-06
          </Badge>
        </div>
        <p className="text-sm text-slate-500 mt-1">
          Approve or reject refunds requested by Finance. An approved refund reopens the invoice balance it was paid
          against; a rejection needs a reason.
        </p>
      </div>
      <RefundsBoard mode="director" />
    </div>
  );
}
