'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  CheckCircle2,
  ArrowLeft,
  Send,
  Copy,
  Check,
  AlertCircle,
  FileCheck,
  User,
  Users,
  GraduationCap,
  FileText,
  Printer,
  Edit3,
  ExternalLink,
  Sparkles,
  CreditCard,
  Receipt,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Input } from '../ui/input';
import { Step1Data } from './step1-personal-info';
import { Step2GuardianData } from './step2-guardian-info';
import { Step3AcademicData } from './step3-academic-info';
import { Step4Data, UploadedDoc } from './step4-document-upload';
import { AdmissionFeeScheduleTable, type AdmissionFeeScheduleView } from './admission-fee-schedule-table';

export interface CompleteApplicationData {
  step1: Step1Data;
  step2: Step2GuardianData;
  step3: Step3AcademicData;
  step4: Step4Data;
  /** The registration fee is paid online with Chapa before the application can be submitted. */
  paymentMethod: 'ONLINE';
  declarationAgreed: boolean;
  guardianSignature: string;
  idempotencyKey: string;
}

export interface Step5SubmissionResult {
  success: boolean;
  trackingCode: string;
  portalUsername?: string;
  applicantPasscode?: string;
  feeAmountEtb?: number;
  paymentStatus?: string;
}

export interface Step5ReviewSubmitProps {
  formData: {
    step1: Step1Data;
    step2: Step2GuardianData;
    step3: Step3AcademicData;
    step4: Step4Data;
  };
  applicationFeeEtb?: number;
  onBack: () => void;
  onEditStep?: (step: number) => void;
  onSubmit: (data: CompleteApplicationData) => Promise<Step5SubmissionResult>;
}

