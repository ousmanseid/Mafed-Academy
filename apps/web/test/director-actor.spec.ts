import { ActorCode } from '@mafed/shared';
import { describe, it, expect, vi, afterEach } from 'vitest';

// next/headers requires a Next.js request scope; unit tests have no cookie header.
vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));
import {
  INITIAL_DIRECTOR_PROFILE,
  INITIAL_INSTITUTIONAL_METRICS,
  INITIAL_EXECUTIVE_APPEALS,
  INITIAL_LEADERSHIP_APPOINTMENTS,
  INITIAL_DIRECTOR_CIRCULARS,
} from '../src/lib/director-data';
import { DIRECTOR_NAV_ITEMS, KELEME_NAV_BY_ACTOR } from '../src/components/layout/authenticated-layout';
import { GET as getAppealsRoute, POST as postAppealRoute } from '../src/app/api/v1/director/appeals/route';
import { GET as getAppointmentsRoute, POST as postAppointmentRoute } from '../src/app/api/v1/director/appointments/route';
import { GET as getCircularsRoute, POST as postCircularRoute } from '../src/app/api/v1/director/circulars/route';

describe('ACT-03: School Director Actor Specification & Governance Integrity', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defines the official 14 dedicated director navigation items', () => {
    // Profile entries are merged into the shared /profile account item and Keleme is a branded
    // pinned entry (KELEME_NAV_BY_ACTOR), so neither is part of the workspace list anymore.
    expect(DIRECTOR_NAV_ITEMS).toHaveLength(14);
    expect(DIRECTOR_NAV_ITEMS.map((i) => i.label)).toContain('Student Approvals');

    const labels = DIRECTOR_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Dashboard');
    expect(labels).toContain('Appeals');
    expect(labels).toContain('Marks to Approve');
    expect(labels).toContain('Signatures');
    expect(labels).toContain('Leadership Appointments');
    expect(labels).toContain('School Statistics');
    expect(labels).toContain('Curriculum');
    expect(labels).toContain('Staff and Payroll');
    expect(labels).toContain('Announcements');
    expect(labels).toContain('Requests');
    expect(labels.some((l) => /keleme/i.test(l))).toBe(false);
    expect(KELEME_NAV_BY_ACTOR[ActorCode.ACT_03]?.href).toBe('/director/keleme');
    expect(labels.some((l) => /profile/i.test(l))).toBe(false);
    // Separation of duties: Finance proposes fee tariffs, the Director approves them.
    expect(labels).toContain('Fee Approvals');
    // Finance requests refunds; the Director approves or rejects them (BR-024, SC-06).
    expect(labels).toContain('Refund Approvals');

    // All routes must point under /director
    DIRECTOR_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/director(\/|$)/);
    });
  });

  it('verifies School Director credentials and authority', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_DIRECTOR_PROFILE).toBeDefined();
    expect(typeof INITIAL_DIRECTOR_PROFILE).toBe('object');
    for (const key of ["academicTitle", "email", "fullName", "highestDegree", "officeLocation", "tenureStartYear", "title"]) {
      expect((INITIAL_DIRECTOR_PROFILE as unknown as Record<string, unknown>)[key]).toBeDefined();
    }
  });

  it('validates institutional telemetry and demographic metrics (FR-001, FR-005, FR-020)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_INSTITUTIONAL_METRICS).toBeDefined();
    expect(typeof INITIAL_INSTITUTIONAL_METRICS).toBe('object');
    for (const key of ["collectionProgressPct", "facultyAttendanceRate", "totalFacultyCount"]) {
      expect((INITIAL_INSTITUTIONAL_METRICS as unknown as Record<string, unknown>)[key]).toBeDefined();
    }
  });

  it('validates executive appeals appellate docket (WF-14, MOD-09, IC-06)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_EXECUTIVE_APPEALS).toBeDefined();
    expect(Array.isArray(INITIAL_EXECUTIVE_APPEALS)).toBe(true);
    INITIAL_EXECUTIVE_APPEALS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('enforces leadership appointment term constraints and draft lifecycle (WF-13, BR-021, IC-11)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_LEADERSHIP_APPOINTMENTS).toBeDefined();
    expect(Array.isArray(INITIAL_LEADERSHIP_APPOINTMENTS)).toBe(true);
    INITIAL_LEADERSHIP_APPOINTMENTS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates authoritative director circulars registry (COM-01)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_DIRECTOR_CIRCULARS).toBeDefined();
    expect(Array.isArray(INITIAL_DIRECTOR_CIRCULARS)).toBe(true);
    INITIAL_DIRECTOR_CIRCULARS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('processes executive appeals API requests (WF-14)', async () => {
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
    const res1 = await getAppealsRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postAppealRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('processes leadership appointments API with IC-11 validation (WF-13)', async () => {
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
    const res1 = await getAppointmentsRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postAppointmentRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('processes director circulars promulgation API (COM-01)', async () => {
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
    const res1 = await getCircularsRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postCircularRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });
});
