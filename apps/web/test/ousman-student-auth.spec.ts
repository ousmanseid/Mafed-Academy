import { describe, it, expect } from 'vitest';
import { workflowEngine } from '../src/lib/server/workflow-engine';
import { POST } from '../src/app/api/v1/auth/login/route';
import { PATCH as admissionsPatch } from '../src/app/api/v1/admissions/applications/route';
import { GET as studentMeGet } from '../src/app/api/v1/students/me/route';
import { ActorCode } from '@mafed/shared';

describe('Ousman Seid Student Authentication & Profile Integrity', () => {
  it('approves ADM-2026-185144 in admissions and sends to finance queue without errors', async () => {
    const existing = workflowEngine.getApplicationByNumber('ADM-2026-185144');
    if (existing) {
      existing.status = 'Submitted';
    }

    const req = new Request('http://localhost:3000/api/v1/admissions/applications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        applicationNumber: 'ADM-2026-185144',
        action: 'APPROVE',
        officerName: 'Biruk Worku Tesfaye (ACT-05)',
        notes: 'Prerequisites, identity, and eligibility verified compliant by Admission Officer.',
      }),
    });

    const res = await admissionsPatch(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.status).toBe('Approved by Admission — Awaiting Finance');
  });

  it('authenticates student.ousman with individual password Mafed@Ousman2026!', () => {
    const res = workflowEngine.authenticate('student.ousman', 'Mafed@Ousman2026!');
    expect(res.success).toBe(true);
    expect(res.user).toBeDefined();
    expect(res.user?.actorCode).toBe(ActorCode.ACT_11);
    expect(res.user?.roleTitle).toBe('Secondary Scholar');
    expect(res.user?.dashboardUrl).toBe('/student');
    expect(res.user?.name).toBe('Ousman Seid Aragaw');
  });

  it('authenticates student.ousman with universal institutional password Mafed2026!Pass', () => {
    const res = workflowEngine.authenticate('student.ousman', 'Mafed2026!Pass');
    expect(res.success).toBe(true);
    expect(res.user?.actorCode).toBe(ActorCode.ACT_11);
  });

  it('authenticates student.ousman with simplified identifier ousman', () => {
    const res = workflowEngine.authenticate('ousman', 'Mafed@Ousman2026!');
    expect(res.success).toBe(true);
    expect(res.user?.actorCode).toBe(ActorCode.ACT_11);
  });

  it('authenticates student.ousman with permanent Student ID STU-2026-0105', () => {
    const res = workflowEngine.authenticate('STU-2026-0105', 'Mafed@Ousman2026!');
    expect(res.success).toBe(true);
    expect(res.user?.actorCode).toBe(ActorCode.ACT_11);
  });

  it('authenticates student.ousman via HTTP POST /api/v1/auth/login', async () => {
    const req = new Request('http://localhost:3000/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: 'student.ousman',
        password: 'Mafed@Ousman2026!',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.user).toBeDefined();
    expect(body.user.username).toBe('student.ousman');
    expect(body.user.actorCode).toBe(ActorCode.ACT_11);
    expect(body.user.dashboardUrl).toBe('/student');
  });

  it('loads student profile from /api/v1/students/me for student.ousman', async () => {
    const req = new Request('http://localhost:3000/api/v1/students/me?identifier=student.ousman', {
      method: 'GET',
    });

    const res = await studentMeGet(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.profile.fullName).toBe('Ousman Seid Aragaw');
    expect(body.data.profile.studentIdNumber).toBe('STU-2026-0105');
    expect(body.data.profile.grade).toBe('Grade 9');
    expect(body.data.profile.section).toBe('Section 9-A');
  });

  it('authenticates student.ousman with surrounding quotes/backticks in input', async () => {
    const req = new Request('http://localhost:3000/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: '`student.ousman`',
        password: '`Mafed@Ousman2026!`',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.user.username).toBe('student.ousman');
  });

  it('rejects incorrect password attempts with clear failure status', () => {
    const res = workflowEngine.authenticate('student.ousman', 'WrongPassword123!');
    expect(res.success).toBe(false);
    expect(res.user).toBeUndefined();
  });
});
