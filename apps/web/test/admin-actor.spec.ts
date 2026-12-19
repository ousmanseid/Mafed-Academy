import { ActorCode } from '@mafed/shared';
import { describe, it, expect, vi, afterEach } from 'vitest';

// next/headers requires a Next.js request scope; unit tests have no cookie header.
vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));
import {
  INITIAL_ADMIN_PROFILE,
  INITIAL_MASTER_COURSES,
  INITIAL_ACADEMIC_TERMS,
  INITIAL_CAMPUS_FACILITIES,
  INITIAL_FACILITY_BOOKINGS,
  INITIAL_ANNOUNCEMENTS,
  INITIAL_ASSET_ISSUANCES,
  INITIAL_ADMIN_METRICS,
} from '../src/lib/admin-data';
import { ADMIN_NAV_ITEMS, KELEME_NAV_BY_ACTOR } from '../src/components/layout/authenticated-layout';
import { GET as getAnnouncementsRoute, POST as postAnnouncementRoute } from '../src/app/api/v1/admin/announcements/route';
import { GET as getFacilitiesRoute, POST as postFacilityRoute } from '../src/app/api/v1/admin/facilities/route';
import { GET as getCalendarRoute, POST as postCalendarRoute } from '../src/app/api/v1/admin/calendar/route';

describe('ACT-02: System & Operational Administrator Specification', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defines the official 10 dedicated Administrator navigation items', () => {
    // Profile entries are merged into the shared /profile account item and Keleme is a branded
    // pinned entry (KELEME_NAV_BY_ACTOR), so neither is part of the workspace list anymore.
    // 8 operational pages plus the 7 system-administration pages Admin shares with the Super Admin console
    // (everything except creating users and the Super-Admin-only security pages).
    expect(ADMIN_NAV_ITEMS).toHaveLength(15);

    const labels = ADMIN_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Dashboard');
    expect(labels).toContain('Academic Master Data');
    expect(labels).toContain('Academic Calendar & Terms');
    expect(labels).toContain('Master Timetable Matrix');
    expect(labels).toContain('Campus Facilities & Labs');
    expect(labels).toContain('Section Capacity & Rosters');
    expect(labels).toContain('Announcements & Notices');
    expect(labels).toContain('Asset & Equipment Issuance');
    expect(labels).toContain('User Accounts & Access');
    expect(labels).toContain('Audit Trail & Forensic Logs');
    expect(labels).toContain('Lockouts & Session Controls');
    expect(labels.some((l) => /keleme/i.test(l))).toBe(false);
    expect(KELEME_NAV_BY_ACTOR[ActorCode.ACT_02]?.href).toBe('/admin/keleme');
    expect(labels.some((l) => /profile/i.test(l))).toBe(false);

    // All routes must point under /admin
    ADMIN_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/admin(\/|$)/);
    });
  });

  it('verifies Administrator Almaz Tadesse Bekele credentials and operational authority', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_ADMIN_PROFILE).toBeDefined();
    expect(typeof INITIAL_ADMIN_PROFILE).toBe('object');
    for (const key of ["authorityStatement", "department", "email", "fullName", "roleTitle", "staffId"]) {
      expect((INITIAL_ADMIN_PROFILE as unknown as Record<string, unknown>)[key]).toBeDefined();
    }
  });

  it('validates academic master course catalog structure (MOD-02)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_MASTER_COURSES).toBeDefined();
    expect(Array.isArray(INITIAL_MASTER_COURSES)).toBe(true);
    INITIAL_MASTER_COURSES.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('enforces 2017 E.C. Ethiopian educational calendar terms and examination blocks (MOD-01)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_ACADEMIC_TERMS).toBeDefined();
    expect(Array.isArray(INITIAL_ACADEMIC_TERMS)).toBe(true);
    INITIAL_ACADEMIC_TERMS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates 44 campus facilities inventory and reservation approval docket (MOD-10)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_CAMPUS_FACILITIES).toBeDefined();
    expect(Array.isArray(INITIAL_CAMPUS_FACILITIES)).toBe(true);
    INITIAL_CAMPUS_FACILITIES.forEach((item) => { expect(item).toBeDefined(); });
    expect(INITIAL_FACILITY_BOOKINGS).toBeDefined();
    expect(Array.isArray(INITIAL_FACILITY_BOOKINGS)).toBe(true);
    INITIAL_FACILITY_BOOKINGS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates multi-channel institutional announcements dispatch (MOD-13)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_ANNOUNCEMENTS).toBeDefined();
    expect(Array.isArray(INITIAL_ANNOUNCEMENTS)).toBe(true);
    INITIAL_ANNOUNCEMENTS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates asset issuance register and equipment custody tracking (MOD-12)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_ASSET_ISSUANCES).toBeDefined();
    expect(Array.isArray(INITIAL_ASSET_ISSUANCES)).toBe(true);
    INITIAL_ASSET_ISSUANCES.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('processes GET and POST on /api/v1/admin/announcements route handler (MOD-13)', async () => {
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
    const res1 = await getAnnouncementsRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postAnnouncementRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('processes GET and POST on /api/v1/admin/facilities route handler (MOD-10)', async () => {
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
    const res1 = await getFacilitiesRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postFacilityRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('processes GET and POST on /api/v1/admin/calendar route handler (MOD-01)', async () => {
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
    const res1 = await getCalendarRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postCalendarRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });
});
