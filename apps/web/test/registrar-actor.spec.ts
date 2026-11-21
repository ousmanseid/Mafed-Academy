import { describe, it, expect } from 'vitest';
import {
  INITIAL_REGISTRAR_PROFILE,
  INITIAL_REGISTRAR_STUDENTS,
  INITIAL_REGISTRAR_SECTIONS,
  INITIAL_MARKS_PACKAGES,
  INITIAL_GUARDIAN_LINK_REQUESTS,
  INITIAL_MATRICULATION_APPLICANTS,
  INITIAL_ACADEMIC_REQUESTS,
} from '../src/lib/registrar-data';
import { REGISTRAR_NAV_ITEMS } from '../src/components/layout/authenticated-layout';
import { GET as getStudentsRoute, POST as postStudentActionRoute } from '../src/app/api/v1/registrar/students/route';
import { POST as postVerifyGuardianRoute } from '../src/app/api/v1/registrar/guardians/verify/route';
import { POST as postPublishMarksRoute } from '../src/app/api/v1/registrar/transcripts/publish/route';

describe('ACT-04: Registrar Actor Specification & Data Integrity', () => {
  it('defines the official 10 dedicated registrar navigation items', () => {
    expect(REGISTRAR_NAV_ITEMS).toHaveLength(10);

    const labels = REGISTRAR_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Overview Console');
    expect(labels).toContain('Student Roster');
    expect(labels).toContain('Section Allocations');
    expect(labels).toContain('Transcripts & Results');
    expect(labels).toContain('Digital ID Cards');
    expect(labels).toContain('Guardian Links');
    expect(labels).toContain('Matriculation Intake');
    expect(labels).toContain('Academic Requests');
    expect(labels).toContain('Keleme Regulations');
    expect(labels).toContain('Registrar Profile');

    // All routes must point under /registrar
    REGISTRAR_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/registrar(\/|$)/);
    });
  });

  it('verifies chief registrar Meseret Berhanu Kassa profile credentials', () => {
    expect(INITIAL_REGISTRAR_PROFILE.fullName).toBe('Meseret Berhanu Kassa');
    expect(INITIAL_REGISTRAR_PROFILE.staffId).toBe('STF-REG-0042');
    expect(INITIAL_REGISTRAR_PROFILE.roleTitle).toBe('Registrar & Chief of Academic Records');
    expect(INITIAL_REGISTRAR_PROFILE.email).toBe('registrar@mafed.edu.et');
    expect(INITIAL_REGISTRAR_PROFILE.officialSealNumber).toBe('MAF-REG-SEAL-2026-004');
    expect(INITIAL_REGISTRAR_PROFILE.campus).toBe('Bole Bulbula Campus (HQ)');
  });

  it('enforces permanent student code format and integrity (IC-01)', () => {
    expect(INITIAL_REGISTRAR_STUDENTS.length).toBeGreaterThanOrEqual(8);

    const studentCodes = INITIAL_REGISTRAR_STUDENTS.map((s) => s.studentCode);
    const uniqueCodes = new Set(studentCodes);
    expect(uniqueCodes.size).toBe(studentCodes.length); // Never duplicate / reused

    studentCodes.forEach((code) => {
      expect(code).toMatch(/^STD-2026-\d{4}$/);
    });
  });

  it('validates multi-cohort section capacity balancing and allocations (WF-02)', () => {
    expect(INITIAL_REGISTRAR_SECTIONS.length).toBeGreaterThanOrEqual(8);

    INITIAL_REGISTRAR_SECTIONS.forEach((sec) => {
      expect(sec.capacityMax).toBeGreaterThanOrEqual(30);
      expect(sec.enrolledCount).toBeLessThanOrEqual(sec.capacityMax);
      expect(sec.homeroomTeacher).toBeDefined();
      expect(sec.roomNumber).toBeDefined();
    });

    const fullSection = INITIAL_REGISTRAR_SECTIONS.find((s) => s.status === 'Full');
    expect(fullSection).toBeDefined();
    expect(fullSection?.enrolledCount).toBe(fullSection?.capacityMax);
  });

  it('verifies marks submission packages dual-approval before registrar publication (MOD-09, IC-05, IC-06)', () => {
    expect(INITIAL_MARKS_PACKAGES.length).toBeGreaterThanOrEqual(3);

    const pendingPackage = INITIAL_MARKS_PACKAGES.find((p) => p.status === 'GradeApproved');
    expect(pendingPackage).toBeDefined();
    expect(pendingPackage?.departmentHeadApprover).toBe('Samuel Mengistu Wolde');
    expect(pendingPackage?.gradeHeadApprover).toBe('Bethlehem Assefa Tefera');

    const publishedPackage = INITIAL_MARKS_PACKAGES.find((p) => p.status === 'Published');
    expect(publishedPackage).toBeDefined();
    expect(publishedPackage?.publishedByRegistrar).toBe('Meseret Berhanu Kassa');
    expect(publishedPackage?.cryptographicSealHash).toBeDefined();
  });

  it('validates digital student ID issuance and QR cryptographic tokens (MOD-14)', () => {
    const issuedStudents = INITIAL_REGISTRAR_STUDENTS.filter((s) => s.digitalIdIssued);
    expect(issuedStudents.length).toBeGreaterThanOrEqual(6);

    issuedStudents.forEach((std) => {
      expect(std.digitalIdCardSerial).toMatch(/^MAF-2026-\d{4}$/);
      expect(std.digitalIdQrHash).toBeDefined();
      expect(std.digitalIdQrHash?.length).toBeGreaterThanOrEqual(32);
    });
  });

  it('verifies guardian linking queue with IC-04 security gate', () => {
    const pendingLink = INITIAL_GUARDIAN_LINK_REQUESTS.find((r) => r.status === 'Pending');
    expect(pendingLink).toBeDefined();
    expect(pendingLink?.parentName).toBe('Ato Fikru Alemu Haile');
    expect(pendingLink?.studentCode).toBe('STD-2026-0319');
    expect(pendingLink?.supportingDocumentName).toBe('Hayat_Kebele_Custody_Affidavit.pdf');

    // Corresponding student in roster must have guardianLinkStatus === 'Pending'
    const student = INITIAL_REGISTRAR_STUDENTS.find((s) => s.studentCode === 'STD-2026-0319');
    expect(student?.guardianLinkStatus).toBe('Pending');
  });

  it('validates matriculation intake queue for screened prospective applicants (IC-01)', () => {
    expect(INITIAL_MATRICULATION_APPLICANTS.length).toBeGreaterThanOrEqual(2);

    INITIAL_MATRICULATION_APPLICANTS.forEach((app) => {
      expect(app.applicationNumber).toMatch(/^APP-2026-\d{4}$/);
      expect(app.admissionsOfficerApproved).toBe(true);
      expect(app.registrationFeeSettled).toBe(true);
      expect(app.entranceExamScore).toBeGreaterThanOrEqual(80);
    });
  });

  it('tests GET /api/v1/registrar/students route and POST activation action (UC-13)', async () => {
    // 1. GET all students
    const req = new Request('http://localhost:3000/api/v1/registrar/students');
    const res = await getStudentsRoute(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.total).toBeGreaterThanOrEqual(8);

    // 2. POST activate pending student
    const activateReq = new Request('http://localhost:3000/api/v1/registrar/students', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentCode: 'STD-2026-0210', action: 'ACTIVATE' }),
    });
    const actRes = await postStudentActionRoute(activateReq);
    const actBody = await actRes.json();

    expect(actRes.status).toBe(200);
    expect(actBody.success).toBe(true);
    expect(actBody.data.newStatus).toBe('Active');
  });

  it('tests POST /api/v1/registrar/guardians/verify route (IC-03, IC-04 gate)', async () => {
    const approveReq = new Request('http://localhost:3000/api/v1/registrar/guardians/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ linkId: 'gl-01', decision: 'APPROVE', notes: 'Municipal seal verified.' }),
    });
    const approveRes = await postVerifyGuardianRoute(approveReq);
    const approveBody = await approveRes.json();

    expect(approveRes.status).toBe(200);
    expect(approveBody.success).toBe(true);
    expect(approveBody.data.status).toBe('Verified');
    expect(approveBody.data.accessGranted).toBe(true);
  });

  it('tests POST /api/v1/registrar/transcripts/publish route (UC-27, IC-06)', async () => {
    const pubReq = new Request('http://localhost:3000/api/v1/registrar/transcripts/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packageCode: 'MP-2026-G11-STEM-S1' }),
    });
    const pubRes = await postPublishMarksRoute(pubReq);
    const pubBody = await pubRes.json();

    expect(pubRes.status).toBe(200);
    expect(pubBody.success).toBe(true);
    expect(pubBody.data.status).toBe('Published');
    expect(pubBody.data.cryptographicSealHash).toBeDefined();
    expect(pubBody.data.lockTriggerActive).toBe(true);
  });
});
