'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Search, Printer, ArrowLeft, RefreshCw, Shield } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot, invalidateClientCache } from '@/lib/client-cache';
import { QrCodeSvg } from '@/components/registrar/qr-code-svg';

interface ReceiptRow {
  id: string;
  receiptNumber: string;
  issuedToName: string;
  issuedAt: string;
  qrPayload?: string | null;
  payment?: {
    id: string;
    provider: string;
    providerReference: string;
    amount: string | number;
    currency: string;
    notes?: string | null;
  } | null;
}

export default function OfficialReceiptsRegisterPage() {
  const [receipts, setReceipts] = useState<ReceiptRow[]>(() => {
    const cached = getCachedSnapshot<ReceiptRow[]>('/api/v1/finance/receipts');
    return Array.isArray(cached) ? cached : [];
  });
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(
    () => !Array.isArray(getCachedSnapshot<ReceiptRow[]>('/api/v1/finance/receipts')),
  );
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptRow | null>(null);

  const loadReceipts = useCallback(async (silent = false, force = false) => {
    if (!silent) setIsLoading(true);
    try {
      if (force) invalidateClientCache('/api/v1/finance/receipts');
      const { ok, data } = await cachedJsonFetch<ReceiptRow[]>('/api/v1/finance/receipts', {
        ttlMs: 15_000,
        force,
      });
      if (ok && Array.isArray(data)) {
        setReceipts(data);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReceipts();
  }, [loadReceipts]);

  useRealtimeSync(['finance'], () => void loadReceipts(true, true));

  const filtered = receipts.filter((r) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      r.receiptNumber.toLowerCase().includes(q) ||
      r.issuedToName.toLowerCase().includes(q) ||
      (r.payment?.providerReference || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/finance" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Official Receipts Register
            </h1>
            <Badge variant="neutral" className="bg-purple-50 text-purple-900 border-purple-200 text-xs">
              UC-33 / IC-13
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Official institutional payment receipts issued for verified admission and tuition payments
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search receipt # or payee..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg w-64"
            />
          </div>
          <Button variant="outline" size="sm" onClick={() => void loadReceipts(false, true)} className="text-xs">
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      <Card className="p-5 border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Receipt Serial</th>
                <th className="py-2.5 px-3">Issued To</th>
                <th className="py-2.5 px-3">Amount (ETB)</th>
                <th className="py-2.5 px-3">Channel &amp; Reference</th>
                <th className="py-2.5 px-3">Issued Date</th>
                <th className="py-2.5 px-3 text-right">Voucher</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    {isLoading ? 'Loading receipts...' : 'No official receipts issued yet.'}
                  </td>
                </tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-purple-950">{r.receiptNumber}</td>
                    <td className="py-3 px-3 font-semibold text-slate-900">{r.issuedToName}</td>
                    <td className="py-3 px-3 font-mono font-bold text-slate-900">
                      ETB {Number(r.payment?.amount || 0).toLocaleString()}
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-medium text-slate-800 block">{r.payment?.provider || 'N/A'}</span>
                      <span className="text-[10px] font-mono text-slate-400">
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
                        View Voucher
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {selectedReceipt && (
        <div data-print-modal className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-[#0B1843]" />
                <span className="font-bold text-sm text-slate-900">MAFED Official Payment Receipt</span>
              </div>
              <button onClick={() => setSelectedReceipt(null)} className="text-slate-400 font-bold">✕</button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Receipt Serial:</span>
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
                  {selectedReceipt.payment?.provider} · {selectedReceipt.payment?.providerReference}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Issued At:</span>
                <span>{new Date(selectedReceipt.issuedAt).toLocaleString()}</span>
              </div>
              <div className="pt-3 mt-2 border-t border-slate-100 flex flex-col items-center gap-2 text-center">
                <QrCodeSvg
                  value={
                    selectedReceipt.qrPayload ||
                    (typeof window !== 'undefined'
                      ? `${window.location.origin}/verify/receipt/${encodeURIComponent(selectedReceipt.receiptNumber)}`
                      : selectedReceipt.receiptNumber)
                  }
                  size={108}
                />
                <Link
                  href={`/verify/receipt/${encodeURIComponent(selectedReceipt.receiptNumber)}`}
                  target="_blank"
                  className="text-[11px] font-bold text-[#0B1843] hover:underline"
                >
                  Open public receipt verification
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
