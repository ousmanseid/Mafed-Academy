'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  CheckCircle,
  Search,
  Shield,
  ArrowLeft,
  Receipt,
  RefreshCw,
  Eye,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DocumentViewer, ViewableDocumentItem } from '@/components/documents/document-viewer';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot, invalidateClientCache } from '@/lib/client-cache';
import {
  normalizeApplicationRecord,
  NormalizedApplicationRecord,
} from '@/lib/admissions-normalize';

interface PaymentRecord {
  id: string;
  applicationId?: string | null;
  studentId?: string | null;
  provider: string;
  providerReference: string;
  amount: number;
  currency: string;
  status: string;
  evidenceFileId?: string | null;
  notes?: string | null;
  rejectedReason?: string | null;
  verifiedAt?: string | null;
  createdAt: string;
  invoiceNumber?: string | null;
  paymentMethod?: string | null;
  studentName?: string | null;
  studentCode?: string | null;
  isConfirmedRevenue?: boolean;
  receipt?: {
    id: string;
    receiptNumber: string;
    issuedToName: string;
    issuedAt: string;
  } | null;
}

export default function PaymentVerificationDeskPage() {
  const [payments, setPayments] = useState<PaymentRecord[]>(() => {
    const cached = getCachedSnapshot<PaymentRecord[]>('/api/v1/finance/payments/verify');
    return Array.isArray(cached) ? cached : [];
  });
  const [apps, setApps] = useState<NormalizedApplicationRecord[]>(() => {
    const cached = getCachedSnapshot<{ data?: any[] }>('/api/v1/finance/applications');
    return Array.isArray(cached?.data) ? cached.data.map(normalizeApplicationRecord) : [];
  });
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterProvider, setFilterProvider] = useState<'ALL' | 'chapa' | 'manual'>('ALL');
  const [isLoading, setIsLoading] = useState(
    () => !Array.isArray(getCachedSnapshot<PaymentRecord[]>('/api/v1/finance/payments/verify')),
  );
  const [feedback, setFeedback] = useState<string | null>(null);
  const [viewerDoc, setViewerDoc] = useState<ViewableDocumentItem | null>(null);

  const loadPayments = useCallback(async (silent = false, force = false) => {
    if (!silent) setIsLoading(true);
    try {
      if (force) invalidateClientCache('/api/v1/finance/');
      const payOut = await cachedJsonFetch<any[]>('/api/v1/finance/payments/verify', {
        ttlMs: 15_000,
        force,
      }).catch(() => null);
      if (payOut?.ok && Array.isArray(payOut.data)) {
        setPayments(payOut.data);
        const synthesizedApps = payOut.data
          .filter((p) => p.applicationId && p.applicationNumber)
          .map((p) =>
            normalizeApplicationRecord({
              id: p.applicationId,
              applicationNumber: p.applicationNumber,
              studentFullName: p.applicantName || p.studentName || p.receipt?.issuedToName || 'Candidate',
              paymentRequiredEtb: p.paymentRequiredEtb ?? p.amount,
              targetGrade: p.targetGrade || '',
            }),
          );
        const needsFallbackApps = payOut.data.some((p) => p.applicationId && !p.applicationNumber);
        if (needsFallbackApps) {
          const appOut = await cachedJsonFetch<{ data?: any[] }>('/api/v1/finance/applications', {
            ttlMs: 15_000,
            force,
          }).catch(() => null);
          if (appOut?.ok && Array.isArray(appOut.data?.data)) {
            setApps(appOut.data.data.map(normalizeApplicationRecord));
          } else {
            setApps(synthesizedApps);
          }
        } else {
          setApps(synthesizedApps);
        }
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  useRealtimeSync(['finance', 'admissions', 'registrar'], () => void loadPayments(true, true));

  const appById = new Map(apps.map((a) => [a.id, a]));

  const handleApplicationAction = async (
    app: NormalizedApplicationRecord,
    pay: PaymentRecord,
    action: 'VERIFY' | 'REJECT',
  ) => {
    const reason =
      action === 'REJECT' ? window.prompt('Enter mandatory payment rejection reason:') : undefined;
    if (action === 'REJECT' && (!reason || reason.trim().length < 5)) {
      setFeedback('Rejection reason must be at least 5 characters.');
      return;
    }

    const res = await fetch('/api/v1/finance/payments/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        applicationNumber: app.applicationNumber,
        action,
        provider: pay.provider,
        providerReference: pay.providerReference,
        amountEtb: app.paymentRequiredEtb,
        reason,
        rejectionReason: reason,
        financeNotes: action === 'VERIFY' ? 'Verified in Payment Verification Desk.' : undefined,
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success !== false) {
      invalidateClientCache('/api/v1/finance/');
      invalidateClientCache('/api/v1/registrar/');
      setFeedback(
        action === 'VERIFY'
          ? `Payment ${pay.providerReference} verified and forwarded to Registrar.`
          : `Payment ${pay.providerReference} rejected in PostgreSQL.`,
      );
      await loadPayments(true, true);
    } else {
      setFeedback(`Error: ${json?.error?.message || json?.error || 'Action failed'}`);
    }
  };

  const filtered = payments.filter((p) => {
    const q = search.trim().toLowerCase();
    const linkedApp = p.applicationId ? appById.get(p.applicationId) : undefined;
    const matchesSearch =
      !q ||
      (p.providerReference || '').toLowerCase().includes(q) ||
      (p.receipt?.receiptNumber || '').toLowerCase().includes(q) ||
      (p.receipt?.issuedToName || '').toLowerCase().includes(q) ||
      (linkedApp?.studentFullName || '').toLowerCase().includes(q) ||
      (linkedApp?.applicationNumber || '').toLowerCase().includes(q) ||
      (p.invoiceNumber || '').toLowerCase().includes(q) ||
      (p.studentName || '').toLowerCase().includes(q) ||
      (p.studentCode || '').toLowerCase().includes(q);
    const matchesProvider =
      filterProvider === 'ALL' || (filterProvider === 'chapa' ? p.provider === 'chapa' : p.provider !== 'chapa');
    if (filterStatus === 'ALL') return matchesSearch && matchesProvider;
    return matchesSearch && matchesProvider && p.status === filterStatus;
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
              Payment Verification Desk
            </h1>
            <Badge variant="neutral" className="bg-red-50 text-red-900 border-red-200 text-xs">
              Rule BR-007 / Policy P-6
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Verification and reconciliation of incoming Telebirr, CBE-Birr, and bank deposit slips
          </p>
        </div>

        <Button variant="outline" size="sm" onClick={() => void loadPayments(false, true)} className="text-xs self-start">
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      <div className="p-4 rounded-xl bg-red-50/80 border border-red-200 text-red-900 text-xs flex items-start gap-3">
        <Shield className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
        <div>
          <div className="font-bold text-sm text-red-950">
            Statutory Audit Constraint: Bank Slip Verification (BR-007, P-6)
          </div>
          <p className="mt-0.5 leading-relaxed text-red-900">
            Incoming payments remain <strong>Pending</strong> until either a cryptographically signed provider webhook callback confirms settlement OR an authorized Finance Officer verifies transaction evidence.
          </p>
        </div>
      </div>

      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            <span>{feedback}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-slate-400 hover:text-slate-600 font-bold">
            ×
          </button>
        </div>
      )}

      <Card className="p-5 border-slate-200 bg-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-serif">
              Deposit Slips &amp; Gateway Callback Queue
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">Review and certify incoming payment claims</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search ref, receipt, student..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg w-56"
              />
            </div>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="text-xs py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="ALL">All Statuses</option>
              <option value="Initiated">Initiated</option>
              <option value="Pending">Pending</option>
              <option value="Verified">Verified</option>
              <option value="Allocated">Allocated</option>
              <option value="Receipted">Receipted</option>
              <option value="Timeout">Timed out</option>
              <option value="Failed">Rejected / Failed</option>
            </select>

            <select
              value={filterProvider}
              onChange={(e) => setFilterProvider(e.target.value as 'ALL' | 'chapa' | 'manual')}
              className="text-xs py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
              aria-label="Payment channel"
            >
              <option value="ALL">All channels</option>
              <option value="chapa">Chapa TEST (online)</option>
              <option value="manual">Cash / bank / manual</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Receipt / Ref</th>
                <th className="py-2.5 px-3">Applicant / Student</th>
                <th className="py-2.5 px-3">Amount (ETB)</th>
                <th className="py-2.5 px-3">Method</th>
                <th className="py-2.5 px-3">Proof</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    {isLoading ? 'Loading payments from PostgreSQL...' : 'No payment records found.'}
                  </td>
                </tr>
              ) : (
                filtered.map((t) => {
                  const linkedApp = t.applicationId ? appById.get(t.applicationId) : undefined;
                  const canAct = linkedApp && (t.status === 'Pending' || t.status === 'Initiated' || t.status === 'Failed');
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3">
                        <div className="font-mono font-bold text-slate-900">
                          {t.receipt?.receiptNumber || 'PENDING'}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">{t.providerReference}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-800">
                          {t.studentName || linkedApp?.studentFullName || t.receipt?.issuedToName || 'Candidate'}
                        </div>
                        {t.invoiceNumber && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            {t.studentCode ? `${t.studentCode} · ` : ''}
                            {t.invoiceNumber}
                          </div>
                        )}
                        {linkedApp && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            {linkedApp.applicationNumber}
                            {linkedApp.targetGrade ? ` · ${linkedApp.targetGrade}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono font-bold text-slate-900">
                        ETB {Number(t.amount || 0).toLocaleString()}
                      </td>
                      <td className="py-3 px-3">
                        {t.provider === 'chapa' ? (
                          <div>
                            <span className="inline-flex px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold">
                              Chapa
                            </span>
                            <span className="ml-1 inline-flex px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold" title="Chapa sandbox (test mode): no real money">
                              TEST
                            </span>
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              {t.paymentMethod || (t.isConfirmedRevenue ? 'method not reported' : 'awaiting payment')}
                            </div>
                          </div>
                        ) : (
                          t.provider
                        )}
                        <div className="text-[10px] text-slate-400">{new Date(t.createdAt).toLocaleString()}</div>
                      </td>
                      <td className="py-3 px-3">
                        {t.evidenceFileId ? (
                          <button
                            type="button"
                            onClick={() =>
                              setViewerDoc({
                                documentFileId: t.evidenceFileId!,
                                fileName: `Slip-${t.providerReference}`,
                                mimeType: 'application/pdf',
                                docRequirementCode: 'PAYMENT_SLIP',
                                viewUrl: `/api/v1/files/${t.evidenceFileId}/view`,
                                downloadUrl: `/api/v1/files/${t.evidenceFileId}/download`,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 text-[11px] font-semibold text-[#0B1843]"
                          >
                            <Eye className="w-3 h-3" /> View Slip
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">Reference Only</span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <Badge
                          className={
                            t.status === 'Receipted'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]'
                              : t.status === 'Failed'
                              ? 'bg-red-50 text-red-800 border-red-200 text-[10px]'
                              : 'bg-amber-50 text-amber-800 border-amber-200 text-[10px]'
                          }
                        >
                          {t.status}
                        </Badge>
                        <div className="text-[10px] mt-1 text-slate-500">
                          {t.isConfirmedRevenue
                            ? t.provider === 'chapa'
                              ? 'Verified with Chapa'
                              : 'Verified'
                            : 'Not counted as revenue'}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right">
                        {canAct && linkedApp ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleApplicationAction(linkedApp, t, 'VERIFY')}
                              className="px-2.5 py-1 rounded bg-[#0B1843] text-white text-[11px] font-bold"
                            >
                              Verify
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleApplicationAction(linkedApp, t, 'REJECT')}
                              className="px-2.5 py-1 rounded border border-rose-200 text-rose-700 text-[11px] font-bold"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <Link
                            href="/finance/receipts"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B1843] hover:underline"
                          >
                            <Receipt className="w-3 h-3" /> Receipt
                          </Link>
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

      {viewerDoc && (
        <DocumentViewer document={viewerDoc} title={viewerDoc.fileName} onClose={() => setViewerDoc(null)} />
      )}
    </div>
  );
}
