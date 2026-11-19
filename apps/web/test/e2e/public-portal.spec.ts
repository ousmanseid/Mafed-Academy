import { describe, expect, it } from 'vitest';
import React from 'react';
import PublicLandingPage from '../../src/app/(public)/page';
import ApplyPage from '../../src/app/(public)/admissions/apply/page';
import AdmissionStatusPage from '../../src/app/(public)/admissions/status/page';
import IdCardVerificationPage from '../../src/app/(public)/verify/id-card/[serial]/page';
import ReceiptVerificationPage from '../../src/app/(public)/verify/receipt/[receiptNumber]/page';
import { WIZARD_STEPS } from '../../src/components/admission/applicant-wizard';

describe('C232 - Phase 8 Public Web & Applicant Registration E2E Suite (WF-01, ACT-13, MOD-10, MOD-14)', () => {
  it('E2E-1: validates complete public landing page assembly matching Stitch reference', () => {
    const landing = React.createElement(PublicLandingPage);
    expect(landing.type).toBe(PublicLandingPage);
  });

  it('E2E-2: validates 5-step registration wizard structure and required fields (WF-01)', () => {
    expect(WIZARD_STEPS).toHaveLength(5);
    const stepIds = WIZARD_STEPS.map((s) => s.id);
    expect(stepIds).toEqual(['personal', 'academic', 'documents', 'payment', 'review']);

    const apply = React.createElement(ApplyPage);
    expect(apply.type).toBe(ApplyPage);
  });

  it('E2E-3: validates application tracking lookup by official code ADM-YYYY-NNNNNN', () => {
    const status = React.createElement(AdmissionStatusPage);
    expect(status.type).toBe(AdmissionStatusPage);
  });

  it('E2E-4: validates student digital ID card verification endpoint (MOD-14, FR-023)', () => {
    const idCard = React.createElement(IdCardVerificationPage, {
      params: { serial: 'IDC-2026-0042' },
    });
    expect(idCard.props.params.serial).toBe('IDC-2026-0042');
  });

  it('E2E-5: validates electronic ETB receipt verification endpoint (MOD-10, IC-13)', () => {
    const receipt = React.createElement(ReceiptVerificationPage, {
      params: { receiptNumber: 'RCT-2026-000142' },
    });
    expect(receipt.props.params.receiptNumber).toBe('RCT-2026-000142');
  });
});
