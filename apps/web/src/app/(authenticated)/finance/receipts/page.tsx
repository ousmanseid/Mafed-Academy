'use client';

import { PROVIDER_LABEL } from '@/components/finance/billing-client';
import { ReceiptSignature } from '@/components/signatures/signature-block';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from '@/components/ui/link';
import { Printer, ArrowLeft, RefreshCw, Shield } from 'lucide-react';
import { FilterBar, useFilters } from '@/components/ui/filter-bar';
import { Pager } from '@/components/ui/pager';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { toast } from '@/lib/toast';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { showThenRefresh, getCachedSnapshot, expireClientCache } from '@/lib/client-cache';
import { QrCodeSvg } from '@/components/registrar/qr-code-svg';
import { SchoolStamp } from '@/components/signatures/school-stamp';

interface ReceiptRow {
  id: string;
  receiptNumber: string;
  issuedToName: string;
  issuedAt: string;
  /** Public check page of this receipt, with the code that confirms payer and amount. */
  verifyUrl?: string | null;
  payment?: {
    id: string;
    provider: string;
    providerReference: string;
    amount: string | number;
    currency: string;
    notes?: string | null;
  } | null;
}

const LIST_URL = '/api/v1/finance/receipts';
const PAGE_SIZE = 50;
const CHANNEL_OPTIONS = [
  { value: 'chapa', label: 'Chapa (online)' },
  { value: 'office', label: 'Recorded by Finance (cash / bank)' },
];

