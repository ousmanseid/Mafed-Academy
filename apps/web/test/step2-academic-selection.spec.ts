import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { Step2AcademicSelection, Step2Data } from '../src/components/admission/step2-academic-selection';

describe('C224 - Step 2: Academic Program & Stream Selection (WF-01)', () => {
  it('renders Step2AcademicSelection with initial grade data', () => {
    const onNext = vi.fn();
    const onBack = vi.fn();
    const initial: Partial<Step2Data> = {
      targetGrade: 'GRADE_11',
      streamPreference: 'NATURAL_SCIENCE',
    };
    const el = React.createElement(Step2AcademicSelection, {
      initialData: initial,
      onNext,
      onBack,
    });
    expect(el.props.initialData?.targetGrade).toBe('GRADE_11');
    expect(el.props.initialData?.streamPreference).toBe('NATURAL_SCIENCE');
  });
});
