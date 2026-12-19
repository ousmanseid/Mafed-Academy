'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle, ChevronLeft, ChevronRight, HandCoins, RefreshCw, Search, XCircle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { billingGet, billingPost, ETB } from '@/components/finance/billing-client';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { toast } from '@/lib/toast';

export interface RefundRow {
  id: string;
  paymentId: string;
  amountEtb: number;
  reason: string;
  status: string;
  createdAt: string;
  requestedByUserId: string;
  requestedByName: string | null;
  approvedByUserId: string | null;
  reviewedByName: string | null;
  reviewComment: string | null;
  reviewedAt: string | null;
  processedByName: string | null;
  processedAt: string | null;
  studentName: string | null;
  studentCode: string | null;
  applicationNumber: string | null;
  payment: {
    id: string;
    provider: string;
    providerReference: string | null;
    amount: number;
    status: string;
    invoice: { id: string; invoiceNumber: string } | null;
    receipt: { receiptNumber: string } | null;
  };
}

export interface RefundPage {
  items: RefundRow[];
  total: number | null;
  limit: number;
  offset: number;
  counts: Record<string, number>;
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
const STATUSES = ['Pending', 'Approved', 'Processed', 'Rejected'] as const;
const PAGE = 25;
const MIN_REJECT_COMMENT = 5;

const STATUS_STYLE: Record<string, string> = {
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  Approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Processed: 'bg-sky-50 text-sky-800 border-sky-200',
  Rejected: 'bg-rose-50 text-rose-800 border-rose-200',
};

const STATUS_LABEL: Record<string, string> = {
  Pending: 'Pending',
  Approved: 'Approved',
  Processed: 'Paid out',
  Rejected: 'Rejected',
};

const day = (v: string | null) => (v ? new Date(v).toLocaleDateString() : '—');

/**
 * Refunds against verified payments (BR-024, SC-06, SC-29). Finance requests a refund against a real payment
 * with a written reason; the Director (or superadmin) approves or rejects it, never the requester. Approval
 * reverses the payment's allocations, so the invoice balance reopens; the payment record itself is kept. Finance
 * then pays the money out and marks the refund as paid out. The list is filtered and paged on the server and
 * refreshes by itself when any refund changes (realtime).
 */
export function RefundsBoard({ mode }: { mode: 'finance' | 'director' }) {
  const [page, setPage] = useState<RefundPage | null>(null);
  // Only the list load: while it has failed the table does not claim to be loading.
  const [loadFailed, setLoadFailed] = useState(false);
  const [filter, setFilter] = useState<string>(mode === 'director' ? 'Pending' : '');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [comments, setComments] = useState<Record<string, string>>({});

  // Request form (Finance)
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<PaymentHit[] | null>(null);
  const [picked, setPicked] = useState<PaymentHit | null>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');

  // Only the latest list request may update the table (filters can change while one is in flight).
  const seq = useRef(0);
  const load = useCallback(
    async (quiet = false) => {
      const mine = ++seq.current;
      if (!quiet) setLoadFailed(false);
      try {
        const data = await billingGet<RefundPage>('refunds', {
          status: filter || undefined,
          q: appliedSearch || undefined,
          limit: PAGE,
          offset,
        });
        if (mine === seq.current) {
          setPage(data);
          setLoadFailed(false);
        }
      } catch (e: any) {
        if (mine !== seq.current) return;
        // A background refresh that fails keeps the rows on screen; only a direct load reports the failure.
        if (!quiet) {
          setLoadFailed(true);
          toast.error(e.message);
        }
      }
    },
    [filter, appliedSearch, offset],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Another officer or the Director changed a refund (or an adjustment): refresh quietly.
  useRealtimeSync(['finance', 'director'], () => void load(true));

  const findPayments = async () => {
    setPicked(null);
    try {
      const list = await billingGet<PaymentHit[]>('payments', { q: q.trim(), limit: 25 });
      setHits(list.filter((p) => REFUNDABLE.includes(p.status)));
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const submitRequest = async () => {
    if (!picked || busy) return;
    setBusy('request');
    try {
      await billingPost('refunds/request', { paymentId: picked.id, amountEtb: Number(amount), reason: reason.trim() });
      toast.success('Refund requested. It waits for the Director’s decision; nothing is paid out until it is approved.');
      setPicked(null);
      setHits(null);
      setAmount('');
      setReason('');
      setQ('');
      await load(true);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(null);
    }
  };

  const review = async (refundId: string, decision: 'Approve' | 'Reject') => {
    if (busy) return;
    const reviewerComment = (comments[refundId] ?? '').trim();
    if (decision === 'Reject' && reviewerComment.length < MIN_REJECT_COMMENT) {
      toast.error(`Give a reason of at least ${MIN_REJECT_COMMENT} characters when rejecting a refund.`);
      return;
    }
    setBusy(refundId);
    try {
      await billingPost('refunds/review', { refundId, decision, reviewerComment: reviewerComment || undefined });
      toast.success(decision === 'Approve' ? 'Refund approved; the invoice balance has been reopened.' : 'Refund rejected.');
      setComments((c) => {
        const { [refundId]: _drop, ...rest } = c;
        return rest;
      });
      await load(true);
    } catch (e: any) {
      toast.error(e.message);
      // The refund may have been decided by someone else meanwhile: show its real state.
      if (e?.status === 409) await load(true);
    } finally {
      setBusy(null);
    }
  };

  const markPaidOut = async (refundId: string) => {
    if (busy) return;
    const note = (comments[refundId] ?? '').trim();
    setBusy(refundId);
    try {
      await billingPost('refunds/process', { refundId, note: note || undefined });
      toast.success('Refund marked as paid out to the payer.');
      await load(true);
    } catch (e: any) {
      toast.error(e.message);
      if (e?.status === 409) await load(true);
    } finally {
      setBusy(null);
    }
  };

  const rows = page?.items ?? [];
  const total = page?.total ?? null;
  const amountNum = Number(amount);
  const canRequest = picked && amountNum > 0 && amountNum <= Number(picked.amount) && reason.trim().length >= 10;
  const hasNext = total != null ? offset + PAGE < total : rows.length === PAGE;

  return (
    <div className="space-y-6">
      {mode === 'finance' && (
        <Card className="p-4 space-y-3">
          <h2 className="text-sm font-bold text-slate-800">Request a refund</h2>
          <p className="text-xs text-slate-500">
            Find the verified payment by receipt number, invoice number, student or payment reference. The Director decides;
            you cannot approve your own request.
          </p>
          <div className="flex gap-2">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && q.trim() && void findPayments()}
              placeholder="Receipt, invoice, student or reference"
              aria-label="Find payment"
              className="flex-1 text-xs px-3 py-2 rounded-lg border border-slate-300"
            />
            <button
              type="button"
              onClick={() => void findPayments()}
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
                {picked.studentName && <span className="font-semibold">{picked.studentName} · </span>}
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
                maxLength={1000}
                className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300"
              />
              <button
                type="button"
                onClick={() => void submitRequest()}
                disabled={!canRequest || busy !== null}
                className="px-3 py-2 text-xs font-semibold rounded-lg bg-stitch-primary text-white disabled:opacity-50"
              >
                {busy === 'request' ? 'Submitting…' : 'Submit for Director approval'}
              </button>
            </div>
          )}
        </Card>
      )}

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-800">
            {mode === 'director' ? 'Refund requests' : 'Refunds'}
            {page && (page.counts?.Pending ?? 0) > 0 && (
              <span className="ml-2 text-xs font-semibold text-amber-700">{page.counts.Pending} pending</span>
            )}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <form
              className="flex items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                setOffset(0);
                setAppliedSearch(search.trim());
              }}
            >
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Student, code, invoice, receipt"
                aria-label="Search refunds"
                className="w-56 text-xs px-2 py-1.5 rounded-lg border border-slate-300"
              />
              <button type="submit" className="p-1.5 rounded-lg border border-slate-300" aria-label="Search refunds">
                <Search className="w-4 h-4" />
              </button>
            </form>
            <select
              value={filter}
              onChange={(e) => {
                setOffset(0);
                setFilter(e.target.value);
              }}
              aria-label="Refund status"
              className="text-xs px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
            >
              <option value="">All statuses</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                  {page?.counts ? ` (${page.counts[s] ?? 0})` : ''}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => void load()} className="p-1.5 rounded-lg border border-slate-300" aria-label="Refresh refunds">
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>
        {!page && !loadFailed && <p className="text-xs text-slate-500">Loading…</p>}
        {loadFailed && !page && <p className="text-xs text-rose-600">Refunds could not be loaded. Use refresh to try again.</p>}
        {page && rows.length === 0 && <p className="text-xs text-slate-500 py-4 text-center">No refunds{filter ? ` with status ${STATUS_LABEL[filter]}` : ''}.</p>}
        {rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                  <th className="py-2 px-3">Requested</th>
                  <th className="py-2 px-3">Student / payer</th>
                  <th className="py-2 px-3">Payment</th>
                  <th className="py-2 px-3 text-right">Paid</th>
                  <th className="py-2 px-3 text-right">Refund</th>
                  <th className="py-2 px-3">Reason</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3">{mode === 'director' ? 'Decision' : 'Pay-out'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="py-2 px-3 whitespace-nowrap">
                      <div>{day(r.createdAt)}</div>
                      <div className="text-slate-500">{r.requestedByName ?? '—'}</div>
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-semibold text-slate-800">{r.studentName ?? '—'}</div>
                      <div className="text-slate-500">{r.studentCode ?? r.applicationNumber ?? ''}</div>
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-semibold text-slate-800">{r.payment.receipt?.receiptNumber ?? r.payment.providerReference ?? '—'}</div>
                      <div className="text-slate-500">
                        {r.payment.invoice?.invoiceNumber ?? '—'} · {r.payment.provider}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right font-mono">{ETB(r.payment.amount)}</td>
                    <td className="py-2 px-3 text-right font-mono font-semibold">{ETB(r.amountEtb)}</td>
                    <td className="py-2 px-3 max-w-xs whitespace-pre-wrap">{r.reason}</td>
                    <td className="py-2 px-3">
                      <Badge variant="neutral" className={`text-[10px] ${STATUS_STYLE[r.status] ?? ''}`}>
                        {STATUS_LABEL[r.status] ?? r.status}
                      </Badge>
                      {r.reviewedAt && (
                        <div className="mt-1 text-[10px] text-slate-500">
                          {r.status === 'Rejected' ? 'Rejected' : 'Approved'} by {r.reviewedByName ?? '—'} · {day(r.reviewedAt)}
                        </div>
                      )}
                      {r.reviewComment && <div className="mt-0.5 text-[10px] text-slate-600 italic max-w-[200px]">“{r.reviewComment}”</div>}
                      {r.processedAt && (
                        <div className="mt-0.5 text-[10px] text-slate-500">
                          Paid out by {r.processedByName ?? '—'} · {day(r.processedAt)}
                        </div>
                      )}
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
                              maxLength={1000}
                              disabled={busy !== null}
                              className="w-full text-xs px-2 py-1 rounded border border-slate-300"
                            />
                            <div className="flex gap-1">
                              <button
                                type="button"
                                onClick={() => void review(r.id, 'Approve')}
                                disabled={busy !== null}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 text-white disabled:opacity-50"
                              >
                                <CheckCircle className="w-3 h-3" /> {busy === r.id ? 'Saving…' : 'Approve'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void review(r.id, 'Reject')}
                                disabled={busy !== null || (comments[r.id] ?? '').trim().length < MIN_REJECT_COMMENT}
                                title={`Write a reason (at least ${MIN_REJECT_COMMENT} characters) to reject`}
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
                    {mode === 'finance' && (
                      <td className="py-2 px-3 min-w-[200px]">
                        {r.status === 'Approved' ? (
                          <div className="space-y-1">
                            <input
                              value={comments[r.id] ?? ''}
                              onChange={(e) => setComments((c) => ({ ...c, [r.id]: e.target.value }))}
                              placeholder="Voucher / transfer reference (optional)"
                              aria-label="Pay-out note"
                              maxLength={1000}
                              disabled={busy !== null}
                              className="w-full text-xs px-2 py-1 rounded border border-slate-300"
                            />
                            <button
                              type="button"
                              onClick={() => void markPaidOut(r.id)}
                              disabled={busy !== null}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-700 text-white disabled:opacity-50"
                            >
                              <HandCoins className="w-3 h-3" /> {busy === r.id ? 'Saving…' : 'Mark paid out'}
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400">{r.status === 'Pending' ? 'Awaiting Director' : '—'}</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {page && (offset > 0 || hasNext) && (
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              {offset + 1}–{offset + rows.length}
              {total != null ? ` of ${total}` : ''}
            </span>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setOffset((o) => Math.max(0, o - PAGE))}
                disabled={offset === 0}
                className="p-1 rounded border border-slate-300 disabled:opacity-40"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setOffset((o) => o + PAGE)}
                disabled={!hasNext}
                className="p-1 rounded border border-slate-300 disabled:opacity-40"
                aria-label="Next page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
