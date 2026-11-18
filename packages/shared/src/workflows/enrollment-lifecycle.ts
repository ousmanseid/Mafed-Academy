import { ActorCode } from '../enums/actors.enum.js';
import { FiniteStateMachine, type StateTransition } from './state-machine.js';

export enum EnrollmentState {
  Pending = 'Pending',
  Active = 'Active',
  Repeating = 'Repeating',
  Completed = 'Completed',
  TransferredOut = 'TransferredOut',
  Withdrawn = 'Withdrawn',
}

export enum EnrollmentAction {
  Activate = 'ACTIVATE', // Official confirmation by ACT-04 Registrar (UC-13, BR-002)
  RegisterReturning = 'REGISTER_RETURNING', // WF-03 returning student registration
  CompleteYear = 'COMPLETE_YEAR', // End of academic year progression
  FlagRepeating = 'FLAG_REPEATING', // Academic repeating status
  TransferOut = 'TRANSFER_OUT', // Transfer to another school (WF-18)
  Withdraw = 'WITHDRAW', // Formal withdrawal
}

export const ENROLLMENT_TRANSITIONS: readonly StateTransition<EnrollmentState, EnrollmentAction, ActorCode>[] = [
  // Pending -> Active (UC-13, Registrar activates enrollment)
  {
    from: EnrollmentState.Pending,
    action: EnrollmentAction.Activate,
    to: EnrollmentState.Active,
    permittedRoles: [ActorCode.ACT_04],
    description: 'Registrar officially activates the student academic year enrollment.',
  },
  // Pending -> Withdrawn
  {
    from: EnrollmentState.Pending,
    action: EnrollmentAction.Withdraw,
    to: EnrollmentState.Withdrawn,
    permittedRoles: [ActorCode.ACT_04, ActorCode.ACT_03],
    description: 'Enrollment cancelled before activation.',
  },
  // Active -> Completed (End of year progression)
  {
    from: EnrollmentState.Active,
    action: EnrollmentAction.CompleteYear,
    to: EnrollmentState.Completed,
    permittedRoles: [ActorCode.ACT_04, ActorCode.ACT_03],
    description: 'Student successfully completes the academic year.',
  },
  // Active -> Repeating
  {
    from: EnrollmentState.Active,
    action: EnrollmentAction.FlagRepeating,
    to: EnrollmentState.Repeating,
    permittedRoles: [ActorCode.ACT_04, ActorCode.ACT_03],
    description: 'Student flagged to repeat the grade based on promotion policy (TBD-09).',
  },
  // Active -> TransferredOut (WF-18)
  {
    from: EnrollmentState.Active,
    action: EnrollmentAction.TransferOut,
    to: EnrollmentState.TransferredOut,
    permittedRoles: [ActorCode.ACT_04, ActorCode.ACT_03],
    description: 'Student officially transfers out to another institution.',
  },
  // Active -> Withdrawn
  {
    from: EnrollmentState.Active,
    action: EnrollmentAction.Withdraw,
    to: EnrollmentState.Withdrawn,
    permittedRoles: [ActorCode.ACT_04, ActorCode.ACT_03],
    description: 'Student officially withdraws from the academy.',
  },
  // Repeating -> Active (When re-enrolling in new academic year)
  {
    from: EnrollmentState.Repeating,
    action: EnrollmentAction.Activate,
    to: EnrollmentState.Active,
    permittedRoles: [ActorCode.ACT_04],
    description: 'Repeating student re-enrolled active for new term.',
  },
];

export const enrollmentStateMachine = new FiniteStateMachine<EnrollmentState, EnrollmentAction, ActorCode>(
  'StudentEnrollment',
  ENROLLMENT_TRANSITIONS,
);