export const Step5ReviewSubmit: React.FC<Step5ReviewSubmitProps> = ({
  formData,
  applicationFeeEtb,
  onBack,
  onEditStep,
  onSubmit,
}) => {
  const [agreed, setAgreed] = useState(false);
  const [signature, setSignature] = useState(
    formData.step2?.guardianFullName || formData.step1?.guardianFullName || ''
  );
  const [liveFeeEtb, setLiveFeeEtb] = useState<number>(
    // Shown from the approved tariff (GET /finance/application-fee); 0 until it loads or if not set.
    applicationFeeEtb ?? 0
  );
  const [feeSource, setFeeSource] = useState<string>('Published school tariff (not set yet by the Finance Office)');
  const [feeDueDate, setFeeDueDate] = useState<string | null>(null);
  const [feeSchedule, setFeeSchedule] = useState<AdmissionFeeScheduleView | null>(null);
  const [feeScheduleState, setFeeScheduleState] = useState<'loading' | 'ready' | 'error'>('loading');
  const targetGradeNumber = Number(String(formData.step1?.targetGrade || '').replace(/\D/g, '')) || null;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionResult, setSubmissionResult] = useState<{
    trackingCode: string;
    submittedAt: string;
    portalUsername?: string;
    applicantPasscode?: string;
    feeAmountEtb?: number;
    paymentStatus?: string;
  } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  React.useEffect(() => {
    // The fees published by Finance for this applicant's grade and admission year (GET /finance/application-fee).
    let active = true;
    setFeeScheduleState('loading');
    const qs = targetGradeNumber ? `?gradeNumber=${targetGradeNumber}` : '';
    fetch(`/api/v1/finance/application-fee${qs}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('unavailable'))))
      .then((raw) => {
        if (!active) return;
        const res = raw?.data && !('fees' in raw) ? raw.data : raw;
        setFeeSchedule({
          academicYear: res?.academicYear ?? null,
          grade: res?.grade ?? null,
          tariff: res?.tariff ?? null,
          fees: Array.isArray(res?.fees) ? res.fees : [],
        });
        setFeeScheduleState('ready');
        const amt = Number(res?.amountEtb);
        if (applicationFeeEtb && applicationFeeEtb > 0) setLiveFeeEtb(applicationFeeEtb);
        else if (Number.isFinite(amt) && amt > 0) setLiveFeeEtb(amt);
        else setLiveFeeEtb(0);
        if (res?.source) setFeeSource(res.source);
        if (typeof res?.dueDate === 'string' && res.dueDate) setFeeDueDate(res.dueDate.slice(0, 10));
      })
      .catch(() => {
        if (active) setFeeScheduleState('error');
      });
    return () => {
      active = false;
    };
  }, [applicationFeeEtb, targetGradeNumber]);

  const allDocuments = formData.step4?.documents || (formData as any).step3?.documents || [];

  const ministryDoc = allDocuments.find(
    (d: UploadedDoc) => d.docType === 'GRADE_8_MINISTRY_RESULT' || d.docType === 'ACADEMIC_TRANSCRIPT'
  );

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!ministryDoc) {
      setSubmitError(
        'The Grade 8 Ministry Examination Result is mandatory. Please return to Step 4 and upload your result document.'
      );
      return;
    }

    if (!agreed) {
      setSubmitError(
        'You must verify and agree to the declaration statement regarding the authenticity of your submitted information.'
      );
      return;
    }

    if (!signature.trim()) {
      setSubmitError('Parent or guardian electronic legal signature is required.');
      return;
    }

    setIsSubmitting(true);
    try {
      const idempotencyKey = `ADM-IDEMP-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      const result = await onSubmit({
        step1: formData.step1,
        step2: formData.step2,
        step3: formData.step3,
        step4: formData.step4,
        // Paid online with Chapa right after submitting; never a typed reference or an uploaded slip.
        paymentMethod: 'ONLINE',
        declarationAgreed: agreed,
        guardianSignature: signature,
        idempotencyKey,
      });

      if (result.success) {
        setSubmissionResult({
          trackingCode: result.trackingCode,
          submittedAt: new Date().toISOString(),
          portalUsername: result.portalUsername,
          applicantPasscode: result.applicantPasscode,
          feeAmountEtb: result.feeAmountEtb ?? liveFeeEtb,
          paymentStatus: 'Awaiting online payment',
        });
      } else {
        setSubmitError('Application submission failed. Please verify your connection and try again.');
      }
    } catch (err: any) {
      setSubmitError(err?.message || 'A network error occurred while submitting your application.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyToClipboard = () => {
    if (submissionResult?.trackingCode && typeof navigator !== 'undefined') {
      navigator.clipboard.writeText(submissionResult.trackingCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  // POST-SUBMISSION CELEBRATION & RECEIPT VIEW
  if (submissionResult) {
    return (
      <Card className="border-2 border-emerald-600/60 shadow-xl overflow-hidden bg-white">
        <div className="bg-[#0B1843] text-white p-8 text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-white/10 border border-white/20 flex items-center justify-center mx-auto text-[#DFB478] shadow-sm">
            <CheckCircle2 className="w-10 h-10" />
          </div>

          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-slate-200 text-xs font-bold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5 text-[#B07D4F]" />
              Application Successfully Registered &amp; Verified
            </span>
            <h2 className="text-2xl sm:text-3xl font-serif font-black text-white tracking-tight">
              Welcome to the MAFED Scholar Registry
            </h2>
            <p className="text-sm text-slate-200/90 max-w-lg mx-auto font-normal">
              Your admissions docket has been created and securely forwarded to the Admission Officer screening pool.
            </p>
          </div>
        </div>

        <CardContent className="p-6 sm:p-10 space-y-8">
          {/* Official Tracking Number Box */}
          <div className="p-6 rounded-2xl bg-[#FAF9F6] border-2 border-[#B07D4F]/40 text-center space-y-3">
            <span className="text-xs font-bold uppercase tracking-[0.25em] text-[#B07D4F] block">
              Official Application Reference Code
            </span>
            <div className="inline-flex items-center gap-3 px-5 py-3 rounded-xl bg-white border border-slate-200 shadow-xs">
              <span className="font-mono text-2xl sm:text-3xl font-black text-[#0B1843] tracking-wider">
                {submissionResult.trackingCode}
              </span>
              <button
                type="button"
                onClick={copyToClipboard}
                className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-[#0B1843] transition-colors cursor-pointer"
                title="Copy reference code"
                aria-label="Copy reference code"
              >
                {copied ? (
                  <Check className="w-5 h-5 text-emerald-600 stroke-[3]" />
                ) : (
                  <Copy className="w-5 h-5" />
                )}
              </button>
            </div>
            {copied && (
              <span className="text-xs font-bold text-emerald-600 block animate-in fade-in">
                Reference code copied to clipboard!
              </span>
            )}
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Please save this official reference code. You can use it to track your admission status at any time.
            </p>
          </div>

          {/* Email & Portal Credentials Notice */}
          <div className="p-4 rounded-xl bg-emerald-50/80 border border-emerald-200 flex items-start gap-3.5 text-emerald-900 text-xs sm:text-sm">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="space-y-1.5 flex-1">
              <span className="font-bold block">Application Submitted — Pending Document &amp; Finance Review</span>
              <span className="text-slate-600 leading-relaxed block">
                Confirmation and tracking details were prepared for{' '}
                <strong className="text-slate-900 font-semibold">{formData.step2?.guardianEmail}</strong>. Application fee:{' '}
                <strong>{submissionResult.paymentStatus || 'Awaiting online payment'}</strong>. Pay it online with Chapa from the
                application status page; it is confirmed once the school verifies the payment with Chapa.
              </span>
              {submissionResult.portalUsername && (
                <div className="mt-2 p-3 rounded-lg bg-white border border-emerald-200/80 text-xs space-y-1">
                  <span className="font-bold text-[#0B1843] block">Applicant Tracking Credentials (Save Now)</span>
                  <div className="flex flex-wrap gap-4 font-mono text-slate-800">
                    <span>Username: <strong>{submissionResult.portalUsername}</strong></span>
                    {submissionResult.applicantPasscode && (
                      <span>Passcode: <strong>{submissionResult.applicantPasscode}</strong></span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Next Steps Workflow Roadmap */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Next Steps in the MAFED Admissions Process
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left">
              <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1">
                <span className="text-[10px] font-bold uppercase text-[#B07D4F] block">Step 01</span>
                <span className="text-xs font-bold text-[#0B1843] block">Admission Review</span>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Admission committee reviews your Grade 8 Ministry result and academic standing.
                </p>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1">
                <span className="text-[10px] font-bold uppercase text-[#B07D4F] block">Step 02</span>
                <span className="text-xs font-bold text-[#0B1843] block">Online fee payment</span>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Pay the application and registration fees online with Chapa; each payment is verified with Chapa and receipted.
                </p>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1">
                <span className="text-[10px] font-bold uppercase text-[#B07D4F] block">Step 03</span>
                <span className="text-xs font-bold text-[#0B1843] block">Registrar Matriculation</span>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Registrar mints your unique Student ID (STU-YYYY-NNNN) and sends student portal credentials.
                </p>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4 border-t border-slate-100">
            <Link
              href={`/admissions/status?code=${submissionResult.trackingCode}`}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#0B1843] text-white text-xs font-bold hover:bg-[#07102E] transition-all shadow-sm"
            >
              <span>Track Application Status</span>
              <ExternalLink className="w-4 h-4 text-[#B07D4F]" />
            </Link>

            <button
              type="button"
              onClick={() => typeof window !== 'undefined' && window.print()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors"
            >
              <Printer className="w-4 h-4 text-slate-500" />
              <span>Print Application Summary</span>
            </button>

            <Link
              href="/"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl border border-transparent text-slate-600 text-xs font-medium hover:text-[#0B1843] transition-colors"
            >
              <span>Return to Homepage</span>
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  // REVIEW FORM PRESENTATION
  return (
    <form onSubmit={handleFinalSubmit} noValidate>
      <Card className="border border-slate-200/80 shadow-md">
        <CardHeader className="border-b border-slate-100 bg-[#FAF9F6]/60 pb-5">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#B07D4F]">
                Step 5 of 5
              </span>
              <CardTitle className="text-xl sm:text-2xl font-serif font-bold text-[#0B1843] mt-1">
                Review &amp; Submit Application
              </CardTitle>
            </div>
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0B1843]/5 border border-[#0B1843]/15 text-[#0B1843] text-xs font-semibold">
              <ShieldCheck className="w-4 h-4 text-[#0B1843]" />
              <span>Final Review</span>
            </div>
          </div>
          <CardDescription className="text-slate-500 text-xs sm:text-sm mt-1">
            Please carefully review the summary below before providing the guardian legal declaration and submitting.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-6 sm:p-8 space-y-6">
          {/* Error Banner */}
          {submitError && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3 text-red-700 text-sm animate-in fade-in">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="font-bold block">Submission Blocked</span>
                <span className="text-xs sm:text-sm leading-relaxed">{submitError}</span>
              </div>
            </div>
          )}

          {/* 1. STUDENT INFORMATION SUMMARY CARD */}
          <div className="border border-slate-200 rounded-2xl p-5 bg-white space-y-3 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0B1843]">
                <User className="w-4 h-4 text-[#B07D4F]" />
                <span>1. Student Profile</span>
              </div>
              {onEditStep && (
                <button
                  type="button"
                  onClick={() => onEditStep(1)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1843] hover:text-[#B07D4F] transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <span className="text-slate-400 block font-medium">Candidate Name</span>
                <span className="font-bold text-slate-800 text-sm">
                  {formData.step1?.studentFullName || '—'}
                </span>
              </div>

              <div>
                <span className="text-slate-400 block font-medium">Date of Birth &amp; Gender</span>
                <span className="font-semibold text-slate-800">
                  {formData.step1?.dateOfBirth || '—'} • {formData.step1?.gender || '—'}
                </span>
              </div>

              <div>
                <span className="text-slate-400 block font-medium">Requested Grade</span>
                <span className="font-bold text-[#0B1843]">
                  {(formData.step1?.targetGrade || (formData as any).step2?.targetGrade || 'GRADE_9').replace('GRADE_', 'Grade ')}
                </span>
              </div>

              <div>
                <span className="text-slate-400 block font-medium">Academic Year</span>
                <span className="font-semibold text-slate-800">
                  {formData.step1?.academicYear || (formData as any).step2?.academicYear || '2026/2027'}
                </span>
              </div>
            </div>
          </div>

          {/* 2. PARENT / GUARDIAN SUMMARY CARD */}
          <div className="border border-slate-200 rounded-2xl p-5 bg-white space-y-3 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0B1843]">
                <Users className="w-4 h-4 text-[#B07D4F]" />
                <span>2. Parent / Guardian Information</span>
              </div>
              {onEditStep && (
                <button
                  type="button"
                  onClick={() => onEditStep(2)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1843] hover:text-[#B07D4F] transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <span className="text-slate-400 block font-medium">Guardian Name</span>
                <span className="font-bold text-slate-800 text-sm">
                  {formData.step2?.guardianFullName || formData.step1?.guardianFullName || '—'}
                </span>
                <span className="text-[11px] text-slate-500 block capitalize">
                  {formData.step2?.guardianRelationship?.toLowerCase() || formData.step1?.guardianRelationship?.toLowerCase() || 'Parent'}
                </span>
              </div>

              <div>
                <span className="text-slate-400 block font-medium">Phone Number</span>
                <span className="font-semibold text-slate-800">
                  {formData.step2?.guardianPhone || formData.step1?.guardianPhone || '—'}
                </span>
              </div>

              <div>
                <span className="text-slate-400 block font-medium">Email Address</span>
                <span className="font-semibold text-slate-800 truncate block">
                  {formData.step2?.guardianEmail || formData.step1?.guardianEmail || '—'}
                </span>
              </div>

              <div>
                <span className="text-slate-400 block font-medium">Guardian ID Document</span>
                <span className="font-semibold text-slate-800">
                  {formData.step2?.guardianIdDocument?.fileName || '—'}
                </span>
              </div>
            </div>
          </div>

          {/* 3. ACADEMIC BACKGROUND SUMMARY CARD */}
          <div className="border border-slate-200 rounded-2xl p-5 bg-white space-y-3 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0B1843]">
                <GraduationCap className="w-4 h-4 text-[#B07D4F]" />
                <span>3. Academic History &amp; Standing</span>
              </div>
              {onEditStep && (
                <button
                  type="button"
                  onClick={() => onEditStep(3)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1843] hover:text-[#B07D4F] transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <span className="text-slate-400 block font-medium">Previous School</span>
                <span className="font-bold text-slate-800 text-sm">
                  {formData.step3?.previousSchoolName || (formData as any).step2?.previousSchoolName || '—'}
                </span>
                <span className="text-[11px] text-slate-500 block">
                  {formData.step3?.previousSchoolRegion || (formData as any).step2?.previousSchoolRegion || 'Addis Ababa'}
                </span>
              </div>

              <div>
                <span className="text-slate-400 block font-medium">Grade Completed</span>
                <span className="font-semibold text-slate-800">
                  {formData.step3?.previousGradeCompleted || (formData as any).step2?.previousGradeCompleted || 'Grade 8'}
                </span>
              </div>

              <div>
                <span className="text-slate-400 block font-medium">Academic Average</span>
                <span className="font-bold text-[#0B1843]">
                  {formData.step3?.previousGradeAverage || (formData as any).step2?.previousGradeAverage
                    ? `${formData.step3?.previousGradeAverage || (formData as any).step2?.previousGradeAverage}%`
                    : '—'}
                </span>
              </div>

              <div>
                <span className="text-slate-400 block font-medium">Stream Preference</span>
                <span className="font-semibold text-slate-800">
                  {(formData.step3?.streamPreference || (formData as any).step2?.streamPreference) === 'NATURAL_SCIENCE'
                    ? 'Natural Science (STEM)'
                    : (formData.step3?.streamPreference || (formData as any).step2?.streamPreference) === 'SOCIAL_SCIENCE'
                    ? 'Social Science'
                    : 'General Secondary'}
                </span>
              </div>
            </div>
          </div>

          {/* 4. DOCUMENT VERIFICATION SUMMARY CARD */}
          <div className="border border-slate-200 rounded-2xl p-5 bg-white space-y-3 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0B1843]">
                <FileCheck className="w-4 h-4 text-[#B07D4F]" />
                <span>4. Required Document Verification</span>
              </div>
              {onEditStep && (
                <button
                  type="button"
                  onClick={() => onEditStep(4)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1843] hover:text-[#B07D4F] transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit / Replace</span>
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              {/* Mandatory Grade 8 Ministry Result Item */}
              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <FileCheck className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-emerald-950 block truncate">
                      {ministryDoc ? ministryDoc.fileName : 'Grade 8 Ministry Examination Result (Missing!)'}
                    </span>
                    <span className="text-[11px] text-emerald-700 block">
                      {ministryDoc ? `${formatFileSize(ministryDoc.fileSize)} • Ready for Committee Screening` : 'Required document not yet attached.'}
                    </span>
                  </div>
                </div>

                <Badge variant={ministryDoc ? 'active' : 'error'} size="sm">
                  {ministryDoc ? 'Verified & Ready' : 'Required'}
                </Badge>
              </div>

              {/* Optional Files (Transfer letter or birth cert) */}
              {formData.step4?.documents
                ?.filter((d) => d.docType !== 'GRADE_8_MINISTRY_RESULT' && d.docType !== 'ACADEMIC_TRANSCRIPT')
                .map((doc) => (
                  <div key={doc.fileName} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      <FileText className="w-5 h-5 text-slate-400 shrink-0" />
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-slate-800 block truncate">
                          {doc.fileName}
                        </span>
                        <span className="text-[10px] text-slate-500 block">
                          {doc.docType === 'TRANSFER_LETTER' ? 'Transfer Clearance / Report Card' : 'Birth Certificate'} • {formatFileSize(doc.fileSize)}
                        </span>
                      </div>
                    </div>
                    <Badge variant="neutral" size="sm">
                      Supplementary
                    </Badge>
                  </div>
                ))}
            </div>
          </div>

          {/* 5. APPLICATION & REGISTRATION FEE PAYMENT INFORMATION */}
          <div className="border border-slate-200 rounded-2xl p-5 bg-white space-y-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0B1843]">
                <Receipt className="w-4 h-4 text-[#B07D4F]" />
                <span>5. Admission &amp; Registration Fee Payment</span>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-bold font-mono border border-emerald-200">
                Fee: {liveFeeEtb > 0 ? `${liveFeeEtb.toLocaleString()} ETB` : 'set by Finance'}
              </span>
            </div>

            <AdmissionFeeScheduleTable schedule={feeSchedule} state={feeScheduleState} />

            <p className="text-xs text-slate-500">
              Source: <strong className="text-slate-700">{feeSource}</strong>
              {feeDueDate ? (
                <>
                  {' '}
                  · Payment deadline: <strong className="text-slate-700">{feeDueDate}</strong>
                </>
              ) : null}
              .
            </p>

            <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs text-emerald-900 space-y-1.5" data-testid="step5-online-payment">
              <span className="font-bold flex items-center gap-1.5">
                <CreditCard className="w-4 h-4" /> Pay online with Chapa
              </span>
              <span className="block leading-relaxed">
                Next, your application and documents are saved and you pay the <strong>registration fee</strong> online with Chapa
                (card, telebirr, CBE Birr and other wallets)
                {liveFeeEtb > 0 ? `: ${liveFeeEtb.toLocaleString()} ETB from the published school tariff` : ''}. The application can be
                submitted only after the school has verified the payment with Chapa; your receipt is issued at once. A fee already
                paid is never charged again, even if you close the browser and come back later.
              </span>
              <span className="block leading-relaxed font-semibold text-amber-900" data-testid="step5-nonrefundable">
                The registration fee is non-refundable, including if the application is not accepted.
              </span>
            </div>
          </div>

          {/* 6. LEGAL DECLARATION & SIGNATURE */}
          <div className="p-5 sm:p-6 rounded-2xl bg-[#FAF9F6] border border-slate-200/90 space-y-4">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700 block">
              6. Guardian Legal Declaration &amp; Electronic Signature
            </span>

            {/* Declaration Checkbox */}
            <label className="flex items-start gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-1 w-4 h-4 text-[#0B1843] rounded-md border-slate-300 focus:ring-[#0B1843] cursor-pointer"
              />
              <span className="text-xs sm:text-sm text-slate-700 leading-relaxed font-normal">
                I, as the parent or authorized legal guardian of the candidate, hereby solemnly declare
                that all personal information and academic records uploaded in this application are authentic,
                complete, and verifiable against official Ministry records.
              </span>
            </label>

            {/* Electronic Legal Signature Input */}
            <div className="pt-2">
              <Input
                label="Parent / Guardian Electronic Legal Signature"
                placeholder="Type your full legal name as digital signature"
                required
                value={signature}
                onChange={(e) => setSignature(e.target.value)}
                leftIcon={<Edit3 className="w-4 h-4 text-slate-400" />}
                helperText="Typing your full legal name constitutes an electronic legal signature under Ethiopian law."
              />
            </div>
          </div>
        </CardContent>

        <CardFooter className="flex items-center justify-between p-6 bg-slate-50/60 border-t border-slate-100">
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={onBack}
            disabled={isSubmitting}
            leftIcon={<ArrowLeft className="w-4 h-4 mr-1" />}
            className="px-5 py-2.5 rounded-xl border-slate-300 text-slate-700 hover:bg-white"
          >
            Back to Step 4: Documents
          </Button>

          <Button
            type="submit"
            variant="primary"
            size="md"
            isLoading={isSubmitting}
            rightIcon={<Send className="w-4 h-4 ml-1" />}
            className="px-8 py-3.5 bg-[#0B1843] hover:bg-[#07102E] text-white shadow-md font-bold rounded-xl"
          >
            {isSubmitting ? 'Saving application...' : 'Save and continue to payment'}
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
};
