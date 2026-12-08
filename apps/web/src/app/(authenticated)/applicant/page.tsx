'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
  FileText,
  CheckCircle2,
  AlertCircle,
  UploadCloud,
  CreditCard,
  User,
  Download,
  Eye,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ApplicationProgressTracker } from '@/components/admission/application-progress-tracker';
import { ApplicantFeePayment } from '@/components/admission/applicant-fee-payment';
import { DocumentViewer, ViewableDocumentItem } from '@/components/documents/document-viewer';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';

interface RealApplicationDoc {
  id: string;
  documentFileId?: string;
  name?: string;
  fileName?: string;
  mimeType?: string;
  documentType?: string;
  docRequirementCode?: string;
  fileUrl?: string;
  viewUrl?: string;
  downloadUrl?: string;
  uploadedAt?: string;
  verified?: boolean;
  verificationStatus?: string;
}

interface RealApplicationRecord {
  id: string;
  applicationNumber: string;
  pathway: string;
  studentFullName: string;
  gender: string;
  dateOfBirth: string;
  residentialAddress?: string;
  guardianFullName: string;
  guardianPhone: string;
  guardianEmail: string;
  targetGrade: string;
  streamPreference: string;
  academicYear: string;
  previousSchoolName?: string;
  documents: RealApplicationDoc[];
  status: string;
  submittedAt: string;
  paymentRequiredEtb?: number;
  feeAmountEtb?: number;
  paymentStatus?: string;
  paymentReference?: string;
  admissionNotes?: string;
  correctionRequestedNotes?: string;
  rejectionReason?: string;
  paymentVerifiedAt?: string;
  enrolledAt?: string;
  officialStudentId?: string;
  accountUsername?: string;
}

