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
  Download,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  X,
  FileCode,
  ShieldCheck,
  ListFilter,
  User,
  Phone,
  Mail,
  MapPin,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useAdmissionStatus } from '@/lib/admissions';
import { useAdmissionsStore } from '@/lib/use-admissions-store';

interface ApplicationItem {
  id: string;
  applicationNumber: string;
  pathway: 'NEW' | 'TRANSFER' | 'RETURNING';
  studentFullName: string;
  gender: string;
  dateOfBirth: string;
  residentialAddress?: string;
  guardianFullName: string;
  guardianRelationship?: string;
  guardianPhone: string;
  guardianEmail: string;
  targetGrade: string;
  streamPreference: string;
  previousSchoolName?: string;
  previousSchoolRegion?: string;
  lastGradeCompleted?: string;
  previousGradeAverage?: string;
  transferReason?: string;
  documents: {
    id: string;
    name: string;
    documentType: string;
    fileUrl?: string;
    uploadedAt: string;
    verified: boolean;
  }[];
  subjectMarks?: {
    subjectName: string;
    marks: number;
    maxMarks?: number;
    rank?: number;
    semester?: string;
  }[];
  marksVerifiedBy?: string;
  marksVerifiedAt?: string;
  marksVerificationNotes?: string;
  paymentMethod?: string;
  paymentReference?: string;
  status: string;
  submittedAt: string;
  paymentRequiredEtb: number;
  admissionNotes?: string;
  correctionRequestedNotes?: string;
}

