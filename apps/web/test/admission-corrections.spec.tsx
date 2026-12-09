import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Step1PersonalInfo } from '@/components/admission/step1-personal-info';
import { Step2GuardianInfo } from '@/components/admission/step2-guardian-info';
import { Step3AcademicInfo } from '@/components/admission/step3-academic-info';

/** Admission corrections (Parts 12–19) on the public application steps. */
describe('admission application steps', () => {
  it('Step 1 is English only and requires the student email and Ethiopian phone', () => {
    const html = renderToStaticMarkup(React.createElement(Step1PersonalInfo, { onNext: () => undefined }));
    expect(html).not.toContain('Amharic');
    expect(html).not.toContain('ወንድ');
    expect(html).not.toContain('(Optional)');
    expect(html).toContain('Student Email Address');
    expect(html).toContain('+251');
    // High school grades only.
    expect(html).not.toContain('Grade 8 (');
    expect(html).toContain('Grade 9');
  });

  it('Step 2 asks for the guardian ID document instead of a typed ID number', () => {
    const html = renderToStaticMarkup(
      React.createElement(Step2GuardianInfo, { onNext: () => undefined, onBack: () => undefined }),
    );
    expect(html).not.toContain('ETH-AA-BOL-123456');
    expect(html).not.toContain('National ID (FIDA) / Kebele ID Number');
    expect(html).toContain('Guardian ID Document');
    expect(html).not.toContain('አባት');
    expect(html).toContain('+251');
  });

  it('Step 3 chooses the previous school by level and fixes the last grade completed', () => {
    const g9 = renderToStaticMarkup(
      React.createElement(Step3AcademicInfo, { targetGrade: 'GRADE_9', onNext: () => undefined, onBack: () => undefined }),
    );
    expect(g9).toContain('Previous Primary / Junior School');
    expect(g9).not.toContain('Grade 7');
    const g11 = renderToStaticMarkup(
      React.createElement(Step3AcademicInfo, { targetGrade: 'GRADE_11', onNext: () => undefined, onBack: () => undefined }),
    );
    expect(g11).toContain('Previous High School');
    expect(g11).toContain('Grade 10 Completed');
  });
});
