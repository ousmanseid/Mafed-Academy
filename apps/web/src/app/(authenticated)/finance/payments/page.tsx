'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { CheckCircle, Search, Shield, ArrowLeft, Receipt, RefreshCw, Eye, AlertTriangle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DocumentViewer, ViewableDocumentItem } from '@/components/documents/document-viewer';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot, invalidateClientCache } from '@/lib/client-cache';

interface PaymentVerificationInfo {
  method: string | null;
  verified: boolean;
  verifiedAt: string | null;
  verifiedBy: string | null;
  gatewayReference: string | null;
  gatewayStatus: string | null;
  lastCheckAt: string | null;
  lastCheckTrigger: string | null;
  issue: { type: string; notes: string | null; at: string } | null;
  failureReason: string | null;
}

interface PaymentRecord {
  id: string;
  applicationId?: string | null;
  studentId?: string | null;
  provider: string;
  providerReference: string | null;
  amount: number;
  currency: string;
  status: string;
  evidenceFileId?: string | null;
  verifiedAt?: string | null;
  createdAt: string;
  invoiceNumber?: string | null;
  paymentMethod?: string | null;
  studentName?: string | null;
  studentCode?: string | null;
  applicationNumber?: string | null;
  applicantName?: string | null;
  targetGrade?: string | null;
  paymentRequiredEtb?: number | null;
  feeCategory?: string | null;
  isConfirmedRevenue?: boolean;
  verification?: PaymentVerificationInfo;
  receipt?: { id: string; receiptNumber: string; issuedToName: string; issuedAt: string } | null;
}

const LIST_URL = '/api/v1/finance/payments/verify';

const STATUS_STYLE: Record<string, string> = {
  Receipted: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Allocated: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Verified: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Failed: 'bg-red-50 text-red-800 border-red-200',
  Timeout: 'bg-slate-100 text-slate-700 border-slate-300',
  Refunded: 'bg-violet-50 text-violet-800 border-violet-200',
};

const STATUS_LABEL: Record<string, string> = {
  Initiated: 'Checkout started',
  Pending: 'Awaiting confirmation',
  Verified: 'Verified',
  Allocated: 'Verified',
  Receipted: 'Verified · receipted',
  Failed: 'Failed / cancelled',
  Timeout: 'Not confirmed (timed out)',
  Refunded: 'Refunded',
};

const TRIGGER_LABEL: Record<string, string> = {
  webhook: 'webhook',
  callback: 'callback',
  return: 'return page',
  sweep: 'scheduled re-check',
};

const fmt = (v?: string | null) => (v ? new Date(v).toLocaleString() : '—');

/**
 * Finance payment register. Online payments are Chapa transactions: they are recorded as verified only after the
 * server called Chapa's verify API (webhook, callback, return page or the scheduled re-check), never from the
 * browser. Finance cannot verify or reject a Chapa transaction by hand. Legacy manual references submitted before
 * online payment was mandatory can still be checked by Finance against the bank statement.
 */
