import { describe, it, expect } from 'vitest';
import {
  INITIAL_ADMISSIONS_OFFICER_PROFILE,
  INITIAL_ADMISSION_CAMPAIGNS,
  INITIAL_APPLICANT_DOSSIERS,
  INITIAL_DOCUMENT_VERIFICATIONS,
  INITIAL_ENTRANCE_EXAMS,
  INITIAL_TRANSFER_CLEARANCES,
  INITIAL_ADMISSIONS_METRICS,
} from '../src/lib/admissions-data';
import { ADMISSIONS_NAV_ITEMS } from '../src/components/layout/authenticated-layout';
import { GET as getApplicantsRoute, POST as postApplicantRoute } from '../src/app/api/v1/admissions/applicants/route';
import { POST as postVerifyDocRoute } from '../src/app/api/v1/admissions/documents/verify/route';
import { POST as postDecisionRoute } from '../src/app/api/v1/admissions/decisions/route';

describe('ACT-05: Admissions Officer Actor Specification & Intake Governance', () => {
  it('defines the official 10 dedicated admissions navigation items', () => {
    expect(ADMISSIONS_NAV_ITEMS).toHaveLength(10);

    const labels = ADMISSIONS_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Overview Console');
    expect(labels).toContain('Campaign Operations');
    expect(labels).toContain('Applicant Intake Queue');
    expect(labels).toContain('Document Verification');
    expect(labels).toContain('Entrance Examinations');
    expect(labels).toContain('Transfer Clearances');
    expect(labels).toContain('Decisions & Offers');
    expect(labels).toContain('Applicant Inquiries');
    expect(labels).toContain('Keleme Intake Advisor');
    expect(labels).toContain('Admissions Profile');

    // All routes must point under /admissions
    ADMISSIONS_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/admissions(\/|$)/);
    });
  });

  it('verifies Admissions Officer Biruk Worku Tesfaye credentials and authority boundary', () => {
    expect(INITIAL_ADMISSIONS_OFFICER_PROFILE.fullName).toBe('Biruk Worku Tesfaye');
    expect(INITIAL_ADMISSIONS_OFFICER_PROFILE.staffId).toBe('STF-ADM-0052');
    expect(INITIAL_ADMISSIONS_OFFICER_PROFILE.email).toBe('admissions@mafed.edu.et');
    expect(INITIAL_ADMISSIONS_OFFICER_PROFILE.roleTitle).toContain('Admissions Officer');
    expect(INITIAL_ADMISSIONS_OFFICER_PROFILE.officeLocation).toContain('Bole Campus (HQ)');
    expect(INITIAL_ADMISSIONS_OFFICER_PROFILE.activeCampaignRef).toBe('CMP-2026-FALL');
  });

  it('enforces campaign capacity and Director policy approval governance (C-23, REQ-ADM-01)', () => {
    expect(INITIAL_ADMISSION_CAMPAIGNS.length).toBeGreaterThanOrEqual(2);

    const mainCampaign = INITIAL_ADMISSION_CAMPAIGNS.find((c) => c.status === 'Active');
    expect(mainCampaign).toBeDefined();
    expect(mainCampaign?.totalSeatCapacity).toBe(250);
    expect(mainCampaign?.directorApprovedBy).toBe('Dr. Girma Haile Mekonnen'); // C-23 rule
    expect(mainCampaign?.targetGrades).toContain('Grade 9');
    expect(mainCampaign?.targetGrades).toContain('Grade 11 (STEM)');
  });

  it('validates applicant dossiers and multi-pathway intake integrity (WF-01, UC-05..UC-09)', () => {
    expect(INITIAL_APPLICANT_DOSSIERS.length).toBeGreaterThanOrEqual(7);

    INITIAL_APPLICANT_DOSSIERS.forEach((app) => {
      expect(app.applicationNumber).toMatch(/^ADM-2026-\d{6}$/);
      expect(app.parentPhone).toMatch(/^\+251/);
      expect(['New', 'Transfer']).toContain(app.pathway);
    });

    const transferApplicant = INITIAL_APPLICANT_DOSSIERS.find((a) => a.pathway === 'Transfer');
    expect(transferApplicant).toBeDefined();
    expect(transferApplicant?.previousSchool).toBeDefined();

    const offerExtended = INITIAL_APPLICANT_DOSSIERS.find((a) => a.status === 'OfferExtended');
    expect(offerExtended).toBeDefined();
    expect(offerExtended?.documentsVerified).toBe(true);

    const incomplete = INITIAL_APPLICANT_DOSSIERS.find((a) => a.status === 'DocumentsIncomplete');
    expect(incomplete).toBeDefined();
    expect(incomplete?.documentsVerified).toBe(false);
  });

  it('validates document authenticity audit and advisory rule checks (UC-06, BR-031)', () => {
    expect(INITIAL_DOCUMENT_VERIFICATIONS.length).toBeGreaterThanOrEqual(4);

    INITIAL_DOCUMENT_VERIFICATIONS.forEach((doc) => {
      expect(doc.fileName.length).toBeGreaterThan(4);
      expect(doc.fileSizeKb).toBeGreaterThan(100);
      expect(['Pending', 'Verified', 'Rejected']).toContain(doc.status);
    });

    const advisoryFlagged = INITIAL_DOCUMENT_VERIFICATIONS.find((d) => d.advisoryRuleFlag);
    expect(advisoryFlagged).toBeDefined(); // BR-031 rule checks

    const rejectedDoc = INITIAL_DOCUMENT_VERIFICATIONS.find((d) => d.status === 'Rejected');
    expect(rejectedDoc).toBeDefined();
    expect(rejectedDoc?.rejectionReason).toBeDefined(); // Mandatory reason
  });

  it('validates transfer admission clearances and MoE verification codes (WF-02, UC-10, BR-010)', () => {
    expect(INITIAL_TRANSFER_CLEARANCES.length).toBeGreaterThanOrEqual(3);

    INITIAL_TRANSFER_CLEARANCES.forEach((tr) => {
      expect(tr.transferRecordRef).toMatch(/^TR-2026-\d{3}$/);
      expect(tr.priorSchoolName).toBeDefined();
      expect(tr.moeTransferVerificationCode).toMatch(/^MOE-TR-AA-2026-\d{4}$/);
    });

    const verifiedTransfer = INITIAL_TRANSFER_CLEARANCES.find((tr) => tr.status === 'Clearance Verified');
    expect(verifiedTransfer).toBeDefined();
    expect(verifiedTransfer?.verifiedByOfficer).toBe('Biruk Worku Tesfaye');
  });

  it('processes applicant intake API requests (WF-01)', async () => {
    // GET
    const getRes = await getApplicantsRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.total).toBeGreaterThanOrEqual(7);

    // POST New Applicant
    const req = new Request('http://localhost:3000/api/v1/admissions/applicants', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Mahlet Haile Alemayehu',
        gradeTarget: 'Grade 9',
        streamTarget: 'Foundation Secondary',
        pathway: 'New',
        parentName: 'Haile Alemayehu',
        parentPhone: '+251 91 999 8888',
        parentEmail: 'haile.a@gmail.com',
      }),
    });

    const postRes = await postApplicantRoute(req);
    const postData = await postRes.json();
    expect(postData.success).toBe(true);
    expect(postData.data.applicationNumber).toMatch(/^ADM-2026-\d{6}$/);
    expect(postData.data.fullName).toBe('Mahlet Haile Alemayehu');
  });

  it('processes document verification API with mandatory rejection reason (UC-06)', async () => {
    // POST Verify
    const verifyReq = new Request('http://localhost:3000/api/v1/admissions/documents/verify', {
      method: 'POST',
      body: JSON.stringify({
        docId: 'doc-03',
        decision: 'Verified',
      }),
    });
    const verRes = await postVerifyDocRoute(verifyReq);
    const verData = await verRes.json();
    expect(verData.success).toBe(true);
    expect(verData.data.status).toBe('Verified');

    // POST Reject with Missing Reason -> Must Fail (UC-06)
    const invalidRejectReq = new Request('http://localhost:3000/api/v1/admissions/documents/verify', {
      method: 'POST',
      body: JSON.stringify({
        docId: 'doc-03',
        decision: 'Rejected',
        // Missing rejectionReason
      }),
    });
    const invRes = await postVerifyDocRoute(invalidRejectReq);
    const invData = await invRes.json();
    expect(invData.success).toBe(false);
    expect(invData.message).toContain('Mandatory rejection reason required');
  });

  it('processes admission decisions API enforcing UAT-01 mandatory rejection reason', async () => {
    // POST Accept -> Offers Extended (IC-10)
    const acceptReq = new Request('http://localhost:3000/api/v1/admissions/decisions', {
      method: 'POST',
      body: JSON.stringify({
        applicantId: 'app-04',
        outcome: 'Accepted',
      }),
    });
    const accRes = await postDecisionRoute(acceptReq);
    const accData = await accRes.json();
    expect(accData.success).toBe(true);
    expect(accData.data.status).toBe('OfferExtended');

    // POST Reject without reason -> Must Fail (UAT-01)
    const invalidRejectReq = new Request('http://localhost:3000/api/v1/admissions/decisions', {
      method: 'POST',
      body: JSON.stringify({
        applicantId: 'app-05',
        outcome: 'Rejected',
        // Missing decisionReason
      }),
    });
    const invRes = await postDecisionRoute(invalidRejectReq);
    const invData = await invRes.json();
    expect(invData.success).toBe(false);
    expect(invData.message).toContain('Mandatory Rule UAT-01');

    // POST Reject with reason -> Must Succeed
    const validRejectReq = new Request('http://localhost:3000/api/v1/admissions/decisions', {
      method: 'POST',
      body: JSON.stringify({
        applicantId: 'app-05',
        outcome: 'Rejected',
        decisionReason: 'Prerequisite primary school leaving credentials not supplied within deadline.',
      }),
    });
    const valRes = await postDecisionRoute(validRejectReq);
    const valData = await valRes.json();
    expect(valData.success).toBe(true);
    expect(valData.data.status).toBe('Rejected');
    expect(valData.data.decisionReason).toContain('Prerequisite primary school');
  });
});
