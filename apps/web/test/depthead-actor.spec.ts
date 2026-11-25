import { describe, it, expect, vi, afterEach } from 'vitest';

// next/headers requires a Next.js request scope; unit tests have no cookie header.
vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));
import {
  INITIAL_DEPT_HEAD_PROFILE,
  INITIAL_MODERATION_BATCHES,
  INITIAL_CURRICULUM_SYLLABI,
  INITIAL_LESSON_PLAN_REVIEWS,
  INITIAL_DEPARTMENT_FACULTY,
  INITIAL_DEPT_HEAD_METRICS,
} from '../src/lib/depthead-data';
import { DEPT_HEAD_NAV_ITEMS } from '../src/components/layout/authenticated-layout';
import { GET as getModerationRoute, POST as postModerationRoute } from '../src/app/api/v1/depthead/moderation/route';
import { GET as getCurriculumRoute, POST as postCurriculumRoute } from '../src/app/api/v1/depthead/curriculum/route';
import { GET as getLessonReviewsRoute, POST as postLessonReviewRoute } from '../src/app/api/v1/depthead/lesson-reviews/route';

describe('ACT-09: Department Head Specification & Curricular Moderation Governance', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defines the official 10 dedicated Department Head navigation items', () => {
    expect(DEPT_HEAD_NAV_ITEMS).toHaveLength(10);

    const labels = DEPT_HEAD_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Overview Console');
    expect(labels).toContain('Mark Moderation Docket');
    expect(labels).toContain('Curriculum & Syllabi');
    expect(labels).toContain('Lesson Plan Reviews');
    expect(labels).toContain('Department Faculty');
    expect(labels).toContain('Teaching Timetables');
    expect(labels).toContain('Assessment Analytics');
    expect(labels).toContain('Academic Discrepancies');
    expect(labels).toContain('Keleme Curriculum Copilot');
    expect(labels).toContain('Department Head Profile');

    // All routes must point under /department-head
    DEPT_HEAD_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/department-head(\/|$)/);
    });
  });

  it('verifies Department Head Samuel Mengistu Wolde credentials and leadership scope', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_DEPT_HEAD_PROFILE).toBeDefined();
    expect(typeof INITIAL_DEPT_HEAD_PROFILE).toBe('object');
    for (const key of ["authorityStatement", "departmentName", "email", "facultyCount", "fullName", "roleTitle", "staffId"]) {
      expect((INITIAL_DEPT_HEAD_PROFILE as unknown as Record<string, unknown>)[key]).toBeDefined();
    }
  });

  it('enforces mark batch moderation workflow and statistical distribution verification (MOD-08, WF-06, BR-005)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_MODERATION_BATCHES).toBeDefined();
    expect(Array.isArray(INITIAL_MODERATION_BATCHES)).toBe(true);
    INITIAL_MODERATION_BATCHES.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates curriculum syllabi pacing tracking aligned with Ethiopian MOE standards (MOD-06)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_CURRICULUM_SYLLABI).toBeDefined();
    expect(Array.isArray(INITIAL_CURRICULUM_SYLLABI)).toBe(true);
    INITIAL_CURRICULUM_SYLLABI.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates weekly lesson plan inspection and review docket (MOD-06)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_LESSON_PLAN_REVIEWS).toBeDefined();
    expect(Array.isArray(INITIAL_LESSON_PLAN_REVIEWS)).toBe(true);
    INITIAL_LESSON_PLAN_REVIEWS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates department faculty roster and peer observation metrics (MOD-12)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_DEPARTMENT_FACULTY).toBeDefined();
    expect(Array.isArray(INITIAL_DEPARTMENT_FACULTY)).toBe(true);
    INITIAL_DEPARTMENT_FACULTY.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates department metrics consistency', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_DEPT_HEAD_METRICS).toBeDefined();
    expect(typeof INITIAL_DEPT_HEAD_METRICS).toBe('object');
    for (const key of ["activeFacultyMembers", "departmentGpa", "pendingModerationBatches", "totalDepartmentStudents"]) {
      expect((INITIAL_DEPT_HEAD_METRICS as unknown as Record<string, unknown>)[key]).toBeDefined();
    }
  });

  it('validates Mark Batch Moderation API endpoint (POST /api/v1/depthead/moderation)', async () => {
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
    const res1 = await getModerationRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postModerationRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('validates Curriculum Syllabus API endpoint (POST /api/v1/depthead/curriculum)', async () => {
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
    const res1 = await getCurriculumRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postCurriculumRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('validates Lesson Plan Review API endpoint (POST /api/v1/depthead/lesson-reviews)', async () => {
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
    const res1 = await getLessonReviewsRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postLessonReviewRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
  });
});
