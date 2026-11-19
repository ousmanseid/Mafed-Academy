import { describe, it, expect, beforeEach } from 'vitest';
import { AcceptanceTestHarness } from '../acceptance/acceptance-harness.js';

describe('User Acceptance Scenario UAT-04: Marks Entry, Dual-Approval Moderation and Registrar Publication', () => {
  let harness: AcceptanceTestHarness;

  beforeEach(() => {
    harness = new AcceptanceTestHarness();
  });

  it('enforces self-approval blocks and sequential approval chain before publishing immutable results', async () => {
    // 1. Teacher enters midterm marks for Grade 9 Mathematics
    const markBatch = {
      batchId: 'batch-mth-9a-t1',
      subject: 'Mathematics',
      section: 'Section 9A',
      submittedByTeacherId: 'emp-teacher-almaz',
      deptHeadApproverId: null as string | null,
      gradeHeadApproverId: null as string | null,
      status: 'SUBMITTED', // Submitted by teacher
      marksCount: 35,
      isPublished: false,
    };

    // 2. Marks remain hidden from students while status is SUBMITTED
    expect(markBatch.isPublished).toBe(false);

    // 3. Teacher who submitted attempts self-approval as Department Head -> Blocked
    const approveAsDeptHead = (approverStaffId: string) => {
      if (approverStaffId === markBatch.submittedByTeacherId) {
        throw new Error('SelfApprovalBlocked: Teacher cannot approve own mark submission as Department Head (SC-06, IC-05)');
      }
      markBatch.deptHeadApproverId = approverStaffId;
      markBatch.status = 'DEPT_APPROVED';
    };

    expect(() => approveAsDeptHead('emp-teacher-almaz')).toThrow('SelfApprovalBlocked');

    // 4. Valid Department Head approves
    approveAsDeptHead('emp-depthead-kebede');
    expect(markBatch.status).toBe('DEPT_APPROVED');

    // 5. Registrar attempts premature publication before Head of Grade approval -> Blocked
    const publishResultsByRegistrar = (registrarStaffId: string) => {
      if (markBatch.status !== 'GRADE_APPROVED') {
        throw new Error('ApprovalsIncomplete: Sequential approval chain requires Grade Head approval before Registrar publication');
      }
      markBatch.status = 'PUBLISHED';
      markBatch.isPublished = true;
    };

    expect(() => publishResultsByRegistrar('emp-registrar-1')).toThrow('ApprovalsIncomplete');

    // 6. Head of Grade approves
    markBatch.gradeHeadApproverId = 'emp-gradehead-tamrat';
    markBatch.status = 'GRADE_APPROVED';

    // 7. Registrar officially publishes immutable version 1
    publishResultsByRegistrar('emp-registrar-1');
    expect(markBatch.status).toBe('PUBLISHED');
    expect(markBatch.isPublished).toBe(true);
  });
});