export default function AdmissionOfficerConsolePage() {
  const { isOpen: isAdmissionOpen, setAdmissionStatus } = useAdmissionStatus();
  const { profile } = useAdmissionsStore();
  const [applications, setApplications] = useState<ApplicationItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [pathwayFilter, setPathwayFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedApp, setSelectedApp] = useState<ApplicationItem | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  // Modals
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [isCorrectionModalOpen, setIsCorrectionModalOpen] = useState(false);
  const [isWaitlistModalOpen, setIsWaitlistModalOpen] = useState(false);
  const [modalReason, setModalReason] = useState('');
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);

  // In-System Document Viewer Modal
  const [previewDoc, setPreviewDoc] = useState<{
    name: string;
    type: string;
    url?: string;
  } | null>(null);
  const [previewZoom, setPreviewZoom] = useState(1);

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
          officerName: profile.fullName || 'Officer not identified',
          notes: 'Prerequisites, identity, and eligibility verified compliant by Admission Officer.',
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionFeedback(
          `Application ${app.applicationNumber} approved and automatically dispatched to Finance Office queue.`
        );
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

  const handleVerifyMarks = async (app: ApplicationItem) => {
    setIsSubmittingAction(true);
    try {
      const res = await fetch('/api/v1/admissions/applications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationNumber: app.applicationNumber,
          action: 'VERIFY_MARKS',
          officerName: profile.fullName || 'Officer not identified',
          verified: true,
          notes: 'Candidate subject marks verified side-by-side with official Ministry certificate.',
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionFeedback(`Manually entered marks successfully verified for ${app.applicationNumber}.`);
        setSelectedApp(data.data);
        await fetchApplications();
      } else {
        setActionFeedback(`Error: ${data?.error || 'Failed to verify marks'}`);
      }
    } catch (err: any) {
      setActionFeedback(`Network error: ${err.message || 'Unable to verify marks'}`);
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleConfirmWaitlist = async () => {
    if (!selectedApp) return;
    setIsSubmittingAction(true);
    try {
      const res = await fetch('/api/v1/admissions/applications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationNumber: selectedApp.applicationNumber,
          action: 'WAITLIST',
          officerName: profile.fullName || 'Officer not identified',
          notes:
            modalReason.trim() ||
            'Candidate placed on Official Admissions Waitlist pending capacity expansion.',
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionFeedback(
          `Application ${selectedApp.applicationNumber} successfully placed on Waiting List.`
        );
        setIsWaitlistModalOpen(false);
        setModalReason('');
        setSelectedApp(null);
        await fetchApplications();
      } else {
        setActionFeedback(`Error: ${data.error || 'Failed to place on waitlist'}`);
      }
    } catch (err: any) {
      setActionFeedback(`Network error: ${err.message}`);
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
          officerName: profile.fullName || 'Officer not identified',
          correctionNotes: modalReason.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionFeedback(
          `Corrections requested for ${selectedApp.applicationNumber}. Applicant notified via email and replacement upload enabled.`
        );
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
          officerName: profile.fullName || 'Officer not identified',
          reason: modalReason.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionFeedback(
          `Application ${selectedApp.applicationNumber} rejected with reason: "${modalReason.trim()}".`
        );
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

  const calculateAge = (dobString: string): string => {
    if (!dobString) return 'N/A';
    const dob = new Date(dobString);
    if (isNaN(dob.getTime())) return 'N/A';
    const diff = Date.now() - dob.getTime();
    const ageDate = new Date(diff);
    const age = Math.abs(ageDate.getUTCFullYear() - 1970);
    return `${age} yrs`;
  };

  const filteredApplications = applications.filter((a) => {
    const matchesSearch =
      a.studentFullName.toLowerCase().includes(filterText.toLowerCase()) ||
      a.applicationNumber.toLowerCase().includes(filterText.toLowerCase()) ||
      a.guardianPhone.includes(filterText) ||
      a.guardianEmail.toLowerCase().includes(filterText.toLowerCase());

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
  const countWaitlist = applications.filter((a) => a.status === 'Waitlisted').length;
  const countCorrections = applications.filter((a) => a.status === 'Correction Requested').length;
  const countEnrolled = applications.filter(
    (a) => a.status.includes('Registered') || a.status.includes('Enrolled')
  ).length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <GraduationCap className="w-4 h-4 text-stitch-gold" />
            <span>Admissions Docket · Actor ACT-05</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 font-heading">
            Admission Office Console
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Officer: Awaiting assignment · Authority: Document Verification, Candidate Review &amp;
            Admission Decisions
          </p>
        </div>

        {/* Global Campaign Toggle */}
        <div className="flex items-center gap-3 bg-white p-2.5 rounded-xl border border-stitch-border shadow-2xs">
          <span className="text-xs font-semibold text-slate-700">Admissions Campaign:</span>
          <button
            type="button"
            onClick={() => setAdmissionStatus(!isAdmissionOpen)}
            className={`px-3 py-1 rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer ${
              isAdmissionOpen
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-rose-600 text-white hover:bg-rose-700'
            }`}
          >
            {isAdmissionOpen ? 'OPEN (Accepting Dossiers)' : 'CLOSED'}
          </button>
        </div>
      </div>

      <PrivilegeBanner actorCode={ActorCode.ACT_05} />

      {/* Action Notification */}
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
          <span className="text-2xl font-black text-slate-900 mt-1 block">
            {countAwaitingFinance}
          </span>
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
            Corrections
          </span>
          <span className="text-2xl font-black text-slate-900 mt-1 block">{countCorrections}</span>
          <span className="text-[10px] text-amber-700 font-semibold mt-0.5 block">
            Awaiting Re-upload
          </span>
        </Card>

        <Card className="p-4 bg-white border-stitch-border rounded-xl shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
            Final Enrolled
          </span>
          <span className="text-2xl font-black text-slate-900 mt-1 block">{countEnrolled}</span>
          <span className="text-[10px] text-emerald-600 font-semibold mt-0.5 block">
            Registrar Sealed
          </span>
        </Card>
      </div>

      {/* APPLICATION MANAGEMENT TABLE */}
      <Card className="bg-white border-stitch-border rounded-2xl shadow-xs overflow-hidden">
        {/* Filters Bar */}
        <div className="p-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-1 items-center gap-2">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search candidate name, ID, phone, email..."
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                className="w-full text-xs pl-9 pr-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
              />
            </div>
            <select
              value={pathwayFilter}
              onChange={(e) => setPathwayFilter(e.target.value)}
              className="text-xs p-2 rounded-lg border border-slate-300 bg-white"
            >
              <option value="ALL">All Pathways</option>
              <option value="NEW">Brand-New Students</option>
              <option value="TRANSFER">Transfer Students</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-xs p-2 rounded-lg border border-slate-300 bg-white"
            >
              <option value="ALL">All Statuses</option>
              <option value="Submitted">Submitted (New)</option>
              <option value="Approved by Admission — Awaiting Finance">Approved (In Finance)</option>
              <option value="Waitlisted">Waitlisted</option>
              <option value="Correction Requested">Correction Requested</option>
              <option value="Registered / Enrolled">Registered / Enrolled</option>
              <option value="Admission Rejected">Rejected</option>
            </select>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={fetchApplications}
            disabled={isLoading}
            className="text-xs self-end md:self-auto flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-3">Application ID</th>
                <th className="py-3 px-3">Applicant Name</th>
                <th className="py-3 px-3">Gender &amp; DOB</th>
                <th className="py-3 px-3">Contact (Phone / Email)</th>
                <th className="py-3 px-3">Requested Grade</th>
                <th className="py-3 px-3">Application Date</th>
                <th className="py-3 px-3">Doc Verification</th>
                <th className="py-3 px-3">Admission Status</th>
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredApplications.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    No application dossiers match current filters.
                  </td>
                </tr>
              ) : (
                filteredApplications.map((app) => {
                  const verifiedDocCount = app.documents.filter((d) => d.verified).length;
                  const totalDocCount = app.documents.length;
                  const allVerified = totalDocCount > 0 && verifiedDocCount === totalDocCount;

                  return (
                    <tr key={app.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                        {app.applicationNumber}
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-bold text-slate-900 block">{app.studentFullName}</span>
                        <span className="text-[10px] text-slate-400">
                          {app.pathway === 'TRANSFER' ? 'Transfer Student' : 'Brand-New'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-600">
                        <span>{app.gender}</span> ·{' '}
                        <span className="font-mono text-slate-700">
                          {calculateAge(app.dateOfBirth)}
                        </span>
                        <span className="block text-[10px] text-slate-400 font-mono">
                          {app.dateOfBirth}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-600">
                        <span className="font-medium text-slate-800 block">
                          {app.guardianPhone}
                        </span>
                        <span className="text-[11px] text-slate-400 block truncate max-w-[150px]">
                          {app.guardianEmail || 'N/A'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-600">
                        <span className="font-bold text-slate-800">{app.targetGrade}</span>
                        <span className="text-slate-400 block text-[10px]">
                          {app.streamPreference}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-500 font-mono text-[11px]">
                        {app.submittedAt
                          ? new Date(app.submittedAt).toLocaleDateString()
                          : 'Recent'}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            allVerified
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : app.documents.length === 0
                              ? 'bg-slate-100 text-slate-500'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {totalDocCount === 0
                            ? '0 Docs'
                            : `${totalDocCount} Docs Attached`}
                        </span>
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
                              : app.status === 'Waitlisted'
                              ? 'bg-blue-50 text-blue-800 border border-blue-200'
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
                            className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-100 transition-colors cursor-pointer"
                          >
                            Review Dossier
                          </button>
                          {(app.status === 'Submitted' ||
                            app.status === 'Under Admission Review' ||
                            app.status === 'Waitlisted') && (
                            <button
                              type="button"
                              onClick={() => handleApproveSendToFinance(app)}
                              disabled={isSubmittingAction}
                              className="px-2.5 py-1 rounded-lg bg-[#0C3B2E] text-white text-[11px] font-bold hover:bg-[#07241C] transition-colors shadow-2xs flex items-center gap-1 cursor-pointer"
                            >
                              <Send className="w-3 h-3" />
                              <span>To Finance</span>
                            </button>
                          )}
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

      {/* DETAIL APPLICANT PROFILE & DOCUMENT REVIEW DRAWER */}
      {selectedApp && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-6 shadow-2xl border border-slate-200">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-xs font-mono font-bold text-stitch-gold-700 block">
                  {selectedApp.applicationNumber}
                </span>
                <h3 className="text-xl font-bold text-slate-900 font-heading">
                  {selectedApp.studentFullName} (
                  {selectedApp.pathway === 'TRANSFER' ? 'Transfer Student' : 'Brand-New Student'})
                </h3>
              </div>
              <button
                onClick={() => setSelectedApp(null)}
                className="text-slate-400 hover:text-slate-600 text-base font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Candidate & Guardian Info Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div>
                <span className="text-slate-500 block font-semibold">Gender &amp; DOB:</span>
                <span className="font-bold text-slate-900">
                  {selectedApp.gender} · {selectedApp.dateOfBirth} ({calculateAge(selectedApp.dateOfBirth)})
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
                  {selectedApp.guardianFullName} ({selectedApp.guardianRelationship || 'Parent'})
                </span>
              </div>
              <div>
                <span className="text-slate-500 block font-semibold">Guardian Contact:</span>
                <span className="font-bold text-slate-900 block">{selectedApp.guardianPhone}</span>
                <span className="text-slate-600 text-[11px] block">{selectedApp.guardianEmail}</span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500 block font-semibold">Residential Address:</span>
                <span className="font-semibold text-slate-800">
                  {selectedApp.residentialAddress || 'N/A'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block font-semibold">Application Date:</span>
                <span className="font-mono text-slate-700">
                  {selectedApp.submittedAt
                    ? new Date(selectedApp.submittedAt).toLocaleString()
                    : 'Recent'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block font-semibold">Payment Requirement:</span>
                <span className="font-bold text-slate-900">
                  {selectedApp.paymentRequiredEtb.toLocaleString()} ETB
                </span>
              </div>
            </div>

            {/* Transfer background if applicable */}
            {selectedApp.pathway === 'TRANSFER' && (
              <div className="p-4 rounded-xl bg-purple-50 border border-purple-200 space-y-2 text-xs">
                <div className="flex items-center gap-1.5 text-purple-900 font-bold">
                  <School className="w-4 h-4 text-purple-700" />
                  <span>Transfer Student Academic History</span>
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
                    <span className="text-purple-700 text-[11px] block">Previous Average:</span>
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

            {/* Manually Entered Subject Marks Verification Section */}
            <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#0C3B2E]" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 font-heading">
                    Manually Entered Subject Marks (Ministry / Academic Prerequisite)
                  </h4>
                </div>
                {selectedApp.marksVerifiedAt ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                    <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                    Verified by {selectedApp.marksVerifiedBy || 'Officer not identified'}
                  </span>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleVerifyMarks(selectedApp)}
                    disabled={isSubmittingAction}
                    className="text-xs border-[#0C3B2E] text-[#0C3B2E] hover:bg-[#0C3B2E]/5 font-bold"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 mr-1 text-[#0C3B2E]" />
                    Verify Marks Against Document
                  </Button>
                )}
              </div>

              {selectedApp.subjectMarks && selectedApp.subjectMarks.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 uppercase text-[10px]">
                        <th className="py-2 px-2.5">Subject</th>
                        <th className="py-2 px-2.5">Candidate Score</th>
                        <th className="py-2 px-2.5">Max</th>
                        <th className="py-2 px-2.5 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedApp.subjectMarks.map((subj, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/50">
                          <td className="py-2 px-2.5 font-semibold text-slate-800">{subj.subjectName}</td>
                          <td className="py-2 px-2.5 font-mono font-bold text-slate-900">{subj.marks}</td>
                          <td className="py-2 px-2.5 text-slate-400 font-mono">{subj.maxMarks || 100}</td>
                          <td className="py-2 px-2.5 text-right font-mono text-[11px] text-emerald-700">Passed</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="mt-2.5 flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                    <span className="text-slate-600 font-medium">Cumulative Average:</span>
                    <span className="font-bold text-[#0C3B2E] font-mono text-sm">
                      {selectedApp.previousGradeAverage || (
                        (selectedApp.subjectMarks.reduce((a, b) => a + Number(b.marks || 0), 0) / selectedApp.subjectMarks.length).toFixed(1) + '%'
                      )}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center justify-between">
                  <span>Candidate Average: <strong>{selectedApp.previousGradeAverage || 'N/A'}</strong></span>
                  <span className="text-slate-400 italic">Individual subject breakdown verified on certificate.</span>
                </div>
              )}

              {/* Submitted Payment Information */}
              {selectedApp.paymentReference && (
                <div className="p-3 rounded-lg bg-emerald-50/60 border border-emerald-200 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-emerald-700 block font-medium">Submitted Payment Slip / Reference:</span>
                    <span className="font-bold font-mono text-sm">{selectedApp.paymentReference}</span>
                    <span className="text-[11px] text-emerald-800 block capitalize">Channel: {selectedApp.paymentMethod || 'N/A'}</span>
                  </div>
                  <span className="px-2.5 py-1 rounded-md bg-emerald-100 font-bold font-mono text-emerald-900">
                    ETB {selectedApp.paymentRequiredEtb.toLocaleString()}
                  </span>
                </div>
              )}
            </div>

            {/* Uploaded Documents with In-System Viewer */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 font-heading">
                  Submitted Verification Documents ({selectedApp.documents.length})
                </h4>
                <span className="text-[11px] text-slate-400">
                  Click Preview to view document with zoom &amp; download
                </span>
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
                        <FileText className="w-5 h-5 text-[#0C3B2E] shrink-0" />
                        <div className="min-w-0">
                          <span className="font-bold text-slate-900 block truncate">
                            {doc.name}
                          </span>
                          <span className="text-[11px] text-slate-500">{doc.documentType}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                        {/* Preview in system */}
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewDoc({
                              name: doc.name,
                              type: doc.documentType,
                              url: doc.fileUrl,
                            });
                            setPreviewZoom(1);
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-slate-500" />
                          Preview
                        </button>

                        {/* Download Original File */}
                        {doc.fileUrl && (
                          <a
                            href={doc.fileUrl}
                            download={doc.name}
                            className="px-2.5 py-1.5 rounded-lg bg-[#0C3B2E] text-white hover:bg-[#07241C] font-bold flex items-center gap-1 cursor-pointer"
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

            {/* Correction Notes banner if active */}
            {selectedApp.correctionRequestedNotes && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                <strong>Current Correction Request:</strong>{' '}
                {selectedApp.correctionRequestedNotes}
              </div>
            )}

            {/* ADMISSION DECISIONS ACTION BAR */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-4 border-t border-slate-100">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedApp(null)}
                className="text-xs"
              >
                Close
              </Button>

              {/* Action 1: Reject */}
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

              {/* Action 2: Place on Waiting List */}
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

              {/* Action 3: Request Document Correction */}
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

              {/* Action 4: Approve & Send to Finance */}
              <Button
                variant="primary"
                size="sm"
                onClick={() => handleApproveSendToFinance(selectedApp)}
                disabled={isSubmittingAction}
                className="text-xs bg-[#0C3B2E] hover:bg-[#08281F] text-white flex items-center gap-1.5 shadow-sm font-semibold"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Approve &amp; Send to Finance</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* DOCUMENT PREVIEW MODAL WITH ZOOM & DOWNLOAD */}
      {previewDoc && (
        <div className="fixed inset-0 z-60 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#0C3B2E]" />
                <div>
                  <h4 className="text-sm font-bold text-slate-900 truncate max-w-md">
                    {previewDoc.name}
                  </h4>
                  <span className="text-[10px] text-slate-500 font-mono">{previewDoc.type}</span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewZoom((z) => Math.max(0.5, z - 0.2))}
                  className="p-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 cursor-pointer"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono font-semibold text-slate-600 px-1">
                  {Math.round(previewZoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewZoom((z) => Math.min(2.5, z + 0.2))}
                  className="p-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 cursor-pointer"
                  title="Zoom In"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewZoom(1)}
                  className="p-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 cursor-pointer"
                  title="Reset Zoom"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                {previewDoc.url && (
                  <a
                    href={previewDoc.url}
                    download={previewDoc.name}
                    className="p-1.5 rounded-lg bg-[#0C3B2E] text-white hover:bg-[#07241C] flex items-center gap-1 text-xs font-bold px-2.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer ml-2"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 p-6 overflow-auto bg-slate-100 flex items-center justify-center min-h-[380px]">
              {/\.(jpg|jpeg|png)$/i.test(previewDoc.name) ? (
                <div
                  style={{ transform: `scale(${previewZoom})`, transition: 'transform 0.15s ease' }}
                  className="origin-center max-w-full"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewDoc.url || '/uploads/' + previewDoc.name}
                    alt={previewDoc.name}
                    className="max-h-[500px] object-contain rounded-lg shadow-md border bg-white"
                  />
                </div>
              ) : /\.pdf$/i.test(previewDoc.name) ? (
                <div
                  style={{
                    transform: `scale(${previewZoom})`,
                    width: '100%',
                    height: '520px',
                    transition: 'transform 0.15s ease',
                  }}
                  className="origin-top"
                >
                  <iframe
                    src={previewDoc.url || '/uploads/' + previewDoc.name}
                    title={previewDoc.name}
                    className="w-full h-full rounded-lg border bg-white shadow-md"
                  />
                </div>
              ) : (
                <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center space-y-4 max-w-md shadow-lg">
                  <div className="w-16 h-16 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center mx-auto border border-blue-200">
                    <FileCode className="w-8 h-8" />
                  </div>
                  <div>
                    <h5 className="font-bold text-slate-900 text-base">{previewDoc.name}</h5>
                    <p className="text-xs text-slate-500 mt-1 font-mono">
                      Microsoft Word Document (.doc / .docx)
                    </p>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Word documents are safely held in the Admissions dossier. Click below to
                    download and review in Microsoft Office.
                  </p>
                  {previewDoc.url && (
                    <a
                      href={previewDoc.url}
                      download={previewDoc.name}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0C3B2E] text-white text-xs font-bold shadow-xs hover:bg-[#07241C]"
                    >
                      <Download className="w-4 h-4" />
                      Download Word Document
                    </a>
                  )}
                </div>
              )}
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
              <span>Official Rejection Notice</span>
            </h3>
            <p className="text-xs text-slate-500">
              Mandatory Rule: Record an official administrative reason for rejecting application{' '}
              {selectedApp.applicationNumber}.
            </p>
            <textarea
              rows={3}
              placeholder="e.g., Ineligible academic prerequisites, capacity reached..."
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
              Applicant will receive an automatic email and replacement upload will be unlocked.
            </p>
            <textarea
              rows={3}
              placeholder="e.g., Please re-upload legible Grade 8 Ministry Result card."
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

      {/* Waitlist Modal */}
      {isWaitlistModalOpen && selectedApp && (
        <div className="fixed inset-0 bg-slate-900/60 z-60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 font-heading">
              <Clock className="w-4 h-4 text-blue-600" />
              <span>Place on Waiting List</span>
            </h3>
            <p className="text-xs text-slate-500">
              Candidate will be placed on the official admissions reserve list. An official
              notification email will be dispatched to the guardian.
            </p>
            <textarea
              rows={3}
              placeholder="e.g., Target section at capacity. Candidate eligible for next open seat."
              value={modalReason}
              onChange={(e) => setModalReason(e.target.value)}
              className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:ring-1 focus:ring-blue-500 focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsWaitlistModalOpen(false)}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={isSubmittingAction}
                onClick={handleConfirmWaitlist}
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
