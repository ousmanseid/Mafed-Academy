import { describe, it, expect, beforeEach } from 'vitest';
import { workflowEngine } from '../src/lib/server/workflow-engine';
import { emailService } from '../src/lib/server/email-service';
import { POST as loginPost } from '../src/app/api/v1/auth/login/route';
import { POST as enrollPost } from '../src/app/api/v1/registrar/enrollments/route';
import { POST as directRegPost } from '../src/app/api/v1/registrar/direct-registration/route';
import { POST as resendPost } from '../src/app/api/v1/registrar/resend-credentials/route';
import { GET as studentMeGet } from '../src/app/api/v1/students/me/route';
import { NextRequest } from 'next/server';
import { ActorCode } from '@mafed/shared';

// Students activate their minted account with a personal password via the real
// activation link. No deterministic/demo credential is ever asserted.
const ACTIVATION_PASSWORD = 'Student!Activate2026';

function activateFromUrl(activationUrl: string) {
  const token = new URL(activationUrl).searchParams.get('token');
  if (!token) throw new Error('Activation URL did not contain a token.');
  return workflowEngine.activateStudentAccount(token, ACTIVATION_PASSWORD);
}

describe('End-to-End: Three Distinct Student Registrations, Credentials & Profile Isolation', () => {
  it('TEST 1: Registers Student A, mints credentials, dispatches email, and authenticates', async () => {
    // 1. Direct registration of Student A (Tewodros Kassahun Bekele)
    const req = new Request('http://localhost:3000/api/v1/registrar/direct-registration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'BRAND_NEW',
        studentFullName: 'Tewodros Kassahun Bekele',
        gender: 'MALE',
        dateOfBirth: '2010-03-12',
        guardianFullName: 'Kassahun Bekele',
        guardianPhone: '+251911334455',
        guardianEmail: 'kassahun.bekele@gmail.com',
        academicYear: '2017 E.C. (2026/2027)',
        targetGrade: 'Grade 9',
        targetSection: 'Section 9-B',
        streamPreference: 'Foundation Secondary',
        paymentOption: 'PAID',
        registrarName: 'Meseret Berhanu Kassa (ACT-04)',
      }),
    });

    const res = await directRegPost(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.accountCreated).toBe(true);
    expect(body.data.studentMaster.fullName).toBe('Tewodros Kassahun Bekele');
    expect(body.data.accountUsername).toBe('student.tewodros');

    // 2. Verify email dispatch record
    const emailLogs = emailService.getEmailLogs();
    const studentAEmail = emailLogs.find(
      (e) =>
        e.recipientEmail === 'kassahun.bekele@gmail.com' &&
        e.subject === 'Your Student Account Has Been Created Successfully'
    );
    expect(studentAEmail).toBeDefined();
    expect(studentAEmail?.plainTextPreview).toContain('Tewodros Kassahun Bekele');
    expect(studentAEmail?.plainTextPreview).toContain('student.tewodros');
    // ZERO-MOCK: the dispatched temporary password is random, never name-derived.
    expect(studentAEmail?.plainTextPreview).toMatch(/Temporary Password: MfAa1!/);
    expect(studentAEmail?.plainTextPreview).not.toContain('Mafed@');

    // 3. Activate the account with a personal password, then log in.
    expect(activateFromUrl(body.data.activationUrl).success).toBe(true);
    const loginReq = new Request('http://localhost:3000/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: 'student.tewodros',
        password: ACTIVATION_PASSWORD,
      }),
    });

    const loginRes = await loginPost(loginReq);
    expect(loginRes.status).toBe(200);
    const loginBody = await loginRes.json();
    expect(loginBody.user.username).toBe('student.tewodros');
    expect(loginBody.user.name).toBe('Tewodros Kassahun Bekele');
    expect(loginBody.user.actorCode).toBe(ActorCode.ACT_11);
    expect(loginBody.user.dashboardUrl).toBe('/student');

    // 4. Fetch dashboard data for Student A
    const meReq = new NextRequest(
      'http://localhost:3000/api/v1/students/me?identifier=student.tewodros'
    );
    const meRes = await studentMeGet(meReq);
    expect(meRes.status).toBe(200);
    const meBody = await meRes.json();
    expect(meBody.data.profile.fullName).toBe('Tewodros Kassahun Bekele');
    expect(meBody.data.profile.grade).toBe('Grade 9');
    expect(meBody.data.profile.section).toBe('Section 9-B');
    expect(meBody.data.profile.studentIdNumber).toBe(body.data.studentMaster.studentId);
  });

  it('TEST 2: Registers Student B, authenticates, and verifies complete profile isolation from Student A', async () => {
    // 1. Direct registration of Student B (Bethlehem Haile Mengistu)
    const req = new Request('http://localhost:3000/api/v1/registrar/direct-registration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'BRAND_NEW',
        studentFullName: 'Bethlehem Haile Mengistu',
        gender: 'FEMALE',
        dateOfBirth: '2008-09-18',
        guardianFullName: 'Haile Mengistu',
        guardianPhone: '+251911889900',
        guardianEmail: 'haile.mengistu@gmail.com',
        academicYear: '2017 E.C. (2026/2027)',
        targetGrade: 'Grade 11',
        targetSection: 'Section 11-B',
        streamPreference: 'Natural Science STEM',
        paymentOption: 'PAID',
        registrarName: 'Meseret Berhanu Kassa (ACT-04)',
      }),
    });

    const res = await directRegPost(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.accountUsername).toBe('student.bethlehem');

    // 2. Activate then login as Student B
    activateFromUrl(body.data.activationUrl);
    const loginReq = new Request('http://localhost:3000/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: 'student.bethlehem',
        password: ACTIVATION_PASSWORD,
      }),
    });

    const loginRes = await loginPost(loginReq);
    expect(loginRes.status).toBe(200);
    const loginBody = await loginRes.json();
    expect(loginBody.user.username).toBe('student.bethlehem');
    expect(loginBody.user.name).toBe('Bethlehem Haile Mengistu');

    // 3. Verify Student B sees ONLY Student B data (NOT Student A or Kaleb)
    const meReq = new NextRequest(
      'http://localhost:3000/api/v1/students/me?identifier=student.bethlehem'
    );
    const meRes = await studentMeGet(meReq);
    expect(meRes.status).toBe(200);
    const meBody = await meRes.json();
    expect(meBody.data.profile.fullName).toBe('Bethlehem Haile Mengistu');
    expect(meBody.data.profile.fullName).not.toBe('Tewodros Kassahun Bekele');
    expect(meBody.data.profile.fullName).not.toBe('Kaleb Petros Yohannes');
    expect(meBody.data.profile.grade).toBe('Grade 11');
    expect(meBody.data.profile.section).toBe('Section 11-B');
    expect(meBody.data.profile.stream).toBe('Natural Science STEM Stream');
  });

  it('TEST 3: Registers Student C with same first name as Student A, verifies unique username & session isolation', async () => {
    // 1. Direct registration of Student C (Tewodros Assefa Worku) - shares first name with Student A
    const req = new Request('http://localhost:3000/api/v1/registrar/direct-registration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'TRANSFER',
        studentFullName: 'Tewodros Assefa Worku',
        gender: 'MALE',
        dateOfBirth: '2009-11-05',
        guardianFullName: 'Assefa Worku',
        guardianPhone: '+251911445566',
        guardianEmail: 'assefa.worku@gmail.com',
        academicYear: '2017 E.C. (2026/2027)',
        targetGrade: 'Grade 10',
        targetSection: 'Section 10-A',
        paymentOption: 'PAID',
        registrarName: 'Meseret Berhanu Kassa (ACT-04)',
      }),
    });

    const res = await directRegPost(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    // CRITICAL: Username must NOT collide with student.tewodros
    expect(body.data.accountUsername).not.toBe('student.tewodros');
    expect(body.data.accountUsername).toBe('student.tewodros.assefa');

    // 2. Activate then login as Student C
    activateFromUrl(body.data.activationUrl);
    const loginReq = new Request('http://localhost:3000/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: 'student.tewodros.assefa',
        password: ACTIVATION_PASSWORD,
      }),
    });

    const loginRes = await loginPost(loginReq);
    expect(loginRes.status).toBe(200);
    const loginBody = await loginRes.json();
    expect(loginBody.user.username).toBe('student.tewodros.assefa');
    expect(loginBody.user.name).toBe('Tewodros Assefa Worku');

    // 3. Verify Student C dashboard
    const meReq = new NextRequest(
      'http://localhost:3000/api/v1/students/me?identifier=student.tewodros.assefa'
    );
    const meRes = await studentMeGet(meReq);
    expect(meRes.status).toBe(200);
    const meBody = await meRes.json();
    expect(meBody.data.profile.fullName).toBe('Tewodros Assefa Worku');
    expect(meBody.data.profile.grade).toBe('Grade 10');
    expect(meBody.data.profile.section).toBe('Section 10-A');
  });

  it('ADDITIONAL: Resend credentials dispatches email without creating duplicate accounts', async () => {
    const studentCountBefore = workflowEngine.getStudents().length;

    const resendReq = new Request('http://localhost:3000/api/v1/registrar/resend-credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: 'student.tewodros',
      }),
    });

    const resendRes = await resendPost(resendReq);
    expect(resendRes.status).toBe(200);
    const resendBody = await resendRes.json();
    expect(resendBody.success).toBe(true);
    expect(resendBody.data.username).toBe('student.tewodros');
    expect(resendBody.data.recipientEmail).toBe('kassahun.bekele@gmail.com');

    // Total student records must NOT have increased
    const studentCountAfter = workflowEngine.getStudents().length;
    expect(studentCountAfter).toBe(studentCountBefore);
  });

  it('ADDITIONAL: Rejects invalid password attempts with 401', async () => {
    const loginReq = new Request('http://localhost:3000/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: 'student.tewodros',
        password: 'IncorrectPassword999!',
      }),
    });

    const loginRes = await loginPost(loginReq);
    expect(loginRes.status).toBe(401);
  });
});
