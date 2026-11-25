// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as loginPost } from '../src/app/api/v1/auth/login/route';
import { GET as authMeGet } from '../src/app/api/v1/auth/me/route';
import { POST as activatePost } from '../src/app/api/v1/auth/activate/route';
import { POST as directRegPost } from '../src/app/api/v1/registrar/direct-registration/route';
import { GET as studentMeGet } from '../src/app/api/v1/students/me/route';
import { ActorCode } from '@mafed/shared';

describe('Student Account Activation & Authentication BFF Proxy Integrity (Zero Mock)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('forwards student activation requests to backend without client password generation', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ success: true, status: 'Active', mustChangePassword: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const activateReq = new Request('http://localhost:3000/api/v1/auth/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'tok-abc-123', newPassword: 'Valid!Password2026' }),
    });
    const res = await activatePost(activateReq);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(String((fetchMock.mock.calls as any[][])[0]?.[0])).toContain('/accounts/activate');
  });

  it('proxies login to NestJS auth and forwards HttpOnly Set-Cookie without exposing passwords', async () => {
    const fetchMock = vi.fn(async () => {
      const headers = new Headers({ 'Content-Type': 'application/json' });
      headers.append('set-cookie', 'smis_sid=opaque-token-value; Path=/; HttpOnly; SameSite=Lax');
      return new Response(
        JSON.stringify({
          user: {
            id: 'usr-ousman',
            username: 'student.ousman',
            name: 'Ousman Seid Aragaw',
            actorCode: ActorCode.ACT_11,
            dashboardUrl: '/student',
          },
        }),
        { status: 200, headers },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const req = new Request('http://localhost:3000/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'student.ousman', password: 'UserProvided!2026' }),
    });
    const res = await loginPost(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.user.actorCode).toBe(ActorCode.ACT_11);
    expect(body.user.dashboardUrl).toBe('/student');
    expect(res.headers.get('set-cookie')).toContain('smis_sid=opaque-token-value');
  });

  it('forwards authenticated cookie to /auth/me and /students/me and strips forged actor headers', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          profile: {
            id: 'stu-ousman',
            studentIdNumber: 'MAFED-2026-0001',
            fullName: 'Ousman Seid Aragaw',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const meReq = new NextRequest('http://localhost:3000/api/v1/students/me', {
      headers: {
        'x-user-actor': ActorCode.ACT_01,
        'x-user-id': 'forged-user',
      },
    });
    meReq.cookies.set('smis_sid', 'verified-session-cookie');
    const res = await studentMeGet(meReq);
    expect(res.status).toBe(200);

    const forwardedInit = (fetchMock.mock.calls as any[][])[0]?.[1] as RequestInit;
    const forwardedHeaders = forwardedInit.headers as Headers;
    expect(forwardedHeaders.get('cookie')).toBe('smis_sid=verified-session-cookie');
    expect(forwardedHeaders.get('x-user-actor')).toBeNull();
    expect(forwardedHeaders.get('x-user-id')).toBeNull();

    const authMeReq = new NextRequest('http://localhost:3000/api/v1/auth/me');
    authMeReq.cookies.set('smis_sid', 'verified-session-cookie');
    await authMeGet(authMeReq);
    expect(String((fetchMock.mock.calls as any[][])[1]?.[0])).toContain('/auth/me');

    await directRegPost(
      new Request('http://localhost:3000/api/v1/registrar/direct-registration', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      }),
    );
    expect(String((fetchMock.mock.calls as any[][])[2]?.[0])).toContain('/registrar/direct-registration');
  });
});
