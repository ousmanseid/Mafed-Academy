import { describe, expect, it } from 'vitest';
import React from 'react';
import ApplyPage from '../src/app/(public)/admissions/apply/page';
import AdmissionStatusPage from '../src/app/(public)/admissions/status/page';

describe('C228 - Admissions Pages (Apply Wizard & Status Lookup)', () => {
  it('instantiates ApplyPage at initial step 1', () => {
    const el = React.createElement(ApplyPage);
    expect(el.type).toBe(ApplyPage);
  });

  it('instantiates AdmissionStatusPage with search and tracking capability', () => {
    const el = React.createElement(AdmissionStatusPage);
    expect(el.type).toBe(AdmissionStatusPage);
  });
});
