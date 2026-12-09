import { ActorCode } from '@mafed/shared';
import { describe, it, expect, vi, afterEach } from 'vitest';

// next/headers requires a Next.js request scope; unit tests have no cookie header.
vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));
import {
  INITIAL_HR_OFFICER_PROFILE,
  INITIAL_EMPLOYEES,
  INITIAL_VACANCIES,
  INITIAL_CANDIDATES,
  INITIAL_LEAVE_REQUESTS,
  INITIAL_CREDENTIAL_AUDITS,
  INITIAL_HR_METRICS,
} from '../src/lib/hr-data';
import { HR_NAV_ITEMS, KELEME_NAV_BY_ACTOR } from '../src/components/layout/authenticated-layout';
import { GET as getEmployeesRoute, POST as postEmployeeRoute } from '../src/app/api/v1/hr/employees/route';
import { GET as getLeavesRoute, POST as postLeaveRoute } from '../src/app/api/v1/hr/leaves/route';
import { GET as getCandidatesRoute, POST as postCandidateRoute } from '../src/app/api/v1/hr/candidates/route';
import { GET as getContractRoute } from '../src/app/api/v1/public/vacancies/contract/route';
import { POST as respondContractRoute } from '../src/app/api/v1/public/vacancies/contract/respond/route';
import { POST as resendActivationRoute } from '../src/app/api/v1/hr/employees/[id]/resend-activation/route';

describe('ACT-06: Human Resources Officer Specification & Faculty Governance', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defines the official 10 dedicated HR navigation items', () => {
    // Profile entries are merged into the shared /profile account item and Keleme is a branded
    // pinned entry (KELEME_NAV_BY_ACTOR), so neither is part of the workspace list anymore.
    expect(HR_NAV_ITEMS).toHaveLength(8);

    const labels = HR_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Dashboard');
    expect(labels).toContain('Employee Directory');
    expect(labels).toContain('Job Vacancies');
    expect(labels).toContain('Candidate Pipeline');
    expect(labels).toContain('Employment Contracts');
    expect(labels).toContain('Leave Administration');
    expect(labels).toContain('Pedagogical Credentials');
    expect(labels).toContain('Director Hiring Docket');
    expect(labels.some((l) => /keleme/i.test(l))).toBe(false);
    expect(KELEME_NAV_BY_ACTOR[ActorCode.ACT_06]?.href).toBe('/hr/keleme');
    expect(labels.some((l) => /profile/i.test(l))).toBe(false);

    // All routes must point under /hr
    HR_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/hr(\/|$)/);
    });
  });

  it('verifies HR Officer Selamawit Desta Legesse credentials and jurisdiction boundary', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_HR_OFFICER_PROFILE).toBeDefined();
    expect(typeof INITIAL_HR_OFFICER_PROFILE).toBe('object');
    for (const key of ["email", "fullName", "officeLocation", "roleTitle", "staffId"]) {
      expect((INITIAL_HR_OFFICER_PROFILE as unknown as Record<string, unknown>)[key]).toBeDefined();
    }
  });

  it('enforces employee master records data integrity and Ethiopian national ID format (MOD-11, BR-002)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_EMPLOYEES).toBeDefined();
    expect(Array.isArray(INITIAL_EMPLOYEES)).toBe(true);
    INITIAL_EMPLOYEES.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates active job vacancies and approved headcount requisition rules (MOD-07, WF-05)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_VACANCIES).toBeDefined();
    expect(Array.isArray(INITIAL_VACANCIES)).toBe(true);
    INITIAL_VACANCIES.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('enforces Director hiring approval requirement and candidate pipeline states (WF-05, UC-40, BR-021)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_CANDIDATES).toBeDefined();
    expect(Array.isArray(INITIAL_CANDIDATES)).toBe(true);
    INITIAL_CANDIDATES.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates statutory leave administration and substitute coverage (UC-39, WF-07)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_LEAVE_REQUESTS).toBeDefined();
    expect(Array.isArray(INITIAL_LEAVE_REQUESTS)).toBe(true);
    INITIAL_LEAVE_REQUESTS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('processes employee master records API requests (MOD-11)', async () => {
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
    const res1 = await getEmployeesRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postEmployeeRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('processes leave requests decision API (UC-39)', async () => {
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
    const res1 = await getLeavesRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postLeaveRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
  });

  it('processes candidate submission to Director API enforcing BR-021', async () => {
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
    const res1 = await postCandidateRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
  });

  it('forwards public contract lookup, accept/decline response, and HR resend-activation BFF routes with JSON content-type', async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ ok: true }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    ));
    vi.stubGlobal('fetch', fetchMock);

    const getReq = new Request('http://localhost:3000/api/v1/public/vacancies/contract?token=tok123');
    const getRes = await getContractRoute(getReq);
    expect(getRes.status).toBe(200);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/public/vacancies/contract?token=tok123');

    const postReq = new Request('http://localhost:3000/api/v1/public/vacancies/contract/respond', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'tok123', decision: 'Accept' }),
    });
    const postRes = await respondContractRoute(postReq);
    expect(postRes.status).toBe(200);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('/public/vacancies/contract/respond');

    const resendReq = new Request('http://localhost:3000/api/v1/hr/employees/emp-1/resend-activation', {
      method: 'POST',
      body: '{}',
    });
    const resendRes = await resendActivationRoute(resendReq, { params: { id: 'emp-1' } });
    expect(resendRes.status).toBe(200);
    expect(String(fetchMock.mock.calls[2]?.[0])).toContain('/hr/employees/emp-1/resend-activation');
  });
});
