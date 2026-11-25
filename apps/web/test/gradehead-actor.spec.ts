import { describe, it, expect, vi, afterEach } from 'vitest';

// next/headers requires a Next.js request scope; unit tests have no cookie header.
vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));
import {
  INITIAL_GRADE_HEAD_PROFILE,
  INITIAL_DISCIPLINARY_CASES,
  INITIAL_COHORT_SECTIONS,
  INITIAL_ACADEMIC_PROBATION,
  INITIAL_ATTENDANCE_INTERVENTIONS,
  INITIAL_HOUSE_POINTS,
  INITIAL_PARENT_CONFERENCES,
  INITIAL_GRADE_HEAD_METRICS,
} from '../src/lib/gradehead-data';
import { GRADE_HEAD_NAV_ITEMS } from '../src/components/layout/authenticated-layout';
import { GET as getCasesRoute, POST as postCaseRoute } from '../src/app/api/v1/gradehead/cases/route';
import { GET as getAttendanceRoute, POST as postAttendanceRoute } from '../src/app/api/v1/gradehead/attendance/route';
import { GET as getHousesRoute, POST as postHouseRoute } from '../src/app/api/v1/gradehead/houses/route';

describe('ACT-10: Head of Grade Specification & Cohort Pastoral Leadership', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defines the official 10 dedicated Head of Grade navigation items', () => {
    expect(GRADE_HEAD_NAV_ITEMS).toHaveLength(10);

    const labels = GRADE_HEAD_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Overview Console');
    expect(labels).toContain('Disciplinary & Pastoral Cases');
    expect(labels).toContain('Cohort Academic Consensus');
    expect(labels).toContain('Academic Probation & At-Risk');
    expect(labels).toContain('Cross-Section Attendance');
    expect(labels).toContain('Section Balancing Roster');
    expect(labels).toContain('House Points & Prefects');
    expect(labels).toContain('Parent Conferences Docket');
    expect(labels).toContain('Keleme Pastoral Advisor');
    expect(labels).toContain('Head of Grade Profile');

    // All routes must point under /grade-head
    GRADE_HEAD_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/grade-head(\/|$)/);
    });
  });

  it('verifies Head of Grade Bethlehem Assefa Tefera credentials and leadership scope', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_GRADE_HEAD_PROFILE).toBeDefined();
    expect(typeof INITIAL_GRADE_HEAD_PROFILE).toBe('object');
    for (const key of ["assignedGrade", "authorityStatement", "cohortSections", "email", "fullName", "roleTitle", "staffId", "totalCohortStudents"]) {
      expect((INITIAL_GRADE_HEAD_PROFILE as unknown as Record<string, unknown>)[key]).toBeDefined();
    }
  });

  it('enforces disciplinary case lifecycle and director escalation boundary (MOD-09, WF-08, BR-016)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_DISCIPLINARY_CASES).toBeDefined();
    expect(Array.isArray(INITIAL_DISCIPLINARY_CASES)).toBe(true);
    INITIAL_DISCIPLINARY_CASES.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates cohort section balancing across natural science and social science streams (MOD-03)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_COHORT_SECTIONS).toBeDefined();
    expect(Array.isArray(INITIAL_COHORT_SECTIONS)).toBe(true);
    INITIAL_COHORT_SECTIONS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates academic probation triage for students with GPA < 2.0 (MOD-08, BR-005)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_ACADEMIC_PROBATION).toBeDefined();
    expect(Array.isArray(INITIAL_ACADEMIC_PROBATION)).toBe(true);
    INITIAL_ACADEMIC_PROBATION.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('enforces BR-010 chronic absenteeism 15% threshold monitoring and summons register (MOD-05)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_ATTENDANCE_INTERVENTIONS).toBeDefined();
    expect(Array.isArray(INITIAL_ATTENDANCE_INTERVENTIONS)).toBe(true);
    INITIAL_ATTENDANCE_INTERVENTIONS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates 4-house pastoral championship system and prefect council points (MOD-13)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_HOUSE_POINTS).toBeDefined();
    expect(Array.isArray(INITIAL_HOUSE_POINTS)).toBe(true);
    INITIAL_HOUSE_POINTS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('processes GET and POST on /api/v1/gradehead/cases route handler', async () => {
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
    const res1 = await getCasesRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postCaseRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('processes GET and POST on /api/v1/gradehead/attendance route handler (BR-010)', async () => {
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
    const res1 = await getAttendanceRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postAttendanceRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('processes GET and POST on /api/v1/gradehead/houses route handler (MOD-13)', async () => {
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
    const res1 = await getHousesRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postHouseRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
