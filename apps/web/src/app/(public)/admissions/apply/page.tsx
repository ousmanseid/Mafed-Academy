'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Lock, ArrowLeft, Mail, MapPin } from 'lucide-react';
import { ApplicantWizard } from '@/components/admission/applicant-wizard';
import { Step1PersonalInfo, Step1Data } from '@/components/admission/step1-personal-info';
import { Step2AcademicSelection, Step2Data } from '@/components/admission/step2-academic-selection';
import { Step3DocumentUpload, Step3Data } from '@/components/admission/step3-document-upload';
import { Step4PaymentSelection, Step4Data } from '@/components/admission/step4-payment-selection';
import { Step5ReviewSubmit, CompleteApplicationData } from '@/components/admission/step5-review-submit';
import { useAdmissionStatus } from '@/lib/admissions';

export default function ApplyPage() {
  const { isOpen: isAdmissionOpen, isLoading } = useAdmissionStatus();
  const [currentStep, setCurrentStep] = useState(1);
  const [step1Data, setStep1Data] = useState<Step1Data>({
    guardianFullName: '',
    guardianRelationship: 'FATHER',
    guardianPhone: '',
    guardianEmail: '',
    guardianNationalId: '',
    studentFullName: '',
    gender: 'MALE',
    dateOfBirth: '',
    birthCertificateNumber: '',
    residentialAddress: '',
  });
  const [step2Data, setStep2Data] = useState<Step2Data>({
    academicYear: '2026/2027',
    targetGrade: 'GRADE_9',
    streamPreference: 'GENERAL',
    previousSchoolName: '',
    previousSchoolRegion: 'Addis Ababa',
    previousGradeAverage: '',
  });
  const [step3Data, setStep3Data] = useState<Step3Data>({
    documents: [],
  });
  const [step4Data, setStep4Data] = useState<Step4Data>({
    paymentMethod: 'TELEBIRR',
    totalAmountEtb: 1250,
  });

  const handleStep1Complete = (data: Step1Data) => {
    setStep1Data(data);
    setCurrentStep(2);
  };

  const handleStep2Complete = (data: Step2Data) => {
    setStep2Data(data);
    setCurrentStep(3);
  };

  const handleStep3Complete = (data: Step3Data) => {
    setStep3Data(data);
    setCurrentStep(4);
  };

  const handleStep4Complete = (data: Step4Data) => {
    setStep4Data(data);
    setCurrentStep(5);
  };

  const handleFinalSubmit = async (payload: CompleteApplicationData) => {
    // Determine pathway: if previous school name is present and target grade is 10, 11, or 12, or marked as transfer
    const isTransfer =
      !!payload.step2.previousSchoolName &&
      (payload.step2.targetGrade === 'GRADE_10' ||
        payload.step2.targetGrade === 'GRADE_11' ||
        payload.step2.targetGrade === 'GRADE_12');
    const targetGradeLabel = payload.step2.targetGrade.replace('GRADE_', 'Grade ');

    const res = await fetch('/api/v1/admissions/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pathway: isTransfer ? 'TRANSFER' : 'NEW',
        studentFullName: payload.step1.studentFullName,
        gender: payload.step1.gender,
        dateOfBirth: payload.step1.dateOfBirth,
        birthCertificateNumber: payload.step1.birthCertificateNumber,
        residentialAddress: payload.step1.residentialAddress,
        guardianFullName: payload.step1.guardianFullName,
        guardianRelationship: payload.step1.guardianRelationship,
        guardianPhone: payload.step1.guardianPhone,
        guardianEmail: payload.step1.guardianEmail,
        guardianNationalId: payload.step1.guardianNationalId,
        academicYear: payload.step2.academicYear || '2017 E.C. (2026/2027)',
        targetGrade: targetGradeLabel,
        streamPreference: payload.step2.streamPreference || 'Foundation Secondary',
        previousSchoolName: payload.step2.previousSchoolName,
        previousSchoolRegion: payload.step2.previousSchoolRegion,
        previousGradeAverage: payload.step2.previousGradeAverage,
        lastGradeCompleted:
          payload.step2.targetGrade === 'GRADE_10'
            ? 'Grade 9'
            : payload.step2.targetGrade === 'GRADE_11'
            ? 'Grade 10'
            : payload.step2.targetGrade === 'GRADE_12'
            ? 'Grade 11'
            : undefined,
        documents: (payload.step3.documents || []).map((doc, idx) => ({
          id: `doc-${idx + 1}`,
          name: doc.fileName,
          documentType: doc.docType,
          fileUrl: `/uploads/${doc.fileName}`,
          uploadedAt: doc.uploadedAt || new Date().toISOString(),
          verified: false,
        })),
        paymentRequiredEtb: payload.step4.totalAmountEtb || (isTransfer ? 6250 : 5750),
      }),
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Failed to submit application');
    }

    return {
      success: true,
      trackingCode: data.data.applicationNumber,
    };
  };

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
            The official admission application process is currently closed. New applications cannot be submitted at this time. Please check back when the authorized Admission Officer announces the next open campaign.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-6 text-xs text-slate-500">
            <a
              href="mailto:info@mafedschool.edu.et"
              className="flex items-center gap-1.5 hover:text-[#0C3B2E] transition-colors"
            >
              <Mail className="w-4 h-4 text-[#D99B26]" />
              <span className="font-semibold text-slate-700">info@mafedschool.edu.et</span>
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
        <Step2AcademicSelection
          initialData={step2Data}
          onNext={handleStep2Complete}
          onBack={() => setCurrentStep(1)}
        />
      )}
      {currentStep === 3 && (
        <Step3DocumentUpload
          initialData={step3Data}
          onNext={handleStep3Complete}
          onBack={() => setCurrentStep(2)}
        />
      )}
      {currentStep === 4 && (
        <Step4PaymentSelection
          initialData={step4Data}
          targetGrade={step2Data.targetGrade}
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
          onSubmit={handleFinalSubmit}
        />
      )}
    </ApplicantWizard>
  );
}
