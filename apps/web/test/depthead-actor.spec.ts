import { describe, it, expect } from 'vitest';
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
    expect(INITIAL_DEPT_HEAD_PROFILE.fullName).toBe('Samuel Mengistu Wolde');
    expect(INITIAL_DEPT_HEAD_PROFILE.staffId).toBe('STF-DHD-009');
    expect(INITIAL_DEPT_HEAD_PROFILE.email).toBe('depthead.samuel@mafed.edu.et');
    expect(INITIAL_DEPT_HEAD_PROFILE.roleTitle).toContain('Head, Department of Mathematics & Natural Sciences');
    expect(INITIAL_DEPT_HEAD_PROFILE.departmentName).toContain('Natural Sciences');
    expect(INITIAL_DEPT_HEAD_PROFILE.facultyCount).toBe(14);
    expect(INITIAL_DEPT_HEAD_PROFILE.authorityStatement).toContain('statistical mark batch moderation');
  });

  it('enforces mark batch moderation workflow and statistical distribution verification (MOD-08, WF-06, BR-005)', () => {
    expect(INITIAL_MODERATION_BATCHES.length).toBeGreaterThanOrEqual(4);

    INITIAL_MODERATION_BATCHES.forEach((batch) => {
      expect(batch.batchCode).toMatch(/^BATCH-2026-\d{2}$/);
      expect(batch.studentCount).toBeGreaterThan(0);
      expect(batch.averageScore).toBeGreaterThan(50);
      expect(batch.passRatePct).toBeGreaterThan(70);
      expect(['PENDING_MODERATION', 'VERIFIED', 'RETURNED_FOR_REVISION']).toContain(batch.status);

      // Verified batches must have moderator notes
      if (batch.status === 'VERIFIED') {
        expect(batch.moderatorNotes).toBeDefined();
        expect(batch.moderatedAt).toBeDefined();
      }
    });

    const pending = INITIAL_MODERATION_BATCHES.filter((b) => b.status === 'PENDING_MODERATION');
    expect(pending.length).toBeGreaterThan(0);
  });

  it('validates curriculum syllabi pacing tracking aligned with Ethiopian MOE standards (MOD-06)', () => {
    expect(INITIAL_CURRICULUM_SYLLABI.length).toBeGreaterThanOrEqual(4);

    INITIAL_CURRICULUM_SYLLABI.forEach((syl) => {
      expect(syl.syllabusCode).toMatch(/^SYL-/);
      expect(syl.totalUnits).toBeGreaterThan(0);
      expect(Math.round(syl.coveragePct)).toBe(Math.round((syl.completedUnits / syl.totalUnits) * 100));
      expect(syl.moeFrameworkVersion).toMatch(/^MOE-ETH-SEC-/);
      expect(['ON_TRACK', 'BEHIND_SCHEDULE', 'REVIEW_REQUIRED']).toContain(syl.status);
    });
  });

  it('validates weekly lesson plan inspection and review docket (MOD-06)', () => {
    expect(INITIAL_LESSON_PLAN_REVIEWS.length).toBeGreaterThanOrEqual(3);

    INITIAL_LESSON_PLAN_REVIEWS.forEach((rev) => {
      expect(rev.lessonPlanCode).toMatch(/^LP-/);
      expect(rev.weekNumber).toBeGreaterThanOrEqual(1);
      expect(['PENDING_REVIEW', 'APPROVED', 'NEEDS_REVISION']).toContain(rev.status);

      if (rev.status === 'APPROVED') {
        expect(rev.feedbackNotes).toBeDefined();
      }
    });
  });

  it('validates department faculty roster and peer observation metrics (MOD-12)', () => {
    expect(INITIAL_DEPARTMENT_FACULTY.length).toBeGreaterThanOrEqual(4);

    INITIAL_DEPARTMENT_FACULTY.forEach((fac) => {
      expect(fac.staffCode).toMatch(/^STF-TCH-\d{3}$/);
      expect(fac.weeklyTeachingLoad).toBeGreaterThanOrEqual(12);
      expect(fac.observationScore).toBeGreaterThanOrEqual(80);
      expect(fac.assignedSections.length).toBeGreaterThanOrEqual(2);
      expect(['ACTIVE', 'ON_LEAVE']).toContain(fac.status);
    });
  });

  it('validates department metrics consistency', () => {
    expect(INITIAL_DEPT_HEAD_METRICS.totalDepartmentStudents).toBeGreaterThan(400);
    expect(INITIAL_DEPT_HEAD_METRICS.activeFacultyMembers).toBe(14);
    expect(INITIAL_DEPT_HEAD_METRICS.departmentGpa).toBe(3.42);
    expect(INITIAL_DEPT_HEAD_METRICS.pendingModerationBatches).toBe(2);
  });

  it('validates Mark Batch Moderation API endpoint (POST /api/v1/depthead/moderation)', async () => {
    // 1. GET returns all batches
    const getRes = await getModerationRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.total).toBe(INITIAL_MODERATION_BATCHES.length);

    // 2. POST verify batch
    const verifyReq = new Request('http://localhost:3000/api/v1/depthead/moderation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        batchId: 'BATCH-2026-01',
        decision: 'VERIFIED',
        moderatorNotes: 'Gaussian curve verified. Marks forwarded to Grade Head (BR-005).',
        moderatedBy: 'Samuel Mengistu Wolde (ACT-09)',
      }),
    });

    const verifyRes = await postModerationRoute(verifyReq);
    const verifyData = await verifyRes.json();
    expect(verifyData.success).toBe(true);
    expect(verifyData.data.status).toBe('VERIFIED');
    expect(verifyData.data.moderatorNotes).toContain('Gaussian curve verified');

    // 3. Validation failure
    const badReq = new Request('http://localhost:3000/api/v1/depthead/moderation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const badRes = await postModerationRoute(badReq);
    expect(badRes.status).toBe(400);
  });

  it('validates Curriculum Syllabus API endpoint (POST /api/v1/depthead/curriculum)', async () => {
    // 1. GET returns syllabi
    const getRes = await getCurriculumRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.total).toBe(INITIAL_CURRICULUM_SYLLABI.length);

    // 2. POST update coverage
    const updateReq = new Request('http://localhost:3000/api/v1/depthead/curriculum', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        syllabusId: 'syl-01',
        completedUnits: 5,
      }),
    });

    const updateRes = await postCurriculumRoute(updateReq);
    const updateData = await updateRes.json();
    expect(updateData.success).toBe(true);
    expect(updateData.data.completedUnits).toBe(5);
    expect(updateData.data.coveragePct).toBe(63);
    expect(updateData.data.status).toBe('ON_TRACK');
  });

  it('validates Lesson Plan Review API endpoint (POST /api/v1/depthead/lesson-reviews)', async () => {
    // 1. GET returns reviews
    const getRes = await getLessonReviewsRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.total).toBe(INITIAL_LESSON_PLAN_REVIEWS.length);

    // 2. POST review decision
    const reviewReq = new Request('http://localhost:3000/api/v1/depthead/lesson-reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        planId: 'lpr-02',
        decision: 'APPROVED',
        feedbackNotes: 'Laboratory stereochemistry safety protocols confirmed.',
      }),
    });

    const reviewRes = await postLessonReviewRoute(reviewReq);
    const reviewData = await reviewRes.json();
    expect(reviewData.success).toBe(true);
    expect(reviewData.data.status).toBe('APPROVED');
  });
});
