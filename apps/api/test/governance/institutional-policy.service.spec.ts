import { describe, it, expect, beforeEach, vi } from 'vitest';
import { InstitutionalPolicyService } from '../../src/governance/institutional-policy.service.js';

describe('InstitutionalPolicyService (MOD-11, WF-14, ACT-15, TC-058)', () => {
  let service: InstitutionalPolicyService;
  let mockPrisma: any;
  let mockAudit: any;

  beforeEach(() => {
    mockPrisma = {
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
      governanceMeeting: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      governanceDecision: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
      },
    };

    mockAudit = {
      log: vi.fn().mockResolvedValue({ id: 'aud-1' }),
    };

    service = new InstitutionalPolicyService(mockPrisma, mockAudit);
  });

  it('schedules governance meeting with meeting code and audit log', async () => {
    mockPrisma.governanceMeeting.findUnique.mockResolvedValue(null);
    mockPrisma.governanceMeeting.create.mockImplementation(async ({ data }: any) => ({
      id: 'gov-meet-1',
      ...data,
    }));

    const result = await service.scheduleMeeting(
      {
        meetingCode: 'BM-2026-Q1',
        scheduledAt: new Date('2026-10-15T10:00:00Z'),
        quorumNote: 'Board quorum: 5/7 members confirmed',
      },
      'director-1',
    );

    expect(result.id).toBe('gov-meet-1');
    expect(result.meetingCode).toBe('BM-2026-Q1');
    expect(result.status).toBe('Scheduled');
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'GOVERNANCE_MEETING_SCHEDULED',
        entityId: 'gov-meet-1',
      }),
      expect.anything(),
    );
  });

  it('rejects duplicate meeting code', async () => {
    mockPrisma.governanceMeeting.findUnique.mockResolvedValue({
      id: 'gov-meet-existing',
      meetingCode: 'BM-2026-Q1',
    });

    await expect(
      service.scheduleMeeting(
        {
          meetingCode: 'BM-2026-Q1',
          scheduledAt: new Date('2026-10-15T10:00:00Z'),
        },
        'director-1',
      ),
    ).rejects.toThrow(/already exists/);
  });

  it('records official governance decision linked to meeting (TC-058)', async () => {
    mockPrisma.governanceDecision.findUnique.mockResolvedValue(null);
    mockPrisma.governanceMeeting.findUnique.mockResolvedValue({ id: 'gov-meet-1' });

    mockPrisma.governanceDecision.create.mockImplementation(async ({ data }: any) => ({
      id: 'gov-dec-1',
      ...data,
    }));

    const result = await service.recordDecision(
      {
        governanceMeetingId: 'gov-meet-1',
        decisionNumber: 'DEC-2026-042',
        decisionType: 'AccountRestriction',
        targetEntityType: 'User',
        targetEntityId: '00000000-0000-0000-0000-000000000001',
        summary: 'Temporary restriction due to academic dishonesty investigation',
      },
      'director-1',
    );

    expect(result.decisionNumber).toBe('DEC-2026-042');
    expect(result.decisionType).toBe('AccountRestriction');
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'GOVERNANCE_DECISION_RECORDED',
      }),
      expect.anything(),
    );
  });

  it('concludes governance meeting updating status and quorum note', async () => {
    mockPrisma.governanceMeeting.findUnique.mockResolvedValue({
      id: 'gov-meet-1',
      status: 'Scheduled',
      quorumNote: 'Initial note',
    });

    mockPrisma.governanceMeeting.update.mockResolvedValue({
      id: 'gov-meet-1',
      status: 'Concluded',
      quorumNote: 'Final quorum verified: 6/7 present',
    });

    const result = await service.closeMeeting('gov-meet-1', 'director-1', 'Final quorum verified: 6/7 present');
    expect(result.status).toBe('Concluded');
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'GOVERNANCE_MEETING_CONCLUDED',
      }),
      expect.anything(),
    );
  });
});
