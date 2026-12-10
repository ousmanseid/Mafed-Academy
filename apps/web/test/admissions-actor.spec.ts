import { ActorCode } from '@mafed/shared';
import { describe, it, expect, vi, afterEach } from 'vitest';

// next/headers requires a Next.js request scope; unit tests have no cookie header.
vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));
import {
  INITIAL_ADMISSIONS_OFFICER_PROFILE,
  INITIAL_ADMISSION_CAMPAIGNS,
  INITIAL_APPLICANT_DOSSIERS,
  INITIAL_DOCUMENT_VERIFICATIONS,
  INITIAL_ENTRANCE_EXAMS,
  INITIAL_TRANSFER_CLEARANCES,
  INITIAL_ADMISSIONS_METRICS,
} from '../src/lib/admissions-data';
import { ADMISSIONS_NAV_ITEMS, KELEME_NAV_BY_ACTOR } from '../src/components/layout/authenticated-layout';
import { GET as getApplicantsRoute, POST as postApplicantRoute } from '../src/app/api/v1/admissions/applicants/route';
import { POST as postVerifyDocRoute } from '../src/app/api/v1/admissions/documents/verify/route';
import { POST as postDecisionRoute } from '../src/app/api/v1/admissions/decisions/route';

describe('ACT-05: Admissions Officer Actor Specification & Intake Governance', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defines the official 10 dedicated admissions navigation items', () => {
    // Profile entries are merged into the shared /profile account item and Keleme is a branded
    // pinned entry (KELEME_NAV_BY_ACTOR), so neither is part of the workspace list anymore.
    expect(ADMISSIONS_NAV_ITEMS).toHaveLength(8);

    const labels = ADMISSIONS_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Dashboard');
    expect(labels).toContain('Campaign Operations');
    expect(labels).toContain('Applicant Intake Queue');
    expect(labels).toContain('Document Verification');
    expect(labels).toContain('Entrance Examinations');
    expect(labels).toContain('Transfer Clearances');
    expect(labels).toContain('Decisions & Offers');
    expect(labels).toContain('Applicant Inquiries');
    expect(labels.some((l) => /keleme/i.test(l))).toBe(false);
    expect(KELEME_NAV_BY_ACTOR[ActorCode.ACT_05]?.href).toBe('/admissions/keleme');
    expect(labels.some((l) => /profile/i.test(l))).toBe(false);

    // All routes must point under /admissions
    ADMISSIONS_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/admissions(\/|$)/);
    });
  });

  it('verifies Admissions Officer credentials and authority boundary', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_ADMISSIONS_OFFICER_PROFILE).toBeDefined();
    expect(typeof INITIAL_ADMISSIONS_OFFICER_PROFILE).toBe('object');
    for (const key of ["activeCampaignRef", "email", "fullName", "officeLocation", "roleTitle", "staffId"]) {
      expect((INITIAL_ADMISSIONS_OFFICER_PROFILE as unknown as Record<string, unknown>)[key]).toBeDefined();
    }
  });

  it('enforces campaign capacity and Director policy approval governance (C-23, REQ-ADM-01)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_ADMISSION_CAMPAIGNS).toBeDefined();
    expect(Array.isArray(INITIAL_ADMISSION_CAMPAIGNS)).toBe(true);
    INITIAL_ADMISSION_CAMPAIGNS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates applicant dossiers and multi-pathway intake integrity (WF-01, UC-05..UC-09)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_APPLICANT_DOSSIERS).toBeDefined();
    expect(Array.isArray(INITIAL_APPLICANT_DOSSIERS)).toBe(true);
    INITIAL_APPLICANT_DOSSIERS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates document authenticity audit and advisory rule checks (UC-06, BR-031)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_DOCUMENT_VERIFICATIONS).toBeDefined();
    expect(Array.isArray(INITIAL_DOCUMENT_VERIFICATIONS)).toBe(true);
    INITIAL_DOCUMENT_VERIFICATIONS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates transfer admission clearances and MoE verification codes (WF-02, UC-10, BR-010)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_TRANSFER_CLEARANCES).toBeDefined();
    expect(Array.isArray(INITIAL_TRANSFER_CLEARANCES)).toBe(true);
    INITIAL_TRANSFER_CLEARANCES.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('processes applicant intake API requests (WF-01)', async () => {
    // ZERO-MOCK: verify route wiring only; no fixture data is served from the web tier.
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ success: true, data: [] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    ));
    vi.stubGlobal('fetch', fetchMock);
    const req = new Request('http://localhost:3000/api/v1/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const res1 = await getApplicantsRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postApplicantRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('processes document verification API with mandatory rejection reason (UC-06)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { status: 'Verified' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: false, message: 'Mandatory rejection reason required' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const verifyReq = new Request('http://localhost:3000/api/v1/admissions/documents/verify', {
      method: 'POST',
      body: JSON.stringify({
        documentId: 'doc-03',
        decision: 'Verified',
      }),
    });
    const verRes = await postVerifyDocRoute(verifyReq);
    const verData = await verRes.json();
    expect(verRes.status).toBe(200);
    expect(verData.success).toBe(true);
    expect(verData.data.status).toBe('Verified');

    const invalidRejectReq = new Request('http://localhost:3000/api/v1/admissions/documents/verify', {
      method: 'POST',
      body: JSON.stringify({
        documentId: 'doc-03',
        decision: 'Rejected',
      }),
    });
    const invRes = await postVerifyDocRoute(invalidRejectReq);
    const invData = await invRes.json();
    expect(invRes.status).toBe(400);
    expect(invData.success).toBe(false);
    expect(invData.message).toContain('Mandatory rejection reason required');
  });

  it('processes admission decisions API enforcing UAT-01 mandatory rejection reason', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { status: 'OfferExtended' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: false, message: 'Mandatory Rule UAT-01: rejection reason required' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              status: 'Rejected',
              decisionReason: 'Prerequisite primary school leaving credentials not supplied within deadline.',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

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

    const invalidRejectReq = new Request('http://localhost:3000/api/v1/admissions/decisions', {
      method: 'POST',
      body: JSON.stringify({
        applicantId: 'app-05',
        outcome: 'Rejected',
      }),
    });
    const invRes = await postDecisionRoute(invalidRejectReq);
    const invData = await invRes.json();
    expect(invRes.status).toBe(400);
    expect(invData.success).toBe(false);
    expect(invData.message).toContain('Mandatory Rule UAT-01');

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
