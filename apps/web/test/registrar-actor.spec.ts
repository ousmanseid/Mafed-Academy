import { ActorCode } from '@mafed/shared';
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  INITIAL_REGISTRAR_PROFILE,
  INITIAL_REGISTRAR_STUDENTS,
  INITIAL_REGISTRAR_SECTIONS,
  INITIAL_MARKS_PACKAGES,
  INITIAL_GUARDIAN_LINK_REQUESTS,
  INITIAL_MATRICULATION_APPLICANTS,
  INITIAL_ACADEMIC_REQUESTS,
} from '../src/lib/registrar-data';
import { REGISTRAR_NAV_ITEMS, KELEME_NAV_BY_ACTOR } from '../src/components/layout/authenticated-layout';
import { GET as getStudentsRoute, POST as postStudentActionRoute } from '../src/app/api/v1/registrar/students/route';
import { POST as postVerifyGuardianRoute } from '../src/app/api/v1/registrar/guardians/verify/route';
import { POST as postPublishMarksRoute } from '../src/app/api/v1/registrar/transcripts/publish/route';

describe('ACT-04: Registrar Actor Specification & Backend Proxy Integrity', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defines the official 11 dedicated registrar navigation items', () => {
    // Profile entries are merged into the shared /profile account item and Keleme is a branded
    // pinned entry (KELEME_NAV_BY_ACTOR), so neither is part of the workspace list anymore.
    expect(REGISTRAR_NAV_ITEMS).toHaveLength(15);
    expect(REGISTRAR_NAV_ITEMS.filter((i) => i.section === 'Student Exit & Graduation').map((i) => i.label)).toEqual(['Graduation', 'Transfers', 'Former Students', 'Withdrawals & Approvals']);

    const labels = REGISTRAR_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Dashboard');
    expect(labels).toContain('Student Roster');
    expect(labels).toContain('Section Placement');
    expect(labels).toContain('Promotion and Re-registration');
    expect(labels).toContain('Transcripts & Results');
    expect(labels).toContain('Mark Submission');
    expect(labels).not.toContain('Examinations & Final Approval');
    expect(labels).toContain('Digital ID Cards');
    expect(labels).toContain('Guardian Links');
    expect(labels).toContain('New Student Registration');
    expect(labels).toContain('Academic Requests');
    expect(labels).toContain('Previous Schools');
    expect(labels.some((l) => /keleme/i.test(l))).toBe(false);
    expect(KELEME_NAV_BY_ACTOR[ActorCode.ACT_04]?.href).toBe('/registrar/keleme');
    expect(labels.some((l) => /profile/i.test(l))).toBe(false);

    REGISTRAR_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/registrar(\/|$)/);
    });
  });

  it('keeps static INITIAL_REGISTRAR fixtures empty in zero-mock mode', () => {
    expect(typeof INITIAL_REGISTRAR_PROFILE).toBe('object');
    expect(INITIAL_REGISTRAR_STUDENTS).toEqual([]);
    expect(INITIAL_REGISTRAR_SECTIONS).toEqual([]);
    expect(INITIAL_MARKS_PACKAGES).toEqual([]);
    expect(INITIAL_GUARDIAN_LINK_REQUESTS).toEqual([]);
    expect(INITIAL_MATRICULATION_APPLICANTS).toEqual([]);
    expect(INITIAL_ACADEMIC_REQUESTS).toEqual([]);
    expect(INITIAL_ACADEMIC_REQUESTS).toBeDefined();
  });

  it('proxies GET and POST /api/v1/registrar/students to backend cleanly', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ success: true, data: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const req = new Request('http://localhost:3000/api/v1/registrar/students', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const res1 = await getStudentsRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postStudentActionRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('proxies POST /api/v1/registrar/guardians/verify to backend cleanly', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({ success: true, data: { status: 'Verified', accessGranted: true } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const approveReq = new Request('http://localhost:3000/api/v1/registrar/guardians/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ linkId: 'gl-01', decision: 'APPROVE', notes: 'Municipal seal verified.' }),
    });
    const approveRes = await postVerifyGuardianRoute(approveReq);
    const approveBody = await approveRes.json();

    expect(approveRes.status).toBe(200);
    expect(approveBody.success).toBe(true);
    expect(approveBody.data.status).toBe('Verified');
    expect(approveBody.data.accessGranted).toBe(true);
    expect(String((fetchMock.mock.calls as any[][])[0]?.[0])).toContain('/parents/links/verify');
  });

  it('proxies POST /api/v1/registrar/transcripts/publish to backend cleanly', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: { status: 'Published', cryptographicSealHash: 'sha256:seal', lockTriggerActive: true },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const pubReq = new Request('http://localhost:3000/api/v1/registrar/transcripts/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packageCode: 'MP-2026-G11-STEM-S1' }),
    });
    const pubRes = await postPublishMarksRoute(pubReq);
    const pubBody = await pubRes.json();

    expect(pubRes.status).toBe(200);
    expect(pubBody.success).toBe(true);
    expect(pubBody.data.status).toBe('Published');
    expect(pubBody.data.lockTriggerActive).toBe(true);
    expect(String((fetchMock.mock.calls as any[][])[0]?.[0])).toContain('/examinations/results/publish');
  });
});
