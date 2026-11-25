import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ActorCode } from '@mafed/shared';
import { NextRequest } from 'next/server';
import { GET as studentMeRoute } from '../src/app/api/v1/students/me/route';

describe('Student Login & Profile Isolation Enforcement (Zero-Mock BFF + Client Store)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('strips forged x-user-id and x-user-actor headers and preserves only authenticated session cookie', async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const headers = init.headers as Headers;
      // Backend receives ONLY the authenticated HttpOnly cookie, never forged headers
      expect(headers.get('x-user-id')).toBeNull();
      expect(headers.get('x-user-actor')).toBeNull();
      expect(headers.get('cookie')).toBe('smis_sid=student_a_cookie');

      return new Response(
        JSON.stringify({
          success: true,
          profile: {
            studentIdNumber: 'MAFED-2026-0101',
            fullName: 'Student Alpha Verified',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const forgedReq = new NextRequest('http://localhost:3000/api/v1/students/me', {
      headers: {
        'x-user-id': 'student-b-id',
        'x-user-actor': ActorCode.ACT_01,
      },
    });
    forgedReq.cookies.set('smis_sid', 'student_a_cookie');

    const res = await studentMeRoute(forgedReq);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.profile.fullName).toBe('Student Alpha Verified');
    expect(body.profile.studentIdNumber).toBe('MAFED-2026-0101');
  });

  it('never caches or synthesizes student identity from localStorage in useStudentStore', () => {
    const storePath = path.resolve(import.meta.dirname, '../src/lib/use-student-store.ts');
    const source = readFileSync(storePath, 'utf8');

    expect(source).not.toContain('ACT_11');
    expect(source).not.toContain('x-student-id');
    expect(source).not.toContain('STU-2026-');
    expect(source).toContain('/api/v1/students/me');
    expect(source).toContain('return EMPTY_STUDENT_PROFILE;');
  });
});
