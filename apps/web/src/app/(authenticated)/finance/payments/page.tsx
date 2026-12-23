'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { FilterBar, useFilters } from '@/components/ui/filter-bar';
import { Pager } from '@/components/ui/pager';
import { promptDialog } from '@/components/ui/confirm-dialog';
import Link from 'next/link';
import { Shield, ArrowLeft, Receipt, RefreshCw, Eye } from 'lucide-react';
import { toast } from '@/lib/toast';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DocumentViewer, ViewableDocumentItem } from '@/components/documents/document-viewer';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { getCachedSnapshot, invalidateClientCache, showThenRefresh, expireClientCache } from '@/lib/client-cache';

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
const PAGE_SIZE = 250;
/** The newest payments without any filter: the first page, and what the figures above the list are counted from. */
const LATEST_URL = `${LIST_URL}?limit=${PAGE_SIZE}`;

const STATE_OPTIONS = [
  { value: 'verified', label: 'Verified' },
  { value: 'open', label: 'Awaiting confirmation' },
  { value: 'failed', label: 'Failed / cancelled' },
  { value: 'timeout', label: 'Not confirmed (timed out)' },
  { value: 'refunded', label: 'Refunded' },
];
const CHANNEL_OPTIONS = [
  { value: 'chapa', label: 'Chapa (online)' },
  { value: 'office', label: 'Recorded by Finance (cash / bank)' },
];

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
    const cached = getCachedSnapshot<PaymentRecord[]>(LATEST_URL);
    return Array.isArray(cached) ? cached : [];
  });
  const [latest, setLatest] = useState<PaymentRecord[]>(payments);
  const [skip, setSkip] = useState(0);
  const filters = useFilters({ search: '', state: '', channel: '', from: '', to: '' }, () => setSkip(0));
  const { search: q, state, channel, from, to } = filters.applied;
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(() => !Array.isArray(getCachedSnapshot<PaymentRecord[]>(LATEST_URL)));
  const [viewerDoc, setViewerDoc] = useState<ViewableDocumentItem | null>(null);

  const requestSeq = useRef(0);
  const loadPayments = useCallback(
    async (silent = false, force = false) => {
      const mine = ++requestSeq.current;
      try {
        if (force) expireClientCache('/api/v1/finance/');
        const qs = new URLSearchParams({ limit: String(PAGE_SIZE) });
        for (const [key, value] of Object.entries({ q: q.trim(), state, channel, from, to, skip: skip ? String(skip) : '' })) {
          if (value) qs.set(key, value);
        }
        const url = `${LIST_URL}?${qs}`;
        // The figures always describe the unfiltered register, so they are refreshed beside a filtered list.
        if (url !== LATEST_URL) {
          void showThenRefresh<PaymentRecord[]>(LATEST_URL, (rows) => Array.isArray(rows) && setLatest(rows), { ttlMs: 15_000, force });
        }
        if (!silent) setIsLoading(force || !getCachedSnapshot(url));
        const out = await showThenRefresh<PaymentRecord[]>(
          url,
          (rows) => {
            if (!Array.isArray(rows)) return;
            if (url === LATEST_URL) setLatest(rows);
            if (mine === requestSeq.current) setPayments(rows);
          },
          { ttlMs: 15_000, force },
        );
        if (!out.ok && mine === requestSeq.current) toast.error(out.error || 'Payments could not be loaded. Try again.', { id: 'finance-payments-load' });
      } finally {
        if (mine === requestSeq.current) setIsLoading(false);
      }
    },
    [q, state, channel, from, to, skip],
  );

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  useRealtimeSync(['finance'], () => void loadPayments(true, true));

  /** Legacy manual application-fee references only (never Chapa). */
  const handleLegacyAction = async (pay: PaymentRecord, action: 'VERIFY' | 'REJECT') => {
    if (!pay.applicationNumber) return;
    const reason =
      action === 'REJECT'
        ? await promptDialog({
            title: 'Reject this payment reference?',
            message: `Reference ${pay.providerReference}, application ${pay.applicationNumber}.`,
            label: 'Reason (shown to the applicant)',
            required: true,
            minLength: 5,
            confirmLabel: 'Reject payment',
            tone: 'danger',
          })
        : undefined;
    if (reason === null) return;
    if (busyPaymentId) return;
    setBusyPaymentId(pay.id);
    try {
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
        toast.success(
          action === 'VERIFY' ? `Payment ${pay.providerReference} verified at the Finance desk.` : `Payment ${pay.providerReference} rejected.`,
        );
        await loadPayments(true, true);
      } else {
        toast.error(json?.error?.message || json?.error || 'The action failed.');
      }
    } finally {
      setBusyPaymentId(null);
    }
  };

  const chapa = latest.filter((p) => p.provider === 'chapa');
  const verifiedChapa = chapa.filter((p) => p.isConfirmedRevenue);
  const openChapa = chapa.filter((p) => ['Initiated', 'Pending'].includes(p.status));
  const failedChapa = chapa.filter((p) => ['Failed', 'Timeout'].includes(p.status));
  const issues = latest.filter((p) => p.verification?.issue);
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

      <Card className="p-5 border-slate-200 bg-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900 font-serif">Transactions</h2>
        </div>
        <FilterBar
          className="mt-4"
          filters={filters}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Name, student or application ID, reference, invoice, receipt' },
            { id: 'state', type: 'select', label: 'Status', allLabel: 'All statuses', options: STATE_OPTIONS },
            { id: 'channel', type: 'select', label: 'Channel', allLabel: 'All channels', options: CHANNEL_OPTIONS },
            { id: 'from', type: 'date', label: 'From' },
            { id: 'to', type: 'date', label: 'To' },
          ]}
        />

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
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    {isLoading ? 'Loading payments…' : 'No payments match.'}
                  </td>
                </tr>
              ) : (
                payments.map((t) => {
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
                              disabled={busyPaymentId !== null}
                              onClick={() => void handleLegacyAction(t, 'VERIFY')}
                              className="px-2.5 py-1 rounded bg-[#0B1843] text-white text-[11px] font-bold disabled:opacity-50"
                              title="Legacy reference: verify only after finding the money on the bank statement"
                            >
                              Verify
                            </button>
                            <button
                              type="button"
                              disabled={busyPaymentId !== null}
                              onClick={() => void handleLegacyAction(t, 'REJECT')}
                              className="px-2.5 py-1 rounded border border-rose-200 text-rose-700 text-[11px] font-bold disabled:opacity-50"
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
        <Pager offset={skip} pageSize={PAGE_SIZE} shown={payments.length} loading={isLoading} onChange={setSkip} />
      </Card>

      {viewerDoc && <DocumentViewer document={viewerDoc} title={viewerDoc.fileName} onClose={() => setViewerDoc(null)} />}
    </div>
  );
}
