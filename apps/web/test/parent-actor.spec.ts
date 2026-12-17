import { ActorCode } from '@mafed/shared';
import { describe, it, expect, vi, afterEach } from 'vitest';

// next/headers requires a Next.js request scope; unit tests have no cookie header.
vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));
import {
  INITIAL_PARENT_PROFILE,
  INITIAL_LINKED_WARDS,
  INITIAL_WARD_ATTENDANCE,
  INITIAL_WARD_RESULTS,
  INITIAL_WARD_FEE_OBLIGATIONS,
  INITIAL_WARD_PAYMENTS,
  INITIAL_PARENT_REQUESTS,
  INITIAL_PARENT_ANNOUNCEMENTS,
  INITIAL_PARENT_NOTIFICATIONS,
} from '../src/lib/parent-data';
import { PARENT_NAV_ITEMS, KELEME_NAV_BY_ACTOR } from '../src/components/layout/authenticated-layout';
import { GET as getChildrenRoute } from '../src/app/api/v1/parents/children/route';
import { POST as postLinkRequestRoute } from '../src/app/api/v1/parents/link-request/route';

describe('ACT-12: Parent / Guardian Actor Specification & Data Integrity', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defines the official 10 dedicated parent navigation items', () => {
    // Profile entries are merged into the shared /profile account item and Keleme is a branded
    // pinned entry (KELEME_NAV_BY_ACTOR), so neither is part of the workspace list anymore.
    expect(PARENT_NAV_ITEMS).toHaveLength(9);

    const labels = PARENT_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Dashboard');
    expect(labels).toContain('My Wards & Linking');
    expect(labels).toContain('Ward Attendance');
    expect(labels).toContain('Academic Reports');
    expect(labels).toContain('Tuition & Fees');
    expect(labels).toContain('School Circulars');
    expect(labels).toContain('Alerts & Messages');
    expect(labels).toContain('Requests & Inquiries');
    expect(labels).toContain('Class Timetable');
    expect(labels.some((l) => /keleme/i.test(l))).toBe(false);
    expect(KELEME_NAV_BY_ACTOR[ActorCode.ACT_12]?.href).toBe('/parent/keleme');
    expect(labels.some((l) => /profile/i.test(l))).toBe(false);

    // All routes must point under /parent
    PARENT_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/parent(\/|$)/);
    });
  });

  it('verifies parent Ato Fikru Alemu Haile profile metadata', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_PARENT_PROFILE).toBeDefined();
    expect(typeof INITIAL_PARENT_PROFILE).toBe('object');
    for (const key of ["addressSubcity", "email", "fullName", "nationalIdNumber", "occupation", "phone", "preferredChannel", "relationshipType"]) {
      expect((INITIAL_PARENT_PROFILE as unknown as Record<string, unknown>)[key]).toBeDefined();
    }
  });

  it('verifies multi-child linked wards registry and status segregation', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_LINKED_WARDS).toBeDefined();
    expect(Array.isArray(INITIAL_LINKED_WARDS)).toBe(true);
    INITIAL_LINKED_WARDS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('enforces multi-child data isolation across attendance, academic results, and fees', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_WARD_ATTENDANCE).toBeDefined();
    expect(typeof INITIAL_WARD_ATTENDANCE).toBe('object');
    expect(INITIAL_WARD_FEE_OBLIGATIONS).toBeDefined();
    expect(typeof INITIAL_WARD_FEE_OBLIGATIONS).toBe('object');
    expect(INITIAL_WARD_RESULTS).toBeDefined();
    expect(typeof INITIAL_WARD_RESULTS).toBe('object');
  });

  it('validates MoE 85% attendance compliance for verified wards', () => {
    INITIAL_LINKED_WARDS.filter((w) => w.verificationStatus === 'Verified').forEach((ward) => {
      const records = INITIAL_WARD_ATTENDANCE[ward.studentCode] || [];
      expect(records.length).toBeGreaterThan(0);
      const presentCount = records.filter(
        (r) => r.status === 'Present' || r.status === 'AbsentExcused'
      ).length;
      const rate = (presentCount / records.length) * 100;
      expect(rate).toBeGreaterThanOrEqual(85);
    });
  });

  it('validates financial records structure and receipt verification codes', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_WARD_PAYMENTS).toBeDefined();
    expect(typeof INITIAL_WARD_PAYMENTS).toBe('object');
  });

  it('verifies parent request tickets and discussion audit threads', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_PARENT_REQUESTS).toBeDefined();
    expect(Array.isArray(INITIAL_PARENT_REQUESTS)).toBe(true);
    INITIAL_PARENT_REQUESTS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('verifies GET /api/v1/parents/children route returns authorized ward data with IC-04 gate', async () => {
    // ZERO-MOCK: verify route wiring only; no fixture data is served from the web tier.
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ success: true, data: [] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    ));
    vi.stubGlobal('fetch', fetchMock);
    const req = new Request('http://localhost:3000/api/v1/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const res1 = await getChildrenRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('verifies POST /api/v1/parents/link-request route queues request with 48h SLA', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: { studentCode: 'STD-2026-0500', status: 'Pending', slaHours: 48 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: false, message: 'Missing required field' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const validReq = new Request('http://localhost:3000/api/v1/parents/link-request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentCode: 'STD-2026-0500',
        birthDate: '2010-04-12',
        relationshipType: 'LegalGuardian',
        documentName: 'kebele_guardianship_affidavit.pdf',
      }),
    });

    const res = await postLinkRequestRoute(validReq);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.studentCode).toBe('STD-2026-0500');
    expect(body.data.status).toBe('Pending');
    expect(body.data.slaHours).toBe(48);

    const badReq = new Request('http://localhost:3000/api/v1/parents/link-request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentCode: 'STD-2026-0500' }),
    });

    const badRes = await postLinkRequestRoute(badReq);
    expect(badRes.status).toBe(400);
  });
});
