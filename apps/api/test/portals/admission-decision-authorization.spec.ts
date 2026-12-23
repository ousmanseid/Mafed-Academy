import { describe, expect, it, vi } from 'vitest';
import { ActorCode } from '@mafed/shared';
import {
  AdmissionsWorkflowController,
  ADMISSION_DECISION_ACTORS,
  assertAdmissionWorkflowActionAllowed,
} from '../../src/portals/enrollment-workflow.controller.js';

const session = (actorCode: string) => ({ userId: `u-${actorCode}`, actorCode }) as any;
const STAFF_ACTIONS = ['APPROVE', 'REJECT', 'WAITLIST', 'REQUEST_CORRECTION', 'VERIFY_DOCUMENTS', 'VERIFY_MARKS', 'VERIFY_TRANSFER_CLEARANCE', 'START_REVIEW', 'ADD_REMARK'];
const ALL_ACTORS = Object.values(ActorCode) as string[];

async function statusOf(p: Promise<unknown> | (() => unknown)): Promise<number | 'ok'> {
  try {
    await (typeof p === 'function' ? p() : p);
    return 'ok';
  } catch (e: any) {
    return e?.httpStatus ?? e?.getStatus?.() ?? 'error';
  }
}

describe('admission decisions are restricted to admission staff', () => {
  it('staff actors are exactly the existing PATCH /admissions/applications staff list', () => {
    expect([...ADMISSION_DECISION_ACTORS].sort()).toEqual([ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_04, ActorCode.ACT_05].sort());
  });

  it.each(STAFF_ACTIONS)('%s: allowed for staff, 403 for every other actor, 401 without a session', async (action) => {
    for (const actor of ALL_ACTORS) {
      const expected = ADMISSION_DECISION_ACTORS.includes(actor) ? 'ok' : 403;
      expect(await statusOf(() => assertAdmissionWorkflowActionAllowed(action, session(actor))), `${action} as ${actor}`).toBe(expected);
    }
    expect(await statusOf(() => assertAdmissionWorkflowActionAllowed(action, undefined))).toBe(401);
    expect(await statusOf(() => assertAdmissionWorkflowActionAllowed(action.toLowerCase(), session(ActorCode.ACT_11)))).toBe(403);
  });

  it('RESUBMIT stays open to the applicant and to anonymous tracking-code holders (service enforces state/ownership)', async () => {
    expect(await statusOf(() => assertAdmissionWorkflowActionAllowed('RESUBMIT', undefined))).toBe('ok');
    expect(await statusOf(() => assertAdmissionWorkflowActionAllowed('resubmit', session(ActorCode.ACT_13)))).toBe('ok');
  });

  it('an unknown or missing action is not a free pass for non-staff', async () => {
    expect(await statusOf(() => assertAdmissionWorkflowActionAllowed(undefined, session(ActorCode.ACT_12)))).toBe(403);
    expect(await statusOf(() => assertAdmissionWorkflowActionAllowed('', undefined))).toBe(401);
  });

  it('both PATCH handlers check before the workflow service is called', async () => {
    const updateApplicationWorkflow = vi.fn(async () => ({ success: true }));
    const ctrl = new AdmissionsWorkflowController({ updateApplicationWorkflow } as any);

    expect(await statusOf(ctrl.patchApplicationByPath('APP-1', { action: 'APPROVE' }, session(ActorCode.ACT_11)))).toBe(403);
    expect(await statusOf(ctrl.patchApplicationByPath('APP-1', { action: 'APPROVE' }, undefined))).toBe(401);
    expect(await statusOf(ctrl.patchApplicationRoot({ applicationNumber: 'APP-1', action: 'APPROVE' }, session(ActorCode.ACT_13)))).toBe(403);
    expect(updateApplicationWorkflow).not.toHaveBeenCalled();

    expect(await statusOf(ctrl.patchApplicationByPath('APP-1', { action: 'APPROVE' }, session(ActorCode.ACT_05)))).toBe('ok');
    expect(await statusOf(ctrl.patchApplicationByPath('APP-1', { action: 'RESUBMIT' }, undefined))).toBe('ok');
    expect(await statusOf(ctrl.patchApplicationRoot({ applicationNumber: 'APP-1', action: 'RESUBMIT' }, session(ActorCode.ACT_13)))).toBe('ok');
    expect(updateApplicationWorkflow).toHaveBeenCalledTimes(3);
    expect(updateApplicationWorkflow.mock.calls[0]).toEqual(['APP-1', { action: 'APPROVE' }, { userId: 'u-ACT-05', actorCode: ActorCode.ACT_05, ipAddress: undefined }]);
  });
});
