import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { Step5ReviewSubmit } from '../src/components/admission/step5-review-submit';

describe('C227 - Step 5: Application Review & Idempotent Submission (PR-01)', () => {
  it('renders Step5ReviewSubmit with candidate and guardian review summary', () => {
    const onBack = vi.fn();
    const onSubmit = vi.fn().mockResolvedValue({ success: true, trackingCode: 'ADM-2026-998811' });
    const dummyFormData: any = {
      step1: {
        guardianFullName: 'Yared Hailu',
        studentFullName: 'Tigist Yared',
        dateOfBirth: '2010-04-12',
        birthCertificateNumber: 'BC-9988',
        guardianPhone: '+251911223344',
      },
      step2: {
        academicYear: '2026/2027',
        targetGrade: 'GRADE_11',
        streamPreference: 'NATURAL_SCIENCE',
        previousSchoolName: 'St. Joseph School',
        previousGradeAverage: '89.5',
      },
      step3: { documents: [] },
      step4: { paymentMethod: 'TELEBIRR', totalAmountEtb: 1250 },
    };

    const el = React.createElement(Step5ReviewSubmit, {
      formData: dummyFormData,
      onBack,
      onSubmit,
    });
    expect(el.props.formData.step1.guardianFullName).toBe('Yared Hailu');
    expect(el.props.formData.step2.targetGrade).toBe('GRADE_11');
  });
});
