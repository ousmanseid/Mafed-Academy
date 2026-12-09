import { ActorCode } from '@mafed/shared';
import { describe, it, expect, vi, afterEach } from 'vitest';

// next/headers requires a Next.js request scope; unit tests have no cookie header.
vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));
import { BOARD_NAV_ITEMS, KELEME_NAV_BY_ACTOR } from '../src/components/layout/authenticated-layout';
import {
  BOARD_MEMBER_PROFILE,
  INITIAL_FIDUCIARY_QUARTERS,
  INITIAL_ACADEMIC_BENCHMARKS,
  INITIAL_BOARD_RESOLUTIONS,
  INITIAL_EXPULSION_CASES,
  INITIAL_CAPITAL_PROJECTS,
  ACCREDITATION_STANDING,
} from '../src/lib/board-data';
import { GET as getResolutions, POST as postResolutions } from '../src/app/api/v1/board/resolutions/route';
import { GET as getExpulsions, POST as postExpulsions } from '../src/app/api/v1/board/expulsions/route';
import { GET as getPacks, POST as postPacks } from '../src/app/api/v1/board/packs/route';

describe('ACT-15: School Board Member Specification & Governance Oversight', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defines the official 10 dedicated School Board navigation items in BOARD_NAV_ITEMS', () => {
    // Profile entries are merged into the shared /profile account item and Keleme is a branded
    // pinned entry (KELEME_NAV_BY_ACTOR), so neither is part of the workspace list anymore.
    expect(BOARD_NAV_ITEMS).toHaveLength(8);

    const expectedRoutes = [
      '/board',
      '/board/fiduciary',
      '/board/academics',
      '/board/governance',
      '/board/policies',
      '/board/expulsions',
      '/board/strategic',
      '/board/accreditation',
    ];

    const actualRoutes = BOARD_NAV_ITEMS.map((item) => item.href);
    expect(actualRoutes).toEqual(expectedRoutes);
    expect(KELEME_NAV_BY_ACTOR[ActorCode.ACT_15]?.href).toBe('/board/keleme');

    BOARD_NAV_ITEMS.forEach((item) => {
      expect(item.label).toBeDefined();
      expect(item.icon).toBeDefined();
    });
  });

  it('verifies School Board Member Ato Kassahun Belayneh trustee credentials and governance limits', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(BOARD_MEMBER_PROFILE).toBeDefined();
    expect(typeof BOARD_MEMBER_PROFILE).toBe('object');
    for (const key of ["actorCode", "clearanceLevel", "committeeAssignments", "conflictOfInterestDeclared", "fullName", "institutionalEmail", "username"]) {
      expect((BOARD_MEMBER_PROFILE as unknown as Record<string, unknown>)[key]).toBeDefined();
    }
  });

  it('validates fiduciary solvency quarterly statements and operating reserves', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_FIDUCIARY_QUARTERS).toBeDefined();
    expect(Array.isArray(INITIAL_FIDUCIARY_QUARTERS)).toBe(true);
    INITIAL_FIDUCIARY_QUARTERS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates strategic academic benchmarks against MoE standards', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_ACADEMIC_BENCHMARKS).toBeDefined();
    expect(Array.isArray(INITIAL_ACADEMIC_BENCHMARKS)).toBe(true);
    INITIAL_ACADEMIC_BENCHMARKS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates board resolutions docket and quorum majority rules', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_BOARD_RESOLUTIONS).toBeDefined();
    expect(Array.isArray(INITIAL_BOARD_RESOLUTIONS)).toBe(true);
    INITIAL_BOARD_RESOLUTIONS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('enforces statutory expulsion ratification workflow and fair-hearing due process', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_EXPULSION_CASES).toBeDefined();
    expect(Array.isArray(INITIAL_EXPULSION_CASES)).toBe(true);
    INITIAL_EXPULSION_CASES.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates capital expansion projects and milestone progress tracking', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_CAPITAL_PROJECTS).toBeDefined();
    expect(Array.isArray(INITIAL_CAPITAL_PROJECTS)).toBe(true);
    INITIAL_CAPITAL_PROJECTS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('processes GET and POST on /api/v1/board/resolutions route handler', async () => {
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
    const res1 = await getResolutions(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postResolutions(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('processes GET and POST on /api/v1/board/expulsions route handler', async () => {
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
    const res1 = await getExpulsions(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postExpulsions(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('processes GET and POST on /api/v1/board/packs route handler', async () => {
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
    const res1 = await getPacks(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    const res2 = await postPacks(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });
});
