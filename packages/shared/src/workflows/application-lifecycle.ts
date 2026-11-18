import { ActorCode } from '../enums/actors.enum.js';
import { FiniteStateMachine, type StateTransition } from './state-machine.js';

export enum ApplicationState {
  Draft = 'Draft',
  Submitted = 'Submitted',
  UnderReview = 'UnderReview',
  DocumentsVerified = 'DocumentsVerified',
  FeePending = 'FeePending',
  ReadyForDecision = 'ReadyForDecision',
  Accepted = 'Accepted',
  WaitingList = 'WaitingList',
  Rejected = 'Rejected',
  OfferIssued = 'OfferIssued',
  OfferAccepted = 'OfferAccepted',
  OfferDeclined = 'OfferDeclined',
  OfferExpired = 'OfferExpired',
  Enrolled = 'Enrolled',
  Withdrawn = 'Withdrawn',
}

export enum ApplicationAction {
  Submit = 'SUBMIT',
  StartReview = 'START_REVIEW',
  VerifyDocuments = 'VERIFY_DOCUMENTS',
  RequireFee = 'REQUIRE_FEE',
  ConfirmFeePaid = 'CONFIRM_FEE_PAID',
  MarkReadyForDecision = 'MARK_READY_FOR_DECISION',
  Accept = 'ACCEPT',
  Waitlist = 'WAITLIST',
  Reject = 'REJECT',
  IssueOffer = 'ISSUE_OFFER',
  AcceptOffer = 'ACCEPT_OFFER',
  DeclineOffer = 'DECLINE_OFFER',
  ExpireOffer = 'EXPIRE_OFFER',
  ConfirmEnrollment = 'CONFIRM_ENROLLMENT', // ACT-04 Registrar only (BR-005, UC-13)
  Withdraw = 'WITHDRAW',
}

