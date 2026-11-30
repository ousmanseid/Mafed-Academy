'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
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
import { Step1PersonalInfo, Step1Data } from '@/components/admission/step1-personal-info';
import { Step2GuardianInfo, Step2GuardianData } from '@/components/admission/step2-guardian-info';
import { Step3AcademicInfo, Step3AcademicData } from '@/components/admission/step3-academic-info';
import { Step4DocumentUpload, Step4Data } from '@/components/admission/step4-document-upload';
import { Step5ReviewSubmit, CompleteApplicationData } from '@/components/admission/step5-review-submit';
import { ApplicationProgressTracker } from '@/components/admission/application-progress-tracker';
import { useAdmissionStatus } from '@/lib/admissions';
import { Button } from '@/components/ui/button';

interface ActiveSubmittedApp {
  applicationNumber: string;
  studentFullName: string;
  targetGrade: string;
  submittedAt: string;
  status: string;
  admissionNotes?: string;
  correctionRequestedNotes?: string;
  paymentVerifiedAt?: string;
  enrolledAt?: string;
  officialStudentId?: string;
  accountUsername?: string;
}

export default function ApplyPage() {
  const { isOpen: isAdmissionOpen, isLoading } = useAdmissionStatus();
  const [currentStep, setCurrentStep] = useState(1);
  const [submittedApp, setSubmittedApp] = useState<ActiveSubmittedApp | null>(null);
  const [isLoadingExisting, setIsLoadingExisting] = useState(true);

  // Check for existing submitted application in the current cycle to PREVENT DUPLICATES
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const savedStr = localStorage.getItem('mafed_submitted_application');
      if (savedStr) {
        const parsed = JSON.parse(savedStr);
        if (parsed?.applicationNumber) {
          setSubmittedApp(parsed);
          // Fetch live backend status
          fetch(`/api/v1/admissions/applications?search=${encodeURIComponent(parsed.applicationNumber)}`)
            .then((r) => r.json())
            .then((res) => {
              if (res.success && res.data && res.data.length > 0) {
                const liveApp = res.data.find(
                  (a: any) => a.applicationNumber === parsed.applicationNumber
                ) || res.data[0];
                const updated: ActiveSubmittedApp = {
                  applicationNumber: liveApp.applicationNumber,
                  studentFullName: liveApp.studentFullName,
                  targetGrade: liveApp.targetGrade,
                  submittedAt: liveApp.submittedAt,
                  status: liveApp.status,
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
    studentFullNameAmharic: '',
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
    guardianNationalId: '',
    residentialAddress: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
  });

  // Step 3: Academic Information
  const [step3Data, setStep3Data] = useState<Step3AcademicData>({
    previousSchoolName: '',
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
      payload.step1.targetGrade === 'GRADE_10' ||
      payload.step1.targetGrade === 'GRADE_11' ||
      payload.step1.targetGrade === 'GRADE_12';

    const targetGradeLabel = payload.step1.targetGrade.replace('GRADE_', 'Grade ');

    const res = await fetch('/api/v1/admissions/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pathway: isTransfer ? 'TRANSFER' : 'NEW',
        studentFullName: payload.step1.studentFullName,
        gender: payload.step1.gender,
        dateOfBirth: payload.step1.dateOfBirth,
        birthCertificateNumber: payload.step1.birthCertificateNumber || 'BC-VERIFIED',
        residentialAddress: payload.step2.residentialAddress,
        guardianFullName: payload.step2.guardianFullName,
        guardianRelationship: payload.step2.guardianRelationship,
        guardianPhone: payload.step2.guardianPhone,
        guardianEmail: payload.step2.guardianEmail,
        guardianNationalId: payload.step2.guardianNationalId,
        academicYear: payload.step1.academicYear || '2017 E.C. (2026/2027)',
        targetGrade: targetGradeLabel,
        streamPreference: payload.step3.streamPreference || 'Foundation Secondary',
        previousSchoolName: payload.step3.previousSchoolName,
        previousSchoolRegion: payload.step3.previousSchoolRegion,
        previousGradeAverage: payload.step3.previousGradeAverage,
        lastGradeCompleted: payload.step3.previousGradeCompleted,
        transferReason: payload.step3.transferReason,
        subjectMarks: (payload.step3.ministryMarks || []).map((m) => ({
          subjectName: m.subjectName,
          marks: parseFloat(String(m.score)) || 0,
          maxMarks: 100,
          semester: 'Semester 1',
        })),
        paymentMethod: payload.paymentMethod || 'CBE_BIRR',
        paymentReference: payload.paymentReference || 'PENDING_OFFICE_VERIFICATION',
        documents: (payload.step4.documents || []).map((doc, idx) => ({
          id: `doc-${idx + 1}`,
          name: doc.fileName,
          documentType:
            doc.docType === 'GRADE_8_MINISTRY_RESULT'
              ? 'Grade 8 Ministry Result'
              : doc.docType === 'GRADE_9_TRANSCRIPT'
              ? 'Grade 9 Academic Transcript'
              : doc.docType === 'GRADE_10_TRANSCRIPT'
              ? 'Grade 10 Academic Transcript'
              : doc.docType === 'GRADE_11_TRANSCRIPT'
              ? 'Grade 11 Academic Transcript'
              : doc.docType === 'TRANSFER_LETTER'
              ? 'Transfer Clearance'
              : doc.docType === 'BIRTH_CERTIFICATE'
              ? 'Birth Certificate'
              : 'Academic Transcript',
          fileUrl: doc.fileDataUrl || `/uploads/${encodeURIComponent(doc.fileName)}`,
          uploadedAt: doc.uploadedAt || new Date().toISOString(),
          verified: false,
        })),
        paymentRequiredEtb: isTransfer ? 6250 : 5750,
      }),
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Failed to submit application');
    }

    const appNumber = data.data.applicationNumber;
    const submittedRecord: ActiveSubmittedApp = {
      applicationNumber: appNumber,
      studentFullName: payload.step1.studentFullName,
      targetGrade: targetGradeLabel,
      submittedAt: data.data.submittedAt || new Date().toISOString(),
      status: data.data.status || 'Submitted',
    };

    // Prevent duplicates: save state to localStorage so refresh or re-visit shows tracking
    localStorage.setItem('mafed_submitted_application', JSON.stringify(submittedRecord));
    setSubmittedApp(submittedRecord);

    return {
      success: true,
      trackingCode: appNumber,
    };
  };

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
              className="px-4 py-2.5 rounded-xl bg-[#0C3B2E] text-white hover:bg-[#08281F] text-xs font-bold shadow-xs flex items-center gap-1.5 transition-colors"
            >
              <Eye className="w-3.5 h-3.5 text-[#D99B26]" />
              View Application Status
            </Link>
          </div>
        </div>

        {/* Live 7-Stage Progress Tracker */}
        <ApplicationProgressTracker
          applicationNumber={submittedApp.applicationNumber}
          studentFullName={submittedApp.studentFullName}
          targetGrade={submittedApp.targetGrade}
          submittedAt={submittedApp.submittedAt}
          status={submittedApp.status}
          admissionNotes={submittedApp.admissionNotes}
          correctionRequestedNotes={submittedApp.correctionRequestedNotes}
          paymentVerifiedAt={submittedApp.paymentVerifiedAt}
          enrolledAt={submittedApp.enrolledAt}
          officialStudentId={submittedApp.officialStudentId}
          accountUsername={submittedApp.accountUsername}
        />

        {/* Helpful links */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0C3B2E]" />
            <span>
              Need to upload replacement documents requested by Admissions? Visit the Applicant
              Portal.
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/admissions/status"
              className="font-bold text-[#0C3B2E] hover:underline flex items-center gap-1"
            >
              Public Tracker <ExternalLink className="w-3 h-3" />
            </Link>
            <span>·</span>
            <button
              type="button"
              onClick={() => {
                if (
                  window.confirm(
                    'Are you sure you want to register a different applicant/child? Your existing application remains active and tracked under ' +
                      submittedApp.applicationNumber
                  )
                ) {
                  localStorage.removeItem('mafed_submitted_application');
                  setSubmittedApp(null);
                  setCurrentStep(1);
                }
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

  if (!isLoading && !isAdmissionOpen) {
    return (
      <div className="max-w-3xl mx-auto my-16 px-4">
        <div className="bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden text-center p-8 sm:p-12">
          <div className="w-16 h-16 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-5 border border-amber-200">
            <Lock className="w-8 h-8" />
          </div>
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#D99B26]">
            Admissions Notice
          </span>
          <h1 className="mt-2 text-2xl sm:text-3xl font-serif font-black text-[#0C3B2E] tracking-tight">
            Admissions are currently closed.
          </h1>
          <p className="mt-4 text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">
            The official admission application process is currently closed. New applications cannot be
            submitted at this time. Please check back when the authorized Admission Officer announces
            the next open campaign.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-6 text-xs text-slate-500">
            <a
              href="mailto:mafedacademysupport@gmail.com"
              className="flex items-center gap-1.5 hover:text-[#0C3B2E] transition-colors"
            >
              <Mail className="w-4 h-4 text-[#D99B26]" />
              <span className="font-semibold text-slate-700">mafedacademysupport@gmail.com</span>
            </a>
            <div className="flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#D99B26]" />
              <span>Bole Bulbula (HQ) &amp; Saris Adey Ababa</span>
            </div>
          </div>
          <div className="mt-8 pt-6 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-center gap-4 text-xs font-semibold">
            <Link
              href="/"
              className="w-full sm:w-auto px-6 py-3 rounded-md bg-[#0C3B2E] text-white hover:bg-[#08281F] transition-colors"
            >
              Return to Homepage
            </Link>
            <Link
              href="/admissions/status"
              className="w-full sm:w-auto px-6 py-3 rounded-md border border-slate-300 text-slate-700 hover:border-[#0C3B2E] transition-colors"
            >
              Track Existing Application
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <ApplicantWizard currentStep={currentStep} onStepChange={setCurrentStep}>
      {currentStep === 1 && (
        <Step1PersonalInfo initialData={step1Data} onNext={handleStep1Complete} />
      )}
      {currentStep === 2 && (
        <Step2GuardianInfo
          initialData={step2Data}
          onNext={handleStep2Complete}
          onBack={() => setCurrentStep(1)}
        />
      )}
      {currentStep === 3 && (
        <Step3AcademicInfo
          initialData={step3Data}
          targetGrade={step1Data.targetGrade}
          onNext={handleStep3Complete}
          onBack={() => setCurrentStep(2)}
        />
      )}
      {currentStep === 4 && (
        <Step4DocumentUpload
          initialData={step4Data}
          targetGrade={step1Data.targetGrade}
          onNext={handleStep4Complete}
          onBack={() => setCurrentStep(3)}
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
  );
}
