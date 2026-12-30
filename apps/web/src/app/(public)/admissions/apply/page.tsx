'use client';

import { useDialogKeys } from '@/lib/use-dialog-keys';
import React, { useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from '@/components/ui/link';
import { earlyReadScript } from '@/lib/early-read';
import {
  Lock,
  ArrowLeft,
  Mail,
  MapPin,
  CheckCircle2,
  Eye,
  FileText,
  AlertCircle,
  ExternalLink,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { ApplicantWizard } from '@/components/admission/applicant-wizard';
import type { Step1Data } from '@/components/admission/step1-personal-info';
import type { Step2GuardianData } from '@/components/admission/step2-guardian-info';
import type { Step3AcademicData } from '@/components/admission/step3-academic-info';
import type { Step4Data } from '@/components/admission/step4-document-upload';
import type { CompleteApplicationData } from '@/components/admission/step5-review-submit';
import type { GuardianInvitationResult } from '@/components/admission/guardian-invitation-panel';
import { useAdmissionStatus } from '@/lib/admissions';
import { clearAdmissionDraft, loadAdmissionDraft, saveAdmissionDraft } from '@/lib/admission-draft';
import { APPLICANT_PAY_EMAIL_KEY } from '@/lib/applicant-pay-email';
import { Button } from '@/components/ui/button';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { SCHOOL_EMAIL, SCHOOL_EMAIL_MAILTO } from '@/lib/school-contact';

// Each part of the application is downloaded when it is needed: a visitor who only reads that admissions are closed
// must not wait for five form steps and the payment screens. While a step is filled in, the others are fetched ahead.
const stepWait = () => <div className="min-h-[60vh]" role="status" aria-label="Loading this step" />;
const loadStep1 = () => import('@/components/admission/step1-personal-info').then((m) => m.Step1PersonalInfo);
const loadStep2 = () => import('@/components/admission/step2-guardian-info').then((m) => m.Step2GuardianInfo);
const loadStep3 = () => import('@/components/admission/step3-academic-info').then((m) => m.Step3AcademicInfo);
const loadStep4 = () => import('@/components/admission/step4-document-upload').then((m) => m.Step4DocumentUpload);
const loadStep5 = () => import('@/components/admission/step5-review-submit').then((m) => m.Step5ReviewSubmit);
const Step1PersonalInfo = dynamic(loadStep1, { loading: stepWait });
const Step2GuardianInfo = dynamic(loadStep2, { loading: stepWait });
const Step3AcademicInfo = dynamic(loadStep3, { loading: stepWait });
const Step4DocumentUpload = dynamic(loadStep4, { loading: stepWait });
const Step5ReviewSubmit = dynamic(loadStep5, { loading: stepWait });
const ApplicationProgressTracker = dynamic(() => import('@/components/admission/application-progress-tracker').then((m) => m.ApplicationProgressTracker));
const ApplicantFeePayment = dynamic(() => import('@/components/admission/applicant-fee-payment').then((m) => m.ApplicantFeePayment));
const RegistrationFeeSubmit = dynamic(() => import('@/components/admission/registration-fee-submit').then((m) => m.RegistrationFeeSubmit));
const GuardianInvitationPanel = dynamic(() => import('@/components/admission/guardian-invitation-panel').then((m) => m.GuardianInvitationPanel));

interface ActiveSubmittedApp {
  applicationNumber: string;
  studentFullName: string;
  targetGrade: string;
  pathway?: string;
  submittedAt: string;
  status: string;
  financeStatus?: string;
  guardianInvitation?: GuardianInvitationResult | null;
  admissionNotes?: string;
  correctionRequestedNotes?: string;
  paymentVerifiedAt?: string;
  enrolledAt?: string;
  officialStudentId?: string;
  accountUsername?: string;
}

export default function ApplyPage() {
  const { isOpen: isAdmissionOpen, isLoading } = useAdmissionStatus();
  useDialogKeys();
  const [currentStep, setCurrentStep] = useState(1);
  // The applicant's email proves ownership for paying online. Kept for this browser tab only (sessionStorage),
  // never in the long-lived localStorage pointer.
  const [payEmail, setPayEmail] = useState('');
  useEffect(() => {
    try {
      setPayEmail(sessionStorage.getItem(APPLICANT_PAY_EMAIL_KEY) || '');
    } catch {
      /* storage unavailable */
    }
  }, []);
  const [submittedApp, setSubmittedApp] = useState<ActiveSubmittedApp | null>(null);
  const [isLoadingExisting, setIsLoadingExisting] = useState(true);

  // Check for existing submitted application in the current cycle to PREVENT DUPLICATES
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      // Coming back to continue a saved application (link from the payment return or status page).
      const resume = new URLSearchParams(window.location.search).get('resume')?.trim().toUpperCase();
      if (resume && /^APP-\d{4}-\d+$/.test(resume)) {
        let current: { applicationNumber?: string } | null = null;
        try {
          current = JSON.parse(localStorage.getItem('mafed_submitted_application') || 'null');
        } catch {
          current = null;
        }
        if (current?.applicationNumber !== resume) {
          localStorage.setItem(
            'mafed_submitted_application',
            JSON.stringify({ applicationNumber: resume, studentFullName: '', targetGrade: '', submittedAt: '', status: 'Draft' }),
          );
        }
      }
      const savedStr = localStorage.getItem('mafed_submitted_application');
      if (savedStr) {
        const parsed = JSON.parse(savedStr);
        if (parsed?.applicationNumber) {
          setSubmittedApp(parsed);
          // Fetch live backend status via public ?code= lookup
          // The public lookup needs the application's email (kept for this tab only, see payEmail).
          let proofEmail = '';
          try {
            proofEmail = sessionStorage.getItem(APPLICANT_PAY_EMAIL_KEY) || '';
          } catch {
            /* storage unavailable */
          }
          fetch(`/api/v1/admissions/applications?code=${encodeURIComponent(parsed.applicationNumber)}`, {
            cache: 'no-store',
            headers: proofEmail ? { 'x-applicant-email': proofEmail } : undefined,
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((res) => {
              const liveApp = Array.isArray(res?.data)
                ? res.data.find((a: any) => a.applicationNumber === parsed.applicationNumber) || res.data[0]
                : res?.data;
              if (res?.success && liveApp?.applicationNumber) {
                const updated: ActiveSubmittedApp = {
                  applicationNumber: liveApp.applicationNumber,
                  studentFullName: liveApp.studentFullName || liveApp.studentName || parsed.studentFullName || '',
                  targetGrade: liveApp.targetGrade || liveApp.gradeLevel || parsed.targetGrade || '',
                  pathway: liveApp.pathway || parsed.pathway || 'New',
                  submittedAt: liveApp.submittedAt || parsed.submittedAt,
                  status: liveApp.status || parsed.status,
                  financeStatus: liveApp.financeStatus || parsed.financeStatus,
                  admissionNotes: liveApp.admissionNotes,
                  correctionRequestedNotes: liveApp.correctionRequestedNotes,
                  paymentVerifiedAt: liveApp.paymentVerifiedAt,
                  enrolledAt: liveApp.enrolledAt,
                  officialStudentId: liveApp.officialStudentId,
                  accountUsername: liveApp.accountUsername,
                };
                setSubmittedApp(updated);
                localStorage.setItem('mafed_submitted_application', JSON.stringify(updated));
              }
            })
            .catch((err) => console.warn('Could not sync application status:', err))
            .finally(() => setIsLoadingExisting(false));
          return;
        }
      }
    } catch {
      // Ignored
    }
    setIsLoadingExisting(false);
  }, []);

  // Step 1: Student Information
  const [step1Data, setStep1Data] = useState<Step1Data>({
    studentFullName: '',
    gender: 'MALE',
    dateOfBirth: '',
    studentPhone: '',
    studentEmail: '',
    targetGrade: 'GRADE_9',
    academicYear: '2026/2027',
  });

  // Step 2: Parent / Guardian Information
  const [step2Data, setStep2Data] = useState<Step2GuardianData>({
    guardianFullName: '',
    guardianRelationship: 'FATHER',
    guardianPhone: '',
    guardianEmail: '',
    guardianIdDocument: null,
    residentialAddress: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
  });

  // Step 3: Academic Information
  const [step3Data, setStep3Data] = useState<Step3AcademicData>({
    previousSchoolName: '',
    previousSchoolReferenceId: null,
    previousSchoolUnlisted: false,
    previousSchoolRegion: 'Addis Ababa',
    previousGradeCompleted: 'Grade 8',
    previousGradeAverage: '',
    streamPreference: 'GENERAL',
    transferReason: '',
  });

  // Step 4: Required Document Upload
  const [step4Data, setStep4Data] = useState<Step4Data>({
    documents: [],
  });

  // Saved draft (this tab only): restored before the wizard mounts, so a reload returns the applicant to the
  // step they were on with everything they entered, instead of an empty Step 1.
  const [draftReady, setDraftReady] = useState(false);
  // Set once the admission status has loaded the first time; later status refreshes never unmount the wizard.
  const admissionStatusKnown = useRef(false);
  useEffect(() => {
    const draft = loadAdmissionDraft<Step1Data, Step2GuardianData, Step3AcademicData, Step4Data>();
    if (draft) {
      setStep1Data((prev) => ({ ...prev, ...draft.step1 }));
      setStep2Data((prev) => ({ ...prev, ...draft.step2 }));
      setStep3Data((prev) => ({ ...prev, ...draft.step3 }));
      setStep4Data((prev) => ({ ...prev, ...draft.step4 }));
      setCurrentStep(draft.currentStep);
    }
    setDraftReady(true);
  }, []);
  useEffect(() => {
    if (!draftReady || submittedApp) return;
    saveAdmissionDraft({ currentStep, step1: step1Data, step2: step2Data, step3: step3Data, step4: step4Data });
  }, [draftReady, submittedApp, currentStep, step1Data, step2Data, step3Data, step4Data]);

  // Each step opens at the top of the wizard (not scrolled down beside the previous step's buttons).
  const wizardTopRef = useRef<HTMLDivElement | null>(null);
  const shownStepRef = useRef(currentStep);
  useEffect(() => {
    if (shownStepRef.current === currentStep) return;
    shownStepRef.current = currentStep;
    wizardTopRef.current?.scrollIntoView({ block: 'start' });
  }, [currentStep]);

  // Step transition handlers
  const handleStep1Complete = (data: Step1Data) => {
    setStep1Data(data);
    setStep3Data((prev) => ({
      ...prev,
      targetGrade: data.targetGrade,
      academicYear: data.academicYear,
      streamPreference:
        data.targetGrade === 'GRADE_11' || data.targetGrade === 'GRADE_12'
          ? prev.streamPreference === 'GENERAL'
            ? 'NATURAL_SCIENCE'
            : prev.streamPreference
          : 'GENERAL',
      previousGradeCompleted:
        data.targetGrade === 'GRADE_9'
          ? 'Grade 8'
          : data.targetGrade === 'GRADE_10'
            ? 'Grade 9'
            : data.targetGrade === 'GRADE_11'
              ? 'Grade 10'
              : 'Grade 11',
    }));
    setCurrentStep(2);
  };

  const handleStep2Complete = (data: Step2GuardianData) => {
    setStep2Data(data);
    setCurrentStep(3);
  };

  const handleStep3Complete = (data: Step3AcademicData) => {
    setStep3Data(data);
    setCurrentStep(4);
  };

  const handleStep4Complete = (data: Step4Data) => {
    setStep4Data(data);
    setCurrentStep(5);
  };

  // Final submission to actual backend API & Workflow Engine
  const handleFinalSubmit = async (payload: CompleteApplicationData) => {
    const isTransfer =
      payload.step1.pathway === 'Transfer' ||
      payload.step1.targetGrade === 'GRADE_10' ||
      payload.step1.targetGrade === 'GRADE_11' ||
      payload.step1.targetGrade === 'GRADE_12';

    const targetGradeLabel = payload.step1.targetGrade.replace('GRADE_', 'Grade ');
    // The student's own email (required): never replaced by the guardian's, who gets a separate account.
    const contactEmail = payload.step1.studentEmail.trim().toLowerCase();

    const docsPayload: Array<Record<string, any>> = (payload.step4.documents || []).map((doc) => ({
      documentFileId: doc.documentFileId,
      docRequirementCode: doc.docType,
      documentType: doc.docType,
      fileName: doc.fileName,
      mimeType: doc.mimeType || 'application/pdf',
      fileDataUrl: doc.documentFileId ? undefined : doc.fileDataUrl,
      uploadedAt: doc.uploadedAt || new Date().toISOString(),
    }));

    const res = await fetch('/api/v1/admissions/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pathway: isTransfer ? 'Transfer' : 'New',
        studentFullName: payload.step1.studentFullName,
        gender: payload.step1.gender,
        dateOfBirth: payload.step1.dateOfBirth,
        birthCertificateNumber: payload.step1.birthCertificateNumber || undefined,
        studentPhone: payload.step1.studentPhone,
        studentEmail: contactEmail,
        email: contactEmail,
        residentialAddress: payload.step2.residentialAddress,
        guardianFullName: payload.step2.guardianFullName,
        guardianRelationship: payload.step2.guardianRelationship,
        guardianPhone: payload.step2.guardianPhone,
        guardianEmail: payload.step2.guardianEmail,
        guardianIdDocument: payload.step2.guardianIdDocument
          ? {
              documentFileId: payload.step2.guardianIdDocument.documentFileId,
              fileDataUrl: payload.step2.guardianIdDocument.documentFileId
                ? undefined
                : payload.step2.guardianIdDocument.fileDataUrl,
              fileName: payload.step2.guardianIdDocument.fileName,
              mimeType: payload.step2.guardianIdDocument.mimeType,
            }
          : undefined,
        emergencyContactName: payload.step2.emergencyContactName || undefined,
        emergencyContactPhone: payload.step2.emergencyContactPhone || undefined,
        academicYear: payload.step1.academicYear || '2026/2027',
        targetGrade: targetGradeLabel,
        streamPreference: payload.step3.streamPreference || 'GENERAL',
        previousSchoolName: payload.step3.previousSchoolName,
        previousSchoolReferenceId: payload.step3.previousSchoolReferenceId || undefined,
        previousSchoolUnlisted: Boolean(payload.step3.previousSchoolUnlisted),
        previousSchoolRegion: payload.step3.previousSchoolRegion,
        lastGradeCompleted: payload.step3.previousGradeCompleted,
        transferReason: payload.step3.transferReason,
        // The application fee is paid online with Chapa after submitting (no reference or slip is sent).
        paymentMethod: 'online',
        payment: { method: 'online' },
        declarationAgreed: payload.declarationAgreed,
        guardianSignature: payload.guardianSignature,
        idempotencyKey: payload.idempotencyKey,
        documents: docsPayload,
      }),
    });

    const data = await res.json();
    const rememberEmail = () => {
      if (!contactEmail) return;
      setPayEmail(contactEmail);
      try {
        sessionStorage.setItem(APPLICANT_PAY_EMAIL_KEY, contactEmail);
      } catch {
        /* storage unavailable */
      }
    };
    if (!res.ok || data.success === false) {
      const message: string = data.error?.message || data.error || data.message || 'Failed to save the application';
      // This email already has a saved application waiting for the registration fee: continue it (never a second
      // application or a second fee).
      const existing = typeof message === 'string' ? message.match(/\bAPP-\d{4}-\d+\b/) : null;
      if (existing && /already saved/i.test(message)) {
        const resumed: ActiveSubmittedApp = {
          applicationNumber: existing[0],
          studentFullName: payload.step1.studentFullName,
          targetGrade: targetGradeLabel,
          pathway: isTransfer ? 'Transfer' : 'New',
          submittedAt: new Date().toISOString(),
          status: 'Draft',
        };
        localStorage.setItem('mafed_submitted_application', JSON.stringify(resumed));
        clearAdmissionDraft();
        rememberEmail();
        setSubmittedApp(resumed);
        return { success: true, trackingCode: existing[0] };
      }
      throw new Error(message);
    }

    const record = data.data || data;
    const appNumber = record.applicationNumber;
    const submittedRecord: ActiveSubmittedApp = {
      applicationNumber: appNumber,
      studentFullName: payload.step1.studentFullName,
      targetGrade: targetGradeLabel,
      pathway: isTransfer ? 'Transfer' : 'New',
      submittedAt: record.submittedAt || new Date().toISOString(),
      status: data.status || record.status || 'Draft',
      accountUsername: record.portalUsername,
    };

    // Save non-sensitive application pointer to prevent duplicate submissions in browser
    localStorage.setItem('mafed_submitted_application', JSON.stringify(submittedRecord));
    clearAdmissionDraft();
    setSubmittedApp(submittedRecord);
    rememberEmail();

    return {
      success: true,
      trackingCode: appNumber,
      portalUsername: record.portalUsername,
      applicantPasscode: record.applicantPasscode,
      feeAmountEtb: record.feeAmountEtb ?? record.paymentRequiredEtb,
      paymentStatus: record.paymentStatus || 'Pending Finance Verification',
    };
  };

  // While one step is filled in, the next ones are fetched, so going on never waits for the network.
  const wizardShown = draftReady && !isLoadingExisting && isAdmissionOpen && !submittedApp;
  useEffect(() => {
    if (!wizardShown) return;
    const timer = setTimeout(() => {
      for (const load of [loadStep1, loadStep2, loadStep3, loadStep4, loadStep5]) void load().catch(() => {});
    }, 2000);
    return () => clearTimeout(timer);
  }, [wizardShown]);

  // 1a. Saved but not submitted: pay the registration fee, then submit (resumable after closing the browser).
  if (submittedApp && !isLoadingExisting && submittedApp.status === 'Draft') {
    const update = (patch: Partial<ActiveSubmittedApp>) => {
      const next = { ...submittedApp, ...patch };
      setSubmittedApp(next);
      localStorage.setItem('mafed_submitted_application', JSON.stringify(next));
    };
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-[#8A5F38]">Last step</span>
          <h1 className="text-2xl font-bold text-slate-900 font-serif">Registration fee and submission</h1>
          <p className="text-sm text-slate-600">
            {submittedApp.studentFullName} · {submittedApp.targetGrade} · Application{' '}
            <span className="font-mono font-bold">{submittedApp.applicationNumber}</span>
          </p>
        </div>
        <RegistrationFeeSubmit
          applicationNumber={submittedApp.applicationNumber}
          email={payEmail}
          onEmailConfirmed={(v) => setPayEmail(v)}
          onSubmitted={(status, guardianInvitation) =>
            // The API accepts a submission only once the fee is verified with Chapa, so the tracker shows it paid.
            update({ status, guardianInvitation, financeStatus: 'Verified', submittedAt: new Date().toISOString() })
          }
          onDiscarded={() => {
            localStorage.removeItem('mafed_submitted_application');
            clearAdmissionDraft();
            window.location.assign('/admissions/apply');
          }}
        />
      </div>
    );
  }

  // 1. If user already has an active submitted application, render the duplicate-preventing status interface
  if (submittedApp && !isLoadingExisting) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
        {/* Anti-Duplicate Banner */}
        <div className="bg-emerald-50 rounded-2xl border border-emerald-300 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                  Admission Application Active
                </span>
                <span className="text-xs font-mono font-bold text-emerald-950 bg-emerald-200/60 px-2 py-0.5 rounded">
                  {submittedApp.applicationNumber}
                </span>
              </div>
              <h2 className="text-lg font-bold text-slate-900 font-serif mt-0.5">
                Application on File for {submittedApp.studentFullName}
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed mt-0.5">
                Your admission application for{' '}
                <strong>{submittedApp.targetGrade}</strong> (2026/2027 Cycle) is currently in the
                institutional review pipeline. To ensure document integrity, duplicate applications
                are disabled for this academic cycle.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              href={`/applicant?ref=${encodeURIComponent(submittedApp.applicationNumber)}`}
              className="px-4 py-2.5 rounded-xl bg-[#0B1843] text-white hover:bg-[#07102E] text-xs font-bold shadow-xs flex items-center gap-1.5 transition-colors"
            >
              <Eye className="w-3.5 h-3.5 text-[#8A5F38]" />
              View Application Status
            </Link>
          </div>
        </div>

        {/* Live 7-Stage Progress Tracker */}
        <ApplicationProgressTracker
          applicationNumber={submittedApp.applicationNumber}
          studentFullName={submittedApp.studentFullName}
          targetGrade={submittedApp.targetGrade}
          pathway={submittedApp.pathway || 'New'}
          submittedAt={submittedApp.submittedAt}
          status={submittedApp.status}
          financeStatus={submittedApp.financeStatus}
          admissionNotes={submittedApp.admissionNotes}
          correctionRequestedNotes={submittedApp.correctionRequestedNotes}
          paymentVerifiedAt={submittedApp.paymentVerifiedAt}
          enrolledAt={submittedApp.enrolledAt}
          officialStudentId={submittedApp.officialStudentId}
          accountUsername={submittedApp.accountUsername}
        />

        {/* The guardian's own Parent Portal account: invitation sent when the application was submitted. */}
        {submittedApp.status !== 'Draft' && (
          <GuardianInvitationPanel applicationNumber={submittedApp.applicationNumber} email={payEmail} initial={submittedApp.guardianInvitation} />
        )}

        {/* Admission fees: the registration fee (already paid before submission) and the enrollment fees after approval. */}
        {payEmail ? (
          <ApplicantFeePayment applicationNumber={submittedApp.applicationNumber} email={payEmail} />
        ) : (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            To see or pay your admission fees online, open the{' '}
            <Link
              href={`/admissions/status?code=${encodeURIComponent(submittedApp.applicationNumber)}`}
              className="font-bold underline"
            >
              application status page
            </Link>{' '}
            and confirm the email address used on the application.
          </div>
        )}

        {/* Helpful links */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0B1843]" />
            <span>
              Need to upload replacement documents requested by Admissions? Visit the Applicant
              Portal.
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href={`/admissions/status?code=${encodeURIComponent(submittedApp.applicationNumber)}`}
              className="font-bold text-[#0B1843] hover:underline flex items-center gap-1"
            >
              Public Tracker <ExternalLink className="w-3 h-3" />
            </Link>
            <span>·</span>
            <button
              type="button"
              onClick={async () => {
                const go = await confirmDialog({
                  title: 'Apply for another child?',
                  message: `Your existing application stays active. You can follow it with its number, ${submittedApp.applicationNumber}.`,
                  confirmLabel: 'Start a new application',
                });
                if (!go) return;
                localStorage.removeItem('mafed_submitted_application');
                clearAdmissionDraft();
                // Start the next child's application from an empty form.
                window.location.assign('/admissions/apply');
              }}
              className="text-slate-500 hover:text-slate-800 underline text-xs cursor-pointer"
            >
              Submit for Another Child
            </button>
          </div>
        </div>
      </div>
    );
  }

  // The wizard is rendered only once this page is interactive in the browser (admission status, existing
  // application and saved draft all read client-side). A server-rendered form clicked before React attached its
  // handlers would submit natively, reload the page and drop the applicant back on an empty Step 1.
  if (!admissionStatusKnown.current && !isLoading) admissionStatusKnown.current = true;
  if (!admissionStatusKnown.current || isLoadingExisting || !draftReady) {
    return (
      <div key="waiting" className="max-w-3xl mx-auto min-h-screen py-24 px-4 flex flex-col items-center gap-3 text-sm text-slate-600" role="status">
        <script dangerouslySetInnerHTML={{ __html: earlyReadScript(['/api/v1/admissions/status'], false) }} />
        <RefreshCw className="w-6 h-6 animate-spin text-[#0B1843]" />
        <span>Loading the admission application…</span>
      </div>
    );
  }

  if (!isAdmissionOpen) {
    return (
      <div className="max-w-3xl mx-auto my-16 px-4">
        <div className="bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden text-center p-8 sm:p-12">
          <div className="w-16 h-16 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-5 border border-amber-200">
            <Lock className="w-8 h-8" />
          </div>
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#8A5F38]">
            Admissions Notice
          </span>
          <h1 className="mt-2 text-2xl sm:text-3xl font-serif font-black text-[#0B1843] tracking-tight">
            Admissions are currently closed.
          </h1>
          <p className="mt-4 text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">
            The official admission application process is currently closed. New applications cannot be
            submitted at this time. Please check back when the authorized Admission Officer announces
            the next open campaign.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-6 text-xs text-slate-500">
            <a
              href={SCHOOL_EMAIL_MAILTO}
              className="flex items-center gap-1.5 hover:text-[#0B1843] transition-colors"
            >
              <Mail className="w-4 h-4 text-[#8A5F38]" />
              <span className="font-semibold text-slate-700">{SCHOOL_EMAIL}</span>
            </a>
            <div className="flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#8A5F38]" />
              <span>Bole Bulbula, Addis Ababa, Ethiopia</span>
            </div>
          </div>
          <div className="mt-8 pt-6 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-center gap-4 text-xs font-semibold">
            <Link
              href="/"
              className="w-full sm:w-auto px-6 py-3 rounded-md bg-[#0B1843] text-white hover:bg-[#07102E] transition-colors"
            >
              Return to Homepage
            </Link>
            <Link
              href="/admissions/status"
              className="w-full sm:w-auto px-6 py-3 rounded-md border border-slate-300 text-slate-700 hover:border-[#0B1843] transition-colors"
            >
              Track Existing Application
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={wizardTopRef} className="scroll-mt-20">
    <ApplicantWizard currentStep={currentStep} onStepChange={setCurrentStep}>
      {currentStep === 1 && (
        <Step1PersonalInfo initialData={step1Data} onNext={handleStep1Complete} />
      )}
      {currentStep === 2 && (
        <Step2GuardianInfo
          initialData={step2Data}
          onNext={handleStep2Complete}
          onBack={(data) => {
            if (data) setStep2Data(data);
            setCurrentStep(1);
          }}
          studentEmail={step1Data.studentEmail}
        />
      )}
      {currentStep === 3 && (
        <Step3AcademicInfo
          initialData={step3Data}
          targetGrade={step1Data.targetGrade}
          onNext={handleStep3Complete}
          onBack={(data) => {
            if (data) setStep3Data(data);
            setCurrentStep(2);
          }}
        />
      )}
      {currentStep === 4 && (
        <Step4DocumentUpload
          initialData={step4Data}
          targetGrade={step1Data.targetGrade}
          onNext={handleStep4Complete}
          onBack={(data) => {
            if (data) setStep4Data(data);
            setCurrentStep(3);
          }}
        />
      )}
      {currentStep === 5 && (
        <Step5ReviewSubmit
          formData={{
            step1: step1Data,
            step2: step2Data,
            step3: step3Data,
            step4: step4Data,
          }}
          onBack={() => setCurrentStep(4)}
          onEditStep={(step) => setCurrentStep(step)}
          onSubmit={handleFinalSubmit}
        />
      )}
    </ApplicantWizard>
    </div>
  );
}
