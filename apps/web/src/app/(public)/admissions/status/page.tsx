'use client';

import { ApplicantFeePayment, APPLICANT_PAY_EMAIL_KEY } from '@/components/admission/applicant-fee-payment';
import { GuardianInvitationPanel } from '@/components/admission/guardian-invitation-panel';
import React, { useState, useEffect, useCallback } from 'react';
import Link from '@/components/ui/link';
import {
  Search,
  AlertCircle,
  Send,
  Upload,
  CheckCircle2,
  ArrowLeft,
  ShieldCheck,
} from 'lucide-react';
import { Heading, Text } from '@/components/ui/typography';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  ApplicationProgressTracker,
  getHumanStatusLabel,
} from '@/components/admission/application-progress-tracker';

interface TrackedApplicationRecord {
  id: string;
  applicationNumber: string;
  pathway: string;
  studentName?: string;
  studentFullName?: string;
  gradeLevel?: string;
  targetGrade?: string;
  submittedAt: string;
  status: string;
  admissionNotes?: string;
  correctionReason?: string;
  rejectionReason?: string;
  financeStatus?: string;
  financeNotes?: string;
  paymentRequiredEtb?: number;
  enrolledStudentId?: string;
  documents?: any[];
  statusHistory?: Array<{ id: string; toStatus: string; reason?: string; createdAt: string }>;
}

