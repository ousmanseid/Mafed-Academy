import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { POST as loginPost } from '../src/app/api/v1/auth/login/route';
import { POST as directRegPost } from '../src/app/api/v1/registrar/direct-registration/route';
import { POST as enrollPost } from '../src/app/api/v1/registrar/enrollments/route';
import { POST as resendPost } from '../src/app/api/v1/registrar/resend-credentials/route';
import { GET as studentMeGet } from '../src/app/api/v1/students/me/route';
import { ActorCode } from '@mafed/shared';

describe('Student Registration, Activation Policy & Profile Isolation Proxy Suite', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('never renders or stores plaintext temporary passwords in the Registrar console', () => {
    const registrarPagePath = path.resolve(import.meta.dirname, '../src/app/(authenticated)/registrar/page.tsx');
    const source = readFileSync(registrarPagePath, 'utf8');
    expect(source).not.toContain('temporaryPassword');
    expect(source).toContain('Registration Completed');
  });

  it('forwards registrar direct-registration and enrollment requests cleanly to backend', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          success: true,
          studentId: 'MAFED-2026-0009',
          username: 'student.tewodros',
          accountStatus: 'PendingActivation',
          emailSent: true,
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const regRes = await directRegPost(
      new Request('http://localhost:3000/api/v1/registrar/direct-registration', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: 'smis_sid=registrar-session' },
        body: JSON.stringify({ studentFullName: 'Tewodros Kassahun' }),
      }),
    );
    expect(regRes.status).toBe(201);
    const regBody = await regRes.json();
    expect(regBody.accountStatus).toBe('PendingActivation');
    expect(regBody.temporaryPassword).toBeUndefined();

    await enrollPost(
      new Request('http://localhost:3000/api/v1/registrar/enrollments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      }),
    );
    await resendPost(
      new Request('http://localhost:3000/api/v1/registrar/resend-credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      }),
    );

    const calledUrls = (fetchMock.mock.calls as any[][]).map((c) => String(c[0]));
    expect(calledUrls[0]).toContain('/registrar/direct-registration');
    expect(calledUrls[1]).toContain('/registrar/enrollments');
    expect(calledUrls[2]).toContain('/registrar/resend-credentials');
  });

  it('keeps distinct authenticated student sessions strictly isolated on /students/me', async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const cookie = (init.headers as Headers).get('cookie');
      const name = cookie?.includes('session_b') ? 'Bethlehem Haile' : 'Tewodros Kassahun';
      return new Response(JSON.stringify({ profile: { fullName: name, actorCode: ActorCode.ACT_11 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const reqA = new NextRequest('http://localhost:3000/api/v1/students/me');
    reqA.cookies.set('smis_sid', 'session_a');
    const reqB = new NextRequest('http://localhost:3000/api/v1/students/me');
    reqB.cookies.set('smis_sid', 'session_b');

    const resA = await studentMeGet(reqA);
    const resB = await studentMeGet(reqB);
    expect((await resA.json()).profile.fullName).toBe('Tewodros Kassahun');
    expect((await resB.json()).profile.fullName).toBe('Bethlehem Haile');

    await loginPost(
      new Request('http://localhost:3000/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'student.tewodros', password: 'UserChosen!2026' }),
      }),
    );
    expect(String((fetchMock.mock.calls as any[][])[2]?.[0])).toContain('/auth/login');
  });
});
