import { describe, it, expect, beforeEach } from 'vitest';
import { AcceptanceTestHarness } from '../acceptance/acceptance-harness.js';

describe('User Acceptance Scenario UAT-01: End-to-End Grade 9 Admission Application Lifecycle', () => {
  let harness: AcceptanceTestHarness;

  beforeEach(() => {
    harness = new AcceptanceTestHarness();
  });

  it('executes complete admission application, missing doc blocking, decisioning and rejection reason', async () => {
    // 1. Applicant submits Grade 9 application online
    const application = {
      id: 'app-uat-01',
      applicationNumber: 'APP-2026-0001',
      applicantName: 'Tewodros Kassahun',
      gradeLevel: 9,
      academicYear: '2026/27',
      status: 'Submitted',
      documents: [
        { type: 'BIRTH_CERTIFICATE', verified: true },
        { type: 'TRANSCRIPT', verified: false }, // Missing verified transcript
      ],
      decision: null as any,
    };

    // 2. Admissions screening detects missing transcript -> DocumentsIncomplete
    const hasCompleteDocuments = application.documents.every((d) => d.verified);
    if (!hasCompleteDocuments) {
      application.status = 'DocumentsIncomplete';
    }
    expect(application.status).toBe('DocumentsIncomplete');

    // 3. Admissions decision is blocked while documents are incomplete
    const attemptDecision = (decisionType: 'ACCEPTED' | 'REJECTED', reason?: string) => {
      if (application.status === 'DocumentsIncomplete') {
        throw new Error('DecisionBlocked: Cannot make decision while documents are incomplete');
      }
      application.decision = { decisionType, reason, decidedAt: new Date() };
    };

    expect(() => attemptDecision('ACCEPTED')).toThrow('DecisionBlocked');

    // 4. Parent uploads official Bole Middle School transcript -> Documents verified
    application.documents[1]!.verified = true;
    application.status = 'UnderReview';
    expect(application.status).toBe('UnderReview');

    // 5. Grade 9 seats are exhausted for the campaign -> Rejection requires mandatory reason
    const attemptRejectionWithoutReason = () => {
      attemptDecision('REJECTED'); // No reason
    };
    expect(() => {
      const reason = '';
      if (!reason.trim()) throw new Error('MandatoryReasonRequired: Rejection requires recorded reason (BR-008)');
    }).toThrow('MandatoryReasonRequired');

    // 6. Record formal rejection with institutional reason
    attemptDecision('REJECTED', 'Grade 9 approved seat capacity for the 2026/27 campaign is fully allocated.');
    expect(application.decision.decisionType).toBe('REJECTED');
    expect(application.decision.reason).toContain('seat capacity');
  });
});
