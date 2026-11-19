import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AccountRestrictionService } from '../../src/governance/account-restriction.service.js';
import { OutboxEventType } from '@mafed/shared';

describe('AccountRestrictionService (MOD-11, TC-058, EV-13, SC-06, WF-10)', () => {
  let service: AccountRestrictionService;
  let mockPrisma: any;
  let mockAudit: any;
  let mockOutbox: any;

  beforeEach(() => {
    mockPrisma = {
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
      userAccount: {
        findUnique: vi.fn(),
      },
      governanceDecision: {
        findUnique: vi.fn(),
      },
      accountRestriction: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      restrictionReview: {
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
    };

    mockAudit = {
      log: vi.fn().mockResolvedValue({ id: 'aud-1' }),
    };

    mockOutbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    };

    service = new AccountRestrictionService(mockPrisma, mockAudit, mockOutbox);
  });

  describe('Apply Restriction (TC-058, EV-13)', () => {
    it('enforces Governance Gate TC-058: requires prior recorded governance decision', async () => {
      mockPrisma.userAccount.findUnique.mockResolvedValue({ id: 'user-stud-1' });
      mockPrisma.governanceDecision.findUnique.mockResolvedValue(null); // No decision

      await expect(
        service.applyRestriction(
          {
            userId: 'user-stud-1',
            governanceDecisionId: 'non-existent-dec',
            reason: 'Violated academic integrity during term finals',
          },
          'director-1',
        ),
      ).rejects.toThrow(/Governance Gate TC-058 Violation/);
    });

    it('successfully applies restriction and emits EV-13 session revocation event (TC-058, EV-13)', async () => {
      mockPrisma.userAccount.findUnique.mockResolvedValue({ id: 'user-stud-1' });
      mockPrisma.governanceDecision.findUnique.mockResolvedValue({
        id: 'dec-1',
        decisionNumber: 'DEC-2026-099',
      });
      mockPrisma.accountRestriction.findFirst.mockResolvedValue(null);

      mockPrisma.accountRestriction.create.mockImplementation(async ({ data }: any) => ({
        id: 'res-101',
        ...data,
      }));

      const result = await service.applyRestriction(
        {
          userId: 'user-stud-1',
          governanceDecisionId: 'dec-1',
          reason: 'Disciplinary suspension following committee hearing',
        },
        'director-1',
      );

      expect(result.id).toBe('res-101');
      expect(result.status).toBe('Active');

      // Verify EV-13 session revocation event emitted
      expect(mockOutbox.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: OutboxEventType.EV_13_SESSION_REVOCATION_REQUIRED,
          aggregateId: 'user-stud-1',
          payload: expect.objectContaining({
            userId: 'user-stud-1',
            restrictionId: 'res-101',
          }),
        }),
        expect.anything(),
      );

      // Verify audit log
      expect(mockAudit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'ACCOUNT_RESTRICTION_APPLIED',
          entityId: 'res-101',
        }),
        expect.anything(),
      );
    });
  });

  describe('Appeal Lifecycle (WF-10, SC-06)', () => {
    it('submits appeal and moves restriction to Appealed status', async () => {
      mockPrisma.accountRestriction.findUnique.mockResolvedValue({
        id: 'res-101',
        status: 'Active',
        userId: 'user-stud-1',
      });

      mockPrisma.restrictionReview.create.mockImplementation(async ({ data }: any) => ({
        id: 'rev-1',
        ...data,
      }));

      const review = await service.submitAppeal(
        {
          accountRestrictionId: 'res-101',
          appealText: 'Formal letter of appeal with mitigating medical circumstances',
        },
        'user-stud-1',
      );

      expect(review.outcome).toBe('Pending');
      expect(mockPrisma.accountRestriction.update).toHaveBeenCalledWith({
        where: { id: 'res-101' },
        data: { status: 'Appealed' },
      });
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('strictly prohibits reviewer from being the officer who applied the restriction (SC-06)', async () => {
      mockPrisma.restrictionReview.findUnique.mockResolvedValue({
        id: 'rev-1',
        outcome: 'Pending',
        accountRestriction: {
          id: 'res-101',
          appliedByUserId: 'officer-smith',
        },
      });

      await expect(
        service.reviewAppeal(
          { reviewId: 'rev-1', outcome: 'Restored' },
          'officer-smith', // Same officer attempting review
        ),
      ).rejects.toThrow(/Separation of Duties Violation/);
    });

    it('restores account access when appeal is approved by distinct officer', async () => {
      mockPrisma.restrictionReview.findUnique.mockResolvedValue({
        id: 'rev-1',
        accountRestrictionId: 'res-101',
        outcome: 'Pending',
        accountRestriction: {
          id: 'res-101',
          appliedByUserId: 'officer-smith',
        },
      });

      mockPrisma.restrictionReview.update.mockResolvedValue({
        id: 'rev-1',
        outcome: 'Restored',
      });

      const res = await service.reviewAppeal(
        { reviewId: 'rev-1', outcome: 'Restored', decisionNotes: 'Board accepted apology' },
        'director-jones',
      );

      expect(res.outcome).toBe('Restored');
      expect(mockPrisma.accountRestriction.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'res-101' },
          data: expect.objectContaining({ status: 'Restored' }),
        }),
      );
      expect(mockAudit.log).toHaveBeenCalled();
    });
  });

  describe('Active Restriction Verification', () => {
    it('detects active restrictions accurately', async () => {
      mockPrisma.accountRestriction.findFirst.mockResolvedValue({
        id: 'res-101',
        userId: 'user-locked',
        status: 'Active',
      });

      const status = await service.hasActiveRestriction('user-locked');
      expect(status.restricted).toBe(true);
      expect(status.restriction?.id).toBe('res-101');
    });
  });
});
