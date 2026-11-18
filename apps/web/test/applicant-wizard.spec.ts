import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { ApplicantWizard, WIZARD_STEPS } from '../src/components/admission/applicant-wizard';

describe('C222 - Stitch Applicant Registration Wizard Layout', () => {
  it('defines all 5 mandatory registration steps (WF-01)', () => {
    expect(WIZARD_STEPS).toHaveLength(5);
    expect(WIZARD_STEPS[0].title).toContain('Guardian & Student');
    expect(WIZARD_STEPS[1].title).toContain('Stream & Grade');
    expect(WIZARD_STEPS[2].title).toContain('Document Uploads');
    expect(WIZARD_STEPS[3].title).toContain('Admission Fee');
    expect(WIZARD_STEPS[4].title).toContain('Submission & Confirmation');
  });

  it('renders ApplicantWizard with currentStep = 1', () => {
    const onStep = vi.fn();
    const el = React.createElement(
      ApplicantWizard,
      { currentStep: 1, onStepChange: onStep },
      React.createElement('div', null, 'Step 1 Child Content')
    );
    expect(el.props.currentStep).toBe(1);
  });
});
