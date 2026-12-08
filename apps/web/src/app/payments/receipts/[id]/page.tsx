'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, FlaskConical, Loader2, Printer, Receipt } from 'lucide-react';

interface ReceiptView {
  id: string;
  receiptNumber: string;
  issuedToName: string;
  amountEtb: string | number;
  issuedAt: string;
  coveredPeriodsJson: unknown;
  payment?: {
    provider?: string | null;
    providerReference?: string | null;
    paymentMethod?: string | null;
    currency?: string | null;
    verifiedAt?: string | null;
    paymentAllocations?: Array<{ amount?: string | number; obligation?: { periodLabel?: string | null } | null }>;
  } | null;
}

const etb = (v: string | number) =>
  `${Number(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;

/** A receipt the school issued after verifying the payment. Ownership is enforced by the API. */
export default function ReceiptPage({ params }: { params: { id: string } }) {
  const [receipt, setReceipt] = useState<ReceiptView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/v1/finance/receipts/${encodeURIComponent(params.id)}`, { credentials: 'include', cache: 'no-store' });
        const body = await res.json().catch(() => null);
        if (cancelled) return;
        if (res.status === 401) return setError('Please sign in to view this receipt.');
        if (!res.ok) return setError(body?.error?.message || 'Receipt not found.');
        setReceipt(body?.data && !('receiptNumber' in body) ? body.data : body);
      } catch {
        if (!cancelled) setError('Unable to reach the server.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [params.id]);

  const isChapa = receipt?.payment?.provider === 'chapa';
  const periods = (receipt?.payment?.paymentAllocations ?? []).filter((a) => a.obligation?.periodLabel);

  return (
    <main className="min-h-screen bg-slate-50 p-4 flex justify-center">
      <div className="w-full max-w-lg space-y-3">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4 print:shadow-none print:border-0">
          {isChapa && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              <FlaskConical className="w-4 h-4 shrink-0 mt-0.5" />
              <span><strong>TEST PAYMENT.</strong> Paid through Chapa&apos;s sandbox (test mode). No real money was charged.</span>
            </div>
          )}
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-stitch-primary" />
            <h1 className="text-lg font-bold text-slate-900">MAFED Academy · Payment receipt</h1>
          </div>
          {!receipt && !error && (
            <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Loading receipt…</div>
          )}
          {error && (
            <div className="flex items-center gap-2 text-sm text-rose-700"><AlertCircle className="w-4 h-4" /> {error}</div>
          )}
          {receipt && (
            <dl className="text-sm divide-y divide-slate-100">
              <div className="flex justify-between py-2"><dt className="text-slate-500">Receipt number</dt><dd className="font-mono font-semibold">{receipt.receiptNumber}</dd></div>
              <div className="flex justify-between py-2"><dt className="text-slate-500">Issued to</dt><dd>{receipt.issuedToName}</dd></div>
              <div className="flex justify-between py-2"><dt className="text-slate-500">Amount</dt><dd className="font-bold">{etb(receipt.amountEtb)}</dd></div>
              <div className="flex justify-between py-2"><dt className="text-slate-500">Issued</dt><dd>{new Date(receipt.issuedAt).toLocaleString()}</dd></div>
              {receipt.payment?.providerReference && (
                <div className="flex justify-between py-2"><dt className="text-slate-500">Transaction reference</dt><dd className="font-mono text-xs">{receipt.payment.providerReference}</dd></div>
              )}
              <div className="flex justify-between py-2">
                <dt className="text-slate-500">Paid via</dt>
                <dd>{isChapa ? `Chapa (TEST)${receipt.payment?.paymentMethod ? ` · ${receipt.payment.paymentMethod}` : ''}` : receipt.payment?.provider ?? '—'}</dd>
              </div>
              {periods.length > 0 && (
                <div className="py-2">
                  <dt className="text-slate-500 mb-1">Covers</dt>
                  <dd className="space-y-0.5">
                    {periods.map((a, i) => (
                      <div key={i} className="flex justify-between text-xs"><span>{a.obligation?.periodLabel}</span><span className="tabular-nums">{etb(a.amount ?? 0)}</span></div>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          )}
        </div>
        <div className="flex justify-center gap-2 print:hidden">
          {receipt && (
            <button type="button" onClick={() => window.print()} className="text-xs font-bold px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 inline-flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          )}
          <Link href="/student/finance" className="text-xs font-bold px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50">Student finance</Link>
          <Link href="/parent/finance" className="text-xs font-bold px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50">Guardian finance</Link>
        </div>
      </div>
    </main>
  );
}
