import { ActorCode } from '../enums/actors.enum.js';
import { FiniteStateMachine, type StateTransition } from './state-machine.js';

export enum PaymentState {
  Initiated = 'Initiated',
  Pending = 'Pending', // BR-007: Pending payment does NOT change student balance
  Confirmed = 'Confirmed',
  Failed = 'Failed',
  Timeout = 'Timeout',
  Duplicate = 'Duplicate', // IC-07 duplicate callback
  Verified = 'Verified', // Clears fee gate, enables allocation
  Allocated = 'Allocated', // Allocated against monthly obligations (IC-08, IC-09)
  Receipted = 'Receipted', // 1 receipt per verified payment (IC-13)
  Reversed = 'Reversed',
  Refunded = 'Refunded', // Non-destructive reversal row (BR-024, BR-025)
}

export enum PaymentAction {
  SendToProvider = 'SEND_TO_PROVIDER',
  ReceiveConfirmation = 'RECEIVE_CONFIRMATION',
  MarkFailed = 'MARK_FAILED',
  MarkTimeout = 'MARK_TIMEOUT',
  MarkDuplicate = 'MARK_DUPLICATE',
  Verify = 'VERIFY', // ACT-07 Accountant or authenticated webhook
  Allocate = 'ALLOCATE', // ACT-07 Accountant
  IssueReceipt = 'ISSUE_RECEIPT', // Mints receipt row
  Reverse = 'REVERSE', // Authorised reversal
  Refund = 'REFUND', // Co-approved refund (ACT-07 + ACT-03)
}

export const PAYMENT_TRANSITIONS: readonly StateTransition<PaymentState, PaymentAction, ActorCode>[] = [
  // Initiated -> Pending
  {
    from: PaymentState.Initiated,
    action: PaymentAction.SendToProvider,
    to: PaymentState.Pending,
    permittedRoles: [ActorCode.ACT_12, ActorCode.ACT_13, ActorCode.ACT_07],
    description: 'Payment request dispatched to gateway or bank slip submitted.',
  },
  // Pending -> Confirmed
  {
    from: PaymentState.Pending,
    action: PaymentAction.ReceiveConfirmation,
    to: PaymentState.Confirmed,
    permittedRoles: [ActorCode.ACT_01, ActorCode.ACT_07], // System webhook or Accountant
    description: 'Provider callback received and HMAC signature verified.',
  },
  // Pending -> Failed
  {
    from: PaymentState.Pending,
    action: PaymentAction.MarkFailed,
    to: PaymentState.Failed,
    permittedRoles: [ActorCode.ACT_01, ActorCode.ACT_07],
    description: 'Payment rejected or card/wallet error from provider.',
  },
  // Pending -> Timeout
  {
    from: PaymentState.Pending,
    action: PaymentAction.MarkTimeout,
    to: PaymentState.Timeout,
    permittedRoles: [ActorCode.ACT_01, ActorCode.ACT_07],
    description: 'Payment session expired without confirmation.',
  },
  // Pending -> Duplicate
  {
    from: PaymentState.Pending,
    action: PaymentAction.MarkDuplicate,
    to: PaymentState.Duplicate,
    permittedRoles: [ActorCode.ACT_01, ActorCode.ACT_07],
    description: 'Duplicate provider reference detected (IC-07).',
  },
  // Confirmed -> Verified
  {
    from: PaymentState.Confirmed,
    action: PaymentAction.Verify,
    to: PaymentState.Verified,
    permittedRoles: [ActorCode.ACT_07],
    description: 'Accountant verifies payment against bank settlement.',
  },
  // Pending -> Verified (Direct manual slip verification by Accountant)
  {
    from: PaymentState.Pending,
    action: PaymentAction.Verify,
    to: PaymentState.Verified,
    permittedRoles: [ActorCode.ACT_07],
    description: 'Accountant manually verifies bank transfer slip.',
  },
  // Verified -> Allocated (IC-08, IC-09)
  {
    from: PaymentState.Verified,
    action: PaymentAction.Allocate,
    to: PaymentState.Allocated,
    permittedRoles: [ActorCode.ACT_07],
    description: 'Payment amount allocated across monthly fee obligations.',
  },
  // Allocated -> Receipted (IC-13)
  {
    from: PaymentState.Allocated,
    action: PaymentAction.IssueReceipt,
    to: PaymentState.Receipted,
    permittedRoles: [ActorCode.ACT_07],
    description: 'Official ETB receipt generated for payer.',
  },
  // Verified -> Receipted (For flat fee payments, e.g. application fee)
  {
    from: PaymentState.Verified,
    action: PaymentAction.IssueReceipt,
    to: PaymentState.Receipted,
    permittedRoles: [ActorCode.ACT_07],
    description: 'Official ETB receipt generated for non-obligation payment.',
  },
  // Allocated/Receipted -> Refunded (BR-024, BR-025 dual-control)
  {
    from: PaymentState.Allocated,
    action: PaymentAction.Refund,
    to: PaymentState.Refunded,
    permittedRoles: [ActorCode.ACT_03, ActorCode.ACT_07],
    description: 'Payment refunded via non-destructive reversal row.',
  },
  {
    from: PaymentState.Receipted,
    action: PaymentAction.Refund,
    to: PaymentState.Refunded,
    permittedRoles: [ActorCode.ACT_03, ActorCode.ACT_07],
    description: 'Payment refunded via non-destructive reversal row.',
  },
];

export const paymentStateMachine = new FiniteStateMachine<PaymentState, PaymentAction, ActorCode>(
  'Payment',
  PAYMENT_TRANSITIONS,
);

export enum ObligationState {
  Unpaid = 'Unpaid',
  PartiallyPaid = 'PartiallyPaid',
  Paid = 'Paid',
  Adjusted = 'Adjusted',
}
