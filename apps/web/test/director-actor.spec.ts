import { describe, it, expect } from 'vitest';
import {
  INITIAL_DIRECTOR_PROFILE,
  INITIAL_INSTITUTIONAL_METRICS,
  INITIAL_EXECUTIVE_APPEALS,
  INITIAL_LEADERSHIP_APPOINTMENTS,
  INITIAL_DIRECTOR_CIRCULARS,
} from '../src/lib/director-data';
import { DIRECTOR_NAV_ITEMS } from '../src/components/layout/authenticated-layout';
import { GET as getAppealsRoute, POST as postAppealRoute } from '../src/app/api/v1/director/appeals/route';
import { GET as getAppointmentsRoute, POST as postAppointmentRoute } from '../src/app/api/v1/director/appointments/route';
import { GET as getCircularsRoute, POST as postCircularRoute } from '../src/app/api/v1/director/circulars/route';

describe('ACT-03: School Director Actor Specification & Governance Integrity', () => {
  it('defines the official 10 dedicated director navigation items', () => {
    expect(DIRECTOR_NAV_ITEMS).toHaveLength(10);

    const labels = DIRECTOR_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Executive Overview');
    expect(labels).toContain('Executive Appeals');
    expect(labels).toContain('Leadership Appointments');
    expect(labels).toContain('Institutional Analytics');
    expect(labels).toContain('Academic & Curriculum');
    expect(labels).toContain('Faculty Governance');
    expect(labels).toContain('Official Circulars');
    expect(labels).toContain('Strategic Inquiries');
    expect(labels).toContain('Keleme Strategy');
    expect(labels).toContain('Executive Profile');

    // All routes must point under /director
    DIRECTOR_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/director(\/|$)/);
    });
  });

  it('verifies School Director Dr. Girma Haile Mekonnen credentials and authority', () => {
    expect(INITIAL_DIRECTOR_PROFILE.fullName).toBe('Dr. Girma Haile Mekonnen');
    expect(INITIAL_DIRECTOR_PROFILE.academicTitle).toBe('Dr.');
    expect(INITIAL_DIRECTOR_PROFILE.highestDegree).toContain('Ph.D. in Educational Leadership');
    expect(INITIAL_DIRECTOR_PROFILE.email).toBe('director@mafed.edu.et');
    expect(INITIAL_DIRECTOR_PROFILE.title).toBe('School Director & Executive Head');
    expect(INITIAL_DIRECTOR_PROFILE.officeLocation).toContain('Bole Bulbula HQ');
    expect(INITIAL_DIRECTOR_PROFILE.tenureStartYear).toBe('2018');
  });

  it('validates institutional telemetry and demographic metrics (FR-001, FR-005, FR-020)', () => {
    const { totalEnrollment, boleCampusEnrollment, sarisCampusEnrollment, enrolledMale, enrolledFemale } =
      INITIAL_INSTITUTIONAL_METRICS;

    expect(totalEnrollment).toBe(1240);
    expect(boleCampusEnrollment + sarisCampusEnrollment).toBe(totalEnrollment);
    expect(enrolledMale + enrolledFemale).toBe(totalEnrollment);

    // Parity check
    const parityRatio = enrolledFemale / enrolledMale;
    expect(parityRatio).toBeGreaterThanOrEqual(0.9);
    expect(parityRatio).toBeLessThanOrEqual(1.1);

    expect(INITIAL_INSTITUTIONAL_METRICS.totalFacultyCount).toBe(78);
    expect(INITIAL_INSTITUTIONAL_METRICS.facultyAttendanceRate).toBeGreaterThan(95);
    expect(INITIAL_INSTITUTIONAL_METRICS.collectionProgressPct).toBeGreaterThan(90);
  });

  it('validates executive appeals appellate docket (WF-14, MOD-09, IC-06)', () => {
    expect(INITIAL_EXECUTIVE_APPEALS.length).toBeGreaterThanOrEqual(4);

    const disciplinary = INITIAL_EXECUTIVE_APPEALS.find((a) => a.type === 'DISCIPLINARY');
    expect(disciplinary).toBeDefined();
    expect(disciplinary?.status).toBe('PENDING_DIRECTOR_REVIEW');

    const markChange = INITIAL_EXECUTIVE_APPEALS.find((a) => a.type === 'MARK_CHANGE');
    expect(markChange).toBeDefined();
    expect(markChange?.justificationAttachment).toBeDefined();

    const staffLeave = INITIAL_EXECUTIVE_APPEALS.find((a) => a.type === 'STAFF_LEAVE');
    expect(staffLeave).toBeDefined();

    const approvedAppeal = INITIAL_EXECUTIVE_APPEALS.find((a) => a.status === 'APPROVED');
    expect(approvedAppeal).toBeDefined();
    expect(approvedAppeal?.decidedByDirector).toBe('Dr. Girma Haile Mekonnen');
    expect(approvedAppeal?.decisionRationale).toBeDefined();
  });

  it('enforces leadership appointment term constraints and draft lifecycle (WF-13, BR-021, IC-11)', () => {
    expect(INITIAL_LEADERSHIP_APPOINTMENTS.length).toBeGreaterThanOrEqual(4);

    INITIAL_LEADERSHIP_APPOINTMENTS.forEach((apt) => {
      expect(apt.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(apt.endDate).toMatch(/^\d{4}-\d{2}-\d{2}$/); // IC-11 mandated end date
      expect(apt.startDate < apt.endDate).toBe(true);
      expect(apt.appointedBy).toBe('Dr. Girma Haile Mekonnen');
    });

    const draftApt = INITIAL_LEADERSHIP_APPOINTMENTS.find((apt) => apt.status === 'Draft');
    expect(draftApt).toBeDefined();
  });

  it('validates authoritative director circulars registry (COM-01)', () => {
    expect(INITIAL_DIRECTOR_CIRCULARS.length).toBeGreaterThanOrEqual(2);

    INITIAL_DIRECTOR_CIRCULARS.forEach((circ) => {
      expect(circ.circularNumber).toMatch(/^DIR-CIR-2026-\d{3}$/);
      expect(circ.signedBy).toBe('Dr. Girma Haile Mekonnen');
      expect(circ.targetAudience).toBeDefined();
      expect(circ.content.length).toBeGreaterThan(50);
    });
  });

  it('processes executive appeals API requests (WF-14)', async () => {
    // GET
    const getRes = await getAppealsRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.total).toBeGreaterThanOrEqual(4);

    // POST resolution
    const req = new Request('http://localhost:3000/api/v1/director/appeals', {
      method: 'POST',
      body: JSON.stringify({
        ticketNumber: 'APL-2026-001',
        decision: 'APPROVED',
        rationale: 'Parental restitution confirmed by guidance counselor.',
      }),
    });

    const postRes = await postAppealRoute(req);
    const postData = await postRes.json();
    expect(postData.success).toBe(true);
    expect(postData.data.status).toBe('APPROVED');
    expect(postData.data.decidedByDirector).toBe('Dr. Girma Haile Mekonnen');
  });

  it('processes leadership appointments API with IC-11 validation (WF-13)', async () => {
    // GET
    const getRes = await getAppointmentsRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.total).toBeGreaterThanOrEqual(4);

    // POST Activate
    const activateReq = new Request('http://localhost:3000/api/v1/director/appointments', {
      method: 'POST',
      body: JSON.stringify({
        action: 'ACTIVATE',
        appointmentRef: 'APT-2026-004',
      }),
    });
    const actRes = await postAppointmentRoute(activateReq);
    const actData = await actRes.json();
    expect(actData.success).toBe(true);
    expect(actData.data.status).toBe('Active');

    // POST Missing Fields Validation (IC-11)
    const invalidReq = new Request('http://localhost:3000/api/v1/director/appointments', {
      method: 'POST',
      body: JSON.stringify({
        leaderName: 'Test Leader',
        // Missing roleTitle, startDate, endDate
      }),
    });
    const invRes = await postAppointmentRoute(invalidReq);
    const invData = await invRes.json();
    expect(invData.success).toBe(false);
  });

  it('processes director circulars promulgation API (COM-01)', async () => {
    // GET
    const getRes = await getCircularsRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.total).toBeGreaterThanOrEqual(2);

    // POST Promulgate
    const req = new Request('http://localhost:3000/api/v1/director/circulars', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Institutional Safety Protocols for Annual Sports Meet',
        summary: 'Emergency evacuation procedures and paramedic presence.',
        content:
          'All parents, homeroom faculty, and student athletes must adhere to designated athletic safety perimeter zones.',
        targetAudience: 'All School Community',
        isUrgent: false,
      }),
    });

    const postRes = await postCircularRoute(req);
    const postData = await postRes.json();
    expect(postData.success).toBe(true);
    expect(postData.data.circularNumber).toMatch(/^DIR-CIR-2026-\d{3}$/);
    expect(postData.data.signedBy).toBe('Dr. Girma Haile Mekonnen');
  });
});
