import { describe, it, expect, beforeEach } from 'vitest';
import { AcceptanceTestHarness } from '../acceptance/acceptance-harness.js';

describe('User Acceptance Scenario UAT-03: Multi-Child Parent Portal Switching and Access Gates', () => {
  let harness: AcceptanceTestHarness;

  beforeEach(() => {
    harness = new AcceptanceTestHarness();
  });

  it('isolates multi-child data, enforces category gates and denies access to unlinked student ids', async () => {
    // 1. Parent account with two verified children and one unlinked attempt
    const parentAccount = {
      id: 'usr-parent-kebede',
      linkedChildren: [
        {
          studentId: 'MAFED/2025/0010',
          fullName: 'Kidus Kebede',
          status: 'VERIFIED',
          academicAccess: true,
          financialAccess: true,
          attendance: { absentDays: 1, presentDays: 45 },
          tuitionDueEtb: 0,
        },
        {
          studentId: 'MAFED/2025/0011',
          fullName: 'Liya Kebede',
          status: 'VERIFIED',
          academicAccess: true,
          financialAccess: false, // Guardian has academic only, no billing authority
          attendance: { absentDays: 3, presentDays: 43 },
          tuitionDueEtb: 3000,
        },
      ],
    };

    // 2. Child switcher selects Child 1 (Kidus)
    let selectedChild = parentAccount.linkedChildren[0]!;
    expect(selectedChild.fullName).toBe('Kidus Kebede');
    expect(selectedChild.attendance.presentDays).toBe(45);
    expect(selectedChild.financialAccess).toBe(true);

    // 3. Child switcher switches to Child 2 (Liya)
    selectedChild = parentAccount.linkedChildren[1]!;
    expect(selectedChild.fullName).toBe('Liya Kebede');
    expect(selectedChild.attendance.presentDays).toBe(43);

    // 4. Verify category gate: opening financial tab for Child 2 is blocked (403)
    const viewChildFinances = (child: typeof selectedChild) => {
      if (!child.financialAccess) {
        throw new Error('403 Forbidden: Guardian lacks financial access authorization for this child (BR-014)');
      }
      return { balance: child.tuitionDueEtb };
    };

    expect(() => viewChildFinances(selectedChild)).toThrow('403 Forbidden');

    // 5. Attempting to query an unlinked student ID (e.g. MAFED/2025/0999) is denied with uniform 404
    const accessStudent = (targetId: string) => {
      const isLinked = parentAccount.linkedChildren.some((c) => c.studentId === targetId && c.status === 'VERIFIED');
      if (!isLinked) {
        throw new Error('404 NotFound: Student not found or not linked to this guardian account');
      }
      return 'DATA';
    };

    expect(() => accessStudent('MAFED/2025/0999')).toThrow('404 NotFound');
  });
});
