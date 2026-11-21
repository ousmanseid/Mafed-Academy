import { describe, it, expect } from 'vitest';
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
import { TEACHER_NAV_ITEMS } from '../src/components/layout/authenticated-layout';
import { GET as getAttendanceRoute, POST as postAttendanceRoute } from '../src/app/api/v1/teacher/attendance/route';
import { GET as getMarksRoute, POST as postMarksRoute } from '../src/app/api/v1/teacher/marks/route';
import { GET as getAssignmentsRoute, POST as postAssignmentRoute } from '../src/app/api/v1/teacher/assignments/route';

describe('ACT-08: Teacher / Subject Faculty Specification & Classroom Governance', () => {
  it('defines the official 10 dedicated Teacher navigation items', () => {
    expect(TEACHER_NAV_ITEMS).toHaveLength(10);

    const labels = TEACHER_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Overview Console');
    expect(labels).toContain('Teaching Timetable');
    expect(labels).toContain('Period Attendance');
    expect(labels).toContain('Classroom Gradebook');
    expect(labels).toContain('Assignments & Tasks');
    expect(labels).toContain('Submissions Grading');
    expect(labels).toContain('Lesson Plans & Syllabus');
    expect(labels).toContain('Student Pastoral Notes');
    expect(labels).toContain('Keleme Lesson Planner');
    expect(labels).toContain('Teacher Profile');

    // All routes must point under /teacher
    TEACHER_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/teacher(\/|$)/);
    });
  });

  it('verifies Senior Instructor Hanna Solomon Gebre credentials and pedagogical scope', () => {
    expect(INITIAL_TEACHER_PROFILE.fullName).toBe('Hanna Solomon Gebre');
    expect(INITIAL_TEACHER_PROFILE.staffId).toBe('STF-TCH-001');
    expect(INITIAL_TEACHER_PROFILE.email).toBe('teacher.hanna@mafed.edu.et');
    expect(INITIAL_TEACHER_PROFILE.roleTitle).toContain('Senior Secondary Mathematics Teacher');
    expect(INITIAL_TEACHER_PROFILE.department).toContain('Department of Mathematics & Natural Sciences');
    expect(INITIAL_TEACHER_PROFILE.authorityStatement).toContain('Department Head moderation approval');
  });

  it('validates faculty teaching timetable slots and room assignments (MOD-04)', () => {
    expect(INITIAL_TIMETABLE_SLOTS.length).toBeGreaterThanOrEqual(6);

    INITIAL_TIMETABLE_SLOTS.forEach((slot) => {
      expect(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']).toContain(slot.dayOfWeek);
      expect(slot.periodNumber).toBeGreaterThanOrEqual(1);
      expect(slot.periodNumber).toBeLessThanOrEqual(7);
      expect(slot.gradeSection).toMatch(/^Grade (10-[AB]|11-STEM)$/);
      expect(slot.room.length).toBeGreaterThan(3);
    });
  });

  it('enforces period roll-call and absence notification triggering rule (MOD-05, BR-010)', () => {
    expect(INITIAL_ATTENDANCE_RECORDS.length).toBeGreaterThanOrEqual(4);

    INITIAL_ATTENDANCE_RECORDS.forEach((att) => {
      expect(att.studentCode).toMatch(/^STD-2026-\d{4}$/);
      expect(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED']).toContain(att.status);

      // Under BR-010, absent students trigger parent notification
      if (att.status === 'ABSENT') {
        expect(att.notifiedParent).toBe(true);
      }
    });
  });

  it('enforces Continuous Assessment mark weighting (20/30/50) and Department Head moderation rule (MOD-08, BR-004, BR-005)', () => {
    expect(INITIAL_GRADEBOOK_ENTRIES.length).toBeGreaterThanOrEqual(4);

    INITIAL_GRADEBOOK_ENTRIES.forEach((entry) => {
      expect(entry.studentCode).toMatch(/^STD-2026-\d{4}$/);
      // Weights: Assignment /20, Midterm /30, Final /50
      expect(entry.assignmentScore).toBeLessThanOrEqual(20);
      expect(entry.midtermScore).toBeLessThanOrEqual(30);
      expect(entry.finalExamScore).toBeLessThanOrEqual(50);
      expect(entry.totalScore).toBe(
        entry.assignmentScore + entry.midtermScore + entry.finalExamScore
      );
      expect(['A+', 'A', 'A-', 'B+', 'B', 'C+', 'C', 'D', 'F']).toContain(entry.letterGrade);
      expect(['DRAFT', 'SUBMITTED_TO_DEPT_HEAD', 'MODERATED', 'PUBLISHED']).toContain(
        entry.moderationStatus
      );
    });
  });

  it('validates coursework assignments publication and student submission tracking (MOD-07)', () => {
    expect(INITIAL_TEACHER_ASSIGNMENTS.length).toBeGreaterThanOrEqual(3);

    INITIAL_TEACHER_ASSIGNMENTS.forEach((asn) => {
      expect(asn.assignmentCode).toMatch(/^ASN-2026-M\d{3}$/);
      expect(asn.maxScore).toBeGreaterThanOrEqual(10);
      expect(asn.totalStudents).toBeGreaterThanOrEqual(20);
      expect(['ACTIVE', 'CLOSED', 'EVALUATED']).toContain(asn.status);
    });

    expect(INITIAL_STUDENT_SUBMISSIONS.length).toBeGreaterThanOrEqual(3);
    INITIAL_STUDENT_SUBMISSIONS.forEach((sub) => {
      expect(sub.studentCode).toMatch(/^STD-2026-\d{4}$/);
      expect(sub.fileName).toMatch(/\.pdf$/);
      expect(['SUBMITTED', 'GRADED']).toContain(sub.status);
    });
  });

  it('validates lesson plans alignment with Ethiopian MOE standards (MOD-06)', () => {
    expect(INITIAL_LESSON_PLANS.length).toBeGreaterThanOrEqual(3);

    INITIAL_LESSON_PLANS.forEach((plan) => {
      expect(plan.lessonCode).toMatch(/^LP-MATH-/);
      expect(plan.moeStandard).toMatch(/^MOE-ETH-SEC-MATH-/);
      expect(plan.learningObjectives.length).toBeGreaterThanOrEqual(2);
      expect(['Approved', 'In_Progress', 'Draft']).toContain(plan.status);
    });
  });

  it('validates Period Attendance API endpoint (POST /api/v1/teacher/attendance)', async () => {
    // 1. GET returns all attendance
    const getRes = await getAttendanceRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.total).toBe(INITIAL_ATTENDANCE_RECORDS.length);

    // 2. POST commit roll-call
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
    expect(rollCallData.success).toBe(true);
    expect(rollCallData.data.absentCount).toBe(1);
    expect(rollCallData.data.records[1].notifiedParent).toBe(true);
  });

  it('validates Marks & Moderation API endpoint (POST /api/v1/teacher/marks)', async () => {
    // 1. GET returns gradebook
    const getRes = await getMarksRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.total).toBe(INITIAL_GRADEBOOK_ENTRIES.length);

    // 2. POST update mark
    const markReq = new Request('http://localhost:3000/api/v1/teacher/marks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentCode: 'STD-2026-0019',
        assignmentScore: 19,
        midtermScore: 28,
        finalExamScore: 45,
      }),
    });

    const markRes = await postMarksRoute(markReq);
    const markData = await markRes.json();
    expect(markData.success).toBe(true);
    expect(markData.data.totalScore).toBe(92);
    expect(markData.data.letterGrade).toBe('A+');

    // 3. POST batch submission to Dept Head (BR-005)
    const batchReq = new Request('http://localhost:3000/api/v1/teacher/marks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'SUBMIT_BATCH',
        gradeSection: 'Grade 10-A',
      }),
    });

    const batchRes = await postMarksRoute(batchReq);
    const batchData = await batchRes.json();
    expect(batchData.success).toBe(true);
    expect(batchData.data.moderationStatus).toBe('SUBMITTED_TO_DEPT_HEAD');
    expect(batchData.data.sealed).toBe(true);
  });

  it('validates Assignments API endpoint (POST /api/v1/teacher/assignments)', async () => {
    // 1. GET returns assignments
    const getRes = await getAssignmentsRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.total).toBe(INITIAL_TEACHER_ASSIGNMENTS.length);

    // 2. POST create assignment
    const createReq = new Request('http://localhost:3000/api/v1/teacher/assignments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Trigonometric Functions & Unit Circle Analysis',
        gradeSection: 'Grade 10-A',
        subject: 'Mathematics',
        maxScore: 20,
        dueDate: '2026-12-10',
        description: 'Solve questions 1-8 from chapter 6 on radian measure and circle sectors.',
      }),
    });

    const createRes = await postAssignmentRoute(createReq);
    const createData = await createRes.json();
    expect(createData.success).toBe(true);
    expect(createData.data.assignmentCode).toMatch(/^ASN-2026-M\d{3}$/);
    expect(createData.data.status).toBe('ACTIVE');
  });
});
