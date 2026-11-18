import { ActorCode } from '../enums/actors.enum.js';
import { FiniteStateMachine, type StateTransition } from './state-machine.js';

export enum MarkSubmissionState {
  Draft = 'Draft',
  Submitted = 'Submitted',
  ReturnedToTeacher = 'ReturnedToTeacher',
  SubjectApproved = 'SubjectApproved',
  ReturnedToDeptHead = 'ReturnedToDeptHead',
  GradeApproved = 'GradeApproved',
  Published = 'Published',
}

export enum MarkSubmissionAction {
  Submit = 'SUBMIT', // ACT-08 Teacher
  ReturnToTeacher = 'RETURN_TO_TEACHER', // ACT-09 Dept Head
  ApproveSubject = 'APPROVE_SUBJECT', // ACT-09 Dept Head (enforcing IC-05 no self-approval)
  ReturnToDeptHead = 'RETURN_TO_DEPT_HEAD', // ACT-10 Head of Grade
  ApproveGrade = 'APPROVE_GRADE', // ACT-10 Head of Grade (enforcing IC-05 no self-approval)
  Publish = 'PUBLISH', // ACT-04 Registrar (UC-27, mints immutable IC-06 snapshot)
}

export const MARK_SUBMISSION_TRANSITIONS: readonly StateTransition<MarkSubmissionState, MarkSubmissionAction, ActorCode>[] = [
  // Draft -> Submitted
  {
    from: MarkSubmissionState.Draft,
    action: MarkSubmissionAction.Submit,
    to: MarkSubmissionState.Submitted,
    permittedRoles: [ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10], // Teacher role
    description: 'Teacher locks working marks and submits to Department Head.',
  },
  // ReturnedToTeacher -> Submitted (Resubmission after correction)
  {
    from: MarkSubmissionState.ReturnedToTeacher,
    action: MarkSubmissionAction.Submit,
    to: MarkSubmissionState.Submitted,
    permittedRoles: [ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10],
    description: 'Teacher resubmits corrected marks package.',
  },
  // Submitted -> ReturnedToTeacher
  {
    from: MarkSubmissionState.Submitted,
    action: MarkSubmissionAction.ReturnToTeacher,
    to: MarkSubmissionState.ReturnedToTeacher,
    permittedRoles: [ActorCode.ACT_09],
    description: 'Department Head returns marks to teacher for review with comments.',
  },
  // Submitted -> SubjectApproved (CRITICAL IC-05: approver != submitter)
  {
    from: MarkSubmissionState.Submitted,
    action: MarkSubmissionAction.ApproveSubject,
    to: MarkSubmissionState.SubjectApproved,
    permittedRoles: [ActorCode.ACT_09],
    description: 'Department Head approves subject marks across section.',
  },
  // SubjectApproved -> ReturnedToDeptHead
  {
    from: MarkSubmissionState.SubjectApproved,
    action: MarkSubmissionAction.ReturnToDeptHead,
    to: MarkSubmissionState.ReturnedToDeptHead,
    permittedRoles: [ActorCode.ACT_10],
    description: 'Head of Grade returns submission to Dept Head for discrepancy resolution.',
  },
  // ReturnedToDeptHead -> SubjectApproved
  {
    from: MarkSubmissionState.ReturnedToDeptHead,
    action: MarkSubmissionAction.ApproveSubject,
    to: MarkSubmissionState.SubjectApproved,
    permittedRoles: [ActorCode.ACT_09],
    description: 'Dept Head re-approves after resolving discrepancies.',
  },
  // SubjectApproved -> GradeApproved (CRITICAL IC-05: approver != submitter)
  {
    from: MarkSubmissionState.SubjectApproved,
    action: MarkSubmissionAction.ApproveGrade,
    to: MarkSubmissionState.GradeApproved,
    permittedRoles: [ActorCode.ACT_10],
    description: 'Head of Grade approves overall grade results package.',
  },
  // GradeApproved -> Published (CRITICAL IC-06: Registrar publishes immutable snapshot)
  {
    from: MarkSubmissionState.GradeApproved,
    action: MarkSubmissionAction.Publish,
    to: MarkSubmissionState.Published,
    permittedRoles: [ActorCode.ACT_04],
    description: 'Registrar publishes official results package. Database trigger locks rows as immutable (IC-06).',
  },
];

export const markSubmissionStateMachine = new FiniteStateMachine<MarkSubmissionState, MarkSubmissionAction, ActorCode>(
  'MarkSubmission',
  MARK_SUBMISSION_TRANSITIONS,
);

export enum CorrectionRequestState {
  CorrectionRequested = 'CorrectionRequested',
  Approved = 'Approved',
  Rejected = 'Rejected',
  Published = 'Published', // Generates version N+1
}
