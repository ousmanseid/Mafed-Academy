'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  DollarSign,
  Receipt,
  CreditCard,
  Search,
  FileSpreadsheet,
  AlertCircle,
  Building2,
  Smartphone,
  ArrowUpRight,
  TrendingUp,
  Send,
  UserCheck,
  RefreshCw,
  Eye,
  FolderOpen,
  FileCheck2,
  Download,
} from 'lucide-react';
import { toast } from '@/lib/toast';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DashboardWelcome } from '@/components/layout/dashboard-welcome';
import { DocumentViewer, ViewableDocumentItem } from '@/components/documents/document-viewer';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { getCachedSnapshot, invalidateClientCache, showThenRefresh, expireClientCache } from '@/lib/client-cache';
import { BillingSummaryStrip } from '@/components/finance/billing-summary-strip';
import type { BillingSummary } from '@/components/finance/billing-client';
import {
  normalizeApplicationRecord,
  NormalizedApplicationRecord,
} from '@/lib/admissions-normalize';

/** A returning re-enrollment case as GET /students/returning returns it; amounts come from the tariff invoice. */
interface ReturningStudentCaseItem {
  id: string;
  caseCode: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  currentGrade: string;
  targetGrade: string;
  status: string;
  financeCleared: boolean;
  financeStatus: string;
  billing: {
    invoiceNumber: string;
    invoiceStatus: string;
    totalEtb: number;
    paidEtb: number;
    outstandingEtb: number;
    /** Enrollment fee + first tuition period: what clears the case for the Registrar. */
    requiredNowEtb: number;
  } | null;
}

const RETURNING_PROVIDER: Record<string, string> = {
  CBE_BIRR: 'cbebirr',
  TELEBIRR: 'telebirr',
  BANK_TRANSFER: 'bank',
  CASH: 'cash',
};

interface LivePaymentRow {
  id: string;
  applicationId?: string | null;
  studentId?: string | null;
  provider: string;
  providerReference: string;
  /** Wallet reported by the gateway for Chapa payments (telebirr, cbebirr, ...). */
  paymentMethod?: string | null;
  amount: number;
  status: string;
  evidenceFileId?: string | null;
  notes?: string | null;
  rejectedReason?: string | null;
  receiptNumber?: string | null;
  issuedToName?: string | null;
  verifiedAt?: string | null;
  createdAt: string;
}

