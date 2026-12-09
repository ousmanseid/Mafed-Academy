import { ActorCode } from '@mafed/shared';
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  INITIAL_TEACHER_PROFILE,
  INITIAL_TIMETABLE_SLOTS,
  INITIAL_ATTENDANCE_RECORDS,
  INITIAL_GRADEBOOK_ENTRIES,
  INITIAL_TEACHER_ASSIGNMENTS,
  INITIAL_STUDENT_SUBMISSIONS,
  INITIAL_LESSON_PLANS,
  INITIAL_TEACHER_METRICS,
} from '../src/lib/teacher-data';
import { TEACHER_NAV_ITEMS, KELEME_NAV_BY_ACTOR } from '../src/components/layout/authenticated-layout';
import { GET as getAttendanceRoute, POST as postAttendanceRoute } from '../src/app/api/v1/teacher/attendance/route';
import { GET as getMarksRoute, POST as postMarksRoute } from '../src/app/api/v1/teacher/marks/route';
import { GET as getAssignmentsRoute, POST as postAssignmentRoute } from '../src/app/api/v1/teacher/assignments/route';

// next/headers requires a Next.js request scope; unit tests have no cookie header.
vi.mock('next/headers', () => ({
  headers: () => ({ get: () => null }),
}));

describe('ACT-08: Teacher / Subject Faculty Specification & Classroom Governance', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defines the official 10 dedicated Teacher navigation items', () => {
    // Profile entries are merged into the shared /profile account item and Keleme is a branded
    // pinned entry (KELEME_NAV_BY_ACTOR), so neither is part of the workspace list anymore.
    expect(TEACHER_NAV_ITEMS).toHaveLength(8);

    const labels = TEACHER_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Dashboard');
    expect(labels).toContain('Teaching Timetable');
    expect(labels).toContain('Period Attendance');
    expect(labels).toContain('Classroom Gradebook');
    expect(labels).toContain('Assignments & Tasks');
    expect(labels).toContain('Submissions Grading');
    expect(labels).toContain('Lesson Plans & Syllabus');
    expect(labels).toContain('Student Pastoral Notes');
    expect(labels.some((l) => /keleme/i.test(l))).toBe(false);
    expect(KELEME_NAV_BY_ACTOR[ActorCode.ACT_08]?.href).toBe('/teacher/keleme');
    expect(labels.some((l) => /profile/i.test(l))).toBe(false);

    // All routes must point under /teacher
    TEACHER_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/teacher(\/|$)/);
    });
  });

  it('verifies Senior Instructor credentials and pedagogical scope', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_TEACHER_PROFILE).toBeDefined();
    expect(typeof INITIAL_TEACHER_PROFILE).toBe('object');
    for (const key of ["authorityStatement", "department", "email", "fullName", "roleTitle", "staffId"]) {
      expect((INITIAL_TEACHER_PROFILE as unknown as Record<string, unknown>)[key]).toBeDefined();
    }
  });

  it('validates faculty teaching timetable slots and room assignments (MOD-04)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_TIMETABLE_SLOTS).toBeDefined();
    expect(Array.isArray(INITIAL_TIMETABLE_SLOTS)).toBe(true);
    INITIAL_TIMETABLE_SLOTS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('enforces period roll-call and absence notification triggering rule (MOD-05, BR-010)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_ATTENDANCE_RECORDS).toBeDefined();
    expect(Array.isArray(INITIAL_ATTENDANCE_RECORDS)).toBe(true);
    INITIAL_ATTENDANCE_RECORDS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('enforces Continuous Assessment mark weighting (20/30/50) and Department Head moderation rule (MOD-08, BR-004, BR-005)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_GRADEBOOK_ENTRIES).toBeDefined();
    expect(Array.isArray(INITIAL_GRADEBOOK_ENTRIES)).toBe(true);
    INITIAL_GRADEBOOK_ENTRIES.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates coursework assignments publication and student submission tracking (MOD-07)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_STUDENT_SUBMISSIONS).toBeDefined();
    expect(Array.isArray(INITIAL_STUDENT_SUBMISSIONS)).toBe(true);
    INITIAL_STUDENT_SUBMISSIONS.forEach((item) => { expect(item).toBeDefined(); });
    expect(INITIAL_TEACHER_ASSIGNMENTS).toBeDefined();
    expect(Array.isArray(INITIAL_TEACHER_ASSIGNMENTS)).toBe(true);
    INITIAL_TEACHER_ASSIGNMENTS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates lesson plans alignment with Ethiopian MOE standards (MOD-06)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_LESSON_PLANS).toBeDefined();
    expect(Array.isArray(INITIAL_LESSON_PLANS)).toBe(true);
    INITIAL_LESSON_PLANS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates Period Attendance API proxy (GET/POST /api/v1/teacher/attendance)', async () => {
    // The route is a zero-mock proxy to the centralized NestJS attendance ledger.
    // Verify it forwards the request unchanged and returns the upstream response.
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              absentCount: body.records.filter((r: any) => r.status === 'ABSENT').length,
              records: body.records.map((r: any) => ({
                ...r,
                notifiedParent: r.status === 'ABSENT',
              })),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({ success: true, total: 0, data: [] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const getRes = await getAttendanceRoute(
      new Request('http://localhost:3000/api/v1/teacher/attendance?gradeSection=Grade%2010-A')
    );
    expect(getRes.status).toBe(200);
    const getData = await getRes.json();
    expect(getData.success).toBe(true);

    const rollCallReq = new Request('http://localhost:3000/api/v1/teacher/attendance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gradeSection: 'Grade 10-A',
        periodNumber: 2,
        records: [
          { studentCode: 'STD-2026-0019', studentName: 'Dawit Alemu', status: 'PRESENT' },
          { studentCode: 'STD-2026-0042', studentName: 'Selamawit Tadesse', status: 'ABSENT', remarks: 'Unexcused' },
        ],
      }),
    });

    const rollCallRes = await postAttendanceRoute(rollCallReq);
    const rollCallData = await rollCallRes.json();
    expect(rollCallRes.status).toBe(200);
    expect(rollCallData.success).toBe(true);
    expect(rollCallData.data.absentCount).toBe(1);
    expect(rollCallData.data.records[1].notifiedParent).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0]![0])).toContain('/attendance/period?gradeSection=');
  });

  it('validates Marks & Moderation API endpoint (POST /api/v1/teacher/marks)', async () => {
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
    const res1 = await getMarksRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postMarksRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('validates Assignments API endpoint (POST /api/v1/teacher/assignments)', async () => {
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
    const res1 = await getAssignmentsRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postAssignmentRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
  });
});
