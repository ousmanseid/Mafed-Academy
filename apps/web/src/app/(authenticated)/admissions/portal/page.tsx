'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  XCircle,
  Search,
  Filter,
  Eye,
  Clock,
  Send,
  AlertTriangle,
  FileText,
  School,
  RefreshCw,
  Download,
  ShieldCheck,
  ListFilter,
  FolderOpen,
  MessageSquarePlus,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { DashboardWelcome } from '@/components/layout/dashboard-welcome';
import { useAdmissionStatus } from '@/lib/admissions';
import { useAdmissionsStore } from '@/lib/use-admissions-store';
import { DocumentViewer } from '@/components/documents/document-viewer';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot, invalidateClientCache, expireClientCache } from '@/lib/client-cache';
import {
  normalizeApplicationRecord,
  NormalizedApplicationRecord,
  NormalizedApplicationDocument,
  getReadableAdmissionStatus,
  getAdmissionStatusBadgeClass,
} from '@/lib/admissions-normalize';

export default function AdmissionOfficerConsolePage() {
  const { isOpen: isAdmissionOpen, setAdmissionStatus, refresh: refreshAdmissionStatus } = useAdmissionStatus();
  const [isTogglingCampaign, setIsTogglingCampaign] = useState(false);
  const { profile } = useAdmissionsStore();
  const [applications, setApplications] = useState<NormalizedApplicationRecord[]>(() => {
    const cached = getCachedSnapshot<{ success?: boolean; data?: any[] }>(
      '/api/v1/admissions/applications',
    );
    return Array.isArray(cached?.data) ? cached.data.map(normalizeApplicationRecord) : [];
  });
  const [isLoading, setIsLoading] = useState(
    () => !getCachedSnapshot<{ data?: any[] }>('/api/v1/admissions/applications')?.data,
  );
  const [filterText, setFilterText] = useState('');
  const [pathwayFilter, setPathwayFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedApp, setSelectedApp] = useState<NormalizedApplicationRecord | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  // Modals & remarks
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [isCorrectionModalOpen, setIsCorrectionModalOpen] = useState(false);
  const [isWaitlistModalOpen, setIsWaitlistModalOpen] = useState(false);
  const [modalReason, setModalReason] = useState('');
  const [internalRemark, setInternalRemark] = useState('');
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);

  // In-System Document Viewer Modal
  const [viewerDoc, setViewerDoc] = useState<NormalizedApplicationDocument | null>(null);

  const fetchApplications = useCallback(async (silent = false, force = false) => {
    if (!silent) setIsLoading(true);
    try {
      if (force) expireClientCache('/api/v1/admissions/applications');
      const { ok, data } = await cachedJsonFetch<{ success?: boolean; data?: any[] }>(
        '/api/v1/admissions/applications',
        { ttlMs: 15_000, force },
      );
      if (ok && data?.success !== false && Array.isArray(data?.data)) {
        const mapped = data.data.map(normalizeApplicationRecord);
        setApplications(mapped);
        setSelectedApp((prev) =>
          prev ? mapped.find((m: NormalizedApplicationRecord) => m.applicationNumber === prev.applicationNumber) || prev : null,
        );
      }
    } catch (err) {
      console.error('Failed to load applications:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchApplications();
  }, [fetchApplications]);

  useRealtimeSync(['admissions', 'finance', 'registrar'], () => {
    void fetchApplications(true, true);
    void refreshAdmissionStatus();
  });

  const handleToggleGlobalCampaign = async () => {
    setIsTogglingCampaign(true);
    try {
      const res = await setAdmissionStatus(!isAdmissionOpen);
      if (res.success) {
        setActionFeedback(
          res.message ||
          (!isAdmissionOpen
            ? 'Admissions campaign turned ON and accepting public applications.'
            : 'Admissions campaign turned OFF (Closed).'),
        );
      } else {
        setActionFeedback(
          `Unable to change campaign state: ${res.message || 'Please check Admission Campaigns or active Academic Year.'}`,
        );
      }
    } finally {
      setIsTogglingCampaign(false);
    }
  };

  const patchApplication = async (
    appNumber: string,
    payload: Record<string, any>,
    successMessage: string,
    closeModal?: () => void,
    clearSelected = false,
  ) => {
    setIsSubmittingAction(true);
    try {
      const res = await fetch(`/api/v1/admissions/applications/${encodeURIComponent(appNumber)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success !== false) {
        invalidateClientCache('/api/v1/admissions/');
        invalidateClientCache('/api/v1/finance/');
        invalidateClientCache('/api/v1/registrar/');
        setActionFeedback(successMessage);
        if (closeModal) closeModal();
        setModalReason('');
        setInternalRemark('');
        if (clearSelected) setSelectedApp(null);
        await fetchApplications(true, true);
      } else {
        const msg =
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || data?.message || 'Operation failed';
        setActionFeedback(`Error: ${msg}`);
      }
    } catch (err: any) {
      setActionFeedback(`Network error: ${err?.message || 'Unable to complete request'}`);
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleApproveSendToFinance = async (app: NormalizedApplicationRecord) => {
    await patchApplication(
      app.applicationNumber,
      {
        action: 'APPROVE',
        officerName: profile.fullName || 'Admission Officer',
        notes: 'Prerequisites, identity, and supporting documents verified. Forwarded to Finance.',
      },
      `Application ${app.applicationNumber} approved and automatically forwarded to Finance queue.`,
      undefined,
      true,
    );
  };

  const handleVerifyDocuments = async (app: NormalizedApplicationRecord, documentId?: string) => {
    await patchApplication(
      app.applicationNumber,
      {
        action: 'VERIFY_DOCUMENTS',
        documentId,
        notes: 'Supporting documents visually examined at original quality and marked Verified.',
      },
      `Supporting documents verified for ${app.applicationNumber}.`,
    );
  };

  const handleAddInternalRemark = async (app: NormalizedApplicationRecord) => {
    if (!internalRemark.trim()) return;
    await patchApplication(
      app.applicationNumber,
      { action: 'ADD_REMARK', notes: internalRemark.trim() },
      `Internal remark added to ${app.applicationNumber}.`,
    );
  };

  const handleConfirmWaitlist = async () => {
    if (!selectedApp) return;
    await patchApplication(
      selectedApp.applicationNumber,
      {
        action: 'WAITLIST',
        notes: modalReason.trim() || 'Candidate placed on Official Admissions Waitlist pending capacity.',
      },
      `Application ${selectedApp.applicationNumber} successfully placed on Waiting List.`,
      () => setIsWaitlistModalOpen(false),
      true,
    );
  };

  const handleConfirmCorrectionRequest = async () => {
    if (!selectedApp || !modalReason.trim()) return;
    await patchApplication(
      selectedApp.applicationNumber,
      {
        action: 'REQUEST_CORRECTION',
        correctionNotes: modalReason.trim(),
      },
      `Corrections requested for ${selectedApp.applicationNumber}. Applicant notified and replacement upload unlocked.`,
      () => setIsCorrectionModalOpen(false),
      true,
    );
  };

  const handleConfirmRejection = async () => {
    if (!selectedApp || !modalReason.trim()) return;
    await patchApplication(
      selectedApp.applicationNumber,
      {
        action: 'REJECT',
        reason: modalReason.trim(),
      },
      `Application ${selectedApp.applicationNumber} rejected with reason: "${modalReason.trim()}".`,
      () => setIsRejectModalOpen(false),
      true,
    );
  };

  const calculateAge = (dobString: string): string => {
    if (!dobString) return 'N/A';
    const dob = new Date(dobString);
    if (isNaN(dob.getTime())) return 'N/A';
    const ageDate = new Date(Date.now() - dob.getTime());
    const age = Math.abs(ageDate.getUTCFullYear() - 1970);
    return `${age} yrs`;
  };

  const filteredApplications = applications.filter((a) => {
    const q = filterText.trim().toLowerCase();
    const matchesSearch =
      !q ||
      a.studentFullName.toLowerCase().includes(q) ||
      a.applicationNumber.toLowerCase().includes(q) ||
      a.guardianPhone.toLowerCase().includes(q) ||
      a.guardianEmail.toLowerCase().includes(q) ||
      a.email.toLowerCase().includes(q);

    const matchesPathway =
      pathwayFilter === 'ALL' || a.pathway.toUpperCase() === pathwayFilter.toUpperCase();
    const matchesStatus = statusFilter === 'ALL' || a.status === statusFilter;

    return matchesSearch && matchesPathway && matchesStatus;
  });

  const countPending = applications.filter(
    (a) => a.status === 'Submitted' || a.status === 'UnderReview',
  ).length;
  const countAwaitingFinance = applications.filter(
    (a) => a.status === 'ApprovedByAdmissions' || a.status === 'FinancePending',
  ).length;
  const countWaitlist = applications.filter((a) => a.status === 'WaitingList').length;
  const countCorrections = applications.filter((a) => a.status === 'NeedsCorrection').length;
  const countEnrolled = applications.filter(
    (a) => a.status === 'Enrolled' || a.status === 'PaymentVerified',
  ).length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <DashboardWelcome
        actions={
          <div className="flex items-center gap-3 bg-white p-2.5 rounded-xl border border-stitch-border shadow-2xs">
            <span className="text-xs font-semibold text-slate-700">Admissions Campaign:</span>
            <button
              type="button"
              disabled={isTogglingCampaign}
              onClick={() => void handleToggleGlobalCampaign()}
              title={isAdmissionOpen ? 'Close the admissions campaign' : 'Open the admissions campaign'}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer disabled:opacity-60 ${isAdmissionOpen
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-rose-600 text-white hover:bg-rose-700'
                }`}
            >
              {isTogglingCampaign
                ? 'Updating...'
                : isAdmissionOpen
                  ? 'Open'
                  : 'Closed'}
            </button>
            <Link
              href="/admissions/campaigns"
              className="text-[11px] font-bold text-[#0B1843] hover:underline px-1.5"
            >
              Manage
            </Link>
          </div>
        }
      />

      {actionFeedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-semibold flex items-center justify-between shadow-2xs">
          <span>{actionFeedback}</span>
          <button
            onClick={() => setActionFeedback(null)}
            className="text-emerald-700 hover:text-emerald-950 font-bold ml-4"
          >
            ✕
          </button>
        </div>
      )}

      {/* Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Card className="p-4 bg-white border-stitch-border rounded-xl shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
            Pending Review
          </span>
          <span className="text-2xl font-black text-slate-900 mt-1 block">{countPending}</span>
          <span className="text-[10px] text-amber-600 font-semibold mt-0.5 block">
            Awaiting Decision
          </span>
        </Card>

        <Card className="p-4 bg-white border-stitch-border rounded-xl shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
            With Finance
          </span>
          <span className="text-2xl font-black text-slate-900 mt-1 block">{countAwaitingFinance}</span>
          <span className="text-[10px] text-emerald-600 font-semibold mt-0.5 block">
            Admission Approved
          </span>
        </Card>

        <Card className="p-4 bg-white border-stitch-border rounded-xl shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
            On Waitlist
          </span>
          <span className="text-2xl font-black text-slate-900 mt-1 block">{countWaitlist}</span>
          <span className="text-[10px] text-sky-600 font-semibold mt-0.5 block">
            Eligible Reserve
          </span>
        </Card>

        <Card className="p-4 bg-white border-stitch-border rounded-xl shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
            Needs Correction
          </span>
          <span className="text-2xl font-black text-slate-900 mt-1 block">{countCorrections}</span>
          <span className="text-[10px] text-rose-600 font-semibold mt-0.5 block">
            Awaiting Re-upload
          </span>
        </Card>

        <Card className="p-4 bg-white border-stitch-border rounded-xl shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
            Verified / Enrolled
          </span>
          <span className="text-2xl font-black text-slate-900 mt-1 block">{countEnrolled}</span>
          <span className="text-[10px] text-slate-500 font-semibold mt-0.5 block">
            Cleared Pipeline
          </span>
        </Card>
      </div>

      {/* Filters & Search Toolbar */}
      <Card className="p-4 bg-white border-stitch-border rounded-xl shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by Application Number, Student Name, Email, or Guardian Phone..."
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1.5 text-slate-500">
            <ListFilter className="w-4 h-4" />
            <span>Pathway:</span>
          </div>
          <select
            value={pathwayFilter}
            onChange={(e) => setPathwayFilter(e.target.value)}
            className="p-2 rounded-lg border border-slate-200 bg-white font-medium text-slate-700"
          >
            <option value="ALL">All Pathways</option>
            <option value="New">New Student</option>
            <option value="Transfer">Transfer Student (Grade 10+)</option>
          </select>

          <div className="flex items-center gap-1.5 text-slate-500 ml-1">
            <Filter className="w-4 h-4" />
            <span>Status:</span>
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="p-2 rounded-lg border border-slate-200 bg-white font-medium text-slate-700"
          >
            <option value="ALL">All Statuses</option>
            <option value="Submitted">Waiting Admission Review</option>
            <option value="UnderReview">Under Document Verification</option>
            <option value="NeedsCorrection">Correction Requested</option>
            <option value="ApprovedByAdmissions">Approved by Admission</option>
            <option value="PaymentVerified">Payment Verified</option>
            <option value="Enrolled">Registration Completed</option>
            <option value="WaitingList">Waitlisted</option>
            <option value="Rejected">Rejected</option>
          </select>

          <Button
            variant="outline"
            size="sm"
            onClick={() => void fetchApplications(false, true)}
            className="text-xs ml-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </Card>

      {/* Applications Table */}
      <Card className="p-5 bg-white border-stitch-border rounded-xl shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider bg-slate-50/70">
                <th className="py-3 px-3">App No.</th>
                <th className="py-3 px-3">Applicant Name</th>
                <th className="py-3 px-3">Gender / Age</th>
                <th className="py-3 px-3">Guardian Contact</th>
                <th className="py-3 px-3">Applied Grade</th>
                <th className="py-3 px-3">Date</th>
                <th className="py-3 px-3">Documents</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredApplications.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    {isLoading
                      ? 'Loading live applicant dossiers from PostgreSQL...'
                      : 'No applicant dossiers matching filter criteria.'}
                  </td>
                </tr>
              ) : (
                filteredApplications.map((app) => {
                  const totalDocCount = app.documents.length;
                  const verifiedDocCount = app.documents.filter(
                    (d) => d.verificationStatus === 'Verified',
                  ).length;
                  const allVerified = totalDocCount > 0 && verifiedDocCount === totalDocCount;

                  return (
                    <tr key={app.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                        {app.applicationNumber}
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-bold text-slate-900 block">{app.studentFullName}</span>
                        <span className="text-[10px] text-slate-400">
                          {app.pathway === 'Transfer' ? 'Transfer Student' : 'New Student'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-600">
                        <span>{app.gender || 'N/A'}</span> ·{' '}
                        <span className="font-mono text-slate-700">{calculateAge(app.dateOfBirth)}</span>
                        <span className="block text-[10px] text-slate-400 font-mono">
                          {app.dateOfBirth}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-600">
                        <span className="font-medium text-slate-800 block">
                          {app.guardianPhone || app.phone || 'N/A'}
                        </span>
                        <span className="text-[11px] text-slate-400 block truncate max-w-[150px]">
                          {app.guardianEmail || app.email || 'N/A'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-600">
                        <span className="font-bold text-slate-800">{app.targetGrade}</span>
                        <span className="text-slate-400 block text-[10px]">{app.streamPreference}</span>
                      </td>
                      <td className="py-3 px-3 text-slate-500 font-mono text-[11px]">
                        {new Date(app.submittedAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${allVerified
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : totalDocCount === 0
                              ? 'bg-slate-100 text-slate-500'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                        >
                          {totalDocCount === 0
                            ? '0 Docs'
                            : `${verifiedDocCount}/${totalDocCount} Docs Verified`}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${getAdmissionStatusBadgeClass(app.status)}`}>
                          {getReadableAdmissionStatus(app.status)}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Link
                            href={`/admissions/applications/${encodeURIComponent(app.applicationNumber)}`}
                            className="px-3 py-1 rounded-lg bg-[#0B1843] text-white hover:bg-[#07102E] text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs"
                          >
                            <FolderOpen className="w-3 h-3 text-[#B07D4F]" />
                            <span>Open</span>
                          </Link>
                          <button
                            type="button"
                            onClick={() => setSelectedApp(app)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-100 transition-colors cursor-pointer"
                          >
                            Quick Review
                          </button>
                          {(app.status === 'Submitted' ||
                            app.status === 'UnderReview' ||
                            app.status === 'WaitingList') && (() => {
                              const allReady =
                                app.documents.length > 0 &&
                                app.documents.every((d) => d.verificationStatus === 'Verified') &&
                                (app.pathway !== 'Transfer' ||
                                  !app.transferRecord ||
                                  app.transferRecord.verificationStatus === 'Verified');
                              return (
                                <button
                                  type="button"
                                  onClick={() => void handleApproveSendToFinance(app)}
                                  disabled={isSubmittingAction || !allReady}
                                  title={
                                    allReady
                                      ? 'Approve and forward to Finance'
                                      : 'Verify all supporting documents and transfer clearance first'
                                  }
                                  className="px-2.5 py-1 rounded-lg border border-[#0B1843] text-[#0B1843] hover:bg-[#0B1843]/5 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-bold transition-colors flex items-center gap-1 cursor-pointer"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>{allReady ? 'Approve' : 'Verify First'}</span>
                                </button>
                              );
                            })()}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* QUICK REVIEW DRAWER */}
      {selectedApp && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-5 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-xs font-mono font-bold text-stitch-gold-700 block">
                  {selectedApp.applicationNumber}
                </span>
                <h3 className="text-xl font-bold text-slate-900 font-heading">
                  {selectedApp.studentFullName} ({selectedApp.pathway} Student)
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href={`/admissions/applications/${encodeURIComponent(selectedApp.applicationNumber)}`}
                  className="px-3 py-1.5 rounded-lg bg-[#0B1843] text-white text-xs font-bold inline-flex items-center gap-1"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[#B07D4F]" />
                  Open Full Dossier Page
                </Link>
                <button
                  onClick={() => setSelectedApp(null)}
                  className="text-slate-400 hover:text-slate-600 text-base font-bold p-1 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div>
                <span className="text-slate-500 block font-semibold">Gender &amp; DOB:</span>
                <span className="font-bold text-slate-900">
                  {selectedApp.gender || 'N/A'} · {selectedApp.dateOfBirth} ({calculateAge(selectedApp.dateOfBirth)})
                </span>
              </div>
              <div>
                <span className="text-slate-500 block font-semibold">Target Placement:</span>
                <span className="font-bold text-slate-900">
                  {selectedApp.targetGrade} ({selectedApp.streamPreference})
                </span>
              </div>
              <div>
                <span className="text-slate-500 block font-semibold">Parent / Guardian:</span>
                <span className="font-bold text-slate-900">
                  {selectedApp.guardianFullName || 'N/A'} ({selectedApp.guardianRelationship})
                </span>
              </div>
              <div>
                <span className="text-slate-500 block font-semibold">Contact:</span>
                <span className="font-bold text-slate-900 block">
                  {selectedApp.guardianPhone || selectedApp.phone || 'N/A'}
                </span>
                <span className="text-slate-600 text-[11px] block">
                  {selectedApp.guardianEmail || selectedApp.email || 'N/A'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block font-semibold">Application Date:</span>
                <span className="font-mono text-slate-700">
                  {new Date(selectedApp.submittedAt).toLocaleString()}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block font-semibold">Required Application Fee:</span>
                <span className="font-bold text-slate-900">
                  {selectedApp.paymentRequiredEtb.toLocaleString()} ETB ({selectedApp.financeStatus})
                </span>
              </div>
            </div>

            {selectedApp.previousSchoolName && (
              <div className="p-4 rounded-xl bg-purple-50 border border-purple-200 space-y-1 text-xs">
                <div className="flex items-center gap-1.5 text-purple-900 font-bold">
                  <School className="w-4 h-4 text-purple-700" />
                  <span>Previous School Record</span>
                </div>
                <p className="text-purple-950 font-semibold">
                  {selectedApp.previousSchoolName}
                  {selectedApp.lastGradeCompleted ? ` — Completed: ${selectedApp.lastGradeCompleted}` : ''}
                </p>
              </div>
            )}

            {/* Supporting Documents Section */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 font-heading">
                  Submitted Supporting Documents ({selectedApp.documents.length})
                </h4>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void handleVerifyDocuments(selectedApp)}
                  disabled={isSubmittingAction || selectedApp.documents.length === 0}
                  className="text-xs border-[#0B1843] text-[#0B1843] font-bold"
                >
                  <ShieldCheck className="w-3.5 h-3.5 mr-1" />
                  Verify All Documents
                </Button>
              </div>

              <div className="space-y-2">
                {selectedApp.documents.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">No attachments uploaded.</p>
                ) : (
                  selectedApp.documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-xl border border-slate-200 bg-white text-xs gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-5 h-5 text-[#0B1843] shrink-0" />
                        <div className="min-w-0">
                          <span className="font-bold text-slate-900 block truncate">{doc.fileName}</span>
                          <span className="text-[11px] text-slate-500">
                            {doc.docRequirementCode} ·{' '}
                            <strong className={doc.verificationStatus === 'Verified' ? 'text-emerald-700' : 'text-amber-700'}>
                              {doc.verificationStatus}
                            </strong>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                        <button
                          type="button"
                          onClick={() => setViewerDoc(doc)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-slate-500" />
                          Inspect
                        </button>
                        {doc.downloadUrl && (
                          <a
                            href={doc.downloadUrl}
                            download={doc.fileName}
                            className="px-2.5 py-1.5 rounded-lg bg-[#0B1843] text-white hover:bg-[#07102E] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Download
                          </a>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Internal Remarks Quick Input */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
              <label className="font-bold text-slate-700 flex items-center gap-1.5">
                <MessageSquarePlus className="w-3.5 h-3.5 text-[#0B1843]" />
                Internal Officer Remarks
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={internalRemark}
                  onChange={(e) => setInternalRemark(e.target.value)}
                  placeholder="Add verification remark..."
                  className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isSubmittingAction || !internalRemark.trim()}
                  onClick={() => void handleAddInternalRemark(selectedApp)}
                >
                  Add Remark
                </Button>
              </div>
              {selectedApp.admissionNotes && (
                <pre className="whitespace-pre-wrap font-sans text-[11px] text-slate-600 pt-1">
                  {selectedApp.admissionNotes}
                </pre>
              )}
            </div>

            {selectedApp.correctionReason && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                <strong>Current Correction Request:</strong> {selectedApp.correctionReason}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-4 border-t border-slate-100">
              <Button variant="outline" size="sm" onClick={() => setSelectedApp(null)} className="text-xs">
                Close
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setModalReason('');
                  setIsRejectModalOpen(true);
                }}
                className="text-xs border-rose-300 text-rose-700 hover:bg-rose-50"
              >
                Reject Application
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setModalReason('');
                  setIsWaitlistModalOpen(true);
                }}
                className="text-xs border-blue-300 text-blue-700 hover:bg-blue-50"
              >
                Place on Waiting List
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setModalReason('');
                  setIsCorrectionModalOpen(true);
                }}
                className="text-xs border-amber-300 text-amber-700 hover:bg-amber-50"
              >
                Request Correction
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => void handleApproveSendToFinance(selectedApp)}
                disabled={
                  isSubmittingAction ||
                  !['Submitted', 'UnderReview', 'WaitingList'].includes(selectedApp.status) ||
                  selectedApp.documents.length === 0 ||
                  !selectedApp.documents.every((d) => d.verificationStatus === 'Verified') ||
                  (selectedApp.pathway === 'Transfer' &&
                    !!selectedApp.transferRecord &&
                    selectedApp.transferRecord.verificationStatus !== 'Verified')
                }
                title={
                  selectedApp.documents.length > 0 &&
                    selectedApp.documents.every((d) => d.verificationStatus === 'Verified')
                    ? 'Approve and forward to Finance'
                    : 'Click Verify All Documents before sending to Finance'
                }
                className="text-xs bg-[#0B1843] hover:bg-[#07102E] text-white flex items-center gap-1.5 shadow-sm font-semibold disabled:opacity-45"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Approve &amp; Send to Finance</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {viewerDoc && (
        <DocumentViewer
          document={viewerDoc}
          title={viewerDoc.docRequirementCode}
          onClose={() => setViewerDoc(null)}
        />
      )}

      {isRejectModalOpen && selectedApp && (
        <div className="fixed inset-0 bg-slate-900/60 z-60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 font-heading">
              <XCircle className="w-4 h-4 text-rose-600" />
              <span>Official Rejection Notice</span>
            </h3>
            <p className="text-xs text-slate-500">
              Record an official reason for rejecting application {selectedApp.applicationNumber}.
            </p>
            <textarea
              rows={3}
              placeholder="e.g., Missing certified Ministry certificate..."
              value={modalReason}
              onChange={(e) => setModalReason(e.target.value)}
              className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:ring-1 focus:ring-rose-500 focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setIsRejectModalOpen(false)} className="text-xs">
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={modalReason.trim().length < 5 || isSubmittingAction}
                onClick={() => void handleConfirmRejection()}
                className="text-xs bg-rose-600 hover:bg-rose-700 text-white"
              >
                Confirm Rejection
              </Button>
            </div>
          </div>
        </div>
      )}

      {isCorrectionModalOpen && selectedApp && (
        <div className="fixed inset-0 bg-slate-900/60 z-60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 font-heading">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Request Prerequisite Corrections</span>
            </h3>
            <p className="text-xs text-slate-500">
              Specify what missing documents or corrected files the applicant must provide.
            </p>
            <textarea
              rows={3}
              placeholder="e.g., Please re-upload a legible scan of your Grade 8 Ministry Result..."
              value={modalReason}
              onChange={(e) => setModalReason(e.target.value)}
              className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:ring-1 focus:ring-amber-500 focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setIsCorrectionModalOpen(false)} className="text-xs">
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={modalReason.trim().length < 5 || isSubmittingAction}
                onClick={() => void handleConfirmCorrectionRequest()}
                className="text-xs bg-amber-600 hover:bg-amber-700 text-white"
              >
                Send Correction Request
              </Button>
            </div>
          </div>
        </div>
      )}

      {isWaitlistModalOpen && selectedApp && (
        <div className="fixed inset-0 bg-slate-900/60 z-60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 font-heading">
              <Clock className="w-4 h-4 text-blue-600" />
              <span>Place on Waiting List</span>
            </h3>
            <p className="text-xs text-slate-500">
              Candidate will be placed on the official admissions reserve list.
            </p>
            <textarea
              rows={3}
              placeholder="e.g., Target section at capacity. Candidate eligible for next open seat."
              value={modalReason}
              onChange={(e) => setModalReason(e.target.value)}
              className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:ring-1 focus:ring-blue-500 focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setIsWaitlistModalOpen(false)} className="text-xs">
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={isSubmittingAction}
                onClick={() => void handleConfirmWaitlist()}
                className="text-xs bg-blue-600 hover:bg-blue-700 text-white"
              >
                Confirm Waitlist
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
