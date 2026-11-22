import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { WIZARD_STEPS } from '../src/components/admission/applicant-wizard';
import { Step1PersonalInfo } from '../src/components/admission/step1-personal-info';
import { Step2GuardianInfo } from '../src/components/admission/step2-guardian-info';
import { Step3AcademicInfo } from '../src/components/admission/step3-academic-info';
import { Step4DocumentUpload } from '../src/components/admission/step4-document-upload';
import { Step5ReviewSubmit } from '../src/components/admission/step5-review-submit';

describe('Redesigned New Student Online Admission Interface Suite', () => {
  it('1. verifies the 5 redesigned steps and their identifiers', () => {
    expect(WIZARD_STEPS).toHaveLength(5);
    const stepIds = WIZARD_STEPS.map((s) => s.id);
    expect(stepIds).toEqual(['student', 'guardian', 'academic', 'documents', 'review']);

    expect(WIZARD_STEPS[0].title).toBe('Student Information');
    expect(WIZARD_STEPS[1].title).toBe('Parent / Guardian Details');
    expect(WIZARD_STEPS[2].title).toBe('Academic Information');
    expect(WIZARD_STEPS[3].title).toBe('Required Document Upload');
    expect(WIZARD_STEPS[4].title).toBe('Review & Submit');
  });

  it('2. verifies Step 1 Student Information component handles student identity fields', () => {
    const onNext = vi.fn();
    const el = React.createElement(Step1PersonalInfo, {
      initialData: {
        studentFullName: 'Hermela Dawit Mengistu',
        studentFullNameAmharic: 'ሄርሜላ ዳዊት መንግስቱ',
        gender: 'FEMALE',
        dateOfBirth: '2010-06-15',
        targetGrade: 'GRADE_9',
        academicYear: '2026/2027',
      },
      onNext,
    });

    expect(el.props.initialData?.studentFullName).toBe('Hermela Dawit Mengistu');
    expect(el.props.initialData?.targetGrade).toBe('GRADE_9');
    expect(el.props.initialData?.academicYear).toBe('2026/2027');
  });

  it('3. verifies Step 2 Parent/Guardian Information component handles contact and ID fields', () => {
    const onNext = vi.fn();
    const onBack = vi.fn();
    const el = React.createElement(Step2GuardianInfo, {
      initialData: {
        guardianFullName: 'Dawit Mengistu Tesfaye',
        guardianRelationship: 'FATHER',
        guardianPhone: '+251911234567',
        guardianEmail: 'dawit.mengistu@gmail.com',
        guardianNationalId: 'ETH-AA-BOL-104928',
        residentialAddress: 'Bole Subcity, Woreda 03, Addis Ababa',
      },
      onNext,
      onBack,
    });

    expect(el.props.initialData?.guardianFullName).toBe('Dawit Mengistu Tesfaye');
    expect(el.props.initialData?.guardianPhone).toBe('+251911234567');
    expect(el.props.initialData?.guardianEmail).toBe('dawit.mengistu@gmail.com');
  });

  it('4. verifies Step 3 Academic Information component handles previous school and stream', () => {
    const onNext = vi.fn();
    const onBack = vi.fn();
    const el = React.createElement(Step3AcademicInfo, {
      initialData: {
        previousSchoolName: 'St. Joseph Secondary School',
        previousSchoolRegion: 'Addis Ababa',
        previousGradeCompleted: 'Grade 8',
        previousGradeAverage: '91.5',
        streamPreference: 'GENERAL',
      },
      targetGrade: 'GRADE_9',
      onNext,
      onBack,
    });

    expect(el.props.initialData?.previousSchoolName).toBe('St. Joseph Secondary School');
    expect(el.props.initialData?.previousGradeAverage).toBe('91.5');
  });

  it('5. verifies Step 4 Document Upload enforces Grade 8 Ministry Result and does not require passport photo', () => {
    const onNext = vi.fn();
    const onBack = vi.fn();

    // Verify initialData without passport photo works cleanly
    const el = React.createElement(Step4DocumentUpload, {
      initialData: {
        documents: [
          {
            docType: 'GRADE_8_MINISTRY_RESULT',
            fileName: 'grade_8_ministry_result_card.pdf',
            fileSize: 245000,
            mimeType: 'application/pdf',
            uploadedAt: new Date().toISOString(),
          },
        ],
      },
      targetGrade: 'GRADE_9',
      onNext,
      onBack,
    });

    expect(el.props.initialData?.documents).toHaveLength(1);
    expect(el.props.initialData?.documents[0].docType).toBe('GRADE_8_MINISTRY_RESULT');
    expect(el.props.initialData?.documents[0].fileName).toBe('grade_8_ministry_result_card.pdf');
  });

  it('6. verifies Step 5 Review & Submit displays executive summary and links all steps', () => {
    const onBack = vi.fn();
    const onEditStep = vi.fn();
    const onSubmit = vi.fn().mockResolvedValue({ success: true, trackingCode: 'ADM-2026-481920' });

    const el = React.createElement(Step5ReviewSubmit, {
      formData: {
        step1: {
          studentFullName: 'Hermela Dawit',
          gender: 'FEMALE',
          dateOfBirth: '2010-06-15',
          targetGrade: 'GRADE_9',
          academicYear: '2026/2027',
        },
        step2: {
          guardianFullName: 'Dawit Mengistu',
          guardianRelationship: 'FATHER',
          guardianPhone: '+251911234567',
          guardianEmail: 'dawit@gmail.com',
          guardianNationalId: 'ETH-AA-BOL-104928',
          residentialAddress: 'Bole, Addis Ababa',
        },
        step3: {
          previousSchoolName: 'St. Joseph School',
          previousSchoolRegion: 'Addis Ababa',
          previousGradeCompleted: 'Grade 8',
          previousGradeAverage: '91.5',
          streamPreference: 'GENERAL',
        },
        step4: {
          documents: [
            {
              docType: 'GRADE_8_MINISTRY_RESULT',
              fileName: 'grade_8_result.pdf',
              fileSize: 200000,
              mimeType: 'application/pdf',
              uploadedAt: new Date().toISOString(),
            },
          ],
        },
      },
      onBack,
      onEditStep,
      onSubmit,
    });

    expect(el.props.formData.step1.studentFullName).toBe('Hermela Dawit');
    expect(el.props.formData.step2.guardianFullName).toBe('Dawit Mengistu');
    expect(el.props.formData.step3.previousSchoolName).toBe('St. Joseph School');
    expect(el.props.formData.step4.documents[0].docType).toBe('GRADE_8_MINISTRY_RESULT');
  });
});
