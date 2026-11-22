import { describe, it, expect, beforeEach } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { workflowEngine } from '../src/lib/server/workflow-engine';
import { POST as loginRoute } from '../src/app/api/v1/auth/login/route';
import { GET as studentMeRoute } from '../src/app/api/v1/students/me/route';
import { NextRequest } from 'next/server';

describe('Student Login & Data Isolation Multi-Account Test Suite', () => {
  beforeEach(() => {
    // Ensure test students exist in workflow engine
    const students = workflowEngine.getStudents();
    
    // Check if test students exist, if not, create them
    if (!students.find((s) => s.account.username === 'student.abebe.test')) {
      workflowEngine.registrarDirectRegisterStudent({
        category: 'BRAND_NEW',
        studentFullName: 'Abebe Kebede Alemu',
        gender: 'MALE',
        dateOfBirth: '2009-03-15',
        guardianFullName: 'Kebede Alemu Haile',
        guardianPhone: '+251911112233',
        guardianEmail: 'shared.guardian.family@gmail.com',
        academicYear: '2017 E.C. (2026/2027)',
        targetGrade: 'Grade 9',
        targetSection: 'Section 9-B',
        registrarName: 'Meseret Berhanu Kassa',
        paymentOption: 'PAID',
      });
    }

    if (!students.find((s) => s.account.username === 'student.hana.test')) {
      workflowEngine.registrarDirectRegisterStudent({
        category: 'BRAND_NEW',
        studentFullName: 'Hana Mohammed Ahmed',
        gender: 'FEMALE',
        dateOfBirth: '2008-07-22',
        guardianFullName: 'Kebede Alemu Haile', // SAME GUARDIAN EMAIL & PHONE (SIBLING)
        guardianPhone: '+251911112233',
        guardianEmail: 'shared.guardian.family@gmail.com',
        academicYear: '2017 E.C. (2026/2027)',
        targetGrade: 'Grade 10',
        targetSection: 'Section 10-A',
        registrarName: 'Meseret Berhanu Kassa',
        paymentOption: 'PAID',
      });
    }

    if (!students.find((s) => s.account.username === 'student.dawit.test')) {
      workflowEngine.registrarDirectRegisterStudent({
        category: 'TRANSFER',
        studentFullName: 'Dawit Tesfaye Wolde',
        gender: 'MALE',
        dateOfBirth: '2007-11-10',
        guardianFullName: 'Tesfaye Wolde Bekele',
        guardianPhone: '+251922334455',
        guardianEmail: 'tesfaye.wolde@gmail.com',
        academicYear: '2017 E.C. (2026/2027)',
        targetGrade: 'Grade 11',
        targetSection: 'Section 11-A',
        streamPreference: 'Natural Science STEM',
        registrarName: 'Meseret Berhanu Kassa',
        paymentOption: 'PAID',
      });
    }
  });

  it('TEST 1: Student A (Abebe Kebede) logs in and verifies exact profile and account mapping', async () => {
    const studentA = workflowEngine.getStudents().find((s) => s.fullName === 'Abebe Kebede Alemu')!;
    expect(studentA).toBeDefined();

    const cleanFirst = studentA.fullName.trim().split(/\s+/)[0]!.toLowerCase();
    const expectedTempPass = `Mafed@${cleanFirst.charAt(0).toUpperCase() + cleanFirst.slice(1)}2026!`;

    // 1. Login via /api/v1/auth/login
    const req = new Request('http://localhost:3000/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: studentA.account.username,
        password: expectedTempPass,
      }),
    });

    const res = await loginRoute(req);
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.user).toBeDefined();
    expect(json.user.name).toBe('Abebe Kebede Alemu');
    expect(json.user.username).toBe(studentA.account.username);
    expect(json.user.studentId).toBe(studentA.studentId);
    expect(json.user.actorCode).toBe(ActorCode.ACT_11);

    // 2. Fetch /api/v1/students/me
    const meReq = new NextRequest(`http://localhost:3000/api/v1/students/me?identifier=${studentA.studentId}`, {
      headers: {
        'x-user-id': json.user.id,
        'x-user-username': json.user.username,
        'x-user-actor': 'ACT_11',
        'x-student-id': studentA.studentId,
      },
    });

    const meRes = await studentMeRoute(meReq);
    expect(meRes.status).toBe(200);
    const meJson = await meRes.json();

    expect(meJson.success).toBe(true);
    expect(meJson.data.profile.fullName).toBe('Abebe Kebede Alemu');
    expect(meJson.data.profile.studentIdNumber).toBe(studentA.studentId);
    expect(meJson.data.profile.grade).toBe('Grade 9');
    expect(meJson.data.profile.section).toBe('Section 9-B');
    expect(meJson.data.profile.stream).toBe('Foundation Secondary Stream');
    // Ensure zero trace of Kaleb Petros Yohannes
    expect(meJson.data.profile.fullName).not.toContain('Kaleb');
    expect(meJson.data.profile.studentIdNumber).not.toBe('STD-2026-0042');
  });

  it('TEST 2: Student B (Hana Mohammed) shares guardian email with Student A but receives strictly isolated data', async () => {
    const studentB = workflowEngine.getStudents().find((s) => s.fullName === 'Hana Mohammed Ahmed')!;
    expect(studentB).toBeDefined();

    const cleanFirst = studentB.fullName.trim().split(/\s+/)[0]!.toLowerCase();
    const expectedTempPass = `Mafed@${cleanFirst.charAt(0).toUpperCase() + cleanFirst.slice(1)}2026!`;

    // 1. Login via username
    const req = new Request('http://localhost:3000/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: studentB.account.username,
        password: expectedTempPass,
      }),
    });

    const res = await loginRoute(req);
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.user.name).toBe('Hana Mohammed Ahmed');
    expect(json.user.username).toBe(studentB.account.username);
    expect(json.user.studentId).toBe(studentB.studentId);
    expect(json.user.name).not.toBe('Abebe Kebede Alemu');

    // 2. Fetch /api/v1/students/me
    const meReq = new NextRequest(`http://localhost:3000/api/v1/students/me?identifier=${studentB.account.username}`, {
      headers: {
        'x-user-id': json.user.id,
        'x-user-username': json.user.username,
        'x-user-actor': 'ACT_11',
        'x-student-id': studentB.studentId,
      },
    });

    const meRes = await studentMeRoute(meReq);
    expect(meRes.status).toBe(200);
    const meJson = await meRes.json();

    expect(meJson.data.profile.fullName).toBe('Hana Mohammed Ahmed');
    expect(meJson.data.profile.gender).toBe('FEMALE');
    expect(meJson.data.profile.grade).toBe('Grade 10');
    expect(meJson.data.profile.section).toBe('Section 10-A');
  });

  it('TEST 3: Student C (Dawit Tesfaye) in Grade 11 STEM logs in and sees STEM curriculum & timetable', async () => {
    const studentC = workflowEngine.getStudents().find((s) => s.fullName === 'Dawit Tesfaye Wolde')!;
    expect(studentC).toBeDefined();

    const cleanFirst = studentC.fullName.trim().split(/\s+/)[0]!.toLowerCase();
    const expectedTempPass = `Mafed@${cleanFirst.charAt(0).toUpperCase() + cleanFirst.slice(1)}2026!`;

    const req = new Request('http://localhost:3000/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: studentC.studentId, // Login with permanent student ID!
        password: expectedTempPass,
      }),
    });

    const res = await loginRoute(req);
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.user.name).toBe('Dawit Tesfaye Wolde');
    expect(json.user.studentId).toBe(studentC.studentId);

    const meReq = new NextRequest(`http://localhost:3000/api/v1/students/me?identifier=${studentC.studentId}`, {
      headers: {
        'x-user-id': json.user.id,
        'x-user-username': json.user.username,
        'x-user-actor': 'ACT_11',
        'x-student-id': studentC.studentId,
      },
    });

    const meRes = await studentMeRoute(meReq);
    const meJson = await meRes.json();

    expect(meJson.data.profile.fullName).toBe('Dawit Tesfaye Wolde');
    expect(meJson.data.profile.grade).toBe('Grade 11');
    expect(meJson.data.profile.stream).toBe('Natural Science STEM Stream');
  });

  it('TEST 4: Strict Security — Student A cannot query Student B data via URL tampering', async () => {
    const studentA = workflowEngine.getStudents().find((s) => s.fullName === 'Abebe Kebede Alemu')!;
    const studentB = workflowEngine.getStudents().find((s) => s.fullName === 'Hana Mohammed Ahmed')!;

    // Student A tries to query Student B's studentId
    const tamperingReq = new NextRequest(
      `http://localhost:3000/api/v1/students/me?identifier=${studentB.studentId}`,
      {
        headers: {
          'x-user-actor': 'ACT_11',
          'x-student-id': studentA.studentId,
          'x-user-username': studentA.account.username,
        },
      }
    );

    const res = await studentMeRoute(tamperingReq);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.error).toContain('Forbidden');
  });

  it('TEST 5: Anwar Seid (existing registered student STU-2026-0108) logs in with credentials and verifies exact isolation', async () => {
    const anwar = workflowEngine.getStudents().find((s) => s.account.username === 'student.anwar');
    if (anwar) {
      const req = new Request('http://localhost:3000/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: 'student.anwar',
          password: 'Mafed@Anwar2026!',
        }),
      });

      const res = await loginRoute(req);
      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.user.name.toLowerCase()).toContain('anwar');
      expect(json.user.studentId).toBe('STU-2026-0108');
      expect(json.user.name).not.toContain('Ousman');
      expect(json.user.name).not.toContain('Kaleb');
    }
  });
});
