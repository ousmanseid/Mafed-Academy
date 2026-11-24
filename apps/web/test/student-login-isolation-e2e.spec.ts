import { describe, it, expect, beforeEach } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { workflowEngine } from '../src/lib/server/workflow-engine';
import { POST as loginRoute } from '../src/app/api/v1/auth/login/route';
import { GET as studentMeRoute } from '../src/app/api/v1/students/me/route';
import { NextRequest } from 'next/server';

/**
 * Student login & data isolation across multiple real registrar-minted
 * accounts. Every student is activated with a personal password through the
 * real activation flow; no demo persona, universal password, or deterministic
 * name-derived credential is used.
 */
const PERSONAL_PASSWORD = 'Isolated!Student2026';

interface RegistrationFixture {
  fullName: string;
  activationToken: string;
  studentId: string;
  username: string;
}

let studentA: RegistrationFixture;
let studentB: RegistrationFixture;
let studentC: RegistrationFixture;

async function registerAndActivate(data: {
  fullName: string;
  gender: 'MALE' | 'FEMALE';
  dob: string;
  guardianPhone: string;
  guardianEmail: string;
  grade: string;
  section: string;
  stream?: string;
  category?: 'BRAND_NEW' | 'TRANSFER';
}): Promise<RegistrationFixture> {
  const result = workflowEngine.registrarDirectRegisterStudent({
    category: data.category ?? 'BRAND_NEW',
    studentFullName: data.fullName,
    gender: data.gender,
    dateOfBirth: data.dob,
    guardianFullName: 'Kebede Alemu Haile',
    guardianPhone: data.guardianPhone,
    guardianEmail: data.guardianEmail,
    academicYear: '2017 E.C. (2026/2027)',
    targetGrade: data.grade,
    targetSection: data.section,
    streamPreference: data.stream,
    registrarName: 'Meseret Berhanu Kassa (ACT-04)',
    paymentOption: 'PAID',
  });
  expect(
    workflowEngine.activateStudentAccount(result.activationToken, PERSONAL_PASSWORD).success
  ).toBe(true);
  return {
    fullName: data.fullName,
    activationToken: result.activationToken,
    studentId: result.studentMaster.studentId,
    username: result.accountUsername,
  };
}

async function loginAs(identifier: string) {
  const req = new Request('http://localhost:3000/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password: PERSONAL_PASSWORD }),
  });
  const res = await loginRoute(req);
  expect(res.status).toBe(200);
  return res.json();
}

function meRequest(identifier: string, user: any, studentId: string) {
  return new NextRequest(`http://localhost:3000/api/v1/students/me?identifier=${encodeURIComponent(identifier)}`, {
    headers: {
      'x-user-id': user.id,
      'x-user-username': user.username,
      'x-user-actor': 'ACT_11',
      'x-student-id': studentId,
    },
  });
}

