import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { GET as bootstrapGet, POST as bootstrapPost } from '../src/app/api/v1/auth/bootstrap/route';
import { GET as actorsGet, POST as actorsPost } from '../src/app/api/v1/superadmin/actors/route';
import { PATCH as actorPatch, DELETE as actorDelete } from '../src/app/api/v1/superadmin/actors/[id]/route';
import { POST as resetPwPost } from '../src/app/api/v1/superadmin/actors/[id]/reset-password/route';
import { GET as rolesGet } from '../src/app/api/v1/superadmin/roles/route';
import { POST as unlockPost } from '../src/app/api/v1/superadmin/lockouts/[userId]/unlock/route';

describe('Super Admin & Actor Management BFF Proxy Integration Suite', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('never embeds hardcoded Super Admin passwords in setup or login pages', () => {
    const webRoot = path.resolve(import.meta.dirname, '..');
    const setupSource = readFileSync(path.join(webRoot, 'src/app/(public)/setup/page.tsx'), 'utf8');
    const loginSource = readFileSync(path.join(webRoot, 'src/app/(public)/login/page.tsx'), 'utf8');
    const superPageSource = readFileSync(path.join(webRoot, 'src/app/(authenticated)/admin/super/page.tsx'), 'utf8');

    for (const src of [setupSource, loginSource, superPageSource]) {
      expect(src).not.toContain('Mafed@SuperAdmin');
      expect(src).not.toContain('Password123');
      expect(src).not.toContain('createPassword');
    }
  });

  it('proxies bootstrap status check and provisioning POST to NestJS IAM backend', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ initialized: false, setupAllowed: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, username: 'root.admin' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const statusRes = await bootstrapGet(new Request('http://localhost:3000/api/v1/auth/bootstrap'));
    expect(statusRes.status).toBe(200);
    expect((await statusRes.json()).initialized).toBe(false);

    const createRes = await bootstrapPost(
      new Request('http://localhost:3000/api/v1/auth/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'root.admin' }),
      }),
    );
    expect(createRes.status).toBe(201);
    expect(String((fetchMock.mock.calls as any[][])[1]?.[0])).toContain('/auth/bootstrap');
  });

  it('proxies actor CRUD, password recovery link issuance, role matrix, and lockout unlock to backend', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ success: true, actors: [], roles: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await actorsGet(new Request('http://localhost:3000/api/v1/superadmin/actors?roleCode=ACT-04'));
    await actorsPost(
      new Request('http://localhost:3000/api/v1/superadmin/actors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roleCode: 'ACT-04', email: 'registrar@mafed.edu.et' }),
      }),
    );
    await actorPatch(
      new Request('http://localhost:3000/api/v1/superadmin/actors/usr-1', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'Suspended' }),
      }),
      { params: { id: 'usr-1' } },
    );
    await actorDelete(new Request('http://localhost:3000/api/v1/superadmin/actors/usr-1', { method: 'DELETE' }), {
      params: { id: 'usr-1' },
    });
    await resetPwPost(new Request('http://localhost:3000/api/v1/superadmin/actors/usr-1/reset-password', { method: 'POST' }), {
      params: { id: 'usr-1' },
    });
    await rolesGet(new Request('http://localhost:3000/api/v1/superadmin/roles'));
    await unlockPost(new Request('http://localhost:3000/api/v1/superadmin/lockouts/usr-1/unlock', { method: 'POST' }), {
      params: { userId: 'usr-1' },
    });

    const calledUrls = (fetchMock.mock.calls as any[][]).map((c) => String(c[0]));
    expect(calledUrls[0]).toContain('/superadmin/actors?roleCode=ACT-04');
    expect(calledUrls[1]).toContain('/superadmin/actors');
    expect(calledUrls[2]).toContain('/superadmin/actors/usr-1');
    expect(calledUrls[3]).toContain('/superadmin/actors/usr-1');
    expect(calledUrls[4]).toContain('/superadmin/actors/usr-1/reset-password');
    expect(calledUrls[5]).toContain('/superadmin/roles');
    expect(calledUrls[6]).toContain('/superadmin/lockouts/usr-1/unlock');
  });
});
