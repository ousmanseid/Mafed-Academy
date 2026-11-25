import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { GET as activateGet, POST as activatePost } from '../src/app/api/v1/auth/activate/route';
import { POST as resetPasswordPost } from '../src/app/api/v1/auth/reset-password/route';

describe('Actor Account Activation & Password Setup E2E Suite', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('never contains mock passwords, demo tokens, or hardcoded credentials in activation pages', () => {
    const webRoot = path.resolve(import.meta.dirname, '..');
    const activateSource = readFileSync(path.join(webRoot, 'src/app/(public)/activate/page.tsx'), 'utf8');
    const loginSource = readFileSync(path.join(webRoot, 'src/app/(public)/login/page.tsx'), 'utf8');

    for (const src of [activateSource, loginSource]) {
      expect(src).not.toContain('Mafed@SuperAdmin');
      expect(src).not.toContain('UniversalMaster123');
      expect(src).not.toContain('MockToken');
      expect(src).not.toContain('DemoUser');
    }
  });

  it('proxies GET /api/v1/auth/activate to NestJS /accounts/activate with token query param', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          valid: true,
          purpose: 'Activation',
          username: 'teacher.hanna',
          fullName: 'Hanna Kebede',
          roleTitle: 'Teacher',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await activateGet(new Request('http://localhost:3000/api/v1/auth/activate?token=sec_token_1234567890123456'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.valid).toBe(true);
    expect(data.username).toBe('teacher.hanna');

    const calledUrl = String((fetchMock.mock.calls as any[][])[0]?.[0]);
    expect(calledUrl).toContain('/accounts/activate?token=sec_token_1234567890123456');
  });

  it('proxies POST /api/v1/auth/activate with payload to /accounts/activate and returns success', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          message: 'Account successfully activated. You may now log in.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await activatePost(
      new Request('http://localhost:3000/api/v1/auth/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: 'sec_token_1234567890123456',
          password: 'ValidPassword123!',
          confirmPassword: 'ValidPassword123!',
        }),
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);

    const calledUrl = String((fetchMock.mock.calls as any[][])[0]?.[0]);
    expect(calledUrl).toContain('/accounts/activate');
  });

  it('handles backend error envelope gracefully without throwing unhandled exceptions', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: 'ERR-09',
            message: 'Invalid account transition from PendingActivation to Active (WF-10).',
            subCode: 'INVALID_ACCOUNT_TRANSITION',
            requestId: 'req_test_123',
          },
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await activatePost(
      new Request('http://localhost:3000/api/v1/auth/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: 'sec_token_1234567890123456',
          password: 'Weak',
          confirmPassword: 'Weak',
        }),
      }),
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error.code).toBe('ERR-09');
    expect(data.error.message).toContain('Invalid account transition');
  });

  it('proxies POST /api/v1/auth/reset-password to /accounts/reset-password', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          message: 'Password has been reset.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await resetPasswordPost(
      new Request('http://localhost:3000/api/v1/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: 'sec_recovery_token_123456',
          newPassword: 'NewStrongPassword123!',
          confirmPassword: 'NewStrongPassword123!',
        }),
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);

    const calledUrl = String((fetchMock.mock.calls as any[][])[0]?.[0]);
    expect(calledUrl).toContain('/accounts/reset-password');
  });
});
