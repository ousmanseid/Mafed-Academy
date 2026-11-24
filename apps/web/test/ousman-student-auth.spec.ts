import { describe, it, expect } from 'vitest';
import { workflowEngine } from '../src/lib/server/workflow-engine';
import { POST as loginPost } from '../src/app/api/v1/auth/login/route';
import { POST as directRegPost } from '../src/app/api/v1/registrar/direct-registration/route';
import { GET as studentMeGet } from '../src/app/api/v1/students/me/route';
import { ActorCode } from '@mafed/shared';

/**
 * Student account activation & authentication integrity.
 * The student is created through the real Registrar workflow; no demo persona,
 * universal password, or deterministic name-based credential is used.
 */
const PERSONAL_PASSWORD = 'Secure!Student2026';

async function registerStudent(fullName: string, guardianEmail: string) {
  const req = new Request('http://localhost:3000/api/v1/registrar/direct-registration', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      category: 'BRAND_NEW',
      studentFullName: fullName,
      gender: 'MALE',
      dateOfBirth: '2010-03-12',
      guardianFullName: 'Test Guardian',
      guardianPhone: '+251911000000',
      guardianEmail,
      academicYear: '2017 E.C. (2026/2027)',
      targetGrade: 'Grade 9',
      targetSection: 'Section 9-A',
      streamPreference: 'Foundation Secondary',
      paymentOption: 'PAID',
      registrarName: 'Meseret Berhanu Kassa (ACT-04)',
    }),
  });
  const response = await directRegPost(req);
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.data.accountCreated).toBe(true);

  const token = new URL(body.data.activationUrl).searchParams.get('token');
  expect(token).toBeTruthy();
  expect(workflowEngine.activateStudentAccount(token!, PERSONAL_PASSWORD).success).toBe(true);
  return body.data;
}

describe('Student Account Activation & Authentication Integrity (zero mock credentials)', () => {
  it('rejects the removed universal password and deterministic name-based passwords', async () => {
    const registration = await registerStudent(
      'Ousman Seid Aragaw',
      `ousman.negative.${Date.now()}@example.com`
    );

    expect(workflowEngine.authenticate(registration.accountUsername, 'Mafed2026!Pass').success).toBe(false);
    expect(workflowEngine.authenticate(registration.accountUsername, 'Mafed@Ousman2026!').success).toBe(false);
    expect(workflowEngine.authenticate(registration.accountUsername, PERSONAL_PASSWORD).success).toBe(true);
  });

  it('authenticates an activated student through the direct engine and HTTP login', async () => {
    const registration = await registerStudent(
      'Ousman Seid Aragaw',
      `ousman.${Date.now()}@example.com`,
      'auth'
    );

    const directAuth = workflowEngine.authenticate(registration.accountUsername, PERSONAL_PASSWORD);
    expect(directAuth.success).toBe(true);
    expect(directAuth.user?.actorCode).toBe(ActorCode.ACT_11);
    expect(directAuth.user?.name).toBe('Ousman Seid Aragaw');
    expect(directAuth.user?.dashboardUrl).toBe('/student');

    const req = new Request('http://localhost:3000/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: registration.accountUsername, password: PERSONAL_PASSWORD }),
    });
    const res = await loginPost(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.user.username).toBe(registration.accountUsername);
    expect(body.user.actorCode).toBe(ActorCode.ACT_11);
    expect(body.user.dashboardUrl).toBe('/student');
  });

  it('accepts a permanent Student ID as identifier and normalizes quoting/backticks', async () => {
    const registration = await registerStudent(
      'Ousman Seid Aragaw',
      `ousman.id.${Date.now()}@example.com`,
      'id'
    );

    const byId = workflowEngine.authenticate(
      registration.studentMaster.studentId,
      PERSONAL_PASSWORD
    );
    expect(byId.success).toBe(true);
    expect(byId.user?.name).toBe('Ousman Seid Aragaw');

    const req = new Request('http://localhost:3000/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: `\`${registration.accountUsername}\``,
        password: `\`${PERSONAL_PASSWORD}\``,
      }),
    });
    const res = await loginPost(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.user.username).toBe(registration.accountUsername);
  });

  it('loads the authenticated student profile from /api/v1/students/me', async () => {
    const registration = await registerStudent(
      'Ousman Seid Aragaw',
      `ousman.profile.${Date.now()}@example.com`,
      'profile'
    );

    const req = new Request(
      `http://localhost:3000/api/v1/students/me?identifier=${encodeURIComponent(registration.accountUsername)}`,
      { method: 'GET' }
    );
    const res = await studentMeGet(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.profile.fullName).toBe('Ousman Seid Aragaw');
    expect(body.data.profile.studentIdNumber).toBe(registration.studentMaster.studentId);
  });

  it('rejects incorrect password attempts', async () => {
    const registration = await registerStudent(
      'Ousman Seid Aragaw',
      `ousman.wrong.${Date.now()}@example.com`,
      'wrong'
    );
    const res = workflowEngine.authenticate(registration.accountUsername, 'WrongPassword123!');
    expect(res.success).toBe(false);
    expect(res.user).toBeUndefined();
  });
});
