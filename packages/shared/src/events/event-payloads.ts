import { OutboxEventType } from './events.enum.js';

export interface BaseOutboxPayload {
  aggregateId: string;
  occurredAt: string;
  actorUserId?: string;
  correlationId?: string;
}

export interface ApplicationSubmittedPayload extends BaseOutboxPayload {
  applicationId: string;
  applicationNumber: string;
  applicantPersonId: string;
  targetGradeId: string;
  campaignId: string;
}

export interface AdmissionDecisionOrOfferPayload extends BaseOutboxPayload {
  applicationId: string;
  applicationNumber: string;
  applicantPersonId: string;
  outcome?: 'Accepted' | 'WaitingList' | 'Rejected';
  rejectionReason?: string;
  offerId?: string;
  offerStatus?: 'OfferIssued' | 'OfferAccepted' | 'OfferDeclined' | 'OfferExpired';
  offerExpiresAt?: string;
}

export interface StudentOfficiallyEnrolledPayload extends BaseOutboxPayload {
  studentId: string;
  studentCode: string;
  personId: string;
  academicYearId: string;
  gradeId: string;
  streamId?: string;
  sectionId?: string;
  enrolledByUserId: string;
}

export interface ParentLinkStatusChangedPayload extends BaseOutboxPayload {
  linkId: string;
  guardianId: string;
  studentId: string;
  previousStatus: string;
  newStatus: 'Pending' | 'MoreDocumentsRequested' | 'Verified' | 'Rejected' | 'Revoked';
  academicAccess: boolean;
  financialAccess: boolean;
  notificationAccess: boolean;
  verifiedByUserId?: string;
}

export interface MarksWorkflowTransitionedPayload extends BaseOutboxPayload {
  markSubmissionId: string;
  examinationId: string;
  sectionId: string;
  subjectId: string;
  submittedByUserId: string;
  previousStatus: string;
  newStatus: 'Draft' | 'Submitted' | 'ReturnedToTeacher' | 'SubjectApproved' | 'ReturnedToDeptHead' | 'GradeApproved' | 'Published';
  actorAppointmentId?: string;
}

export interface ResultsPublishedPayload extends BaseOutboxPayload {
  resultPublicationId: string;
  examinationId: string;
  gradeId: string;
  versionNo: number;
  publishedByUserId: string;
  isCorrectionVersion: boolean;
}

export interface PaymentVerifiedPayload extends BaseOutboxPayload {
  paymentId: string;
  provider: string;
  providerReference: string;
  amountEtb: number;
  payerUserId?: string;
  studentId?: string;
  applicationId?: string;
  verifiedByUserId?: string;
}

export interface PaymentAllocatedAndReceiptedPayload extends BaseOutboxPayload {
  paymentId: string;
  receiptId: string;
  receiptNumber: string;
  amountEtb: number;
  coveredObligationIds: string[];
}

export interface FeeVersionApprovedPayload extends BaseOutboxPayload {
  feeVersionId: string;
  academicYearId: string;
  versionNo: number;
  name: string;
  approvedByUserId: string;
  effectiveFrom: string;
}

export interface AppointmentStatusChangedPayload extends BaseOutboxPayload {
  appointmentId: string;
  employeeId: string;
  appointmentType: 'DepartmentHead' | 'HeadOfGrade';
  scopeId: string; // departmentId or gradeId
  previousStatus: string;
  newStatus: 'Draft' | 'Active' | 'Ended' | 'Revoked';
}

export interface AnnouncementPublishedPayload extends BaseOutboxPayload {
  announcementId: string;
  title: string;
  audienceScope: 'Public' | 'AllAuthenticated' | 'Role' | 'Grade' | 'Section';
  audienceFilter?: Record<string, unknown>;
  publishedByUserId: string;
}

export interface FileUploadedPendingScanPayload extends BaseOutboxPayload {
  fileId: string;
  storageKey: string;
  originalFilename: string;
  mimeType: string;
  byteSize: number;
  sha256Hex: string;
  uploadedByUserId: string;
}

export interface SessionRevocationRequiredPayload extends BaseOutboxPayload {
  targetUserId: string;
  reason: 'PASSWORD_RESET' | 'ACCOUNT_SUSPENDED' | 'GOVERNANCE_RESTRICTION' | 'ADMIN_FORCE_LOGOUT';
  initiatedByUserId: string;
}

export interface AnomalyOrTamperAlertPayload extends BaseOutboxPayload {
  alertType: 'LOCKOUT_SPIKE' | 'AUDIT_TAMPER_ATTEMPT' | 'BULK_DATA_EXPORT' | 'UNAUTHORIZED_PRIVILEGE_ATTEMPT';
  severity: 'MEDIUM' | 'HIGH' | 'CRITICAL';
  description: string;
  evidence: Record<string, unknown>;
  ipAddress?: string;
}

export type OutboxPayloadMap = {
  [OutboxEventType.EV_01_APPLICATION_SUBMITTED]: ApplicationSubmittedPayload;
  [OutboxEventType.EV_02_ADMISSION_DECISION_OR_OFFER]: AdmissionDecisionOrOfferPayload;
  [OutboxEventType.EV_03_STUDENT_OFFICIALLY_ENROLLED]: StudentOfficiallyEnrolledPayload;
  [OutboxEventType.EV_04_PARENT_LINK_STATUS_CHANGED]: ParentLinkStatusChangedPayload;
  [OutboxEventType.EV_05_MARKS_WORKFLOW_TRANSITIONED]: MarksWorkflowTransitionedPayload;
  [OutboxEventType.EV_05A_MARKS_SUBMITTED]: MarksWorkflowTransitionedPayload;
  [OutboxEventType.EV_06_RESULTS_PUBLISHED]: ResultsPublishedPayload;
  [OutboxEventType.EV_07_PAYMENT_VERIFIED]: PaymentVerifiedPayload;
  [OutboxEventType.EV_08_PAYMENT_ALLOCATED_AND_RECEIPTED]: PaymentAllocatedAndReceiptedPayload;
  [OutboxEventType.EV_09_FEE_VERSION_APPROVED]: FeeVersionApprovedPayload;
  [OutboxEventType.EV_10_APPOINTMENT_STATUS_CHANGED]: AppointmentStatusChangedPayload;
  [OutboxEventType.EV_11_ANNOUNCEMENT_OR_ALERT_PUBLISHED]: AnnouncementPublishedPayload;
  [OutboxEventType.EV_12_FILE_UPLOADED_PENDING_SCAN]: FileUploadedPendingScanPayload;
  [OutboxEventType.EV_13_SESSION_REVOCATION_REQUIRED]: SessionRevocationRequiredPayload;
  [OutboxEventType.EV_14_ANOMALY_OR_TAMPER_ALERT]: AnomalyOrTamperAlertPayload;
};
