'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  FileText,
  Clock,
  CheckCircle2,
  AlertCircle,
  UploadCloud,
  Calendar,
  CreditCard,
  Building,
  User,
  GraduationCap,
  Download,
  Eye,
  ShieldCheck,
  Send,
  RefreshCw,
  Trash2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  X,
  FileCode,
  ShieldAlert,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ApplicationProgressTracker } from '@/components/admission/application-progress-tracker';

interface RealApplicationRecord {
  id: string;
  applicationNumber: string;
  pathway: 'NEW' | 'TRANSFER' | 'RETURNING';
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
  documents: {
    id: string;
    name: string;
    documentType: string;
    fileUrl: string;
    uploadedAt: string;
    verified: boolean;
  }[];
  status: string;
  submittedAt: string;
  paymentRequiredEtb: number;
  admissionNotes?: string;
  correctionRequestedNotes?: string;
  paymentVerifiedAt?: string;
  enrolledAt?: string;
  officialStudentId?: string;
  accountUsername?: string;
}

export default function ApplicantDashboardPage() {
  const [selectedTab, setSelectedTab] = useState<'overview' | 'documents' | 'history'>('overview');
  const [application, setApplication] = useState<RealApplicationRecord | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  // Correction Replacement Upload State
  const [replacementDocType, setReplacementDocType] = useState<string>('Grade 8 Ministry Result');
  const [replacementFile, setReplacementFile] = useState<File | null>(null);
  const [isSubmittingReplacement, setIsSubmittingReplacement] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Document Preview Modal State
  const [previewDoc, setPreviewDoc] = useState<{
    name: string;
    type: string;
    url: string;
  } | null>(null);
  const [previewZoom, setPreviewZoom] = useState(1);

  const fetchApplicationData = async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      let queryRef = '';
      if (typeof window !== 'undefined') {
        const urlParams = new URLSearchParams(window.location.search);
        queryRef = urlParams.get('ref') || urlParams.get('id') || '';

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

      const res = await fetch(
        queryRef
          ? `/api/v1/admissions/applications?search=${encodeURIComponent(queryRef)}`
          : '/api/v1/admissions/applications'
      );
      const data = await res.json();

      if (data.success && data.data && data.data.length > 0) {
        const target = queryRef
          ? data.data.find(
              (a: any) => a.applicationNumber.toUpperCase() === queryRef.toUpperCase()
            ) || data.data[0]
          : data.data[0];
        setApplication(target);
      } else {
        setErrorMessage('No active application dossier found. Please verify your reference number.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to load application');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchApplicationData();
  }, []);

  const handleReplacementUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!application || !replacementFile) return;

    setIsSubmittingReplacement(true);
    setFeedbackNotice(null);

    try {
      // Read file to data URL
      const reader = new FileReader();
      reader.onload = async () => {
        const fileDataUrl = typeof reader.result === 'string' ? reader.result : '';

        const updatedDocuments = [
          ...application.documents.filter((d) => d.documentType !== replacementDocType),
          {
            id: `doc-replace-${Date.now()}`,
            name: replacementFile.name,
            documentType: replacementDocType,
            fileUrl: fileDataUrl || `/uploads/${encodeURIComponent(replacementFile.name)}`,
            uploadedAt: new Date().toISOString(),
            verified: false,
          },
        ];

        const res = await fetch('/api/v1/admissions/applications', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            applicationNumber: application.applicationNumber,
            action: 'RESUBMIT',
            updatedData: {
              documents: updatedDocuments,
            },
          }),
        });

        const data = await res.json();
        if (res.ok && data.success) {
          setFeedbackNotice(
            `Replacement document "${replacementFile.name}" successfully resubmitted to the Admission Committee!`
          );
          setReplacementFile(null);
          await fetchApplicationData();
        } else {
          setFeedbackNotice(`Error: ${data.error || 'Failed to submit updated document.'}`);
        }
        setIsSubmittingReplacement(false);
      };

      reader.readAsDataURL(replacementFile);
    } catch (err: any) {
      setFeedbackNotice(`Upload error: ${err.message}`);
      setIsSubmittingReplacement(false);
    }
  };

  if (isLoading) {
    return (
      <div className="p-12 text-center space-y-4">
        <RefreshCw className="w-8 h-8 text-[#0C3B2E] animate-spin mx-auto" />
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
            className="px-5 py-2.5 rounded-xl bg-[#0C3B2E] text-white text-xs font-bold shadow-xs hover:bg-[#07241C]"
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

  const isCorrectionRequested = application.status === 'Correction Requested';

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Feedback Banner */}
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
                Admission Docket · 2026/2027 Cycle
              </span>
              <span className="text-xs font-mono font-bold text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-md">
                REF: {application.applicationNumber}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-serif font-black text-[#0C3B2E]">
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
                    : application.status.includes('Approved') ||
                      application.status.includes('Registered')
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
              href={`/admissions/status?id=${application.applicationNumber}`}
              className="px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Eye className="w-4 h-4 text-slate-500" />
              Public Tracking Link
            </Link>
          </div>
        </div>
      </div>

      {/* CORRECTION REQUEST NOTICE & REPLACEMENT FORM (ONLY when status is 'Correction Requested') */}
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
                  'Please provide a clearer scan or certified copy of the required academic credentials.'}
              </p>
            </div>
          </div>

          {/* Replacement Uploader */}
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
                <option value="Grade 8 Ministry Result">Grade 8 Ministry Result</option>
                <option value="Grade 9 Academic Transcript">Grade 9 Academic Transcript</option>
                <option value="Grade 10 Academic Transcript">Grade 10 Academic Transcript</option>
                <option value="Grade 11 Academic Transcript">Grade 11 Academic Transcript</option>
                <option value="Academic Transcript">Academic Transcript</option>
                <option value="Transfer Clearance">Transfer Clearance</option>
                <option value="Birth Certificate">Birth Certificate</option>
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

      {/* Live 7-Stage Progress Tracker */}
      <ApplicationProgressTracker
        applicationNumber={application.applicationNumber}
        studentFullName={application.studentFullName}
        targetGrade={application.targetGrade}
        submittedAt={application.submittedAt}
        status={application.status}
        admissionNotes={application.admissionNotes}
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
              ? 'border-[#0C3B2E] text-[#0C3B2E]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Applicant Details &amp; Fee Docket
        </button>
        <button
          onClick={() => setSelectedTab('documents')}
          className={`pb-3 px-4 border-b-2 transition-all cursor-pointer ${
            selectedTab === 'documents'
              ? 'border-[#0C3B2E] text-[#0C3B2E]'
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
              <User className="w-4 h-4 text-[#D99B26]" />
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
              <CreditCard className="w-4 h-4 text-[#D99B26]" />
              Fee Clearance Docket
            </h3>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <span className="text-slate-500 text-xs block">Required Admission Payment:</span>
              <span className="text-2xl font-black text-slate-900">
                {application.paymentRequiredEtb.toLocaleString()} ETB
              </span>
              <span className="text-[11px] text-slate-500 block">
                Includes registration processing and Month 1 tuition deposit.
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Finance Status:</span>
                <span className="font-bold text-slate-900">
                  {application.status.includes('Finance Approved') ||
                  application.status.includes('Registered')
                    ? 'Verified & Paid'
                    : 'Pending Clearance'}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Academic Year:</span>
                <span className="font-bold text-slate-900">{application.academicYear}</span>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Tab 2: Submitted Documents */}
      {selectedTab === 'documents' && (
        <Card className="p-6 bg-white border-slate-200/80 rounded-2xl shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 font-serif">
                <FileText className="w-4 h-4 text-[#D99B26]" />
                Attached Academic Credentials
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isCorrectionRequested
                  ? 'Correction is requested on one or more credentials below. Use the form above to replace requested files.'
                  : 'Document modifications are locked while your application is under review by the Admissions Committee.'}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {application.documents.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No files attached to this dossier.</p>
            ) : (
              application.documents.map((doc) => (
                <div
                  key={doc.id}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-[#0C3B2E]/10 text-[#0C3B2E] flex items-center justify-center shrink-0">
                      <FileCheck2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <span className="font-bold text-slate-900 truncate block text-sm">
                        {doc.name}
                      </span>
                      <div className="flex items-center gap-2 text-slate-500 text-[11px] mt-0.5">
                        <span className="font-semibold text-slate-700">{doc.documentType}</span>
                        <span>·</span>
                        <span>Uploaded {new Date(doc.uploadedAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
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
                      className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-white text-slate-700 font-bold flex items-center gap-1 cursor-pointer text-xs"
                    >
                      <Eye className="w-3.5 h-3.5 text-slate-500" />
                      Preview
                    </button>

                    {doc.fileUrl && (
                      <a
                        href={doc.fileUrl}
                        download={doc.name}
                        className="px-3 py-1.5 rounded-lg bg-[#0C3B2E] text-white hover:bg-[#07241C] font-bold flex items-center gap-1 cursor-pointer text-xs"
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
        </Card>
      )}

      {/* DOCUMENT PREVIEW MODAL */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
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
                    src={previewDoc.url}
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
                    src={previewDoc.url}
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
                    Word document preview is supported via direct download for local Microsoft
                    Word or Office inspection.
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
