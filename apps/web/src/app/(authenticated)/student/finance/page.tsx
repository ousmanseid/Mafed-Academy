'use client';

import React from 'react';
import { DollarSign } from 'lucide-react';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { FeeInvoicesPanel } from '@/components/finance/fee-invoices-panel';
import { ActorCode } from '@mafed/shared';

/**
 * Student fees: invoices, balances and payment history come from PostgreSQL through the API.
 * Online payment uses Chapa hosted checkout; an invoice is marked paid only after the server
 * verifies the transaction with Chapa.
 */
export default function StudentFinancePage() {
  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <DollarSign className="w-4 h-4 text-stitch-gold" />
          <span>Fees &amp; payments</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Tuition &amp; payment history</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Your invoices, balances and receipts. Cash and bank deposits are recorded by the Finance Office.
        </p>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_11}
        customNotice="Fees are set by the school administration. Online payments are confirmed with the payment gateway before an invoice is marked paid. For questions about a charge, contact the Finance Office."
      />

      <FeeInvoicesPanel />
    </div>
  );
}
