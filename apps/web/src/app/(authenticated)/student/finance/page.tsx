'use client';

import { useT } from '@/lib/i18n';
import React from 'react';
import { FeeInvoicesPanel } from '@/components/finance/fee-invoices-panel';

/**
 * Student fees: invoices, balances and payment history come from PostgreSQL through the API.
 * Online payment uses Chapa hosted checkout; an invoice is marked paid only after the server
 * verifies the transaction with Chapa.
 */
export default function StudentFinancePage() {
  const tr = useT();
  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="page-head bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">{tr('Fees & payments')}</h1>
      </div>


      <FeeInvoicesPanel />
    </div>
  );
}