export default function OfficialReceiptsRegisterPage() {
  const [receipts, setReceipts] = useState<ReceiptRow[]>(() => {
    const cached = getCachedSnapshot<ReceiptRow[]>('/api/v1/finance/receipts');
    return Array.isArray(cached) ? cached : [];
  });
  const [skip, setSkip] = useState(0);
  const filters = useFilters({ search: '', channel: '', from: '', to: '' }, () => setSkip(0));
  const { search: q, channel, from, to } = filters.applied;
  const [isLoading, setIsLoading] = useState(
    () => !Array.isArray(getCachedSnapshot<ReceiptRow[]>('/api/v1/finance/receipts')),
  );
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptRow | null>(null);

  const requestSeq = useRef(0);
  const loadReceipts = useCallback(
    async (silent = false, force = false) => {
      const mine = ++requestSeq.current;
      const qs = new URLSearchParams();
      for (const [key, value] of Object.entries({ q: q.trim(), channel, from, to, skip: skip ? String(skip) : '' })) {
        if (value) qs.set(key, value);
      }
      const url = qs.size ? `${LIST_URL}?${qs}` : LIST_URL;
      try {
        if (force) expireClientCache(LIST_URL);
        if (!silent) setIsLoading(true);
        const out = await showThenRefresh<ReceiptRow[]>(
          url,
          (rows) => {
            if (mine === requestSeq.current && Array.isArray(rows)) setReceipts(rows);
          },
          { ttlMs: 15_000, force },
        );
        if (!out.ok && !silent && mine === requestSeq.current) {
          toast.error(out.error || 'Receipts could not be loaded. Try again.', { id: 'finance-receipts-load' });
        }
      } finally {
        if (mine === requestSeq.current) setIsLoading(false);
      }
    },
    [q, channel, from, to, skip],
  );

  useEffect(() => {
    void loadReceipts();
  }, [loadReceipts]);

  useRealtimeSync(['finance'], () => void loadReceipts(true, true));

  return (
    <div className="space-y-6 max-w-7xl mx-auto md:p-6 pb-16">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link aria-label="Back to Finance" href="/finance" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Official Receipts
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadReceipts(false, true)} aria-label="Refresh receipts" className="text-xs">
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      <Card className="p-5 border-slate-200 bg-white">
        <FilterBar
          className="mb-4"
          filters={filters}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Receipt number, payer or payment reference' },
            { id: 'channel', type: 'select', label: 'Channel', allLabel: 'All channels', options: CHANNEL_OPTIONS },
            { id: 'from', type: 'date', label: 'Issued from' },
            { id: 'to', type: 'date', label: 'Issued to' },
          ]}
        />
        <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Receipt number</th>
                <th className="py-2.5 px-3">Issued To</th>
                <th className="py-2.5 px-3">Amount (ETB)</th>
                <th className="py-2.5 px-3">Channel &amp; Reference</th>
                <th className="py-2.5 px-3">Issued Date</th>
                <th className="py-2.5 px-3 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {receipts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    {isLoading ? 'Loading receipts...' : filters.active ? 'No receipts match these filters.' : 'No official receipts issued yet.'}
                  </td>
                </tr>
              ) : (
                receipts.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-purple-950">{r.receiptNumber}</td>
                    <td className="py-3 px-3 font-semibold text-slate-900">{r.issuedToName}</td>
                    <td className="py-3 px-3 font-mono font-bold text-slate-900">
                      ETB {Number(r.payment?.amount || 0).toLocaleString()}
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-medium text-slate-800 block">{PROVIDER_LABEL[r.payment?.provider ?? ''] ?? r.payment?.provider ?? 'N/A'}</span>
                      <span className="text-[10px] font-mono text-slate-500">
                        {r.payment?.providerReference || 'N/A'}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px]">
                      {new Date(r.issuedAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedReceipt(r)}
                        className="px-2.5 py-1 rounded border border-slate-200 text-xs font-bold text-[#0B1843] hover:bg-slate-50"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pager offset={skip} pageSize={PAGE_SIZE} shown={receipts.length} loading={isLoading} onChange={setSkip} />
      </Card>

      {selectedReceipt && (
        <div data-print-modal className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4" data-dialog role="dialog" aria-modal="true" aria-label="Receipt">
          <div className="relative bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-[#0B1843]" />
                <span className="font-bold text-sm text-slate-900">MAFED Official Payment Receipt</span>
              </div>
              <button onClick={() => setSelectedReceipt(null)} className="text-slate-500 font-bold">✕</button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Receipt number:</span>
                <strong className="font-mono">{selectedReceipt.receiptNumber}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Issued To:</span>
                <strong>{selectedReceipt.issuedToName}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Amount Paid:</span>
                <strong className="font-mono text-emerald-800">
                  ETB {Number(selectedReceipt.payment?.amount || 0).toLocaleString()}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Method / Ref:</span>
                <span className="font-mono">
                  {PROVIDER_LABEL[selectedReceipt.payment?.provider ?? ''] ?? selectedReceipt.payment?.provider} · {selectedReceipt.payment?.providerReference}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Issued At:</span>
                <span>{new Date(selectedReceipt.issuedAt).toLocaleString()}</span>
              </div>
              <ReceiptSignature receiptId={selectedReceipt.id} />
              <SchoolStamp on="card" />
              <div className="pt-3 mt-2 border-t border-slate-100 flex flex-col items-center gap-2 text-center">
                <QrCodeSvg
                  value={
                    typeof window !== 'undefined'
                      ? `${window.location.origin}${selectedReceipt.verifyUrl || `/verify/receipt/${encodeURIComponent(selectedReceipt.receiptNumber)}`}`
                      : selectedReceipt.receiptNumber
                  }
                  size={108} className="relative z-10"
                />
                <Link
                  href={selectedReceipt.verifyUrl || `/verify/receipt/${encodeURIComponent(selectedReceipt.receiptNumber)}`}
                  target="_blank"
                  className="text-[11px] font-bold text-[#0B1843] hover:underline"
                >
                  Verify receipt
                </Link>
              </div>
            </div>
            <div data-print-hide className="pt-3 border-t flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => typeof window !== 'undefined' && window.print()}>
                <Printer className="w-3.5 h-3.5 mr-1" /> Print
              </Button>
              <Button size="sm" onClick={() => setSelectedReceipt(null)} className="bg-[#0B1843] text-white">
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
