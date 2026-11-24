/**
 * MAFED Academy SMIS — Transactional Outbox Events Catalogue (EV-01 to EV-14)
 * Source Authority: ARCHITECTURE.md Section 3, Table 3.1
 * DBR-04: Committed inside outbox_event within same DB transaction as domain mutation.
 */

export enum OutboxEventType {
  EV_01_APPLICATION_SUBMITTED = 'application.submitted',
  EV_02_ADMISSION_DECISION_OR_OFFER = 'admission.decision_or_offer_changed',
  EV_03_STUDENT_OFFICIALLY_ENROLLED = 'student.officially_enrolled',
  EV_04_PARENT_LINK_STATUS_CHANGED = 'parent_link.status_changed',
  EV_05_MARKS_WORKFLOW_TRANSITIONED = 'marks.workflow_transitioned',
  /** Legacy event code still emitted by mark-entry workflows. */
  EV_05A_MARKS_SUBMITTED = 'marks.submitted',
  EV_06_RESULTS_PUBLISHED = 'results.published',
  EV_07_PAYMENT_VERIFIED = 'payment.verified',
  EV_08_PAYMENT_ALLOCATED_AND_RECEIPTED = 'payment.allocated_and_receipted',
  EV_09_FEE_VERSION_APPROVED = 'fee_version.approved',
  EV_10_APPOINTMENT_STATUS_CHANGED = 'appointment.status_changed',
  EV_11_ANNOUNCEMENT_OR_ALERT_PUBLISHED = 'announcement_or_alert.published',
  EV_12_FILE_UPLOADED_PENDING_SCAN = 'file.uploaded_pending_scan',
  EV_13_SESSION_REVOCATION_REQUIRED = 'security.session_revocation_required',
  EV_14_ANOMALY_OR_TAMPER_ALERT = 'security.anomaly_or_tamper_alert',
}
