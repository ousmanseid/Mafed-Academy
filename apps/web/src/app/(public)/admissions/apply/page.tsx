'use client';

import React, { useState } from 'react';
import { ApplicantWizard } from '@/components/admission/applicant-wizard';
import { Step1PersonalInfo, Step1Data } from '@/components/admission/step1-personal-info';
import { Step2AcademicSelection, Step2Data } from '@/components/admission/step2-academic-selection';
import { Step3DocumentUpload, Step3Data } from '@/components/admission/step3-document-upload';
import { Step4PaymentSelection, Step4Data } from '@/components/admission/step4-payment-selection';
import { Step5ReviewSubmit, CompleteApplicationData } from '@/components/admission/step5-review-submit';

export default function ApplyPage() {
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
    const randomSeq = Math.floor(100000 + Math.random() * 900000);
    const trackingCode = `ADM-2026-${randomSeq}`;

    await new Promise((resolve) => setTimeout(resolve, 300));

    return {
      success: true,
      trackingCode,
    };
  };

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