export default function AdmissionStatusPage() {
  const [searchCode, setSearchCode] = useState('');
  // Applicant email proof: application numbers are sequential, so the number alone is not enough.
  const [applicantEmail, setApplicantEmail] = useState('');
  const [result, setResult] = useState<TrackedApplicationRecord | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [showCorrectionForm, setShowCorrectionForm] = useState(false);
  const [correctionNotes, setCorrectionNotes] = useState('');
  const [replacementFile, setReplacementFile] = useState<{
    fileName: string;
    mimeType: string;
    fileDataUrl: string;
  } | null>(null);
  const [isSubmittingCorrection, setIsSubmittingCorrection] = useState(false);
  const [correctionSuccess, setCorrectionSuccess] = useState<string | null>(null);

  const fetchStatus = useCallback(async (code: string, email: string) => {
    const clean = code.trim();
    if (!clean) return;
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const res = await fetch(
        `/api/v1/admissions/applications?code=${encodeURIComponent(clean)}`,
        {
          cache: 'no-store',
          headers: email.trim() ? { 'x-applicant-email': email.trim() } : undefined,
        },
      );
      const json = await res.json();

      if (res.ok && json.success && json.data) {
        const record = Array.isArray(json.data) ? json.data[0] : json.data;
        setResult(record || null);
      } else {
        setResult(null);
        if (!res.ok) {
          setErrorMessage(
            res.status === 404
              ? 'No application matches this Application Number and email address. Check both and try again.'
              : json.message || json.error?.message || json.error || 'No matching application found.',
          );
        }
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to retrieve application status.');
      setResult(null);
    } finally {
      setIsLoading(false);
      setHasSearched(true);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('code') || params.get('ref') || params.get('applicationNumber');
    if (codeParam) {
      // Prefill only: the applicant still confirms the email used on the application.
      setSearchCode(codeParam);
    }
  }, [fetchStatus]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    fetchStatus(searchCode, applicantEmail);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReplacementFile({
          fileName: file.name,
          mimeType: file.type || 'application/pdf',
          fileDataUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleResubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!result) return;
    setIsSubmittingCorrection(true);
    setCorrectionSuccess(null);
    setErrorMessage(null);

    try {
      const res = await fetch(
        `/api/v1/admissions/applications/${encodeURIComponent(result.applicationNumber)}/status`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'RESUBMIT',
            verificationEmail: applicantEmail.trim() || undefined,
            notes: correctionNotes || 'Updated documents uploaded by applicant.',
            updatedData: {
              documents: replacementFile
                ? [
                  {
                    docRequirementCode: 'CORRECTED_DOCUMENT',
                    fileName: replacementFile.fileName,
                    mimeType: replacementFile.mimeType,
                    fileDataUrl: replacementFile.fileDataUrl,
                  },
                ]
                : [],
            },
          }),
        },
      );
      const data = await res.json();
      if (res.ok && data.success) {
        setCorrectionSuccess('Corrections resubmitted successfully! Your application is back under verification.');
        setShowCorrectionForm(false);
        setReplacementFile(null);
        setCorrectionNotes('');
        await fetchStatus(result.applicationNumber, applicantEmail);
      } else {
        setErrorMessage(data.message || data.error?.message || data.error || 'Failed to resubmit correction.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Error submitting corrections.');
    } finally {
      setIsSubmittingCorrection(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              href="/admissions/apply"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B1843] hover:underline mb-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Application Portal
            </Link>
            <Heading level="h1" className="text-2xl sm:text-3xl font-bold text-[#0B1843]">
              Track Admission Application
            </Heading>
            <Text className="text-sm text-slate-600 mt-1">
              Enter your Application Number (e.g., <code className="font-mono">APP-2026-0001</code>) or log in to inspect full documents.
            </Text>
          </div>
          <Link href="/login">
            <Button variant="outline" className="border-[#0B1843] text-[#0B1843]">
              <ShieldCheck className="h-4 w-4 mr-1.5" /> Applicant Login
            </Button>
          </Link>
        </div>

        <Card className="border-slate-200 shadow-sm bg-white">
          <CardContent className="p-5">
            <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={searchCode}
                  onChange={(e) => setSearchCode(e.target.value)}
                  placeholder="Enter Application Number (e.g., APP-2026-0001)..."
                  className="pl-9 border-slate-300"
                  aria-label="Application Number"
                />
              </div>
              <div className="flex-1">
                <Input
                  type="email"
                  value={applicantEmail}
                  onChange={(e) => setApplicantEmail(e.target.value)}
                  placeholder="Email used on the application"
                  autoComplete="email"
                  className="border-slate-300"
                  aria-label="Email used on the application"
                />
              </div>
              <Button
                type="submit"
                disabled={isLoading || !searchCode.trim() || !applicantEmail.trim()}
                className="bg-[#0B1843] hover:bg-[#162A63] text-white"
              >
                {isLoading ? 'Checking...' : 'Track Status'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {correctionSuccess && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm font-medium flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            {correctionSuccess}
          </div>
        )}

        {errorMessage && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center gap-2">
            <AlertCircle className="h-5 w-5 shrink-0" />
            {errorMessage}
          </div>
        )}

        {hasSearched && !result && !isLoading && !errorMessage && (
          <Card className="border-slate-200 bg-white">
            <CardContent className="p-8 text-center text-slate-600 text-sm">
              No application was found for <strong>{searchCode}</strong>. Verify your Application Number and try again.
            </CardContent>
          </Card>
        )}

        {result && (
          <div className="space-y-6">
            <ApplicationProgressTracker
              applicationNumber={result.applicationNumber}
              studentFullName={result.studentName || result.studentFullName || 'Applicant'}
              targetGrade={result.gradeLevel || result.targetGrade || ''}
              pathway={result.pathway || 'New'}
              submittedAt={result.submittedAt}
              status={result.status}
              admissionNotes={result.admissionNotes}
              correctionRequestedNotes={result.correctionReason}
              rejectionReason={result.rejectionReason}
              financeStatus={result.financeStatus}
              financeNotes={result.financeNotes}
              paymentRequiredEtb={result.paymentRequiredEtb}
              officialStudentId={result.enrolledStudentId ? 'Assigned (Check Email)' : undefined}
              onActionRequiredClick={() => setShowCorrectionForm(true)}
            />

            {['Submitted', 'UnderReview', 'NeedsCorrection', 'ApprovedByAdmissions', 'FinancePending', 'FinanceRejected', 'PaymentVerified', 'RegistrationProcessing', 'Enrolled'].includes(
              result.status,
            ) && <ApplicantFeePayment applicationNumber={result.applicationNumber} email={applicantEmail} />}

            {['Submitted', 'UnderReview', 'NeedsCorrection', 'ApprovedByAdmissions', 'FinancePending', 'PaymentVerified', 'RegistrationProcessing'].includes(
              result.status,
            ) && <GuardianInvitationPanel applicationNumber={result.applicationNumber} email={applicantEmail} />}

            {result.status === 'Draft' && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-950 space-y-2" data-testid="status-draft-resume">
                <p className="font-bold">This application is saved but not submitted yet.</p>
                <p className="text-xs">
                  Pay the non-refundable registration fee and submit the application. A fee already paid is never charged again.
                </p>
                <a
                  href={`/admissions/apply?resume=${encodeURIComponent(result.applicationNumber)}`}
                  onClick={() => {
                    try {
                      sessionStorage.setItem(APPLICANT_PAY_EMAIL_KEY, applicantEmail.trim().toLowerCase());
                    } catch {
                      /* storage unavailable */
                    }
                  }}
                  className="inline-block text-xs font-bold px-3 py-2 rounded-lg bg-[#0B1843] text-white"
                >
                  Continue the application
                </a>
              </div>
            )}

            {result.status === 'NeedsCorrection' && (
              <Card className="border-amber-300 bg-amber-50/50 shadow-sm">
                <CardHeader>
                  <CardTitle className="text-base text-amber-950">
                    Submit Requested Corrections &amp; Replacement Document
                  </CardTitle>
                  <CardDescription className="text-amber-900">
                    {result.correctionReason || 'Upload clearer official documentation or updated details.'}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleResubmitCorrection} className="space-y-4">
                    <div>
                      <label className="text-xs font-bold text-slate-700 uppercase block mb-1">
                        Updated Note / Explanation
                      </label>
                      <Input aria-label="Updated Note / Explanation"
                        value={correctionNotes}
                        onChange={(e) => setCorrectionNotes(e.target.value)}
                        placeholder="Describe your correction or updated information..."
                        className="bg-white"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-700 uppercase block mb-1">
                        Upload Replacement Supporting Document (PDF / JPG / PNG)
                      </label>
                      <label className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-amber-400 bg-white cursor-pointer text-xs font-semibold text-slate-700 hover:bg-amber-50">
                        <Upload className="h-4 w-4 text-amber-700" />
                        <span>{replacementFile ? replacementFile.fileName : 'Select file to upload...'}</span>
                        <input
                          type="file"
                          accept=".pdf,image/jpeg,image/png"
                          className="hidden"
                          onChange={handleFileChange}
                        />
                      </label>
                    </div>
                    <Button
                      type="submit"
                      disabled={isSubmittingCorrection}
                      className="bg-[#0B1843] hover:bg-[#162A63] text-white"
                    >
                      <Send className="h-4 w-4 mr-1.5" />
                      {isSubmittingCorrection ? 'Resubmitting...' : 'Resubmit to Admission Office'}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            )}

            {Array.isArray(result.statusHistory) && result.statusHistory.length > 0 && (
              <Card className="border-slate-200 bg-white">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-bold text-slate-800">
                    Official Status Audit Timeline
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {result.statusHistory.map((h) => (
                    <div
                      key={h.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs p-2.5 rounded-lg bg-slate-50 border border-slate-100"
                    >
                      <div>
                        <span className="font-bold text-[#0B1843]">
                          {getHumanStatusLabel(h.toStatus)}
                        </span>
                        {h.reason && <p className="text-slate-600 mt-0.5">{h.reason}</p>}
                      </div>
                      <span className="text-slate-500 font-mono">
                        {new Date(h.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
