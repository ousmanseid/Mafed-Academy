import { describe, expect, it } from 'vitest';
import { ActorCode } from '../enums/actors.enum.js';
import {
  ApplicationAction,
  ApplicationState,
  applicationStateMachine,
} from '../workflows/application-lifecycle.js';
import {
  MarkSubmissionAction,
  MarkSubmissionState,
  markSubmissionStateMachine,
} from '../workflows/marks-lifecycle.js';
import { PaymentAction, PaymentState, paymentStateMachine } from '../workflows/payment-lifecycle.js';

describe('Deterministic State Machine Engine (PR-01, BR-028)', () => {
  describe('Application Lifecycle (WF-01, BR-005)', () => {
    it('allows valid sequence Draft -> Submitted by Applicant', () => {
      const nextState = applicationStateMachine.transition(
        ApplicationState.Draft,
        ApplicationAction.Submit,
        { callerRole: ActorCode.ACT_13 },
      );
      expect(nextState).toBe(ApplicationState.Submitted);
    });

    it('rejects illegal transition from Draft directly to Enrolled (ERR-05)', () => {
      expect(() =>
        applicationStateMachine.transition(ApplicationState.Draft, ApplicationAction.ConfirmEnrollment, {
          callerRole: ActorCode.ACT_04,
        }),
      ).toThrowError(/Illegal transition/);
    });

    it('enforces that ONLY ACT-04 Registrar can confirm enrollment (BR-005)', () => {
      // School Director (ACT-03) cannot confirm enrollment
      expect(() =>
        applicationStateMachine.transition(
          ApplicationState.OfferAccepted,
          ApplicationAction.ConfirmEnrollment,
          { callerRole: ActorCode.ACT_03 },
        ),
      ).toThrowError(/not permitted/);

      // Registrar (ACT-04) CAN confirm enrollment
      const enrolled = applicationStateMachine.transition(
        ApplicationState.OfferAccepted,
        ApplicationAction.ConfirmEnrollment,
        { callerRole: ActorCode.ACT_04 },
      );
      expect(enrolled).toBe(ApplicationState.Enrolled);
    });
  });

  describe('Mark Submission & Sequential Approvals (WF-06, BR-018, IC-05)', () => {
    it('follows Draft -> Submitted -> SubjectApproved -> GradeApproved -> Published', () => {
      let state = MarkSubmissionState.Draft;

      // Teacher submits
      state = markSubmissionStateMachine.transition(state, MarkSubmissionAction.Submit, {
        callerRole: ActorCode.ACT_08,
      });
      expect(state).toBe(MarkSubmissionState.Submitted);

      // Dept Head approves
      state = markSubmissionStateMachine.transition(state, MarkSubmissionAction.ApproveSubject, {
        callerRole: ActorCode.ACT_09,
      });
      expect(state).toBe(MarkSubmissionState.SubjectApproved);

      // Head of Grade approves
      state = markSubmissionStateMachine.transition(state, MarkSubmissionAction.ApproveGrade, {
        callerRole: ActorCode.ACT_10,
      });
      expect(state).toBe(MarkSubmissionState.GradeApproved);

      // Registrar publishes
      state = markSubmissionStateMachine.transition(state, MarkSubmissionAction.Publish, {
        callerRole: ActorCode.ACT_04,
      });
      expect(state).toBe(MarkSubmissionState.Published);
    });

    it('blocks Teacher from approving marks', () => {
      expect(() =>
        markSubmissionStateMachine.transition(
          MarkSubmissionState.Submitted,
          MarkSubmissionAction.ApproveSubject,
          { callerRole: ActorCode.ACT_08 },
        ),
      ).toThrowError(/not permitted/);
    });
  });

  describe('Payment Lifecycle (WF-07, BR-007, IC-13)', () => {
    it('verifies payment and transitions to receipted', () => {
      let state = PaymentState.Pending;

      // Accountant verifies
      state = paymentStateMachine.transition(state, PaymentAction.Verify, {
        callerRole: ActorCode.ACT_07,
      });
      expect(state).toBe(PaymentState.Verified);

      // Accountant allocates
      state = paymentStateMachine.transition(state, PaymentAction.Allocate, {
        callerRole: ActorCode.ACT_07,
      });
      expect(state).toBe(PaymentState.Allocated);

      // Issues receipt
      state = paymentStateMachine.transition(state, PaymentAction.IssueReceipt, {
        callerRole: ActorCode.ACT_07,
      });
      expect(state).toBe(PaymentState.Receipted);
    });
  });
});
