import { ActorCode } from '../enums/actors.enum.js';
import { FiniteStateMachine, type StateTransition } from './state-machine.js';

// ============================================================================
// 1. Leadership Appointment Lifecycle (WF-13, BR-021, BR-022, IC-11)
// ============================================================================

export enum AppointmentState {
  Draft = 'Draft',
  Active = 'Active',
  Ended = 'Ended',
  Revoked = 'Revoked',
}

export enum AppointmentAction {
  Activate = 'ACTIVATE', // ACT-03 School Director approves
  End = 'END', // Reaches end_date (IC-11) or scheduled completion
  Revoke = 'REVOKE', // ACT-03 early revocation with reason
}

export const APPOINTMENT_TRANSITIONS: readonly StateTransition<AppointmentState, AppointmentAction, ActorCode>[] = [
  {
    from: AppointmentState.Draft,
    action: AppointmentAction.Activate,
    to: AppointmentState.Active,
    permittedRoles: [ActorCode.ACT_03],
    description: 'School Director approves and activates dated leadership appointment (BR-021).',
  },
  {
    from: AppointmentState.Active,
    action: AppointmentAction.End,
    to: AppointmentState.Ended,
    permittedRoles: [ActorCode.ACT_03, ActorCode.ACT_01], // Director or system scheduler
    description: 'Appointment expires on end_date.',
  },
  {
    from: AppointmentState.Active,
    action: AppointmentAction.Revoke,
    to: AppointmentState.Revoked,
    permittedRoles: [ActorCode.ACT_03],
    description: 'Director revokes appointment early with mandatory audited reason.',
  },
];

export const appointmentStateMachine = new FiniteStateMachine<AppointmentState, AppointmentAction, ActorCode>(
  'LeadershipAppointment',
  APPOINTMENT_TRANSITIONS,
);

// ============================================================================
// 2. Request and Complaint Lifecycle (WF-17, TC-054)
// ============================================================================

export enum RequestState {
  Submitted = 'Submitted',
  Assigned = 'Assigned',
  InProgress = 'InProgress',
  PendingUserResponse = 'PendingUserResponse',
  Resolved = 'Resolved',
  Closed = 'Closed',
  Rejected = 'Rejected',
}

export enum RequestAction {
  Assign = 'ASSIGN',
  StartWorking = 'START_WORKING',
  AskClarification = 'ASK_CLARIFICATION',
  ProvideClarification = 'PROVIDE_CLARIFICATION',
  Resolve = 'RESOLVE',
  Close = 'CLOSE',
  Reject = 'REJECT',
}

export const REQUEST_TRANSITIONS: readonly StateTransition<RequestState, RequestAction, ActorCode>[] = [
  {
    from: RequestState.Submitted,
    action: RequestAction.Assign,
    to: RequestState.Assigned,
    permittedRoles: [ActorCode.ACT_02, ActorCode.ACT_04, ActorCode.ACT_07, ActorCode.ACT_14],
  },
  {
    from: RequestState.Assigned,
    action: RequestAction.StartWorking,
    to: RequestState.InProgress,
    permittedRoles: [ActorCode.ACT_02, ActorCode.ACT_04, ActorCode.ACT_07, ActorCode.ACT_08, ActorCode.ACT_14],
  },
  {
    from: RequestState.InProgress,
    action: RequestAction.AskClarification,
    to: RequestState.PendingUserResponse,
    permittedRoles: [ActorCode.ACT_02, ActorCode.ACT_04, ActorCode.ACT_07, ActorCode.ACT_08, ActorCode.ACT_14],
  },
  {
    from: RequestState.PendingUserResponse,
    action: RequestAction.ProvideClarification,
    to: RequestState.InProgress,
    permittedRoles: [ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_08],
  },
  {
    from: RequestState.InProgress,
    action: RequestAction.Resolve,
    to: RequestState.Resolved,
    permittedRoles: [ActorCode.ACT_02, ActorCode.ACT_04, ActorCode.ACT_07, ActorCode.ACT_08, ActorCode.ACT_14],
  },
  {
    from: RequestState.Resolved,
    action: RequestAction.Close,
    to: RequestState.Closed,
    permittedRoles: [ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_02, ActorCode.ACT_01],
  },
  {
    from: RequestState.Submitted,
    action: RequestAction.Reject,
    to: RequestState.Rejected,
    permittedRoles: [ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_04],
  },
];

export const requestStateMachine = new FiniteStateMachine<RequestState, RequestAction, ActorCode>(
  'InstitutionalRequest',
  REQUEST_TRANSITIONS,
);

// ============================================================================
// 3. User Account Lifecycle (WF-10, FR-001, SC-09)
// ============================================================================

export enum AccountLifecycleState {
  PendingActivation = 'PendingActivation',
  Active = 'Active',
  Locked = 'Locked', // Failed password threshold (SC-02)
  Suspended = 'Suspended', // Admin security suspension
  Restricted = 'Restricted', // Governance decision (WF-10, ACT-15/ACT-03)
  Archived = 'Archived',
}

export enum AccountLifecycleAction {
  Activate = 'ACTIVATE',
  Lock = 'LOCK',
  Unlock = 'UNLOCK',
  Suspend = 'SUSPEND',
  Unsuspend = 'UNSUSPEND',
  Restrict = 'RESTRICT', // Requires governance decision ID (TC-058)
  Restore = 'RESTORE', // Governance appeal / restoration
  Archive = 'ARCHIVE',
}

export const ACCOUNT_TRANSITIONS: readonly StateTransition<AccountLifecycleState, AccountLifecycleAction, ActorCode>[] = [
  {
    from: AccountLifecycleState.PendingActivation,
    action: AccountLifecycleAction.Activate,
    to: AccountLifecycleState.Active,
    permittedRoles: [ActorCode.ACT_01, ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_08],
  },
  {
    from: AccountLifecycleState.Active,
    action: AccountLifecycleAction.Lock,
    to: AccountLifecycleState.Locked,
    permittedRoles: [ActorCode.ACT_01], // System lockout
  },
  {
    from: AccountLifecycleState.Locked,
    action: AccountLifecycleAction.Unlock,
    to: AccountLifecycleState.Active,
    permittedRoles: [ActorCode.ACT_01, ActorCode.ACT_14],
  },
  {
    from: AccountLifecycleState.Active,
    action: AccountLifecycleAction.Suspend,
    to: AccountLifecycleState.Suspended,
    permittedRoles: [ActorCode.ACT_01],
  },
  {
    from: AccountLifecycleState.Suspended,
    action: AccountLifecycleAction.Unsuspend,
    to: AccountLifecycleState.Active,
    permittedRoles: [ActorCode.ACT_01],
  },
  {
    from: AccountLifecycleState.Active,
    action: AccountLifecycleAction.Restrict,
    to: AccountLifecycleState.Restricted,
    permittedRoles: [ActorCode.ACT_01, ActorCode.ACT_03],
  },
  {
    from: AccountLifecycleState.Restricted,
    action: AccountLifecycleAction.Restore,
    to: AccountLifecycleState.Active,
    permittedRoles: [ActorCode.ACT_01, ActorCode.ACT_03],
  },
  {
    from: AccountLifecycleState.Active,
    action: AccountLifecycleAction.Archive,
    to: AccountLifecycleState.Archived,
    permittedRoles: [ActorCode.ACT_01],
  },
];

export const accountStateMachine = new FiniteStateMachine<AccountLifecycleState, AccountLifecycleAction, ActorCode>(
  'UserAccount',
  ACCOUNT_TRANSITIONS,
);