export default function ApplicantDashboardPage() {
  const [selectedTab, setSelectedTab] = useState<'overview' | 'documents'>('overview');
  const [application, setApplication] = useState<RealApplicationRecord | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  const [replacementDocType, setReplacementDocType] = useState<string>('GRADE_8_MINISTRY_RESULT');
  const [replacementFile, setReplacementFile] = useState<File | null>(null);
  const [isSubmittingReplacement, setIsSubmittingReplacement] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [viewerDoc, setViewerDoc] = useState<ViewableDocumentItem | null>(null);

  const fetchApplicationData = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    setErrorMessage(null);

    try {
      let queryRef = '';
      if (typeof window !== 'undefined') {
        const urlParams = new URLSearchParams(window.location.search);
        queryRef = urlParams.get('code') || urlParams.get('ref') || urlParams.get('id') || '';

        if (!queryRef) {
          const savedStr = localStorage.getItem('mafed_submitted_application');
          if (savedStr) {
            try {
              const saved = JSON.parse(savedStr);
              queryRef = saved.applicationNumber || '';
            } catch {
              // Ignored
            }
          }
        }
      }

      const endpoint = queryRef
        ? `/api/v1/admissions/applications?code=${encodeURIComponent(queryRef)}`
        : '/api/v1/admissions/applications';

      const res = await fetch(endpoint, { credentials: 'include' });
      const json = await res.json().catch(() => null);

      if (res.ok && json?.success !== false) {
        const payload = json?.data ?? json;
        const target = Array.isArray(payload)
          ? (queryRef
              ? payload.find(
                  (a: any) => a.applicationNumber?.toUpperCase() === queryRef.toUpperCase()
                ) || payload[0]
              : payload[0])
          : payload;

        if (target && target.applicationNumber) {
          setApplication({
            ...target,
            documents: Array.isArray(target.documents) ? target.documents : [],
          });
          setIsLoading(false);
          return;
        }
      }

      setErrorMessage(
        json?.error?.message ||
          json?.error ||
          'No active application dossier found. Please verify your tracking code or sign in with your applicant credentials.'
      );
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to load application');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchApplicationData();
  }, [fetchApplicationData]);

  useRealtimeSync(['admissions', 'finance', 'registrar'], () => {
    void fetchApplicationData(true);
  });

  const handleReplacementUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!application || !replacementFile) return;

    setIsSubmittingReplacement(true);
    setFeedbackNotice(null);

    try {
      const fileDataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.readAsDataURL(replacementFile);
      });

      let documentFileId: string | undefined;
      const uploadRes = await fetch('/api/v1/files/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: replacementFile.name,
          fileDataUrl,
          mimeType: replacementFile.type || 'application/pdf',
          category: replacementDocType,
        }),
      });
      if (uploadRes.ok) {
        const uploadJson = await uploadRes.json();
        documentFileId = uploadJson.id || uploadJson.data?.id;
      }

      const patchPayload = {
        applicationNumber: application.applicationNumber,
        action: 'RESUBMIT',
        updatedData: {
          documents: [
            {
              documentFileId,
              docRequirementCode: replacementDocType,
              documentType: replacementDocType,
              fileName: replacementFile.name,
              mimeType: replacementFile.type || 'application/pdf',
              fileDataUrl: documentFileId ? undefined : fileDataUrl,
            },
          ],
        },
      };

      const res = await fetch('/api/v1/admissions/applications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patchPayload),
      });

      const data = await res.json().catch(() => null);
      if (res.ok && data?.success !== false) {
        setFeedbackNotice(
          `Replacement document "${replacementFile.name}" was securely uploaded and resubmitted to the Admission Committee.`
        );
        setReplacementFile(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
        await fetchApplicationData(true);
      } else {
        setFeedbackNotice(
          `Error: ${data?.error?.message || data?.error || 'Failed to submit updated document.'}`
        );
      }
    } catch (err: any) {
      setFeedbackNotice(`Upload error: ${err?.message || 'Unexpected error'}`);
    } finally {
      setIsSubmittingReplacement(false);
    }
  };

  if (isLoading) {
    return (
      <div className="p-12 text-center space-y-4">
        <RefreshCw className="w-8 h-8 text-[#0B1843] animate-spin mx-auto" />
        <p className="text-sm text-slate-600 font-medium">
          Loading official applicant dossier from MAFED Admissions repository...
        </p>
      </div>
    );
  }

  if (!application) {
    return (
      <div className="max-w-xl mx-auto my-12 p-8 bg-white rounded-2xl border border-slate-200 text-center space-y-4 shadow-md">
        <AlertCircle className="w-12 h-12 text-amber-600 mx-auto" />
        <h2 className="text-xl font-bold font-serif text-slate-900">
          No Application Docket Found
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          {errorMessage ||
            'We could not find an active admission application linked to this session. Please submit an application or enter your tracking reference.'}
        </p>
        <div className="pt-2 flex justify-center gap-3">
          <Link
            href="/admissions/apply"
            className="px-5 py-2.5 rounded-xl bg-[#0B1843] text-white text-xs font-bold shadow-xs hover:bg-[#07102E]"
          >
            Apply for Admission
          </Link>
          <Link
            href="/admissions/status"
            className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50"
          >
            Track by Application Number
          </Link>
        </div>
      </div>
    );
  }

  const normalizedStatus = (application.status || '').toLowerCase();
  const isCorrectionRequested =
    normalizedStatus === 'correction requested' || normalizedStatus === 'correctionrequested';
  const feeAmount = Number(application.paymentRequiredEtb ?? application.feeAmountEtb ?? 0);

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {feedbackNotice && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs sm:text-sm font-semibold flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>{feedbackNotice}</span>
        </div>
      )}

      {/* Hero / Docket Header */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs relative overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-10">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Admission Docket · {application.academicYear || '2026/2027'}
              </span>
              <span className="text-xs font-mono font-bold text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-md">
                REF: {application.applicationNumber}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-serif font-black text-[#0B1843]">
              Applicant Dossier: {application.studentFullName}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-1 max-w-2xl leading-relaxed">
              Target Program:{' '}
              <strong className="text-slate-900">
                {application.targetGrade} ({application.streamPreference})
              </strong>{' '}
              · Status:{' '}
              <span
                className={`font-bold ${
                  isCorrectionRequested
                    ? 'text-amber-700'
                    : normalizedStatus.includes('rejected')
                    ? 'text-rose-700'
                    : normalizedStatus.includes('approved') ||
                      normalizedStatus.includes('completed') ||
                      normalizedStatus.includes('registered')
                    ? 'text-emerald-700'
                    : 'text-slate-800'
                }`}
              >
                {application.status}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5 sm:gap-3 shrink-0">
            <Link
              href={`/admissions/status?code=${encodeURIComponent(application.applicationNumber)}`}
              className="px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Eye className="w-4 h-4 text-slate-500" />
              Public Tracking Link
            </Link>
          </div>
        </div>
      </div>

      {/* CORRECTION REQUEST NOTICE & REPLACEMENT FORM */}
      {isCorrectionRequested && (
        <div className="bg-amber-50 rounded-2xl border-2 border-amber-300 p-6 space-y-4 shadow-sm animate-in fade-in">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <span className="text-[11px] font-black uppercase tracking-wider text-amber-900 bg-amber-200/80 px-2.5 py-0.5 rounded">
                Action Required by Admissions Committee
              </span>
              <h3 className="text-base font-bold text-amber-950 font-serif mt-1">
                Document Correction Requested
              </h3>
              <p className="text-xs text-amber-900 leading-relaxed mt-1 font-medium bg-white/70 p-3 rounded-lg border border-amber-200">
                <strong>Admission Officer Notes:</strong>{' '}
                {application.correctionRequestedNotes ||
                  application.admissionNotes ||
                  'Please provide a clearer scan or certified copy of the required academic credentials.'}
              </p>
            </div>
          </div>

          <form
            onSubmit={handleReplacementUploadSubmit}
            className="pt-3 border-t border-amber-200/80 flex flex-col sm:flex-row items-center gap-3"
          >
            <div className="w-full sm:w-auto">
              <label className="text-[11px] font-bold text-amber-950 block mb-1">
                Select Document to Replace:
              </label>
              <select
                value={replacementDocType}
                onChange={(e) => setReplacementDocType(e.target.value)}
                className="w-full sm:w-auto text-xs p-2.5 rounded-lg border border-amber-300 bg-white font-medium"
              >
                <option value="GRADE_8_MINISTRY_RESULT">Grade 8 Ministry Result</option>
                <option value="GRADE_9_TRANSCRIPT">Grade 9 Academic Transcript</option>
                <option value="GRADE_10_TRANSCRIPT">Grade 10 Academic Transcript</option>
                <option value="GRADE_11_TRANSCRIPT">Grade 11 Academic Transcript</option>
                <option value="ACADEMIC_TRANSCRIPT">Academic Transcript</option>
                <option value="TRANSFER_LETTER">Transfer Clearance</option>
                <option value="BIRTH_CERTIFICATE">Birth Certificate</option>
              </select>
            </div>

            <div className="w-full sm:flex-1">
              <label className="text-[11px] font-bold text-amber-950 block mb-1">
                Choose Replacement File:
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                onChange={(e) => {
                  if (e.target.files?.[0]) setReplacementFile(e.target.files[0]);
                }}
                className="w-full text-xs p-2 rounded-lg border border-amber-300 bg-white cursor-pointer"
              />
            </div>

            <div className="w-full sm:w-auto self-end">
              <Button
                type="submit"
                disabled={!replacementFile || isSubmittingReplacement}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-xs cursor-pointer"
              >
                <UploadCloud className="w-4 h-4" />
                {isSubmittingReplacement ? 'Uploading...' : 'Resubmit Document'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Live Progress Tracker */}
      <ApplicationProgressTracker
        applicationNumber={application.applicationNumber}
        studentFullName={application.studentFullName}
        targetGrade={application.targetGrade}
        pathway={application.pathway || 'New'}
        submittedAt={application.submittedAt}
        status={application.status}
        admissionNotes={application.rejectionReason || application.admissionNotes}
        correctionRequestedNotes={application.correctionRequestedNotes}
        paymentVerifiedAt={application.paymentVerifiedAt}
        enrolledAt={application.enrolledAt}
        officialStudentId={application.officialStudentId}
        accountUsername={application.accountUsername}
      />

      {/* Tabs */}
      <div className="flex border-b border-slate-200 text-xs font-bold">
        <button
          onClick={() => setSelectedTab('overview')}
          className={`pb-3 px-4 border-b-2 transition-all cursor-pointer ${
            selectedTab === 'overview'
              ? 'border-[#0B1843] text-[#0B1843]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Applicant Details &amp; Fee Docket
        </button>
        <button
          onClick={() => setSelectedTab('documents')}
          className={`pb-3 px-4 border-b-2 transition-all cursor-pointer ${
            selectedTab === 'documents'
              ? 'border-[#0B1843] text-[#0B1843]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Submitted Credentials ({application.documents.length})
        </button>
      </div>

      {/* Tab 1: Overview */}
      {selectedTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2 p-6 bg-white border-slate-200/80 rounded-2xl shadow-xs space-y-6">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 font-serif">
              <User className="w-4 h-4 text-[#B07D4F]" />
              Personal &amp; Guardian Information
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 block mb-0.5">Full Legal Name</span>
                <span className="font-bold text-slate-900 text-sm">
                  {application.studentFullName}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 block mb-0.5">Gender &amp; DOB</span>
                <span className="font-bold text-slate-900 text-sm">
                  {application.gender} · {application.dateOfBirth}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 block mb-0.5">Parent / Guardian</span>
                <span className="font-bold text-slate-900 text-sm">
                  {application.guardianFullName}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 block mb-0.5">Contact Phone &amp; Email</span>
                <span className="font-bold text-slate-900 text-sm">
                  {application.guardianPhone}
                </span>
                <span className="text-slate-600 block text-[11px]">
                  {application.guardianEmail}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 sm:col-span-2">
                <span className="text-slate-500 block mb-0.5">Residential Address</span>
                <span className="font-bold text-slate-900 text-sm">
                  {application.residentialAddress || 'Addis Ababa, Ethiopia'}
                </span>
              </div>
            </div>

            {application.previousSchoolName && (
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1 text-xs">
                <span className="text-slate-500 uppercase tracking-wider font-bold text-[10px]">
                  Prior Academic Background
                </span>
                <p className="font-semibold text-slate-800">
                  Previous School: {application.previousSchoolName}
                </p>
              </div>
            )}
          </Card>

          {/* Fee & Payment Card */}
          <Card className="p-6 bg-white border-slate-200/80 rounded-2xl shadow-xs space-y-5">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 font-serif">
              <CreditCard className="w-4 h-4 text-[#B07D4F]" />
              Fee Clearance Docket
            </h3>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <span className="text-slate-500 text-xs block">Required Admission Fee:</span>
              <span className="text-2xl font-black text-slate-900">
                {feeAmount > 0 ? `${feeAmount.toLocaleString()} ETB` : 'Not set yet by Finance'}
              </span>
              <span className="text-[11px] text-slate-500 block">
                Fee settlement is audited and verified by the Finance Office.
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Finance Status:</span>
                <span className="font-bold text-slate-900">
                  {application.paymentVerifiedAt ||
                  application.paymentStatus === 'Receipted' ||
                  normalizedStatus.includes('paymentverified') ||
                  normalizedStatus.includes('registrationcompleted')
                    ? 'Verified & Paid'
                    : application.paymentStatus || 'Pending Finance Verification'}
                </span>
              </div>
              {application.paymentReference && (
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Transaction Ref:</span>
                  <span className="font-mono font-bold text-slate-900">
                    {application.paymentReference}
                  </span>
                </div>
              )}
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Academic Year:</span>
                <span className="font-bold text-slate-900">{application.academicYear}</span>
              </div>
            </div>
            {application.applicationNumber && <ApplicantFeePayment applicationNumber={application.applicationNumber} />}
          </Card>
        </div>
      )}

      {/* Tab 2: Submitted Documents */}
      {selectedTab === 'documents' && (
        <Card className="p-6 bg-white border-slate-200/80 rounded-2xl shadow-xs space-y-5">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 font-serif">
              <FileText className="w-4 h-4 text-[#B07D4F]" />
              Attached Academic Credentials
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isCorrectionRequested
                ? 'Correction is requested on your submitted credentials. Use the replacement form above to upload clearer scans.'
                : 'Click Preview to inspect any document at full original resolution.'}
            </p>
          </div>

          <div className="space-y-3">
            {application.documents.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No files attached to this dossier.</p>
            ) : (
              application.documents.map((doc) => {
                const displayName = doc.fileName || doc.name || 'Document';
                const displayType = doc.docRequirementCode || doc.documentType || 'Credential';
                const viewUrl =
                  doc.viewUrl ||
                  (doc.documentFileId ? `/api/v1/files/${doc.documentFileId}/view` : doc.fileUrl);
                const downloadUrl =
                  doc.downloadUrl ||
                  (doc.documentFileId ? `/api/v1/files/${doc.documentFileId}/download` : doc.fileUrl);

                return (
                  <div
                    key={doc.id || doc.documentFileId || displayName}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-[#0B1843]/10 text-[#0B1843] flex items-center justify-center shrink-0">
                        <FileCheck2 className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <span className="font-bold text-slate-900 truncate block text-sm">
                          {displayName}
                        </span>
                        <div className="flex items-center gap-2 text-slate-500 text-[11px] mt-0.5">
                          <span className="font-semibold text-slate-700">{displayType}</span>
                          {doc.uploadedAt && (
                            <>
                              <span>·</span>
                              <span>Uploaded {new Date(doc.uploadedAt).toLocaleDateString()}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                      <button
                        type="button"
                        onClick={() =>
                          setViewerDoc({
                            id: doc.id,
                            documentFileId: doc.documentFileId || doc.id,
                            fileName: displayName,
                            mimeType: doc.mimeType || 'application/pdf',
                            docRequirementCode: displayType,
                            verificationStatus: doc.verificationStatus,
                            viewUrl,
                            downloadUrl,
                          })
                        }
                        className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-white text-slate-700 font-bold flex items-center gap-1 cursor-pointer text-xs"
                      >
                        <Eye className="w-3.5 h-3.5 text-slate-500" />
                        Preview
                      </button>

                      {downloadUrl && (
                        <a
                          href={downloadUrl}
                          download={displayName}
                          className="px-3 py-1.5 rounded-lg bg-[#0B1843] text-white hover:bg-[#07102E] font-bold flex items-center gap-1 cursor-pointer text-xs"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download
                        </a>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Card>
      )}

      {viewerDoc && (
        <DocumentViewer
          document={viewerDoc}
          title={viewerDoc.docRequirementCode || 'Applicant Document Preview'}
          onClose={() => setViewerDoc(null)}
        />
      )}
    </div>
  );
}

function FileCheck2(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 22h14a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v4" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
      <path d="m3 15 2 2 4-4" />
    </svg>
  );
}
