import { describe, it, expect } from 'vitest';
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
    expect(INITIAL_GRADE_HEAD_PROFILE.fullName).toBe('Bethlehem Assefa Tefera');
    expect(INITIAL_GRADE_HEAD_PROFILE.staffId).toBe('STF-GRH-010');
    expect(INITIAL_GRADE_HEAD_PROFILE.email).toBe('gradehead.bethlehem@mafed.edu.et');
    expect(INITIAL_GRADE_HEAD_PROFILE.roleTitle).toContain('Head of Grade 11');
    expect(INITIAL_GRADE_HEAD_PROFILE.assignedGrade).toBe('Grade 11');
    expect(INITIAL_GRADE_HEAD_PROFILE.totalCohortStudents).toBe(152);
    expect(INITIAL_GRADE_HEAD_PROFILE.cohortSections).toHaveLength(4);
    expect(INITIAL_GRADE_HEAD_PROFILE.authorityStatement).toContain('Level 3 Suspensions require Director escalation');
    expect(INITIAL_GRADE_HEAD_PROFILE.authorityStatement).toContain('BR-016');
  });

  it('enforces disciplinary case lifecycle and director escalation boundary (MOD-09, WF-08, BR-016)', () => {
    expect(INITIAL_DISCIPLINARY_CASES.length).toBeGreaterThanOrEqual(4);

    INITIAL_DISCIPLINARY_CASES.forEach((c) => {
      expect(c.caseNumber).toMatch(/^DISC-2026-\d{3}$/);
      expect(c.studentName).toBeDefined();
      expect(c.studentId).toMatch(/^STD-2024-\d{4}$/);
      expect(['11-A', '11-B', '11-C', '11-D']).toContain(c.section);
      expect(['LEVEL_1_WARNING', 'LEVEL_2_PARENT_CONFERENCE', 'LEVEL_3_SUSPENSION_REVIEW']).toContain(c.severity);
      expect(['OPEN', 'INVESTIGATING', 'ESCALATED_TO_DIRECTOR', 'RESOLVED']).toContain(c.status);

      // Level 3 cases must be escalated to Director
      if (c.severity === 'LEVEL_3_SUSPENSION_REVIEW' && c.status !== 'RESOLVED') {
        expect(c.status).toBe('ESCALATED_TO_DIRECTOR');
      }
    });

    const activeCases = INITIAL_DISCIPLINARY_CASES.filter((c) => c.status !== 'RESOLVED');
    expect(activeCases.length).toBeGreaterThan(0);
  });

  it('validates cohort section balancing across natural science and social science streams (MOD-03)', () => {
    expect(INITIAL_COHORT_SECTIONS).toHaveLength(4);

    let totalStudents = 0;
    INITIAL_COHORT_SECTIONS.forEach((sec) => {
      expect(['11-A', '11-B', '11-C', '11-D']).toContain(sec.sectionCode);
      expect(sec.studentCount).toBe(38);
      expect(sec.maleCount + sec.femaleCount).toBe(sec.studentCount);
      expect(sec.averageGpa).toBeGreaterThanOrEqual(3.0);
      expect(sec.attendancePct).toBeGreaterThanOrEqual(95.0);
      totalStudents += sec.studentCount;
    });

    expect(totalStudents).toBe(152);
  });

  it('validates academic probation triage for students with GPA < 2.0 (MOD-08, BR-005)', () => {
    expect(INITIAL_ACADEMIC_PROBATION.length).toBeGreaterThanOrEqual(3);

    INITIAL_ACADEMIC_PROBATION.forEach((item) => {
      expect(item.studentId).toMatch(/^STD-2024-\d{4}$/);
      expect(item.failingSubjects.length).toBeGreaterThan(0);
      expect(item.mentorTeacher).toBeDefined();
      expect(item.actionPlan.length).toBeGreaterThan(15);
      expect(['CRITICAL_PROBATION', 'ACADEMIC_WARNING', 'IMPROVING']).toContain(item.riskLevel);
      expect(['ACTIVE', 'RESOLVED', 'UNDER_REVIEW']).toContain(item.status);

      if (item.currentGpa < 2.0) {
        expect(item.riskLevel).toBe('CRITICAL_PROBATION');
      }
    });
  });

  it('enforces BR-010 chronic absenteeism 15% threshold monitoring and summons register (MOD-05)', () => {
    expect(INITIAL_ATTENDANCE_INTERVENTIONS.length).toBeGreaterThanOrEqual(3);

    INITIAL_ATTENDANCE_INTERVENTIONS.forEach((item) => {
      expect(item.studentId).toMatch(/^STD-2024-\d{4}$/);
      expect(item.totalAbsences).toBeGreaterThanOrEqual(item.unexcusedAbsences);
      expect(item.guardianName).toBeDefined();
      expect(item.guardianPhone).toMatch(/^\+251/);
      expect(['PENDING_SUMMONS', 'CONFERENCE_SCHEDULED', 'UNDER_OBSERVATION', 'RESOLVED']).toContain(
        item.interventionStatus
      );

      // If absence rate > 15%, must reference BR-010
      if (item.absenceRatePct >= 15) {
        expect(item.triggerReason).toContain('BR-010');
      }
    });
  });

  it('validates 4-house pastoral championship system and prefect council points (MOD-13)', () => {
    expect(INITIAL_HOUSE_POINTS).toHaveLength(4);

    const houseNames = INITIAL_HOUSE_POINTS.map((h) => h.houseName);
    expect(houseNames).toContain('Abay');
    expect(houseNames).toContain('Awash');
    expect(houseNames).toContain('Wabi Shebelle');
    expect(houseNames).toContain('Baro');

    INITIAL_HOUSE_POINTS.forEach((house) => {
      expect(house.totalPoints).toBeGreaterThan(1000);
      expect(house.grade11Points).toBeGreaterThan(400);
      expect(house.prefectLead).toBeDefined();
      expect(house.recentMerit).toBeDefined();
      expect(house.colorHex).toMatch(/^#[0-9A-Fa-f]{6}$/);
    });
  });

  it('processes GET and POST on /api/v1/gradehead/cases route handler', async () => {
    // GET
    const getRes = await getCasesRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.data.length).toBeGreaterThanOrEqual(4);

    // POST: CREATE Level 1 Warning
    const postReq = new Request('http://localhost:3000/api/v1/gradehead/cases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'CREATE',
        studentName: 'Abebe Bikila Jr',
        studentId: 'STD-2024-0999',
        section: '11-B',
        incidentType: 'Late submission of homework logs',
        severity: 'LEVEL_1_WARNING',
      }),
    });
    const postRes = await postCaseRoute(postReq);
    const postData = await postRes.json();
    expect(postData.success).toBe(true);
    expect(postData.data.caseNumber).toMatch(/^DISC-2026-\d{3}$/);
    expect(postData.data.severity).toBe('LEVEL_1_WARNING');

    // POST: ESCALATE_TO_DIRECTOR Level 3
    const escReq = new Request('http://localhost:3000/api/v1/gradehead/cases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'ESCALATE_TO_DIRECTOR',
        caseId: 'DISC-2026-012',
      }),
    });
    const escRes = await postCaseRoute(escReq);
    const escData = await escRes.json();
    expect(escData.success).toBe(true);
    expect(escData.data.status).toBe('ESCALATED_TO_DIRECTOR');
    expect(escData.data.severity).toBe('LEVEL_3_SUSPENSION_REVIEW');
  });

  it('processes GET and POST on /api/v1/gradehead/attendance route handler (BR-010)', async () => {
    // GET
    const getRes = await getAttendanceRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.data.length).toBeGreaterThanOrEqual(3);

    // POST: FLAG_INTERVENTION
    const postReq = new Request('http://localhost:3000/api/v1/gradehead/attendance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'FLAG_INTERVENTION',
        studentName: 'Kalkidan Girma',
        studentId: 'STD-2024-0777',
        section: '11-C',
        totalAbsences: 10,
        unexcusedAbsences: 6,
        guardianName: 'Girma Wolde',
        guardianPhone: '+251 91 888 9999',
      }),
    });
    const postRes = await postAttendanceRoute(postReq);
    const postData = await postRes.json();
    expect(postData.success).toBe(true);
    expect(postData.data.studentName).toBe('Kalkidan Girma');
    expect(postData.data.interventionStatus).toBe('PENDING_SUMMONS');
    expect(postData.data.triggerReason).toContain('BR-010');
  });

  it('processes GET and POST on /api/v1/gradehead/houses route handler (MOD-13)', async () => {
    // GET
    const getRes = await getHousesRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.data).toHaveLength(4);

    // POST: award points
    const postReq = new Request('http://localhost:3000/api/v1/gradehead/houses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        houseId: 'hse-abay',
        pointsDelta: 50,
        reason: 'Inter-School Debate Championship Winner',
      }),
    });
    const postRes = await postHouseRoute(postReq);
    const postData = await postRes.json();
    expect(postData.success).toBe(true);
    expect(postData.data.houseName).toBe('Abay');
    expect(postData.data.pointsDelta).toBe(50);
    expect(postData.data.newTotalPoints).toBe(1420 + 50);
  });
});