export const APPLICATION_TRANSITIONS: readonly StateTransition<ApplicationState, ApplicationAction, ActorCode>[] = [
  // Draft -> Submitted
  {
    from: ApplicationState.Draft,
    action: ApplicationAction.Submit,
    to: ApplicationState.Submitted,
    permittedRoles: [ActorCode.ACT_13, ActorCode.ACT_05],
    description: 'Applicant submits completed application form and documents.',
  },
  // Submitted -> UnderReview
  {
    from: ApplicationState.Submitted,
    action: ApplicationAction.StartReview,
    to: ApplicationState.UnderReview,
    permittedRoles: [ActorCode.ACT_05, ActorCode.ACT_04],
    description: 'Admission officer begins triaging application.',
  },
  // UnderReview -> DocumentsVerified
  {
    from: ApplicationState.UnderReview,
    action: ApplicationAction.VerifyDocuments,
    to: ApplicationState.DocumentsVerified,
    permittedRoles: [ActorCode.ACT_05, ActorCode.ACT_04],
    description: 'All mandatory documents and prior transfer transcripts verified.',
  },
  // DocumentsVerified -> FeePending (if application fee required)
  {
    from: ApplicationState.DocumentsVerified,
    action: ApplicationAction.RequireFee,
    to: ApplicationState.FeePending,
    permittedRoles: [ActorCode.ACT_05, ActorCode.ACT_07],
    description: 'Gate application pending application fee payment.',
  },
  // FeePending -> ReadyForDecision (once fee paid)
  {
    from: ApplicationState.FeePending,
    action: ApplicationAction.ConfirmFeePaid,
    to: ApplicationState.ReadyForDecision,
    permittedRoles: [ActorCode.ACT_07, ActorCode.ACT_05],
    description: 'Verified application fee clears the gate.',
  },
  // DocumentsVerified -> ReadyForDecision (if fee not required or waived)
  {
    from: ApplicationState.DocumentsVerified,
    action: ApplicationAction.MarkReadyForDecision,
    to: ApplicationState.ReadyForDecision,
    permittedRoles: [ActorCode.ACT_05, ActorCode.ACT_04],
    description: 'Application ready for committee decision.',
  },
  // ReadyForDecision -> Accepted
  {
    from: ApplicationState.ReadyForDecision,
    action: ApplicationAction.Accept,
    to: ApplicationState.Accepted,
    permittedRoles: [ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_03],
    description: 'Applicant accepted.',
  },
  // ReadyForDecision -> WaitingList
  {
    from: ApplicationState.ReadyForDecision,
    action: ApplicationAction.Waitlist,
    to: ApplicationState.WaitingList,
    permittedRoles: [ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_03],
    description: 'Applicant placed on waiting list.',
  },
  // ReadyForDecision -> Rejected
  {
    from: ApplicationState.ReadyForDecision,
    action: ApplicationAction.Reject,
    to: ApplicationState.Rejected,
    permittedRoles: [ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_03],
    description: 'Applicant rejected with mandatory documented reason.',
  },
  // Accepted -> OfferIssued
  {
    from: ApplicationState.Accepted,
    action: ApplicationAction.IssueOffer,
    to: ApplicationState.OfferIssued,
    permittedRoles: [ActorCode.ACT_04, ActorCode.ACT_05],
    description: 'Official seat reservation and offer issued to applicant with expiry date.',
  },
  // OfferIssued -> OfferAccepted
  {
    from: ApplicationState.OfferIssued,
    action: ApplicationAction.AcceptOffer,
    to: ApplicationState.OfferAccepted,
    permittedRoles: [ActorCode.ACT_13, ActorCode.ACT_04],
    description: 'Applicant accepts offer (Note BR-005: OfferAccepted != Enrolled).',
  },
  // OfferIssued -> OfferDeclined
  {
    from: ApplicationState.OfferIssued,
    action: ApplicationAction.DeclineOffer,
    to: ApplicationState.OfferDeclined,
    permittedRoles: [ActorCode.ACT_13, ActorCode.ACT_04],
    description: 'Applicant declines offer.',
  },
  // OfferIssued -> OfferExpired
  {
    from: ApplicationState.OfferIssued,
    action: ApplicationAction.ExpireOffer,
    to: ApplicationState.OfferExpired,
    permittedRoles: [ActorCode.ACT_01, ActorCode.ACT_04], // System worker or Registrar
    description: 'Offer expires after deadline; reserved seat released.',
  },
  // OfferAccepted -> Enrolled (CRITICAL BR-005: Only ACT-04 Registrar can confirm enrollment)
  {
    from: ApplicationState.OfferAccepted,
    action: ApplicationAction.ConfirmEnrollment,
    to: ApplicationState.Enrolled,
    permittedRoles: [ActorCode.ACT_04],
    description: 'Registrar confirms official enrollment (UC-13, mints permanent student_code).',
  },
  // Any non-terminal state -> Withdrawn
  {
    from: ApplicationState.Submitted,
    action: ApplicationAction.Withdraw,
    to: ApplicationState.Withdrawn,
    permittedRoles: [ActorCode.ACT_13, ActorCode.ACT_04],
    description: 'Applicant or Registrar withdraws application.',
  },
  {
    from: ApplicationState.UnderReview,
    action: ApplicationAction.Withdraw,
    to: ApplicationState.Withdrawn,
    permittedRoles: [ActorCode.ACT_13, ActorCode.ACT_04],
    description: 'Applicant or Registrar withdraws application.',
  },
  {
    from: ApplicationState.Accepted,
    action: ApplicationAction.Withdraw,
    to: ApplicationState.Withdrawn,
    permittedRoles: [ActorCode.ACT_13, ActorCode.ACT_04],
    description: 'Applicant or Registrar withdraws application.',
  },
  {
    from: ApplicationState.OfferIssued,
    action: ApplicationAction.Withdraw,
    to: ApplicationState.Withdrawn,
    permittedRoles: [ActorCode.ACT_13, ActorCode.ACT_04],
    description: 'Applicant or Registrar withdraws application.',
  },
];

export const applicationStateMachine = new FiniteStateMachine<ApplicationState, ApplicationAction, ActorCode>(
  'AdmissionApplication',
  APPLICATION_TRANSITIONS,
);
