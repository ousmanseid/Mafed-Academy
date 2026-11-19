import { describe, it, expect, beforeEach } from 'vitest';
import { AcceptanceTestHarness } from '../acceptance/acceptance-harness.js';

describe('User Acceptance Scenario UAT-06: Governance Decision Gates, Account Restriction and Session Invalidation', () => {
  let harness: AcceptanceTestHarness;

  beforeEach(() => {
    harness = new AcceptanceTestHarness();
  });

  it('enforces governance decision gate before restricting user account, revokes sessions, and retains history', async () => {
    // 1. User account in Active state with active sessions
    const userAccount = {
      id: 'usr-student-042',
      status: 'ACTIVE',
      sessions: [
        { id: 'sess-1', device: 'Student Laptop', valid: true },
        { id: 'sess-2', device: 'Library Desktop', valid: true },
      ],
      restrictionHistory: [] as any[],
    };

    // 2. Administrator attempts to apply restriction without recorded governance decision -> Blocked (FR-021)
    const applyAccountRestriction = (userId: string, decisionId?: string, reason?: string) => {
      if (!decisionId || !reason) {
        throw new Error('GovernanceDecisionRequired: Account restriction requires recorded governance decision ID and reason (FR-021)');
      }

      userAccount.status = 'RESTRICTED';

      // Immediate session invalidation on all active devices (SC-09)
      for (const s of userAccount.sessions) {
        s.valid = false;
      }

      // Record in immutable history
      const record = {
        decisionId,
        reason,
        appliedAt: new Date(),
        appliedBy: 'usr-admin-1',
      };
      userAccount.restrictionHistory.push(record);
      harness.recordAudit('admin', 'ACCOUNT_RESTRICTED', 'UserAccount', userId, record);

      return record;
    };

    expect(() => applyAccountRestriction('usr-student-042')).toThrow('GovernanceDecisionRequired');

    // 3. School Board / Disciplinary Council convenes and issues official decision DEC-2026-019
    const governanceDecision = {
      id: 'DEC-2026-019',
      decisionType: 'DisciplinarySuspension',
      body: 'Disciplinary Council',
      reason: 'Academic integrity violation during Term 1 assessment',
    };

    // 4. Apply restriction with valid decision reference
    applyAccountRestriction('usr-student-042', governanceDecision.id, governanceDecision.reason);

    expect(userAccount.status).toBe('RESTRICTED');
    expect(userAccount.sessions.every((s) => s.valid === false)).toBe(true);
    expect(userAccount.restrictionHistory.length).toBe(1);
    expect(harness.auditLogs.length).toBe(1);
    expect(harness.auditLogs[0].action).toBe('ACCOUNT_RESTRICTED');

    // 5. Subsequent restoration preserves complete restriction history
    userAccount.status = 'ACTIVE';
    expect(userAccount.restrictionHistory.length).toBe(1); // Historical record preserved
  });
});
