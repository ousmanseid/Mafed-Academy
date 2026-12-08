'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle, RefreshCw, Search, XCircle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { billingGet, billingPost, ETB } from '@/components/finance/billing-client';

interface RefundRow {
  id: string;
  paymentId: string;
  amountEtb: number;
  reason: string;
  status: string;
  requestedByUserId: string;
  approvedByUserId: string | null;
  createdAt: string;
  payment: {
    id: string;
    provider: string;
    providerReference: string | null;
    amount: number;
    status: string;
    invoice: { invoiceNumber: string } | null;
    receipt: { receiptNumber: string } | null;
  } | null;
}

interface PaymentHit {
  id: string;
  provider: string;
  providerReference: string | null;
  amount: number | string;
  status: string;
  invoiceNumber: string | null;
  studentName: string | null;
  studentCode: string | null;
  applicationNumber: string | null;
  receipt: { receiptNumber: string } | null;
  createdAt: string;
}

const REFUNDABLE = ['Verified', 'Allocated', 'Receipted'];

const STATUS_STYLE: Record<string, string> = {
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  Approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Processed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Rejected: 'bg-rose-50 text-rose-800 border-rose-200',
};

/**
 * Refunds against verified payments (BR-024, SC-06, SC-29). Finance requests a refund against a real payment
 * with a written reason; the Director (or superadmin) approves or rejects it, never the requester. Approval
 * reverses the payment's allocations, so the invoice balance reopens; the payment record itself is kept.
 */
