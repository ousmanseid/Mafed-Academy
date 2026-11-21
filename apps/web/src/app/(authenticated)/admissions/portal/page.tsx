'use client';

import React, { useState, useEffect } from 'react';
import {
  GraduationCap,
  FileCheck2,
  Calendar,
  CheckCircle,
  XCircle,
  Search,
  Filter,
  Eye,
  Clock,
  UserCheck,
  Send,
  AlertTriangle,
  FileText,
  School,
  RefreshCw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useAdmissionStatus } from '@/lib/admissions';

interface ApplicationItem {
  id: string;
  applicationNumber: string;
  pathway: 'NEW' | 'TRANSFER' | 'RETURNING';
  studentFullName: string;
  gender: string;
  dateOfBirth: string;
  guardianFullName: string;
  guardianPhone: string;
  guardianEmail: string;
  targetGrade: string;
  streamPreference: string;
  previousSchoolName?: string;
  previousSchoolRegion?: string;
  lastGradeCompleted?: string;
  previousGradeAverage?: string;
  transferReason?: string;
  documents: { id: string; name: string; documentType: string; verified: boolean }[];
  status: string;
  submittedAt: string;
  paymentRequiredEtb: number;
  admissionNotes?: string;
  correctionRequestedNotes?: string;
}

export default function AdmissionOfficerConsolePage() {
  const { isOpen: isAdmissionOpen, setAdmissionStatus } = useAdmissionStatus();
  const [applications, setApplications] = useState<ApplicationItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [pathwayFilter, setPathwayFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedApp, setSelectedApp] = useState<ApplicationItem | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  // Modal Action States
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [isCorrectionModalOpen, setIsCorrectionModalOpen] = useState(false);
  const [modalReason, setModalReason] = useState('');
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);

  const fetchApplications = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/v1/admissions/applications');
      const data = await res.json();
      if (data.success && data.data) {
        setApplications(data.data);
      }
    } catch (err) {
      console.error('Failed to load applications:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchApplications();
  }, []);

  const handleApproveSendToFinance = async (app: ApplicationItem) => {
    setIsSubmittingAction(true);
    try {
      const res = await fetch('/api/v1/admissions/applications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationNumber: app.applicationNumber,
          action: 'APPROVE',
          officerName: 'Biruk Worku Tesfaye (ACT-05)',
          notes: 'Prerequisites, identity, and eligibility verified compliant by Admission Officer.',
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionFeedback(`Application ${app.applicationNumber} approved and dispatched to Finance Officer queue.`);
        setSelectedApp(null);
        await fetchApplications();
      } else {
        const msg =
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || data?.message || 'Failed to approve application';
        setActionFeedback(`Error: ${msg}`);
      }
    } catch (err: any) {
      setActionFeedback(`Network error: ${err.message || 'Unable to complete request'}`);
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleConfirmCorrectionRequest = async () => {
    if (!selectedApp || !modalReason.trim()) return;
    setIsSubmittingAction(true);
    try {
      const res = await fetch('/api/v1/admissions/applications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationNumber: selectedApp.applicationNumber,
          action: 'REQUEST_CORRECTION',
          officerName: 'Biruk Worku Tesfaye (ACT-05)',
          correctionNotes: modalReason.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionFeedback(`Corrections requested for ${selectedApp.applicationNumber}. Applicant notified to update documents.`);
        setIsCorrectionModalOpen(false);
        setModalReason('');
        setSelectedApp(null);
        await fetchApplications();
      } else {
        const msg =
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || data?.message || 'Failed to request corrections';
        setActionFeedback(`Error: ${msg}`);
      }
    } catch (err: any) {
      setActionFeedback(`Network error: ${err.message || 'Unable to complete request'}`);
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleConfirmRejection = async () => {
    if (!selectedApp || !modalReason.trim()) return;
    setIsSubmittingAction(true);
    try {
      const res = await fetch('/api/v1/admissions/applications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationNumber: selectedApp.applicationNumber,
          action: 'REJECT',
          officerName: 'Biruk Worku Tesfaye (ACT-05)',
          reason: modalReason.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionFeedback(`Application ${selectedApp.applicationNumber} rejected with reason: "${modalReason.trim()}".`);
        setIsRejectModalOpen(false);
        setModalReason('');
        setSelectedApp(null);
        await fetchApplications();
      } else {
        const msg =
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || data?.message || 'Failed to reject application';
        setActionFeedback(`Error: ${msg}`);
      }
    } catch (err: any) {
      setActionFeedback(`Network error: ${err.message || 'Unable to complete request'}`);
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const filteredApplications = applications.filter((a) => {
    const matchesSearch =
      a.studentFullName.toLowerCase().includes(filterText.toLowerCase()) ||
      a.applicationNumber.toLowerCase().includes(filterText.toLowerCase()) ||
      a.guardianPhone.includes(filterText);

    const matchesPathway = pathwayFilter === 'ALL' || a.pathway === pathwayFilter;
    const matchesStatus = statusFilter === 'ALL' || a.status === statusFilter;

    return matchesSearch && matchesPathway && matchesStatus;
  });

  const countPending = applications.filter(
    (a) => a.status === 'Submitted' || a.status === 'Under Admission Review'
  ).length;
  const countAwaitingFinance = applications.filter(
    (a) => a.status === 'Approved by Admission — Awaiting Finance'
  ).length;
  const countCorrections = applications.filter(
    (a) => a.status === 'Correction Requested'
  ).length;
  const countEnrolled = applications.filter(
    (a) => a.status.includes('Registered') || a.status.includes('Enrolled')
  ).length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <GraduationCap className="w-4 h-4" />
            <span>Prospective Student Intake &amp; Screening · ACT-05</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Admissions Officer Portal
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Review brand-new and transfer student applications, verify credentials, request corrections, or approve to Finance queue.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={fetchApplications}
          disabled={isLoading}
          className="text-xs flex items-center gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh Applications</span>
        </Button>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_05}
        customNotice="Admissions Officer Authority: Prerequisite verification, document validation, and financial triage. Official student ID assignment and enrollment are reserved for the Registrar (ACT-04)."
      />

      {/* Dynamic Admission Window Control */}
      <Card className="p-5 border-l-4 border-l-[#0C3B2E] bg-white shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Institutional Admission Window Control
              </span>
              <Badge variant={isAdmissionOpen ? 'active' : 'neutral'}>
                {isAdmissionOpen ? 'WINDOW OPEN' : 'WINDOW CLOSED'}
              </Badge>
            </div>
            <h3 className="text-base font-bold text-slate-900">
              Academic Year 2026–2027 Public Intake Portal
            </h3>
            <p className="text-xs text-slate-500">
              {isAdmissionOpen
                ? 'Public application portal is OPEN. Visitors can start new applications and submit transfer dossiers.'
                : 'Public application portal is CLOSED. New submissions are paused.'}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isAdmissionOpen ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setAdmissionStatus(false);
                  setActionFeedback('Admissions portal closed. Public landing page updated to closed state.');
                }}
                className="text-xs border-rose-300 text-rose-700 hover:bg-rose-50"
              >
                Close Admissions Window
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setAdmissionStatus(true);
                  setActionFeedback('Admissions portal opened. Public applicants can now apply.');
                }}
                className="text-xs bg-[#0C3B2E] hover:bg-[#08281F]"
              >
                Open Admissions Window
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Funnel KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Awaiting Review</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">{countPending}</span>
            <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">Action Required</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Newly submitted dossiers pending triage
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Sent to Finance</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">{countAwaitingFinance}</span>
            <span className="text-xs font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded">In Finance Queue</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <FileCheck2 className="w-3.5 h-3.5 text-sky-600" />
            <span>Awaiting payment verification</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Corrections Requested</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">{countCorrections}</span>
            <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">With Applicant</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Awaiting document / data fixes
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Enrolled Scholars</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-emerald-700 font-heading">{countEnrolled}</span>
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">Completed</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Registrar credentials minted</span>
          </div>
        </Card>
      </div>

      {actionFeedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            <span>{actionFeedback}</span>
          </div>
          <button onClick={() => setActionFeedback(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Main Applicant Screening Docket */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 font-heading">
              <FileCheck2 className="w-4 h-4 text-stitch-gold-700" />
              Applicant Dossier Screening Docket (MOD-03, WF-01) · Integrated Review (Type 1 New &amp; Type 3 Transfer)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Screen prerequisite files, verify previous school records for transfer students, and advance eligible dossiers to Finance.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search by code, student, phone..."
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:ring-1 focus:ring-stitch-primary focus:outline-none"
              />
            </div>

            <select
              value={pathwayFilter}
              onChange={(e) => setPathwayFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Student Types</option>
              <option value="NEW">Type 1: Brand-New Student</option>
              <option value="TRANSFER">Type 3: Transfer Student</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="Submitted">Submitted (Pending Review)</option>
              <option value="Approved by Admission — Awaiting Finance">Approved to Finance</option>
              <option value="Correction Requested">Correction Requested</option>
              <option value="Finance Approved — Awaiting Registration">Finance Approved</option>
              <option value="Registered / Enrolled">Registered / Enrolled</option>
              <option value="Admission Rejected">Rejected</option>
            </select>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Application No.</th>
                <th className="py-2.5 px-3">Student Type</th>
                <th className="py-2.5 px-3">Applicant Name</th>
                <th className="py-2.5 px-3">Target Grade</th>
                <th className="py-2.5 px-3">Previous School / Standing</th>
                <th className="py-2.5 px-3">Workflow Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredApplications.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    No application dossiers match current filters.
                  </td>
                </tr>
              ) : (
                filteredApplications.map((app) => (
                  <tr key={app.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                      {app.applicationNumber}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          app.pathway === 'TRANSFER'
                            ? 'bg-purple-50 text-purple-700 border border-purple-200'
                            : 'bg-blue-50 text-blue-700 border border-blue-200'
                        }`}
                      >
                        {app.pathway === 'TRANSFER' ? 'Type 3: Transfer' : 'Type 1: Brand-New'}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-semibold text-slate-900 block">{app.studentFullName}</span>
                      <span className="text-[11px] text-slate-400">
                        Guardian: {app.guardianFullName} ({app.guardianPhone})
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-600">
                      <span className="font-semibold text-slate-800">{app.targetGrade}</span>
                      <span className="text-slate-400 block text-[11px]">{app.streamPreference}</span>
                    </td>
                    <td className="py-3 px-3 text-slate-600">
                      {app.pathway === 'TRANSFER' && app.previousSchoolName ? (
                        <div>
                          <span className="font-medium text-slate-800 block">{app.previousSchoolName}</span>
                          <span className="text-[11px] text-slate-500">
                            Last Grade: {app.lastGradeCompleted || 'N/A'} • Avg: {app.previousGradeAverage || 'N/A'}
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400 italic">First-time Applicant</span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          app.status.includes('Registered') || app.status.includes('Enrolled')
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : app.status.includes('Finance Approved')
                            ? 'bg-sky-50 text-sky-700 border border-sky-200'
                            : app.status.includes('Approved by Admission')
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : app.status.includes('Correction')
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : app.status.includes('Rejected')
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {app.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedApp(app)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-100 transition-colors"
                        >
                          Review Dossier
                        </button>
                        {(app.status === 'Submitted' || app.status === 'Under Admission Review') && (
                          <button
                            type="button"
                            onClick={() => handleApproveSendToFinance(app)}
                            disabled={isSubmittingAction}
                            className="px-2.5 py-1 rounded-lg bg-stitch-primary text-white text-[11px] font-bold hover:bg-stitch-primary-800 transition-colors shadow-2xs flex items-center gap-1"
                          >
                            <Send className="w-3 h-3" />
                            <span>Send to Finance</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Detail Review Modal Drawer */}
      {selectedApp && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-xs font-mono font-bold text-stitch-gold-700 block">
                  {selectedApp.applicationNumber}
                </span>
                <h3 className="text-lg font-bold text-slate-900 font-heading">
                  {selectedApp.studentFullName} ({selectedApp.pathway === 'TRANSFER' ? 'Transfer Student' : 'Brand-New Student'})
                </h3>
              </div>
              <button
                onClick={() => setSelectedApp(null)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold p-1"
              >
                ✕
              </button>
            </div>

            {/* Candidate & Guardian Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div>
                <span className="text-slate-500 block">Gender &amp; DOB:</span>
                <span className="font-semibold text-slate-800">{selectedApp.gender} · {selectedApp.dateOfBirth}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Target Placement:</span>
                <span className="font-semibold text-slate-800">{selectedApp.targetGrade} ({selectedApp.streamPreference})</span>
              </div>
              <div>
                <span className="text-slate-500 block">Guardian Contact:</span>
                <span className="font-semibold text-slate-800">{selectedApp.guardianFullName} ({selectedApp.guardianPhone})</span>
              </div>
              <div>
                <span className="text-slate-500 block">Fee Requirement:</span>
                <span className="font-semibold text-slate-900">{selectedApp.paymentRequiredEtb.toLocaleString()} ETB</span>
              </div>
            </div>

            {/* Type 3 Transfer Specific Information */}
            {selectedApp.pathway === 'TRANSFER' && (
              <div className="p-4 rounded-xl bg-purple-50 border border-purple-200 space-y-2 text-xs">
                <div className="flex items-center gap-1.5 text-purple-900 font-bold">
                  <School className="w-4 h-4 text-purple-700" />
                  <span>Transfer Student Background Verification (Grades 9–12)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-purple-950">
                  <div>
                    <span className="text-purple-700 text-[11px] block">Previous School:</span>
                    <span className="font-semibold">{selectedApp.previousSchoolName || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-purple-700 text-[11px] block">Last Grade Completed:</span>
                    <span className="font-semibold">{selectedApp.lastGradeCompleted || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-purple-700 text-[11px] block">Previous GPA / Average:</span>
                    <span className="font-semibold">{selectedApp.previousGradeAverage || 'N/A'}</span>
                  </div>
                </div>
                {selectedApp.transferReason && (
                  <p className="text-[11px] text-purple-900 pt-1">
                    <strong>Reason for Transfer:</strong> {selectedApp.transferReason}
                  </p>
                )}
              </div>
            )}

            {/* Document Checklist */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 font-heading">
                Submitted Verification Documents
              </h4>
              <div className="space-y-1.5">
                {selectedApp.documents.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">No electronic attachments uploaded.</p>
                ) : (
                  selectedApp.documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-slate-500" />
                        <div>
                          <span className="font-semibold text-slate-800 block">{doc.name}</span>
                          <span className="text-[10px] text-slate-400">{doc.documentType}</span>
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold text-emerald-600 flex items-center gap-1">
                        <CheckCircle className="w-3.5 h-3.5" />
                        Attached
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Review Notes or Feedback */}
            {selectedApp.correctionRequestedNotes && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                <strong>Current Correction Request:</strong> {selectedApp.correctionRequestedNotes}
              </div>
            )}

            {/* Action Bar */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-4 border-t border-slate-100">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedApp(null)}
                className="text-xs"
              >
                Close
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
                Request Corrections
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
                variant="primary"
                size="sm"
                onClick={() => handleApproveSendToFinance(selectedApp)}
                disabled={isSubmittingAction}
                className="text-xs bg-[#0C3B2E] hover:bg-[#08281F] flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Approve &amp; Send to Finance</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Modal */}
      {isRejectModalOpen && selectedApp && (
        <div className="fixed inset-0 bg-slate-900/60 z-60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 font-heading">
              <XCircle className="w-4 h-4 text-rose-600" />
              <span>Official Rejection Notice (UAT-01)</span>
            </h3>
            <p className="text-xs text-slate-500">
              Mandatory Rule: You must record an official administrative reason for rejecting application {selectedApp.applicationNumber}.
            </p>
            <textarea
              rows={3}
              placeholder="e.g., Ineligible academic prerequisites, forged transcripts, capacity reached..."
              value={modalReason}
              onChange={(e) => setModalReason(e.target.value)}
              className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:ring-1 focus:ring-rose-500 focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsRejectModalOpen(false)}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={!modalReason.trim() || isSubmittingAction}
                onClick={handleConfirmRejection}
                className="text-xs bg-rose-600 hover:bg-rose-700 text-white"
              >
                Confirm Rejection
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Correction Modal */}
      {isCorrectionModalOpen && selectedApp && (
        <div className="fixed inset-0 bg-slate-900/60 z-60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 font-heading">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Request Prerequisite Corrections</span>
            </h3>
            <p className="text-xs text-slate-500">
              Specify what missing documents or corrected information the applicant must provide.
            </p>
            <textarea
              rows={3}
              placeholder="e.g., Please re-upload legible birth certificate and official clearance letter from previous school."
              value={modalReason}
              onChange={(e) => setModalReason(e.target.value)}
              className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:ring-1 focus:ring-amber-500 focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsCorrectionModalOpen(false)}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={!modalReason.trim() || isSubmittingAction}
                onClick={handleConfirmCorrectionRequest}
                className="text-xs bg-amber-600 hover:bg-amber-700 text-white"
              >
                Send Correction Request
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
