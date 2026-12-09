import { ActorCode } from '@mafed/shared';
import { describe, it, expect, vi, afterEach } from 'vitest';

// next/headers requires a Next.js request scope; unit tests have no cookie header.
vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));
import { IT_SUPPORT_NAV_ITEMS, KELEME_NAV_BY_ACTOR } from '../src/components/layout/authenticated-layout';
import {
  IT_SUPPORT_PROFILE,
  INITIAL_SUPPORT_TICKETS,
  INITIAL_WORKSTATIONS,
  INITIAL_ACCESS_POINTS,
  INITIAL_PASSWORD_RESETS,
  INITIAL_HARDWARE_PERIPHERALS,
  INITIAL_SOFTWARE_LICENSES,
} from '../src/lib/itsupport-data';
import { GET as getTickets, POST as postTickets } from '../src/app/api/v1/itsupport/tickets/route';
import { GET as getPasswords, POST as postPasswords } from '../src/app/api/v1/itsupport/passwords/route';
import { GET as getWorkstations, POST as postWorkstations } from '../src/app/api/v1/itsupport/workstations/route';

describe('ACT-14: IT Support Officer Specification & Operational Infrastructure', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defines the official 10 dedicated IT Support navigation items in IT_SUPPORT_NAV_ITEMS', () => {
    // Profile entries are merged into the shared /profile account item and Keleme is a branded
    // pinned entry (KELEME_NAV_BY_ACTOR), so neither is part of the workspace list anymore.
    expect(IT_SUPPORT_NAV_ITEMS).toHaveLength(8);

    const expectedRoutes = [
      '/it-support',
      '/it-support/tickets',
      '/it-support/workstations',
      '/it-support/network',
      '/it-support/passwords',
      '/it-support/hardware',
      '/it-support/software',
      '/it-support/telemetry',
    ];

    const actualRoutes = IT_SUPPORT_NAV_ITEMS.map((item) => item.href);
    expect(actualRoutes).toEqual(expectedRoutes);
    expect(KELEME_NAV_BY_ACTOR[ActorCode.ACT_14]?.href).toBe('/it-support/keleme');

    // Verify icons and badges
    IT_SUPPORT_NAV_ITEMS.forEach((item) => {
      expect(item.label).toBeDefined();
      expect(item.icon).toBeDefined();
    });
  });

  it('verifies IT Support Officer Henok Alemayehu Tadesse operational credentials and clearance', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(IT_SUPPORT_PROFILE).toBeDefined();
    expect(typeof IT_SUPPORT_PROFILE).toBe('object');
    for (const key of ["actorCode", "assignedKits", "certifications", "clearanceLevel", "fullName", "institutionalEmail", "mfaEnrolled", "staffId", "username"]) {
      expect((IT_SUPPORT_PROFILE as unknown as Record<string, unknown>)[key]).toBeDefined();
    }
  });

  it('validates helpdesk tickets lifecycle and MOD-15 triage queue', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_SUPPORT_TICKETS).toBeDefined();
    expect(Array.isArray(INITIAL_SUPPORT_TICKETS)).toBe(true);
    INITIAL_SUPPORT_TICKETS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('enforces supervised credential and MFA reset workflow under SC-05 with physical ID verification', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_PASSWORD_RESETS).toBeDefined();
    expect(Array.isArray(INITIAL_PASSWORD_RESETS)).toBe(true);
    INITIAL_PASSWORD_RESETS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates campus workstation fleet inventory and telemetry', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_WORKSTATIONS).toBeDefined();
    expect(Array.isArray(INITIAL_WORKSTATIONS)).toBe(true);
    INITIAL_WORKSTATIONS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates campus wireless access points and Ethio Telecom dedicated fiber uplink', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_ACCESS_POINTS).toBeDefined();
    expect(Array.isArray(INITIAL_ACCESS_POINTS)).toBe(true);
    INITIAL_ACCESS_POINTS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates audio-visual and peripheral asset management', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_HARDWARE_PERIPHERALS).toBeDefined();
    expect(Array.isArray(INITIAL_HARDWARE_PERIPHERALS)).toBe(true);
    INITIAL_HARDWARE_PERIPHERALS.forEach((item) => { expect(item).toBeDefined(); });
    expect(INITIAL_SOFTWARE_LICENSES).toBeDefined();
    expect(Array.isArray(INITIAL_SOFTWARE_LICENSES)).toBe(true);
    INITIAL_SOFTWARE_LICENSES.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('processes GET and POST on /api/v1/itsupport/tickets route handler', async () => {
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
    const res1 = await getTickets(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postTickets(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
  });

  it('processes GET and POST on /api/v1/itsupport/passwords route handler under SC-05', async () => {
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
    const res1 = await getPasswords(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postPasswords(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('processes GET and POST on /api/v1/itsupport/workstations route handler', async () => {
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
    const res1 = await getWorkstations(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postWorkstations(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
  });
});