export function RefundsBoard({ mode }: { mode: 'finance' | 'director' }) {
  const [rows, setRows] = useState<RefundRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>(mode === 'director' ? 'Pending' : '');
  const [busy, setBusy] = useState<string | null>(null);
  const [comments, setComments] = useState<Record<string, string>>({});

  // Request form (Finance)
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<PaymentHit[] | null>(null);
  const [picked, setPicked] = useState<PaymentHit | null>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      setRows(await billingGet<RefundRow[]>('refunds'));
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const search = async () => {
    setError(null);
    setPicked(null);
    try {
      const list = await billingGet<PaymentHit[]>('payments', { q: q.trim(), limit: 25 });
      setHits(list.filter((p) => REFUNDABLE.includes(p.status)));
    } catch (e: any) {
      setError(e.message);
    }
  };

  const submitRequest = async () => {
    if (!picked) return;
    setBusy('request');
    setError(null);
    setNotice(null);
    try {
      await billingPost('refunds/request', { paymentId: picked.id, amountEtb: Number(amount), reason: reason.trim() });
      setNotice('Refund requested. It waits for the Director’s decision; nothing is paid out until it is approved.');
      setPicked(null);
      setHits(null);
      setAmount('');
      setReason('');
      setQ('');
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const review = async (refundId: string, decision: 'Approve' | 'Reject') => {
    const reviewerComment = (comments[refundId] ?? '').trim();
    if (decision === 'Reject' && reviewerComment.length < 5) {
      setError('Give a reason when rejecting a refund.');
      return;
    }
    setBusy(refundId);
    setError(null);
    setNotice(null);
    try {
      await billingPost('refunds/review', { refundId, decision, reviewerComment: reviewerComment || undefined });
      setNotice(decision === 'Approve' ? 'Refund approved; the invoice balance has been reopened.' : 'Refund rejected.');
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const shown = (rows ?? []).filter((r) => !filter || r.status === filter);
  const amountNum = Number(amount);
  const canRequest = picked && amountNum > 0 && amountNum <= Number(picked.amount) && reason.trim().length >= 10;

  return (
    <div className="space-y-6">
      {error && (
        <p className="text-sm text-rose-700" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="text-sm text-emerald-700" role="status">
          {notice}
        </p>
      )}

      {mode === 'finance' && (
        <Card className="p-4 space-y-3">
          <h2 className="text-sm font-bold text-slate-800">Request a refund</h2>
          <p className="text-xs text-slate-500">
            Find the verified payment by receipt number, invoice number or payment reference. The Director decides;
            you cannot approve your own request.
          </p>
          <div className="flex gap-2">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && q.trim() && void search()}
              placeholder="Receipt, invoice or reference"
              aria-label="Find payment"
              className="flex-1 text-xs px-3 py-2 rounded-lg border border-slate-300"
            />
            <button
              type="button"
              onClick={() => void search()}
              disabled={!q.trim()}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 disabled:opacity-50"
            >
              <Search className="w-4 h-4" /> Find
            </button>
          </div>
          {hits && hits.length === 0 && <p className="text-xs text-slate-500">No verified payment matches.</p>}
          {hits && hits.length > 0 && !picked && (
            <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {hits.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setPicked(p);
                      setAmount('');
                    }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 flex justify-between gap-3"
                  >
                    <span>
                      <span className="font-semibold text-slate-800">{p.studentName ?? p.applicationNumber ?? '—'}</span>{' '}
                      {p.studentCode && <span className="text-slate-500">{p.studentCode}</span>} · {p.invoiceNumber ?? 'no invoice'} ·{' '}
                      {p.receipt?.receiptNumber ?? 'no receipt'} · {p.provider}
                    </span>
                    <span className="font-mono">{ETB(Number(p.amount))}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {picked && (
            <div className="space-y-2 border border-slate-200 rounded-lg p-3">
              <p className="text-xs text-slate-700">
                Payment {picked.receipt?.receiptNumber ?? picked.providerReference ?? picked.id} · {picked.invoiceNumber} ·{' '}
                <span className="font-mono">{ETB(Number(picked.amount))}</span>{' '}
                <button type="button" className="underline text-slate-500" onClick={() => setPicked(null)}>
                  change
                </button>
              </p>
              <input
                type="number"
                min={0.01}
                step="0.01"
                max={Number(picked.amount)}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Amount (ETB)"
                aria-label="Refund amount"
                className="w-48 text-xs px-3 py-2 rounded-lg border border-slate-300"
              />
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason (at least 10 characters)"
                aria-label="Refund reason"
                rows={2}
                className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300"
              />
              <button
                type="button"
                onClick={() => void submitRequest()}
                disabled={!canRequest || busy === 'request'}
                className="px-3 py-2 text-xs font-semibold rounded-lg bg-stitch-primary text-white disabled:opacity-50"
              >
                {busy === 'request' ? 'Submitting…' : 'Submit for Director approval'}
              </button>
            </div>
          )}
        </Card>
      )}

      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-800">{mode === 'director' ? 'Refund requests' : 'Refunds'}</h2>
          <div className="flex items-center gap-2">
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              aria-label="Refund status"
              className="text-xs px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
            >
              <option value="">All statuses</option>
              <option value="Pending">Pending</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
            </select>
            <button type="button" onClick={() => void load()} className="p-1.5 rounded-lg border border-slate-300" aria-label="Refresh refunds">
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>
        {!rows && !error && <p className="text-xs text-slate-500">Loading…</p>}
        {rows && shown.length === 0 && <p className="text-xs text-slate-500 py-4 text-center">No refunds.</p>}
        {shown.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                  <th className="py-2 px-3">Requested</th>
                  <th className="py-2 px-3">Payment</th>
                  <th className="py-2 px-3 text-right">Paid</th>
                  <th className="py-2 px-3 text-right">Refund</th>
                  <th className="py-2 px-3">Reason</th>
                  <th className="py-2 px-3">Status</th>
                  {mode === 'director' && <th className="py-2 px-3">Decision</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shown.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="py-2 px-3 whitespace-nowrap">{new Date(r.createdAt).toLocaleDateString()}</td>
                    <td className="py-2 px-3">
                      <div className="font-semibold text-slate-800">{r.payment?.receipt?.receiptNumber ?? r.payment?.providerReference ?? '—'}</div>
                      <div className="text-slate-500">
                        {r.payment?.invoice?.invoiceNumber ?? '—'} · {r.payment?.provider ?? '—'}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right font-mono">{r.payment ? ETB(r.payment.amount) : '—'}</td>
                    <td className="py-2 px-3 text-right font-mono font-semibold">{ETB(r.amountEtb)}</td>
                    <td className="py-2 px-3 max-w-xs whitespace-pre-wrap">{r.reason}</td>
                    <td className="py-2 px-3">
                      <Badge variant="neutral" className={`text-[10px] ${STATUS_STYLE[r.status] ?? ''}`}>
                        {r.status}
                      </Badge>
                    </td>
                    {mode === 'director' && (
                      <td className="py-2 px-3 min-w-[220px]">
                        {r.status === 'Pending' ? (
                          <div className="space-y-1">
                            <input
                              value={comments[r.id] ?? ''}
                              onChange={(e) => setComments((c) => ({ ...c, [r.id]: e.target.value }))}
                              placeholder="Comment (required to reject)"
                              aria-label="Decision comment"
                              className="w-full text-xs px-2 py-1 rounded border border-slate-300"
                            />
                            <div className="flex gap-1">
                              <button
                                type="button"
                                onClick={() => void review(r.id, 'Approve')}
                                disabled={busy === r.id}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 text-white disabled:opacity-50"
                              >
                                <CheckCircle className="w-3 h-3" /> Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => void review(r.id, 'Reject')}
                                disabled={busy === r.id}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-600 text-white disabled:opacity-50"
                              >
                                <XCircle className="w-3 h-3" /> Reject
                              </button>
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">Decided</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
