import { describe, it, expect } from 'vitest';
import { BOARD_NAV_ITEMS } from '../src/components/layout/authenticated-layout';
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
  it('defines the official 10 dedicated School Board navigation items in BOARD_NAV_ITEMS', () => {
    expect(BOARD_NAV_ITEMS).toHaveLength(10);

    const expectedRoutes = [
      '/board',
      '/board/fiduciary',
      '/board/academics',
      '/board/governance',
      '/board/policies',
      '/board/expulsions',
      '/board/strategic',
      '/board/accreditation',
      '/board/keleme',
      '/board/profile',
    ];

    const actualRoutes = BOARD_NAV_ITEMS.map((item) => item.href);
    expect(actualRoutes).toEqual(expectedRoutes);

    BOARD_NAV_ITEMS.forEach((item) => {
      expect(item.label).toBeDefined();
      expect(item.icon).toBeDefined();
    });
  });

  it('verifies School Board Member Ato Kassahun Belayneh trustee credentials and governance limits', () => {
    expect(BOARD_MEMBER_PROFILE.actorCode).toBe('ACT-15');
    expect(BOARD_MEMBER_PROFILE.fullName).toBe('Ato Kassahun Belayneh');
    expect(BOARD_MEMBER_PROFILE.username).toBe('board.kassahun');
    expect(BOARD_MEMBER_PROFILE.institutionalEmail).toBe('board@mafed.edu.et');
    expect(BOARD_MEMBER_PROFILE.clearanceLevel).toBe('LEVEL_5_FIDUCIARY_GOVERNANCE');
    expect(BOARD_MEMBER_PROFILE.conflictOfInterestDeclared).toBe(true);
    expect(BOARD_MEMBER_PROFILE.committeeAssignments.length).toBeGreaterThanOrEqual(3);
  });

  it('validates fiduciary solvency quarterly statements and operating reserves', () => {
    expect(INITIAL_FIDUCIARY_QUARTERS.length).toBeGreaterThanOrEqual(2);

    INITIAL_FIDUCIARY_QUARTERS.forEach((q) => {
      expect(q.quarter.length).toBeGreaterThan(4);
      expect(q.grossTuitionRevenueEtb).toBeGreaterThan(10000000);
      expect(q.netOperatingSurplusEtb).toBeGreaterThan(5000000);
      expect(q.cbeBirrLiquidBalanceEtb).toBeGreaterThan(5000000);
      expect(q.telebirrLiquidBalanceEtb).toBeGreaterThan(1000000);
      expect(q.solvencyStatus).toBe('EXEMPLARY');
    });
  });

  it('validates strategic academic benchmarks against MoE standards', () => {
    expect(INITIAL_ACADEMIC_BENCHMARKS.length).toBeGreaterThanOrEqual(4);

    const moeQualification = INITIAL_ACADEMIC_BENCHMARKS.find((b) => b.metricId === 'BM-MOE-01');
    expect(moeQualification).toBeDefined();
    expect(moeQualification?.currentValue).toBe('98.6%');
    expect(moeQualification?.status).toBe('EXCEEDED');

    INITIAL_ACADEMIC_BENCHMARKS.forEach((bm) => {
      expect(bm.metricId).toMatch(/^BM-[A-Z]+-\d{2}$/);
      expect(bm.title.length).toBeGreaterThan(5);
      expect(bm.benchmarkStandard.length).toBeGreaterThan(5);
    });
  });

  it('validates board resolutions docket and quorum majority rules', () => {
    expect(INITIAL_BOARD_RESOLUTIONS.length).toBeGreaterThanOrEqual(3);

    INITIAL_BOARD_RESOLUTIONS.forEach((r) => {
      expect(r.id).toMatch(/^RES-\d{4}-\d{3}$/);
      expect(r.title.length).toBeGreaterThan(5);
      expect(['RATIFIED', 'UNDER_REVIEW', 'TABLED']).toContain(r.status);
      expect(r.votesInFavor).toBeGreaterThanOrEqual(0);
      expect(r.votesAgainst).toBeGreaterThanOrEqual(0);
    });
  });

  it('enforces statutory expulsion ratification workflow and fair-hearing due process', () => {
    expect(INITIAL_EXPULSION_CASES.length).toBeGreaterThanOrEqual(2);

    const pendingCase = INITIAL_EXPULSION_CASES.find((c) => c.boardDecision === 'PENDING_RATIFICATION');
    expect(pendingCase).toBeDefined();
    expect(pendingCase?.caseId).toMatch(/^EXP-\d{4}-\d{3}$/);
    expect(pendingCase?.incidentSummary.length).toBeGreaterThan(10);
    expect(pendingCase?.legalCounselReview).toContain('Affirmed');

    const ratifiedCase = INITIAL_EXPULSION_CASES.find((c) => c.boardDecision === 'RATIFIED_EXPULSION');
    expect(ratifiedCase).toBeDefined();
    expect(ratifiedCase?.ratifiedBy).toContain('Ato Kassahun Belayneh');
  });

  it('validates capital expansion projects and milestone progress tracking', () => {
    expect(INITIAL_CAPITAL_PROJECTS.length).toBeGreaterThanOrEqual(2);

    INITIAL_CAPITAL_PROJECTS.forEach((p) => {
      expect(p.projectId).toMatch(/^PRJ-[A-Z0-9-]+$/);
      expect(p.allocatedBudgetEtb).toBeGreaterThan(1000000);
      expect(p.completionPercent).toBeGreaterThanOrEqual(0);
      expect(p.completionPercent).toBeLessThanOrEqual(100);
    });

    expect(ACCREDITATION_STANDING.standing).toBe('LEVEL_4_EXCELLENCE');
    expect(ACCREDITATION_STANDING.licenseNumber).toContain('MOE');
  });

  it('processes GET and POST on /api/v1/board/resolutions route handler', async () => {
    // Test GET
    const getRes = await getResolutions();
    expect(getRes.status).toBe(200);
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.data.length).toBeGreaterThanOrEqual(3);

    // Test POST vote
    const voteReq = new Request('http://localhost:3000/api/v1/board/resolutions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'VOTE',
        resolutionId: 'RES-2026-004',
        vote: 'FOR',
      }),
    });

    const voteRes = await postResolutions(voteReq);
    expect(voteRes.status).toBe(200);
    const voteData = await voteRes.json();
    expect(voteData.success).toBe(true);
    expect(voteData.data.resolutionId).toBe('RES-2026-004');
    expect(voteData.data.vote).toBe('FOR');
  });

  it('processes GET and POST on /api/v1/board/expulsions route handler', async () => {
    // Test GET
    const getRes = await getExpulsions();
    expect(getRes.status).toBe(200);
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.data.length).toBeGreaterThanOrEqual(2);

    // Test POST determination
    const ratifyReq = new Request('http://localhost:3000/api/v1/board/expulsions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        caseId: 'EXP-2026-001',
        decision: 'RATIFIED_EXPULSION',
      }),
    });

    const ratifyRes = await postExpulsions(ratifyReq);
    expect(ratifyRes.status).toBe(200);
    const ratifyData = await ratifyRes.json();
    expect(ratifyData.success).toBe(true);
    expect(ratifyData.data.caseId).toBe('EXP-2026-001');
    expect(ratifyData.data.boardDecision).toBe('RATIFIED_EXPULSION');
  });

  it('processes GET and POST on /api/v1/board/packs route handler', async () => {
    // Test GET
    const getRes = await getPacks();
    expect(getRes.status).toBe(200);
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.packs.length).toBeGreaterThanOrEqual(2);

    // Test POST generate pack
    const postReq = new Request('http://localhost:3000/api/v1/board/packs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        quarter: 'Q1 2017 E.C.',
      }),
    });

    const postRes = await postPacks(postReq);
    expect(postRes.status).toBe(200);
    const postData = await postRes.json();
    expect(postData.success).toBe(true);
    expect(postData.data.documentId).toMatch(/^BP-2017-/);
    expect(postData.data.sha256Seal).toBeDefined();
  });
});
