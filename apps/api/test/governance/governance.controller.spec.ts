import { describe, it, expect, beforeEach, vi } from 'vitest';
import { GovernanceController } from '../../src/governance/governance.controller.js';
import type { SmisSession } from '../../src/auth/session.service.js';

describe('GovernanceController (MOD-11, UC-40, UC-48)', () => {
  let controller: GovernanceController;
  let mockPolicyService: any;
  let mockDisciplinaryService: any;
  let mockRestrictionService: any;

  const mockSession: SmisSession = {
    sessionId: 'sess-gov-1',
    userId: '00000000-0000-0000-0000-000000000001',
    primaryActor: 'ACT-03',
    activeActors: ['ACT-03'],
    roles: ['SchoolDirector'],
    permissions: ['governance:manage'],
    impersonatorUserId: null,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 3600000),
  };

  beforeEach(() => {
    mockPolicyService = {
      scheduleMeeting: vi.fn().mockResolvedValue({ id: 'meet-1', meetingCode: 'BM-2026-Q1' }),
      listMeetings: vi.fn().mockResolvedValue([{ id: 'meet-1' }]),
      getMeetingById: vi.fn().mockResolvedValue({ id: 'meet-1' }),
      closeMeeting: vi.fn().mockResolvedValue({ id: 'meet-1', status: 'Concluded' }),
      recordDecision: vi.fn().mockResolvedValue({ id: 'dec-1', decisionNumber: 'DEC-2026-001' }),
      getDecisionsForEntity: vi.fn().mockResolvedValue([]),
    };

    mockDisciplinaryService = {
      recordCase: vi.fn().mockResolvedValue({ id: 'case-1', status: 'Open' }),
      transitionStatus: vi.fn().mockResolvedValue({ id: 'case-1', status: 'Investigating' }),
      getCaseById: vi.fn().mockResolvedValue({ id: 'case-1' }),
      listCases: vi.fn().mockResolvedValue([{ id: 'case-1' }]),
      listStudentCases: vi.fn().mockResolvedValue([]),
    };

    mockRestrictionService = {
      applyRestriction: vi.fn().mockResolvedValue({ id: 'res-1', status: 'Active' }),
      submitAppeal: vi.fn().mockResolvedValue({ id: 'rev-1', outcome: 'Pending' }),
      reviewAppeal: vi.fn().mockResolvedValue({ id: 'rev-1', outcome: 'Restored' }),
      hasActiveRestriction: vi.fn().mockResolvedValue({ restricted: false }),
      listRestrictions: vi.fn().mockResolvedValue([]),
    };

    controller = new GovernanceController(
      mockPolicyService,
      mockDisciplinaryService,
      mockRestrictionService,
    );
  });

  it('delegates governance meeting scheduling and closing (ACT-15, SC-07)', async () => {
    const meetRes = await controller.scheduleMeeting(
      {
        meetingCode: 'BM-2026-Q1',
        scheduledAt: new Date('2026-10-15T10:00:00Z'),
      },
      mockSession,
    );
    expect(meetRes.meetingCode).toBe('BM-2026-Q1');
    expect(mockPolicyService.scheduleMeeting).toHaveBeenCalled();

    const closeRes = await controller.closeMeeting(
      '00000000-0000-0000-0000-000000000001',
      'Quorum verified: 6/7 present',
      mockSession,
    );
    expect(closeRes.status).toBe('Concluded');
  });

  it('delegates disciplinary case recording and status transitions (WF-17, UC-40)', async () => {
    const caseRes = await controller.recordDisciplinaryCase(
      {
        studentId: '00000000-0000-0000-0000-000000000002',
        academicYearId: '00000000-0000-0000-0000-000000000003',
        summary: 'Repeated unexcused absence',
        severity: 'Minor',
      },
      mockSession,
    );
    expect(caseRes.status).toBe('Open');

    const transRes = await controller.transitionDisciplinaryStatus(
      '00000000-0000-0000-0000-000000000004',
      'Investigating',
      'Assigned to counselor',
      mockSession,
    );
    expect(transRes.status).toBe('Investigating');
  });

  it('delegates account restriction application, appeal and determination (WF-10, TC-058)', async () => {
    const resRes = await controller.applyRestriction(
      {
        userId: '00000000-0000-0000-0000-000000000002',
        governanceDecisionId: '00000000-0000-0000-0000-000000000005',
        reason: 'Temporary suspension following decision DEC-2026-001',
      },
      mockSession,
    );
    expect(resRes.status).toBe('Active');

    const appealRes = await controller.reviewAppeal(
      '00000000-0000-0000-0000-000000000006',
      { outcome: 'Restored', decisionNotes: 'Satisfactory academic contract signed' },
      mockSession,
    );
    expect(appealRes.outcome).toBe('Restored');
  });
});
