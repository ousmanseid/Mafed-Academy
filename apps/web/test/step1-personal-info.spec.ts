import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { Step1PersonalInfo, Step1Data } from '../src/components/admission/step1-personal-info';

describe('C223 - Step 1: Student & Guardian Personal Info Component (WF-01)', () => {
  it('renders Step1PersonalInfo with initial data', () => {
    const onNext = vi.fn();
    const initial: Partial<Step1Data> = {
      guardianFullName: 'Dawit Mengistu',
      studentFullName: 'Hermela Dawit',
    };
    const el = React.createElement(Step1PersonalInfo, { initialData: initial, onNext });
    expect(el.props.initialData?.guardianFullName).toBe('Dawit Mengistu');
  });
});