export default function PaymentVerificationDeskPage() {
  const [payments, setPayments] = useState<PaymentRecord[]>(() => {
    const cached = getCachedSnapshot<PaymentRecord[]>(LIST_URL);
    return Array.isArray(cached) ? cached : [];
  });
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterProvider, setFilterProvider] = useState<'ALL' | 'chapa' | 'manual'>('chapa');
  const [isLoading, setIsLoading] = useState(() => !Array.isArray(getCachedSnapshot<PaymentRecord[]>(LIST_URL)));
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [viewerDoc, setViewerDoc] = useState<ViewableDocumentItem | null>(null);

  const loadPayments = useCallback(
    async (silent = false, force = false) => {
      if (!silent) setIsLoading(true);
      try {
        if (force) invalidateClientCache('/api/v1/finance/');
        const qs = new URLSearchParams({ limit: '250' });
        if (appliedSearch) qs.set('q', appliedSearch);
        const url = appliedSearch ? `${LIST_URL}?${qs}` : LIST_URL;
        const out = await cachedJsonFetch<PaymentRecord[]>(url, { ttlMs: 15_000, force }).catch(() => null);
        if (out?.ok && Array.isArray(out.data)) setPayments(out.data);
        else if (out && !out.ok) setFeedback({ tone: 'error', text: 'Payments could not be loaded. Try again.' });
      } finally {
        setIsLoading(false);
      }
    },
    [appliedSearch],
  );

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  useRealtimeSync(['finance', 'admissions', 'registrar'], () => void loadPayments(true, true));

  /** Legacy manual application-fee references only (never Chapa). */
  const handleLegacyAction = async (pay: PaymentRecord, action: 'VERIFY' | 'REJECT') => {
    if (!pay.applicationNumber) return;
    const reason = action === 'REJECT' ? window.prompt('Reason for rejecting this payment reference (shown to the applicant):') : undefined;
    if (action === 'REJECT' && (!reason || reason.trim().length < 5)) {
      setFeedback({ tone: 'error', text: 'A rejection reason of at least 5 characters is required.' });
      return;
    }
    const res = await fetch(LIST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        applicationNumber: pay.applicationNumber,
        action,
        provider: pay.provider,
        providerReference: pay.providerReference,
        reason,
        rejectionReason: reason,
        financeNotes: action === 'VERIFY' ? 'Checked against the bank statement at the Finance desk.' : undefined,
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success !== false) {
      invalidateClientCache('/api/v1/finance/');
      invalidateClientCache('/api/v1/registrar/');
      setFeedback({
        tone: 'ok',
        text: action === 'VERIFY' ? `Payment ${pay.providerReference} verified at the Finance desk.` : `Payment ${pay.providerReference} rejected.`,
      });
      await loadPayments(true, true);
    } else {
      setFeedback({ tone: 'error', text: json?.error?.message || json?.error || 'The action failed.' });
    }
  };

  const filtered = payments.filter((p) => {
    const matchesProvider = filterProvider === 'ALL' || (filterProvider === 'chapa' ? p.provider === 'chapa' : p.provider !== 'chapa');
    const matchesStatus =
      filterStatus === 'ALL' ||
      (filterStatus === 'VERIFIED' ? !!p.isConfirmedRevenue : filterStatus === 'OPEN' ? ['Initiated', 'Pending'].includes(p.status) : p.status === filterStatus);
    return matchesProvider && matchesStatus;
  });

  const chapa = payments.filter((p) => p.provider === 'chapa');
  const verifiedChapa = chapa.filter((p) => p.isConfirmedRevenue);
  const openChapa = chapa.filter((p) => ['Initiated', 'Pending'].includes(p.status));
  const failedChapa = chapa.filter((p) => ['Failed', 'Timeout'].includes(p.status));
  const issues = payments.filter((p) => p.verification?.issue);
  const etb = (n: number) => `ETB ${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/finance" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Back to finance">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">Payments &amp; Chapa transactions</h1>
            <Badge variant="neutral" className="bg-amber-100 text-amber-900 border-amber-300 text-xs">
              Chapa TEST mode
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Every online payment by applicants, students and guardians, with its Chapa reference and server verification.
          </p>
        </div>

        <Button variant="outline" size="sm" onClick={() => void loadPayments(false, true)} className="text-xs self-start">
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 text-xs flex items-start gap-3">
        <Shield className="w-5 h-5 text-slate-700 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          A Chapa payment counts as paid only after the school&apos;s server has confirmed it with Chapa&apos;s verify API (amount,
          currency and reference must match). Returning from the checkout page never marks a payment paid. Mismatches are
          quarantined and shown here. Payers can no longer submit bank slips or transaction references for manual checking.
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          ['Verified Chapa revenue', etb(verifiedChapa.reduce((s, p) => s + Number(p.amount || 0), 0)), `${verifiedChapa.length} transaction(s)`],
          ['Awaiting confirmation', String(openChapa.length), etb(openChapa.reduce((s, p) => s + Number(p.amount || 0), 0)) + ' · not revenue'],
          ['Failed / not confirmed', String(failedChapa.length), 'no money recorded'],
          ['Verification issues', String(issues.length), 'quarantined for review'],
        ].map(([k, v, sub]) => (
          <Card key={k} className="p-3 border-slate-200 bg-white">
            <p className="text-[11px] text-slate-500 font-semibold">{k}</p>
            <p className="text-base font-bold font-mono text-slate-900">{v}</p>
            <p className="text-[10px] text-slate-400">{sub}</p>
          </Card>
        ))}
      </div>

      {feedback && (
        <div
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          className={`p-3 rounded-lg flex items-center justify-between text-xs border ${
            feedback.tone === 'error' ? 'bg-rose-50 border-rose-200 text-rose-900' : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.tone === 'error' ? <AlertTriangle className="w-4 h-4" /> : <CheckCircle className="w-4 h-4 text-emerald-600" />}
            <span>{feedback.text}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-slate-400 hover:text-slate-600 font-bold" aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      <Card className="p-5 border-slate-200 bg-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900 font-serif">Transactions ({filtered.length})</h2>
          <div className="flex flex-wrap items-center gap-2">
            <form
              className="relative"
              onSubmit={(e) => {
                e.preventDefault();
                setAppliedSearch(search.trim());
              }}
            >
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Name, student / application ID, tx ref, invoice, receipt"
                aria-label="Search payments"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg w-72"
              />
            </form>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              aria-label="Payment status"
              className="text-xs py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="ALL">All statuses</option>
              <option value="VERIFIED">Verified</option>
              <option value="OPEN">Awaiting confirmation</option>
              <option value="Failed">Failed / cancelled</option>
              <option value="Timeout">Not confirmed (timed out)</option>
              <option value="Refunded">Refunded</option>
            </select>
            <select
              value={filterProvider}
              onChange={(e) => setFilterProvider(e.target.value as 'ALL' | 'chapa' | 'manual')}
              className="text-xs py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
              aria-label="Payment channel"
            >
              <option value="chapa">Chapa (online)</option>
              <option value="manual">Recorded by Finance (cash / bank)</option>
              <option value="ALL">All channels</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Payer</th>
                <th className="py-2.5 px-3">Student / application ID</th>
                <th className="py-2.5 px-3">Fee category</th>
                <th className="py-2.5 px-3 text-right">Amount</th>
                <th className="py-2.5 px-3">Transaction reference</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Verification</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    {isLoading ? 'Loading payments…' : 'No payments match.'}
                  </td>
                </tr>
              ) : (
                filtered.map((t) => {
                  const isChapa = t.provider === 'chapa';
                  const v = t.verification;
                  // Only a legacy manual application-fee reference may be checked by hand; never a Chapa transaction.
                  const canAct = !isChapa && !!t.applicationNumber && ['Pending', 'Initiated'].includes(t.status);
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70 align-top">
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-800">{t.studentName || t.applicantName || t.receipt?.issuedToName || '—'}</div>
                        <div className="text-[10px] text-slate-400">{t.applicationId && !t.studentId ? 'Applicant' : t.studentId ? 'Student' : ''}</div>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px]">
                        {t.studentCode && <div>{t.studentCode}</div>}
                        {t.applicationNumber && <div>{t.applicationNumber}</div>}
                        {!t.studentCode && !t.applicationNumber && '—'}
                        {t.invoiceNumber && <div className="text-[10px] text-slate-400">{t.invoiceNumber}</div>}
                      </td>
                      <td className="py-3 px-3">{t.feeCategory || '—'}</td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">{etb(Number(t.amount || 0))}</td>
                      <td className="py-3 px-3">
                        <div className="font-mono text-[11px] text-slate-900 break-all">{t.providerReference || '—'}</div>
                        <div className="text-[10px] text-slate-500">
                          {isChapa ? (
                            <>
                              Chapa{t.paymentMethod ? ` · ${t.paymentMethod}` : ''}
                              <span className="ml-1 px-1 rounded bg-amber-100 text-amber-800 font-bold">TEST</span>
                            </>
                          ) : (
                            `Recorded by Finance · ${t.provider}`
                          )}
                        </div>
                        {t.receipt?.receiptNumber && <div className="text-[10px] font-mono text-emerald-700">{t.receipt.receiptNumber}</div>}
                      </td>
                      <td className="py-3 px-3">
                        <Badge className={`${STATUS_STYLE[t.status] ?? 'bg-amber-50 text-amber-800 border-amber-200'} text-[10px]`}>
                          {STATUS_LABEL[t.status] ?? t.status}
                        </Badge>
                        <div className="text-[10px] mt-1 text-slate-500">{t.isConfirmedRevenue ? 'Counted as revenue' : 'Not counted as revenue'}</div>
                      </td>
                      <td className="py-3 px-3 text-[11px] whitespace-nowrap">
                        <div>{fmt(t.createdAt)}</div>
                        {t.verifiedAt && <div className="text-[10px] text-emerald-700">verified {fmt(t.verifiedAt)}</div>}
                      </td>
                      <td className="py-3 px-3 text-[11px] max-w-[240px]">
                        {v?.verified ? (
                          <div className="text-emerald-800">
                            {v.method ?? 'Verified'}
                            {v.verifiedBy ? ` · ${v.verifiedBy}` : ''}
                          </div>
                        ) : (
                          <div className="text-slate-600">{isChapa ? 'Not verified yet' : 'Awaiting Finance check'}</div>
                        )}
                        {v?.gatewayReference && <div className="text-[10px] text-slate-500 font-mono">Chapa ref {v.gatewayReference}</div>}
                        {v?.lastCheckAt && (
                          <div className="text-[10px] text-slate-400">
                            Last check {fmt(v.lastCheckAt)}
                            {v.lastCheckTrigger ? ` (${TRIGGER_LABEL[v.lastCheckTrigger] ?? v.lastCheckTrigger})` : ''}
                            {v.gatewayStatus ? ` · Chapa: ${v.gatewayStatus}` : ''}
                          </div>
                        )}
                        {v?.failureReason && <div className="text-[10px] text-rose-700">{v.failureReason}</div>}
                        {v?.issue && (
                          <div className="text-[10px] text-rose-700 font-semibold">
                            Quarantined: {v.issue.notes ?? v.issue.type}
                          </div>
                        )}
                        {t.evidenceFileId && (
                          <button
                            type="button"
                            onClick={() =>
                              setViewerDoc({
                                documentFileId: t.evidenceFileId!,
                                fileName: `Slip-${t.providerReference ?? t.id}`,
                                mimeType: 'application/pdf',
                                docRequirementCode: 'PAYMENT_SLIP',
                                viewUrl: `/api/v1/files/${t.evidenceFileId}/view`,
                                downloadUrl: `/api/v1/files/${t.evidenceFileId}/download`,
                              })
                            }
                            className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-[#0B1843] hover:underline"
                          >
                            <Eye className="w-3 h-3" /> Legacy slip
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        {canAct ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleLegacyAction(t, 'VERIFY')}
                              className="px-2.5 py-1 rounded bg-[#0B1843] text-white text-[11px] font-bold"
                              title="Legacy reference: verify only after finding the money on the bank statement"
                            >
                              Verify
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleLegacyAction(t, 'REJECT')}
                              className="px-2.5 py-1 rounded border border-rose-200 text-rose-700 text-[11px] font-bold"
                            >
                              Reject
                            </button>
                          </div>
                        ) : t.receipt?.id ? (
                          <Link
                            href={`/payments/receipts/${t.receipt.id}`}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B1843] hover:underline"
                          >
                            <Receipt className="w-3 h-3" /> Receipt
                          </Link>
                        ) : (
                          <span className="text-[10px] text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {viewerDoc && <DocumentViewer document={viewerDoc} title={viewerDoc.fileName} onClose={() => setViewerDoc(null)} />}
    </div>
  );
}