describe('Student Login & Data Isolation Multi-Account Test Suite', () => {
  beforeEach(async () => {
    workflowEngine.resetState();
    studentA = await registerAndActivate({
      fullName: 'Abebe Kebede Alemu',
      gender: 'MALE',
      dob: '2009-03-15',
      guardianPhone: '+251911112233',
      guardianEmail: 'shared.guardian.family@gmail.com',
      grade: 'Grade 9',
      section: 'Section 9-B',
    });
    studentB = await registerAndActivate({
      fullName: 'Hana Mohammed Ahmed',
      gender: 'FEMALE',
      dob: '2008-07-22',
      guardianPhone: '+251911112233',
      guardianEmail: 'shared.guardian.family@gmail.com',
      grade: 'Grade 10',
      section: 'Section 10-A',
    });
    studentC = await registerAndActivate({
      fullName: 'Dawit Tesfaye Wolde',
      gender: 'MALE',
      dob: '2007-11-10',
      guardianPhone: '+251922334455',
      guardianEmail: 'tesfaye.wolde@gmail.com',
      grade: 'Grade 11',
      section: 'Section 11-A',
      stream: 'Natural Science STEM',
      category: 'TRANSFER',
    });
  });

  it('TEST 1: Student A logs in and verifies exact profile and account mapping', async () => {
    const json = await loginAs(studentA.username);

    expect(json.user).toBeDefined();
    expect(json.user.name).toBe(studentA.fullName);
    expect(json.user.username).toBe(studentA.username);
    expect(json.user.studentId).toBe(studentA.studentId);
    expect(json.user.actorCode).toBe(ActorCode.ACT_11);

    const meRes = await studentMeRoute(
      meRequest(studentA.studentId, json.user, studentA.studentId)
    );
    expect(meRes.status).toBe(200);
    const meJson = await meRes.json();

    expect(meJson.success).toBe(true);
    expect(meJson.data.profile.fullName).toBe(studentA.fullName);
    expect(meJson.data.profile.studentIdNumber).toBe(studentA.studentId);
    expect(meJson.data.profile.grade).toBe('Grade 9');
    expect(meJson.data.profile.section).toBe('Section 9-B');
    expect(meJson.data.profile.stream).toBe('Foundation Secondary Stream');
    // Strict isolation: no other student's data leaks into this profile.
    expect(meJson.data.profile.fullName).not.toContain('Hana');
    expect(meJson.data.profile.fullName).not.toContain('Dawit');
    expect(meJson.data.profile.studentIdNumber).not.toBe(studentB.studentId);
  });

  it('TEST 2: Student B shares a guardian with Student A but receives strictly isolated data', async () => {
    const json = await loginAs(studentB.username);

    expect(json.user.name).toBe(studentB.fullName);
    expect(json.user.username).toBe(studentB.username);
    expect(json.user.studentId).toBe(studentB.studentId);
    expect(json.user.name).not.toBe(studentA.fullName);

    const meRes = await studentMeRoute(
      meRequest(studentB.username, json.user, studentB.studentId)
    );
    expect(meRes.status).toBe(200);
    const meJson = await meRes.json();

    expect(meJson.data.profile.fullName).toBe(studentB.fullName);
    expect(meJson.data.profile.gender).toBe('FEMALE');
    expect(meJson.data.profile.grade).toBe('Grade 10');
    expect(meJson.data.profile.section).toBe('Section 10-A');
    expect(meJson.data.profile.studentIdNumber).not.toBe(studentA.studentId);
  });

  it('TEST 3: Student C in Grade 11 STEM logs in with permanent Student ID and sees STEM curriculum', async () => {
    const json = await loginAs(studentC.studentId);

    expect(json.user.name).toBe(studentC.fullName);
    expect(json.user.studentId).toBe(studentC.studentId);

    const meRes = await studentMeRoute(
      meRequest(studentC.studentId, json.user, studentC.studentId)
    );
    const meJson = await meRes.json();

    expect(meJson.data.profile.fullName).toBe(studentC.fullName);
    expect(meJson.data.profile.grade).toBe('Grade 11');
    expect(meJson.data.profile.stream).toBe('Natural Science STEM Stream');
  });

  it('TEST 4: Strict Security — Student A cannot query Student B data via URL tampering', async () => {
    const json = await loginAs(studentA.username);

    const tamperingReq = new NextRequest(
      `http://localhost:3000/api/v1/students/me?identifier=${encodeURIComponent(studentB.studentId)}`,
      {
        headers: {
          'x-user-id': json.user.id,
          'x-user-username': json.user.username,
          'x-user-actor': 'ACT_11',
          'x-student-id': studentA.studentId,
        },
      }
    );

    const res = await studentMeRoute(tamperingReq);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toContain('Forbidden');
  });

  it('TEST 5: A fourth activated student is fully isolated from the first three', async () => {
    const studentD = await registerAndActivate({
      fullName: 'Anwar Seid Mohammed',
      gender: 'MALE',
      dob: '2009-06-01',
      guardianPhone: '+251933445566',
      guardianEmail: 'anwar.guardian@example.com',
      grade: 'Grade 9',
      section: 'Section 9-C',
    });

    const json = await loginAs(studentD.username);
    expect(json.user.name.toLowerCase()).toContain('anwar');
    expect(json.user.studentId).toBe(studentD.studentId);
    expect(json.user.name).not.toContain('Ousman');
    expect(json.user.name).not.toContain('Kaleb');
    expect(json.user.name).not.toContain('Abebe');
    expect(json.user.studentId).not.toBe(studentA.studentId);
  });
});
