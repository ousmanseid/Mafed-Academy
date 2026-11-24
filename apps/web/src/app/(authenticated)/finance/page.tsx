'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  DollarSign,
  Receipt,
  CreditCard,
  CheckCircle,
  Clock,
  Search,
  Filter,
  FileSpreadsheet,
  AlertCircle,
  Building2,
  Smartphone,
  Download,
  Shield,
  ArrowUpRight,
  TrendingUp,
  Send,
  UserCheck,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useFinanceStore } from '@/lib/use-finance-store';

interface AdmissionFinanceItem {
  id: string;
  applicationNumber: string;
  pathway: 'NEW' | 'TRANSFER' | 'RETURNING';
  studentFullName: string;
  guardianFullName: string;
  guardianPhone: string;
  targetGrade: string;
  paymentRequiredEtb: number;
  paymentMethod?: string;
  paymentReference?: string;
  submittedAt: string;
  status: string;
}

interface ReturningStudentCaseItem {
  caseId: string;
  studentId: string;
  studentName: string;
  previousGrade: string;
  targetGrade: string;
  targetAcademicYear: string;
  status: string;
  oneMonthTuitionFeeEtb: number;
  paymentStatus: 'UNPAID' | 'VERIFIED';
}

export default function FinanceOfficerConsolePage() {
  const {
    profile,
    metrics,
    transactions,
    invoices,
    verifyPaymentSlip,
    rejectPaymentSlip,
  } = useFinanceStore();

  const [searchFilter, setSearchFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('ALL');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Workflow Live State
  const [pendingApplications, setPendingApplications] = useState<AdmissionFinanceItem[]>([]);
  const [returningCases, setReturningCases] = useState<ReturningStudentCaseItem[]>([]);
  const [isLoadingWorkflow, setIsLoadingWorkflow] = useState(false);

  // Verification Form State
  const [selectedAdmissionApp, setSelectedAdmissionApp] = useState<AdmissionFinanceItem | null>(null);
  const [selectedReturningCase, setSelectedReturningCase] = useState<ReturningStudentCaseItem | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'CBE_BIRR' | 'TELEBIRR' | 'BANK_TRANSFER' | 'CASH'>('CBE_BIRR');
  const [paymentRef, setPaymentRef] = useState('');
  const [financeNotes, setFinanceNotes] = useState('');
  const [isRejecting, setIsRejecting] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchWorkflowQueues = async () => {
    setIsLoadingWorkflow(true);
    try {
      const [appRes, retRes] = await Promise.all([
        fetch('/api/v1/finance/applications'),
        fetch('/api/v1/students/returning?status=Awaiting%20Payment'),
      ]);

      const appData = await appRes.json();
      if (appData.success && appData.data) {
        setPendingApplications(appData.data);
      }

      const retData = await retRes.json();
      if (retData.success && retData.data) {
        setReturningCases(retData.data);
      }
    } catch (err) {
      console.error('Error fetching finance workflow queues:', err);
    } finally {
      setIsLoadingWorkflow(false);
    }
  };

  useEffect(() => {
    fetchWorkflowQueues();
  }, []);

  const handleVerifyAdmissionPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAdmissionApp) return;

    if (!paymentRef.trim()) {
      setFeedback('Payment transaction reference is required.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/v1/finance/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationNumber: selectedAdmissionApp.applicationNumber,
          action: 'VERIFY',
          officerName: `${profile.fullName} (ACT-07)`,
          paymentMethod,
          paymentReference: paymentRef.trim(),
          amountPaidEtb: selectedAdmissionApp.paymentRequiredEtb,
          financeNotes: financeNotes.trim() || 'Verified against institutional electronic transaction proof.',
        }),
      });

      const data = await res.json();
      if (data.success) {
        setFeedback(`Payment verified (${data.data.receiptNumber}) for ${selectedAdmissionApp.studentFullName}. Forwarded to Registrar!`);
        setSelectedAdmissionApp(null);
        setPaymentRef('');
        setFinanceNotes('');
        await fetchWorkflowQueues();
      } else {
        const errMsg =
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || data?.message || 'Failed to verify payment';
        setFeedback(`Error: ${errMsg}`);
      }
    } catch (err: any) {
      setFeedback(`Error: ${err.message || 'Network error'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRejectAdmissionPayment = async () => {
    if (!selectedAdmissionApp || !rejectionReason.trim()) return;

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/v1/finance/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationNumber: selectedAdmissionApp.applicationNumber,
          action: 'REJECT',
          officerName: `${profile.fullName} (ACT-07)`,
          rejectionReason: rejectionReason.trim(),
        }),
      });

      const data = await res.json();
      if (data.success) {
        setFeedback(`Payment rejected for ${selectedAdmissionApp.applicationNumber}. Returned to Admission Officer.`);
        setSelectedAdmissionApp(null);
        setIsRejecting(false);
        setRejectionReason('');
        await fetchWorkflowQueues();
      } else {
        const errMsg =
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || data?.message || 'Failed to reject payment';
        setFeedback(`Error: ${errMsg}`);
      }
    } catch (err: any) {
      setFeedback(`Error: ${err.message || 'Network error'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyReturningTuition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReturningCase) return;

    if (!paymentRef.trim()) {
      setFeedback('Payment transaction reference is required.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/v1/students/returning/${selectedReturningCase.caseId}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          officerName: `${profile.fullName} (ACT-07)`,
          paymentMethod,
          paymentReference: paymentRef.trim(),
          amountPaidEtb: selectedReturningCase.oneMonthTuitionFeeEtb,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setFeedback(`1-Month tuition payment verified (${data.data.receiptNumber}) for returning scholar ${selectedReturningCase.studentName}. Sent to Registrar!`);
        setSelectedReturningCase(null);
        setPaymentRef('');
        await fetchWorkflowQueues();
      } else {
        const errMsg =
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || data?.message || 'Failed to verify returning tuition payment';
        setFeedback(`Error: ${errMsg}`);
      }
    } catch (err: any) {
      setFeedback(`Error: ${err.message || 'Network error'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredTransactions = transactions.filter((t) => {
    const matchesSearch =
      t.receiptNumber.toLowerCase().includes(searchFilter.toLowerCase()) ||
      t.studentName.toLowerCase().includes(searchFilter.toLowerCase()) ||
      t.studentCode.toLowerCase().includes(searchFilter.toLowerCase()) ||
      t.transactionRef.toLowerCase().includes(searchFilter.toLowerCase());

    if (channelFilter === 'ALL') return matchesSearch;
    return matchesSearch && t.channel === channelFilter;
  });

  const handleVerify = (id: string) => {
    verifyPaymentSlip(id, 'Verified against physical bank deposit voucher.');
    setFeedback(`Transaction recorded as verified locally (not connected to a live service).`);
    setTimeout(() => setFeedback(null), 4000);
  };

  const handleReject = (id: string) => {
    rejectPaymentSlip(id, 'Unmatched transaction reference or invalid deposit voucher.');
    setFeedback(`Transaction marked as rejected.`);
    setTimeout(() => setFeedback(null), 4000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-16">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Finance &amp; Bursar Console
            </h1>
            <Badge variant="neutral" className="bg-emerald-50 text-emerald-800 border-emerald-200 text-xs">
              Fiscal Year 2026 / 2018–2019 E.C.
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Financial Operations, Invoicing &amp; ETB Ledger · ACT-07 · Bursar Lead: {profile.fullName}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchWorkflowQueues}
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
      </div>

      {/* Privilege & Authority Constraint Banner */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_07}
        customNotice="Finance Officer Authority: Tuition collection, electronic slip reconciliation, and financial clearance. Cannot assign student IDs or enroll students into academic classes."
      />

      {/* Feedback Toast */}
      {feedback && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-300 rounded-xl flex items-center justify-between text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            <span className="font-semibold">{feedback}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-slate-400 hover:text-slate-600 font-bold">
            ×
          </button>
        </div>
      )}

      {/* WORKFLOW QUEUE 1: ADMISSIONS FEE TRIAGE (Type 1 Brand-New & Type 3 Transfer) */}
      <Card className="p-6 bg-white border-stitch-border border-l-4 border-l-[#0C3B2E]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
          <div>
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-stitch-gold-700" />
              <h2 className="text-base font-bold text-slate-900 font-heading">
                Step 3 — Admissions Payment Verification Queue
              </h2>
              <Badge variant="neutral" className="bg-sky-50 text-sky-800 border-sky-300 text-xs">
                {pendingApplications.length} Pending Approval
              </Badge>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Applications approved by Admission Officer awaiting financial reconciliation and official clearance to Registrar.
            </p>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          {pendingApplications.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              No admissions applications currently awaiting finance clearance.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Application No.</th>
                  <th className="py-2.5 px-3">Applicant Name</th>
                  <th className="py-2.5 px-3">Student Type</th>
                  <th className="py-2.5 px-3">Target Grade</th>
                  <th className="py-2.5 px-3">Required ETB</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pendingApplications.map((app) => (
                  <tr key={app.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                      {app.applicationNumber}
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-semibold text-slate-900 block">{app.studentFullName}</span>
                      <span className="text-[10px] text-slate-400">Guardian: {app.guardianFullName}</span>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          app.pathway === 'TRANSFER'
                            ? 'bg-purple-50 text-purple-700'
                            : 'bg-blue-50 text-blue-700'
                        }`}
                      >
                        {app.pathway === 'TRANSFER' ? 'Type 3 Transfer' : 'Type 1 New'}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-semibold text-slate-700">{app.targetGrade}</td>
                    <td className="py-3 px-3 font-mono font-bold text-slate-900">
                      {app.paymentRequiredEtb.toLocaleString()} ETB
                    </td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px] font-bold">
                        Awaiting Finance
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <Button
                        size="sm"
                        onClick={() => {
                          setSelectedAdmissionApp(app);
                          setPaymentRef(app.paymentReference || `TXN-CBE-${Math.floor(100000 + Math.random() * 900000)}`);
                          if (app.paymentMethod) setPaymentMethod(app.paymentMethod as any);
                        }}
                        className="bg-[#0C3B2E] hover:bg-[#08281F] text-white text-xs font-semibold px-3 py-1"
                      >
                        Verify &amp; Send to Registrar
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {/* WORKFLOW QUEUE 2: RETURNING STUDENT 1-MONTH TUITION DESK (Type 2 Returning Students) */}
      <Card className="p-6 bg-white border-stitch-border border-l-4 border-l-[#D99B26]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
          <div>
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#D99B26]" />
              <h2 className="text-base font-bold text-slate-900 font-heading">
                Step 2 — Returning Students 1-Month Tuition Re-Enrollment Desk
              </h2>
              <Badge variant="neutral" className="bg-amber-50 text-amber-800 border-amber-300 text-xs">
                {returningCases.length} Awaiting Payment
              </Badge>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Previous MAFED students continuing studies. Verify 1-month tuition to enable current academic year re-enrollment.
            </p>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          {returningCases.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              No returning student cases currently awaiting 1-month tuition verification.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Case ID</th>
                  <th className="py-2.5 px-3">Student ID</th>
                  <th className="py-2.5 px-3">Scholar Name</th>
                  <th className="py-2.5 px-3">Progression</th>
                  <th className="py-2.5 px-3">1-Mo Tuition (ETB)</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {returningCases.map((rc) => (
                  <tr key={rc.caseId} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-stitch-gold-700">{rc.caseId}</td>
                    <td className="py-3 px-3 font-mono font-bold text-slate-800">{rc.studentId}</td>
                    <td className="py-3 px-3 font-semibold text-slate-900">{rc.studentName}</td>
                    <td className="py-3 px-3 text-slate-600">
                      {rc.previousGrade} &rarr; <strong className="text-slate-900">{rc.targetGrade}</strong>
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-slate-900">
                      {rc.oneMonthTuitionFeeEtb.toLocaleString()} ETB
                    </td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px] font-bold">
                        Awaiting Payment
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <Button
                        size="sm"
                        onClick={() => {
                          setSelectedReturningCase(rc);
                          setPaymentRef(`TXN-RET-${Math.floor(100000 + Math.random() * 900000)}`);
                        }}
                        className="bg-[#D99B26] hover:bg-[#b8801d] text-slate-950 font-bold text-xs px-3 py-1"
                      >
                        Verify 1-Month &amp; Send to Registrar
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
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-xs font-mono font-bold text-stitch-primary">
                  {selectedAdmissionApp.applicationNumber}
                </span>
                <h3 className="text-base font-bold text-slate-900 font-heading">
                  Record &amp; Verify Admission Payment
                </h3>
              </div>
              <button
                onClick={() => setSelectedAdmissionApp(null)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs space-y-1">
              <div>
                <span className="text-slate-500">Candidate:</span>{' '}
                <strong className="text-slate-900">{selectedAdmissionApp.studentFullName}</strong>
              </div>
              <div>
                <span className="text-slate-500">Placement Target:</span>{' '}
                <span className="font-semibold text-slate-800">{selectedAdmissionApp.targetGrade}</span>
              </div>
              <div>
                <span className="text-slate-500">Obligation Amount:</span>{' '}
                <span className="font-mono font-bold text-emerald-800 text-sm">
                  {selectedAdmissionApp.paymentRequiredEtb.toLocaleString()} ETB
                </span>
              </div>
              {selectedAdmissionApp.paymentReference && (
                <div className="pt-2 border-t border-slate-200 flex items-center justify-between font-mono">
                  <span className="text-slate-600 font-sans">Applicant Ref:</span>
                  <span className="font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200">
                    {selectedAdmissionApp.paymentReference} ({selectedAdmissionApp.paymentMethod || 'CBE_BIRR'})
                  </span>
                </div>
              )}
            </div>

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
                    Transaction / Deposit Slip Reference Number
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
                    Finance Audit Notes (Optional)
                  </label>
                  <input
                    type="text"
                    value={financeNotes}
                    onChange={(e) => setFinanceNotes(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300"
                    placeholder="e.g. Slip verified and cleared against statement."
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
                      className="text-xs bg-[#0C3B2E] hover:bg-[#08281F] text-white flex items-center gap-1.5"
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
                  Rejecting this payment will send the dossier back to the Admission Officer with your recorded reason.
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
                    disabled={!rejectionReason.trim() || isSubmitting}
                    onClick={handleRejectAdmissionPayment}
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
                  {selectedReturningCase.caseId} · {selectedReturningCase.studentId}
                </span>
                <h3 className="text-base font-bold text-slate-900 font-heading">
                  Record 1-Month Tuition for Returning Scholar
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
                  {selectedReturningCase.previousGrade} &rarr; {selectedReturningCase.targetGrade} ({selectedReturningCase.targetAcademicYear})
                </span>
              </div>
              <div>
                <span className="text-slate-600">1-Month Tuition Amount:</span>{' '}
                <span className="font-mono font-bold text-slate-950 text-sm">
                  {selectedReturningCase.oneMonthTuitionFeeEtb.toLocaleString()} ETB
                </span>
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
                  className="text-xs bg-[#D99B26] hover:bg-[#b8801d] text-slate-950 font-bold flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? 'Verifying...' : 'Record Payment & Send to Registrar'}</span>
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Key Financial Realization Telemetry Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Fiscal Realization</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            ETB {metrics.totalCollectedEtb.toLocaleString()}
          </div>
          <div className="flex items-center gap-1.5 mt-2 text-xs text-emerald-700">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>{metrics.collectionRatePct}% of ETB {metrics.totalFiscalTargetEtb.toLocaleString()} Target</span>
          </div>
        </Card>

        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Telebirr &amp; CBE Birr</span>
            <Smartphone className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            ETB {(metrics.telebirrTotalEtb + metrics.cbeTotalEtb).toLocaleString()}
          </div>
          <p className="text-xs text-slate-500 mt-2">
            Automated API &amp; Slip Verification Gateway
          </p>
        </Card>

        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Outstanding Receivables</span>
            <AlertCircle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            ETB {metrics.outstandingReceivablesEtb.toLocaleString()}
          </div>
          <p className="text-xs text-amber-700 mt-2 font-medium">
            Pending monthly obligations (BR-026)
          </p>
        </Card>

        <Card className="p-4 border-slate-200 bg-white">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Certified Receipts</span>
            <Receipt className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-xl font-bold text-slate-900 font-mono">
            {metrics.reconciledReceiptsCount} Vouchers
          </div>
          <p className="text-xs text-slate-500 mt-2">
            Dual-Certified Receipt Ledger (UC-33)
          </p>
        </Card>
      </div>

      {/* Main Payment Vouchers Table & Verification Desk */}
      <Card className="p-5 border-slate-200 bg-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-serif">
              Reconciled ETB Payment Vouchers
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Live electronic payment callbacks, deposit slips and receipt allocations (WF-07, BR-007)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search receipt, student or ref..."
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
              <option value="TELEBIRR">Telebirr SuperApp</option>
              <option value="CBE_BIRR">CBE-Birr Gateway</option>
              <option value="BANK_DEPOSIT">Bank Branch Deposit</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Receipt / Ref</th>
                <th className="py-2.5 px-3">Student Name</th>
                <th className="py-2.5 px-3">Grade</th>
                <th className="py-2.5 px-3">Channel</th>
                <th className="py-2.5 px-3">Amount (ETB)</th>
                <th className="py-2.5 px-3">Allocated Obligation</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTransactions.map((v) => (
                <tr key={v.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-3">
                    <div className="font-mono font-bold text-slate-900">{v.receiptNumber}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{v.transactionRef}</div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-800">{v.studentName}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{v.studentCode}</div>
                  </td>
                  <td className="py-3 px-3">{v.gradeLevel}</td>
                  <td className="py-3 px-3">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                      {v.channel === 'TELEBIRR' && <Smartphone className="w-3 h-3 text-blue-600" />}
                      {v.channel === 'CBE_BIRR' && <Building2 className="w-3 h-3 text-purple-600" />}
                      {v.channel === 'BANK_DEPOSIT' && <Building2 className="w-3 h-3 text-emerald-600" />}
                      {v.channel}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-mono font-bold text-slate-900">
                    ETB {v.amountEtb.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 max-w-[200px] truncate" title={v.allocatedObligation}>
                    {v.allocatedObligation}
                  </td>
                  <td className="py-3 px-3">
                    {v.status === 'VERIFIED' && (
                      <Badge className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]">
                        Reconciled
                      </Badge>
                    )}
                    {v.status === 'PENDING_SLIP_VERIFICATION' && (
                      <Badge className="bg-amber-50 text-amber-800 border-amber-200 text-[10px]">
                        Pending Slip
                      </Badge>
                    )}
                    {v.status === 'REJECTED' && (
                      <Badge className="bg-red-50 text-red-800 border-red-200 text-[10px]">
                        Rejected
                      </Badge>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right">
                    {v.status === 'PENDING_SLIP_VERIFICATION' ? (
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleVerify(v.id)}
                          className="px-2 py-1 bg-emerald-600 text-white rounded font-medium text-[10px] hover:bg-emerald-700 transition-colors"
                        >
                          Verify Slip
                        </button>
                        <button
                          onClick={() => handleReject(v.id)}
                          className="px-2 py-1 bg-slate-200 text-slate-700 rounded font-medium text-[10px] hover:bg-slate-300 transition-colors"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <Link
                        href="/finance/receipts"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-stitch-primary hover:underline"
                      >
                        <Receipt className="w-3 h-3" />
                        Receipt
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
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
            Manage fee waivers and dual-approval refund requests exceeding ETB 500 (D-55, BR-025).
          </p>
        </Link>

        <Link
          href="/finance/ledgers"
          className="p-4 rounded-xl border border-slate-200 bg-white hover:border-stitch-gold/60 hover:shadow-sm transition-all group"
        >
          <div className="flex items-center justify-between text-slate-800 font-bold text-sm mb-1">
            <span className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-stitch-gold" />
              Student Obligation Ledgers
            </span>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-stitch-gold transition-colors" />
          </div>
          <p className="text-xs text-slate-500">
            Audit student running balances, debits, credits, and historical payment ledgers (IC-08).
          </p>
        </Link>
      </div>
    </div>
  );
}
