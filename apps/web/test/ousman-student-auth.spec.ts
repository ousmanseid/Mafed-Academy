import { describe, it, expect } from 'vitest';
import { workflowEngine } from '../src/lib/server/workflow-engine';
import { POST } from '../src/app/api/v1/auth/login/route';
import { ActorCode } from '@mafed/shared';

describe('Ousman Seid Student Authentication & Profile Integrity', () => {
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