export default function FinanceOfficerConsolePage() {

  const [searchFilter, setSearchFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('ALL');
  const [appStatusTab, setAppStatusTab] = useState<'ALL' | 'AWAITING' | 'VERIFIED'>('ALL');
  const [appSearchFilter, setAppSearchFilter] = useState('');

  // Live Workflow & Payment Data
  const [pendingApplications, setPendingApplications] = useState<NormalizedApplicationRecord[]>([]);
  const [livePayments, setLivePayments] = useState<LivePaymentRow[]>([]);
  const [unpaidObligationsTotal, setUnpaidObligationsTotal] = useState(0);
  const [returningCases, setReturningCases] = useState<ReturningStudentCaseItem[]>([]);
  const [isLoadingWorkflow, setIsLoadingWorkflow] = useState(false);

  // Verification / Review Modal State
  const [selectedAdmissionApp, setSelectedAdmissionApp] = useState<NormalizedApplicationRecord | null>(null);
  const [reviewingAdmissionApp, setReviewingAdmissionApp] = useState<NormalizedApplicationRecord | null>(null);
  const [selectedReturningCase, setSelectedReturningCase] = useState<ReturningStudentCaseItem | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'CBE_BIRR' | 'TELEBIRR' | 'BANK_TRANSFER' | 'CASH'>('CBE_BIRR');
  const [paymentRef, setPaymentRef] = useState('');
  const [financeNotes, setFinanceNotes] = useState('');
  const [isRejecting, setIsRejecting] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Document / Slip Viewer
  const [viewerDoc, setViewerDoc] = useState<ViewableDocumentItem | null>(null);

  const fetchWorkflowQueues = useCallback(async (silent = false, force = false) => {
    if (!silent && !getCachedSnapshot('/api/v1/finance/applications')) setIsLoadingWorkflow(true);
    try {
      // Each queue appears as soon as its own answer arrives.
      await Promise.all([
        showThenRefresh<any>(
          '/api/v1/finance/applications',
          (appRes) => {
            if (appRes?.success && Array.isArray(appRes.data)) {
              setPendingApplications(appRes.data.map(normalizeApplicationRecord));
            }
            if (Array.isArray(appRes?.payments)) setLivePayments(appRes.payments);
          },
          { ttlMs: 15_000, force },
        ),
        showThenRefresh<any>(
          '/api/v1/students/returning?status=Awaiting%20Payment',
          (retRes) => {
            if (retRes?.success && Array.isArray(retRes.data)) setReturningCases(retRes.data);
          },
          { ttlMs: 15_000, force },
        ),
      ]);
    } catch (err) {
      console.error('Error fetching finance workflow queues:', err);
    } finally {
      setIsLoadingWorkflow(false);
    }
  }, []);

  useEffect(() => {
    void fetchWorkflowQueues();
  }, [fetchWorkflowQueues]);

  const handleBillingSummary = useCallback((s: BillingSummary) => {
    setUnpaidObligationsTotal(s.amounts.outstandingEtb);
  }, []);

  useRealtimeSync(['finance', 'admissions', 'registrar'], () => {
    expireClientCache('/api/v1/finance/');
    expireClientCache('/api/v1/students/returning');
    void fetchWorkflowQueues(true, true);
  });

  const handleVerifyAdmissionPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAdmissionApp) return;

    if (!paymentRef.trim()) {
      toast.error('Payment transaction reference is required.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/v1/finance/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          applicationNumber: selectedAdmissionApp.applicationNumber,
          action: 'VERIFY',
          provider: paymentMethod,
          paymentMethod,
          providerReference: paymentRef.trim(),
          paymentReference: paymentRef.trim(),
          amountEtb: selectedAdmissionApp.paymentRequiredEtb,
          amountPaidEtb: selectedAdmissionApp.paymentRequiredEtb,
          financeNotes: financeNotes.trim() || 'Verified against institutional electronic transaction proof.',
        }),
      });

      const data = await res.json().catch(() => null);
      if (res.ok && data?.success !== false) {
        const rcpt = data?.receipt?.receiptNumber || data?.data?.receiptNumber || 'ISSUED';
        toast.success(
          `Payment verified (Receipt: ${rcpt}) for ${selectedAdmissionApp.studentFullName}. Forwarded to Registrar!`,
        );
        setSelectedAdmissionApp(null);
        setPaymentRef('');
        setFinanceNotes('');
        invalidateClientCache('/api/v1/finance/');
        invalidateClientCache('/api/v1/admissions/');
        invalidateClientCache('/api/v1/registrar/');
        await fetchWorkflowQueues(true, true);
      } else {
        const errMsg =
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || data?.message || 'Failed to verify payment';
        toast.error(errMsg);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Network error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRejectAdmissionPayment = async () => {
    if (!selectedAdmissionApp || !rejectionReason.trim()) return;

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/v1/finance/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          applicationNumber: selectedAdmissionApp.applicationNumber,
          action: 'REJECT',
          reason: rejectionReason.trim(),
          rejectionReason: rejectionReason.trim(),
        }),
      });

      const data = await res.json().catch(() => null);
      if (res.ok && data?.success !== false) {
        toast.success(
          `Payment rejected for ${selectedAdmissionApp.applicationNumber}. Reason logged in PostgreSQL.`,
        );
        setSelectedAdmissionApp(null);
        setIsRejecting(false);
        setRejectionReason('');
        invalidateClientCache('/api/v1/finance/');
        invalidateClientCache('/api/v1/admissions/');
        invalidateClientCache('/api/v1/registrar/');
        await fetchWorkflowQueues(true, true);
      } else {
        const errMsg =
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || data?.message || 'Failed to reject payment';
        toast.error(errMsg);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Network error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyReturningTuition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReturningCase) return;

    if (!paymentRef.trim()) {
      toast.error('Payment transaction reference is required.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/v1/students/returning/${encodeURIComponent(selectedReturningCase.caseCode)}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        // The server allocates to the tariff invoice and issues the receipt; the amount is what clears the case now.
        body: JSON.stringify({
          provider: RETURNING_PROVIDER[paymentMethod] ?? 'bank',
          providerReference: paymentRef.trim(),
          ...(selectedReturningCase.billing ? { amountEtb: selectedReturningCase.billing.requiredNowEtb } : {}),
        }),
      });

      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        toast.success(
          data.data?.financeCleared
            ? `Payment recorded (receipt ${data.payment?.receiptNumber}) for ${selectedReturningCase.studentName}. Finance-cleared and sent to the Registrar.`
            : `Payment recorded (receipt ${data.payment?.receiptNumber}) for ${selectedReturningCase.studentName}. ${Number(data.clearance?.requiredNowEtb ?? 0).toLocaleString()} ETB still needed for clearance.`,
        );
        setSelectedReturningCase(null);
        setPaymentRef('');
        invalidateClientCache('/api/v1/finance/');
        invalidateClientCache('/api/v1/students/returning');
        await fetchWorkflowQueues(true, true);
      } else {
        const errMsg =
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || data?.message || 'Failed to verify returning tuition payment';
        toast.error(errMsg);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Network error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const { receiptedPayments, totalCollectedEtb, digitalGatewayTotalEtb } = useMemo(() => {
    const receipted = livePayments.filter((p) => p.status === 'Receipted');
    const total = receipted.reduce((s, p) => s + Number(p.amount || 0), 0);
    const digital = receipted
      .filter((p) => /telebirr|cbe/i.test(`${p.provider || ''} ${p.paymentMethod || ''}`))
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    return { receiptedPayments: receipted, totalCollectedEtb: total, digitalGatewayTotalEtb: digital };
  }, [livePayments]);

  const filteredPayments = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    const channelUpper = channelFilter.toUpperCase();
    return livePayments.filter((p) => {
      const matchesSearch =
        !q ||
        (p.receiptNumber || '').toLowerCase().includes(q) ||
        (p.providerReference || '').toLowerCase().includes(q) ||
        (p.issuedToName || '').toLowerCase().includes(q);
      if (channelFilter === 'ALL') return matchesSearch;
      return matchesSearch && (p.provider || '').toUpperCase().includes(channelUpper);
    });
  }, [livePayments, searchFilter, channelFilter]);

  const { awaitingFinanceApps, verifiedFinanceApps, filteredAdmissionApps } = useMemo(() => {
    const awaitingIds = new Set<string>();
    const awaiting: typeof pendingApplications = [];
    const verified: typeof pendingApplications = [];
    for (const a of pendingApplications) {
      const isAwaiting =
        a.status === 'ApprovedByAdmissions' ||
        a.status === 'FinancePending' ||
        a.status === 'FinanceRejected' ||
        !a.paymentVerified;
      if (isAwaiting) {
        awaitingIds.add(a.id);
        awaiting.push(a);
      } else {
        verified.push(a);
      }
    }
    const q = appSearchFilter.trim().toLowerCase();
    const filtered = pendingApplications.filter((a) => {
      const isAwaiting = awaitingIds.has(a.id);
      if (appStatusTab === 'AWAITING' && !isAwaiting) return false;
      if (appStatusTab === 'VERIFIED' && isAwaiting) return false;
      if (!q) return true;
      return (
        a.applicationNumber.toLowerCase().includes(q) ||
        a.studentFullName.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        (a.paymentReference || '').toLowerCase().includes(q) ||
        (a.transferredByName || '').toLowerCase().includes(q)
      );
    });
    return { awaitingFinanceApps: awaiting, verifiedFinanceApps: verified, filteredAdmissionApps: filtered };
  }, [pendingApplications, appStatusTab, appSearchFilter]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      <DashboardWelcome
        meta={<Badge variant="neutral" className="bg-emerald-50 text-emerald-800 border-emerald-200 text-xs">
            Fiscal Year 2026 / 2019 E.C.
          </Badge>}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void fetchWorkflowQueues(false, true)}
              disabled={isLoadingWorkflow}
              className="text-xs flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingWorkflow ? 'animate-spin' : ''}`} />
              <span>Refresh Queues</span>
            </Button>
            <Link
              href="/finance/tariffs"
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 shadow-sm transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Fee Tariffs (BR-023)
            </Link>
          </div>
        }
      />

      <BillingSummaryStrip onSummary={handleBillingSummary} />

      {/* WORKFLOW QUEUE 1: ADMISSIONS FEE TRIAGE */}
      <Card className="p-6 bg-white border-stitch-border border-l-4 border-l-[#0C1840]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between pb-3 border-b border-slate-100 gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <CreditCard className="w-4 h-4 text-stitch-gold-700" />
              <h2 className="text-base font-bold text-slate-900 font-heading">
                Step 3 — Transferred Admissions &amp; Fee Clearance
              </h2>
              <Badge variant="neutral" className="bg-sky-50 text-sky-800 border-sky-300 text-xs">
                {awaitingFinanceApps.length} awaiting finance
              </Badge>
              <Badge variant="neutral" className="bg-emerald-50 text-emerald-800 border-emerald-200 text-xs">
                {verifiedFinanceApps.length} verified / at Registrar
              </Badge>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Applications approved and transferred by the Admission Officer appear here immediately with verified documents and fee status.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setAppStatusTab('ALL')}
                className={`px-2.5 py-1 rounded-md transition-colors ${appStatusTab === 'ALL' ? 'bg-white text-[#0C1840] shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
              >
                All ({pendingApplications.length})
              </button>
              <button
                type="button"
                onClick={() => setAppStatusTab('AWAITING')}
                className={`px-2.5 py-1 rounded-md transition-colors ${appStatusTab === 'AWAITING' ? 'bg-white text-[#0C1840] shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
              >
                Awaiting ({awaitingFinanceApps.length})
              </button>
              <button
                type="button"
                onClick={() => setAppStatusTab('VERIFIED')}
                className={`px-2.5 py-1 rounded-md transition-colors ${appStatusTab === 'VERIFIED' ? 'bg-white text-[#0C1840] shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
              >
                Verified ({verifiedFinanceApps.length})
              </button>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={appSearchFilter}
                onChange={(e) => setAppSearchFilter(e.target.value)}
                placeholder="Search app #, student, officer..."
                className="pl-7 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-stitch-primary w-52"
              />
            </div>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          {filteredAdmissionApps.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              {pendingApplications.length === 0
                ? 'No admissions applications currently in the finance pipeline.'
                : 'No transferred applications match the selected filter.'}
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Application No.</th>
                  <th className="py-2.5 px-3">Applicant &amp; Contact</th>
                  <th className="py-2.5 px-3">Pathway &amp; Grade</th>
                  <th className="py-2.5 px-3">Transferred From Admissions</th>
                  <th className="py-2.5 px-3">Documents &amp; Fee</th>
                  <th className="py-2.5 px-3">Latest payment ref / channel</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAdmissionApps.map((app) => {
                  const verifiedDocs = app.documents.filter((d) => d.verificationStatus === 'Verified').length;
                  return (
                  <tr key={app.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                      {app.applicationNumber}
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-semibold text-slate-900 block">{app.studentFullName}</span>
                      <span className="text-[10px] text-slate-500 block">{app.email || 'No email'}</span>
                      <span className="text-[10px] text-slate-400">
                        Guardian: {app.guardianFullName || 'N/A'} ({app.guardianPhone || app.phone || 'N/A'})
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-semibold text-slate-800 block">{app.targetGrade}</span>
                      <span className="text-[10px] text-slate-500">{app.pathway} Student</span>
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-medium text-slate-800 block">
                        {app.transferredByName || 'Admission Office'}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {app.transferredAt
                          ? new Date(app.transferredAt).toLocaleString()
                          : app.updatedAt
                          ? new Date(app.updatedAt).toLocaleString()
                          : '—'}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-mono font-bold text-slate-900 block">
                        {app.paymentRequiredEtb.toLocaleString()} ETB
                      </span>
                      <button
                        type="button"
                        onClick={() => setReviewingAdmissionApp(app)}
                        className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold hover:bg-emerald-100"
                      >
                        <FileCheck2 className="w-3 h-3" />
                        {verifiedDocs}/{app.documents.length} Docs
                      </button>
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-mono text-slate-800 block">
                        {app.paymentReference || 'No payment yet'}
                      </span>
                      <span className="text-[10px] text-slate-400">{app.paymentMethod || 'N/A'}</span>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          app.status === 'Enrolled'
                            ? 'bg-emerald-100 text-emerald-900'
                            : app.paymentVerified
                            ? 'bg-emerald-50 text-emerald-800'
                            : app.status === 'FinanceRejected'
                            ? 'bg-rose-50 text-rose-800'
                            : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {app.status === 'Enrolled'
                          ? 'Enrolled · Completed'
                          : app.paymentVerified
                          ? 'Payment Verified · At Registrar'
                          : app.status === 'FinanceRejected'
                          ? 'Payment Rejected'
                          : 'Approved by Admissions · Awaiting Payment'}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Link
                          href={`/admissions/applications/${encodeURIComponent(app.applicationNumber)}`}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <FolderOpen className="w-3 h-3" /> Open
                        </Link>
                        {!app.paymentVerified && (
                          <Button
                            size="sm"
                            onClick={() => {
                              setSelectedAdmissionApp(app);
                              setIsRejecting(false);
                              // Finance types its own desk receipt / statement reference; never a payer's online reference.
                              setPaymentRef('');
                              if (app.paymentMethod) {
                                const upper = app.paymentMethod.toUpperCase();
                                if (upper.includes('TELEBIRR')) setPaymentMethod('TELEBIRR');
                                else if (upper.includes('CASH')) setPaymentMethod('CASH');
                                else if (upper.includes('BANK') || upper.includes('SLIP')) setPaymentMethod('BANK_TRANSFER');
                                else setPaymentMethod('CBE_BIRR');
                              }
                            }}
                            className="bg-[#0C1840] hover:bg-[#081233] text-white text-xs font-semibold px-3 py-1"
                          >
                            Record desk payment
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {/* WORKFLOW QUEUE 2: RETURNING STUDENT 1-MONTH TUITION DESK */}
      <Card className="p-6 bg-white border-stitch-border border-l-4 border-l-[#B07D4F]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
          <div>
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#B07D4F]" />
              <h2 className="text-base font-bold text-slate-900 font-heading">
                Step 2 — Returning Students Re-Enrollment Fees Desk
              </h2>
              <Badge variant="neutral" className="bg-amber-50 text-amber-800 border-amber-300 text-xs">
                {returningCases.length} Awaiting Payment
              </Badge>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Previous MAFED students continuing studies. Re-enrollment fees come from the approved tariff; once the Enrollment fee and first period are paid (online or recorded here) the case goes to the Registrar.
            </p>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          {returningCases.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              No returning student cases currently awaiting re-enrollment fees.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Case ID</th>
                  <th className="py-2.5 px-3">Student ID</th>
                  <th className="py-2.5 px-3">Student Name</th>
                  <th className="py-2.5 px-3">Progression</th>
                  <th className="py-2.5 px-3">Fee (ETB)</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {returningCases.map((rc) => (
                  <tr key={rc.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3 font-mono font-bold text-slate-900">{rc.caseCode}</td>
                    <td className="py-3 px-3 font-mono text-slate-600">{rc.studentCode}</td>
                    <td className="py-3 px-3 font-bold text-slate-900">{rc.studentName}</td>
                    <td className="py-3 px-3">{rc.currentGrade} → {rc.targetGrade}</td>
                    <td className="py-3 px-3 font-mono font-bold">
                      {rc.billing ? (
                        <>
                          {Number(rc.billing.requiredNowEtb).toLocaleString()} ETB
                          <span className="block text-[10px] font-normal text-slate-500">
                            {rc.billing.invoiceNumber} · {Number(rc.billing.outstandingEtb).toLocaleString()} ETB outstanding
                          </span>
                        </>
                      ) : (
                        <span className="text-[11px] font-normal text-slate-500">Not invoiced (no tariff fees)</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <Button
                        size="sm"
                        onClick={() => setSelectedReturningCase(rc)}
                        disabled={!rc.billing || rc.financeCleared}
                        className="bg-[#B07D4F] text-slate-950 font-bold text-xs"
                      >
                        {rc.financeCleared ? 'Cleared' : 'Record Payment'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {/* Admission Payment Verification Modal */}
      {selectedAdmissionApp && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-xs font-mono font-bold text-stitch-primary">
                  {selectedAdmissionApp.applicationNumber}
                </span>
                <h3 className="text-base font-bold text-slate-900 font-heading">
                  Record an admission fee paid at the Finance desk
                </h3>
              </div>
              <button
                onClick={() => setSelectedAdmissionApp(null)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Candidate:</span>
                <strong className="text-slate-900">{selectedAdmissionApp.studentFullName}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Target Grade:</span>
                <span className="font-semibold text-slate-800">{selectedAdmissionApp.targetGrade}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Required Registration Fee:</span>
                <span className="font-mono font-bold text-emerald-800 text-sm">
                  {selectedAdmissionApp.paymentRequiredEtb.toLocaleString()} ETB
                </span>
              </div>
              {selectedAdmissionApp.paymentReference && (
                <div className="pt-2 border-t border-slate-200 flex items-center justify-between font-mono">
                  <span className="text-slate-600 font-sans">Latest payment ref:</span>
                  <span className="font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200">
                    {selectedAdmissionApp.paymentReference} ({selectedAdmissionApp.paymentMethod || 'CBE_BIRR'})
                  </span>
                </div>
              )}
            </div>

            {/* Payment Slip / Attached Proof Documents */}
            {selectedAdmissionApp.documents.length > 0 && (
              <div className="space-y-2 text-xs">
                <span className="font-bold text-slate-700 block">
                  Attached Payment Slip / Supporting Evidence:
                </span>
                <div className="space-y-1.5">
                  {selectedAdmissionApp.documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-800 block truncate">{doc.fileName}</span>
                        <span className="text-[10px] text-slate-500">{doc.docRequirementCode}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setViewerDoc(doc)}
                        className="px-2.5 py-1 rounded bg-white border border-slate-300 text-xs font-bold text-[#0C1840] inline-flex items-center gap-1"
                      >
                        <Eye className="w-3 h-3" /> Preview Proof
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!isRejecting ? (
              <form onSubmit={handleVerifyAdmissionPayment} className="space-y-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Payment Gateway / Method
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e: any) => setPaymentMethod(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="CBE_BIRR">Commercial Bank of Ethiopia (CBE Birr)</option>
                    <option value="TELEBIRR">Ethio Telecom Telebirr</option>
                    <option value="BANK_TRANSFER">Bank Direct Deposit / Slip</option>
                    <option value="CASH">Institutional Bursar Cash Counter</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Finance Office receipt / bank statement reference (money received at the desk)
                  </label>
                  <input
                    type="text"
                    required
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 font-mono"
                    placeholder="e.g. TXN-CBE-984120"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Payment Verification Remarks (Optional)
                  </label>
                  <input
                    type="text"
                    value={financeNotes}
                    onChange={(e) => setFinanceNotes(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300"
                    placeholder="e.g. Verified against bank settlement report."
                  />
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsRejecting(true)}
                    className="text-xs border-rose-300 text-rose-700 hover:bg-rose-50"
                  >
                    Reject Payment
                  </Button>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedAdmissionApp(null)}
                      className="text-xs"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={isSubmitting}
                      className="text-xs bg-[#0C1840] hover:bg-[#081233] text-white flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{isSubmitting ? 'Verifying...' : 'Approve & Send to Registrar'}</span>
                    </Button>
                  </div>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                  Rejecting this payment records a FinanceRejected status and notifies the applicant &amp; admissions team.
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Rejection Reason (Mandatory)
                  </label>
                  <textarea
                    rows={3}
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    placeholder="e.g. Deposit slip reference not found on bank statement, underpayment..."
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:outline-none"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsRejecting(false)}
                    className="text-xs"
                  >
                    Back
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={rejectionReason.trim().length < 5 || isSubmitting}
                    onClick={() => void handleRejectAdmissionPayment()}
                    className="text-xs bg-rose-600 hover:bg-rose-700 text-white"
                  >
                    Confirm Rejection
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Returning Student Tuition Verification Modal */}
      {selectedReturningCase && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-xs font-mono font-bold text-stitch-gold-700">
                  {selectedReturningCase.caseCode} · {selectedReturningCase.studentCode}
                </span>
                <h3 className="text-base font-bold text-slate-900 font-heading">
                  Record Verified Re-Enrollment Payment
                </h3>
              </div>
              <button
                onClick={() => setSelectedReturningCase(null)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="bg-amber-50 p-3.5 rounded-xl border border-amber-200 text-xs space-y-1">
              <div>
                <span className="text-slate-600">Student Name:</span>{' '}
                <strong className="text-slate-900">{selectedReturningCase.studentName}</strong>
              </div>
              <div>
                <span className="text-slate-600">Academic Progression:</span>{' '}
                <span className="font-semibold text-slate-800">
                  {selectedReturningCase.currentGrade} → {selectedReturningCase.targetGrade}
                </span>
              </div>
              <div>
                <span className="text-slate-600">Needed for clearance (Enrollment fee + first period):</span>{' '}
                <span className="font-mono font-bold text-slate-950 text-sm">
                  {Number(selectedReturningCase.billing?.requiredNowEtb ?? 0).toLocaleString()} ETB
                </span>
                {selectedReturningCase.billing && (
                  <span className="block text-[11px] text-slate-600">
                    Invoice {selectedReturningCase.billing.invoiceNumber} (approved tariff) · total{' '}
                    {Number(selectedReturningCase.billing.totalEtb).toLocaleString()} ETB · the student or guardian can also pay it online.
                  </span>
                )}
              </div>
            </div>

            <form onSubmit={handleVerifyReturningTuition} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Payment Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e: any) => setPaymentMethod(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="CBE_BIRR">Commercial Bank of Ethiopia (CBE Birr)</option>
                  <option value="TELEBIRR">Ethio Telecom Telebirr</option>
                  <option value="BANK_TRANSFER">Bank Deposit Slip</option>
                  <option value="CASH">Institutional Cash Counter</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Transaction / Slip Reference
                </label>
                <input
                  type="text"
                  required
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 font-mono"
                  placeholder="e.g. TXN-RET-884129"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedReturningCase(null)}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={isSubmitting}
                  className="text-xs bg-[#DFB478] hover:bg-[#C99B5D] text-[#0B1843] font-bold flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? 'Verifying...' : 'Record Payment & Send to Registrar'}</span>
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Key Financial Telemetry Cards from Live DB */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Fiscal Realization</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            ETB {totalCollectedEtb.toLocaleString()}
          </div>
          <div className="flex items-center gap-1.5 mt-2 text-xs text-emerald-700">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Verified PostgreSQL Ledger</span>
          </div>
        </Card>

        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Telebirr &amp; CBE Birr</span>
            <Smartphone className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            ETB {digitalGatewayTotalEtb.toLocaleString()}
          </div>
          <p className="text-xs text-slate-500 mt-2">
            Gateway &amp; Verified Slip Settlements
          </p>
        </Card>

        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Outstanding Receivables</span>
            <AlertCircle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            ETB {unpaidObligationsTotal.toLocaleString()}
          </div>
          <p className="text-xs text-amber-700 mt-2 font-medium">
            Unpaid Student Obligations (BR-026)
          </p>
        </Card>

        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Certified Receipts</span>
            <Receipt className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            {receiptedPayments.length} Vouchers
          </div>
          <p className="text-xs text-slate-500 mt-2">
            Official Receipt Register (UC-33)
          </p>
        </Card>
      </div>

      {/* Main Payment Vouchers Table */}
      <Card className="p-5 border-slate-200 bg-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-serif">
              Reconciled ETB Payment Vouchers
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Live electronic payment callbacks, deposit slips and official receipt records
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search receipt or ref..."
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-stitch-primary w-56"
              />
            </div>

            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="text-xs py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Payment Channels</option>
              <option value="TELEBIRR">Telebirr</option>
              <option value="CBE">CBE Birr</option>
              <option value="BANK">Bank Deposit</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Receipt / Reference</th>
                <th className="py-2.5 px-3">Payee / Dossier</th>
                <th className="py-2.5 px-3">Channel</th>
                <th className="py-2.5 px-3">Amount (ETB)</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Evidence / Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPayments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No live payment transactions recorded yet.
                  </td>
                </tr>
              ) : (
                filteredPayments.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-3">
                      <div className="font-mono font-bold text-slate-900">
                        {v.receiptNumber || 'PENDING RECEIPT'}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">{v.providerReference}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-800">
                        {v.issuedToName || 'Applicant / Student'}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {new Date(v.createdAt).toLocaleString()}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-medium">{v.provider}</td>
                    <td className="py-3 px-3 font-mono font-bold text-slate-900">
                      ETB {Number(v.amount || 0).toLocaleString()}
                    </td>
                    <td className="py-3 px-3">
                      <Badge
                        className={
                          v.status === 'Receipted'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]'
                            : v.status === 'Failed'
                            ? 'bg-red-50 text-red-800 border-red-200 text-[10px]'
                            : 'bg-amber-50 text-amber-800 border-amber-200 text-[10px]'
                        }
                      >
                        {v.status}
                      </Badge>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {v.evidenceFileId && (
                          <button
                            type="button"
                            onClick={() =>
                              setViewerDoc({
                                documentFileId: v.evidenceFileId!,
                                fileName: `DepositSlip-${v.providerReference}`,
                                mimeType: 'application/pdf',
                                docRequirementCode: 'PAYMENT_SLIP',
                                viewUrl: `/api/v1/files/${v.evidenceFileId}/view`,
                                downloadUrl: `/api/v1/files/${v.evidenceFileId}/download`,
                              })
                            }
                            className="px-2 py-1 rounded border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            View Slip
                          </button>
                        )}
                        <Link
                          href="/finance/receipts"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-stitch-primary hover:underline"
                        >
                          <Receipt className="w-3 h-3" />
                          Receipts
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Fast Navigation Quick Links */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          href="/finance/invoices"
          className="p-4 rounded-xl border border-slate-200 bg-white hover:border-stitch-gold/60 hover:shadow-sm transition-all group"
        >
          <div className="flex items-center justify-between text-slate-800 font-bold text-sm mb-1">
            <span className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-stitch-gold" />
              Student Invoicing &amp; Billing
            </span>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-stitch-gold transition-colors" />
          </div>
          <p className="text-xs text-slate-500">
            Generate monthly tuition obligations with 10-installment schedules (UC-30, BR-024).
          </p>
        </Link>

        <Link
          href="/finance/refunds"
          className="p-4 rounded-xl border border-slate-200 bg-white hover:border-stitch-gold/60 hover:shadow-sm transition-all group"
        >
          <div className="flex items-center justify-between text-slate-800 font-bold text-sm mb-1">
            <span className="flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-stitch-gold" />
              Refunds &amp; Adjustments
            </span>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-stitch-gold transition-colors" />
          </div>
          <p className="text-xs text-slate-500">
            Request refunds for Director approval, mark approved refunds as paid out, and review recorded discounts and exemptions (BR-024, BR-025).
          </p>
        </Link>

        <Link
          href="/finance/payments"
          className="p-4 rounded-xl border border-slate-200 bg-white hover:border-stitch-gold/60 hover:shadow-sm transition-all group"
        >
          <div className="flex items-center justify-between text-slate-800 font-bold text-sm mb-1">
            <span className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-stitch-gold" />
              Payment Verification Desk
            </span>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-stitch-gold transition-colors" />
          </div>
          <p className="text-xs text-slate-500">
            Audit bank slips, Telebirr/CBE callbacks, and direct cash counter settlements.
          </p>
        </Link>
      </div>

      {reviewingAdmissionApp && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-xs font-mono font-bold text-stitch-primary">
                  {reviewingAdmissionApp.applicationNumber}
                </span>
                <h3 className="text-base font-bold text-slate-900 font-heading">
                  Transferred Application &amp; Approved Documents
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReviewingAdmissionApp(null)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
              <div>
                <span className="text-slate-500 block">Applicant</span>
                <strong className="text-slate-900">{reviewingAdmissionApp.studentFullName}</strong>
                <span className="block text-slate-500">{reviewingAdmissionApp.email}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Program &amp; Pathway</span>
                <strong className="text-slate-900">
                  {reviewingAdmissionApp.targetGrade} · {reviewingAdmissionApp.pathway}
                </strong>
                {reviewingAdmissionApp.previousSchoolName && (
                  <span className="block text-slate-500">
                    Prior School: {reviewingAdmissionApp.previousSchoolName}
                  </span>
                )}
              </div>
              <div>
                <span className="text-slate-500 block">Approved &amp; Transferred By</span>
                <strong className="text-slate-900">
                  {reviewingAdmissionApp.transferredByName || 'Admission Office'}
                </strong>
                {reviewingAdmissionApp.transferredAt && (
                  <span className="block text-slate-500 font-mono">
                    {new Date(reviewingAdmissionApp.transferredAt).toLocaleString()}
                  </span>
                )}
              </div>
              <div>
                <span className="text-slate-500 block">Registration Fee &amp; Clearance</span>
                <strong className="font-mono text-emerald-800">
                  {reviewingAdmissionApp.paymentRequiredEtb.toLocaleString()} ETB
                </strong>
                <span className="block text-slate-600">
                  {reviewingAdmissionApp.paymentVerified
                    ? `Verified (${reviewingAdmissionApp.paymentReference || 'Online/Settled'})`
                    : 'Awaiting Finance settlement'}
                </span>
              </div>
            </div>

            {reviewingAdmissionApp.admissionNotes && (
              <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900">
                <strong>Admissions Notes:</strong> {reviewingAdmissionApp.admissionNotes}
              </div>
            )}

            <div className="space-y-2 text-xs">
              <span className="font-bold text-slate-800 block">
                Approved Applicant Documents ({reviewingAdmissionApp.documents.length})
              </span>
              {reviewingAdmissionApp.documents.length === 0 ? (
                <p className="text-slate-400">No documents attached.</p>
              ) : (
                <div className="space-y-2">
                  {reviewingAdmissionApp.documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-900 block truncate">{doc.fileName}</span>
                        <span className="text-[10px] text-slate-500">
                          {doc.docRequirementCode} · {doc.verificationStatus}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setViewerDoc(doc)}
                          className="px-2.5 py-1 rounded bg-white border border-slate-300 text-xs font-bold text-[#0C1840] inline-flex items-center gap-1"
                        >
                          <Eye className="w-3 h-3" /> Preview
                        </button>
                        {doc.downloadUrl && (
                          <a
                            href={doc.downloadUrl}
                            download={doc.fileName}
                            className="px-2.5 py-1 rounded bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" /> Save
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <Link
                href={`/admissions/applications/${encodeURIComponent(reviewingAdmissionApp.applicationNumber)}`}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1"
              >
                <FolderOpen className="w-3.5 h-3.5" /> Open Full Dossier
              </Link>
              {!reviewingAdmissionApp.paymentVerified && (
                <Button
                  size="sm"
                  onClick={() => {
                    const target = reviewingAdmissionApp;
                    setReviewingAdmissionApp(null);
                    setSelectedAdmissionApp(target);
                    setIsRejecting(false);
                    setPaymentRef('');
                  }}
                  className="bg-[#0C1840] hover:bg-[#081233] text-white text-xs font-semibold"
                >
                  Record desk payment
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setReviewingAdmissionApp(null)}
                className="text-xs"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {viewerDoc && (
        <DocumentViewer
          document={viewerDoc}
          title={viewerDoc.fileName}
          onClose={() => setViewerDoc(null)}
        />
      )}
    </div>
  );
}
