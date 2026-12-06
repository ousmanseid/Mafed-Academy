-- ==============================================================================
-- Migration: Full-System Query Path Performance Indexes
-- All statements are strictly additive and idempotent (CREATE INDEX IF NOT EXISTS).
-- ==============================================================================

CREATE INDEX IF NOT EXISTS "user_role_user_id_revoked_at_idx"
  ON "user_role" ("user_id", "revoked_at");

CREATE INDEX IF NOT EXISTS "role_permission_permission_id_idx"
  ON "role_permission" ("permission_id");

CREATE INDEX IF NOT EXISTS "session_revoked_at_expires_at_last_activity_at_idx"
  ON "session" ("revoked_at", "expires_at", "last_activity_at");

CREATE INDEX IF NOT EXISTS "appointment_status_start_date_end_date_idx"
  ON "appointment" ("status", "start_date", "end_date");

CREATE INDEX IF NOT EXISTS "appointment_employee_id_status_start_date_end_date_idx"
  ON "appointment" ("employee_id", "status", "start_date", "end_date");

CREATE INDEX IF NOT EXISTS "student_current_lifecycle_status_created_at_idx"
  ON "student" ("current_lifecycle_status", "created_at");

CREATE INDEX IF NOT EXISTS "student_enrollment_student_id_status_idx"
  ON "student_enrollment" ("student_id", "status");

CREATE INDEX IF NOT EXISTS "student_enrollment_status_enrolled_at_idx"
  ON "student_enrollment" ("status", "enrolled_at");

CREATE INDEX IF NOT EXISTS "course_registration_academic_year_id_status_idx"
  ON "course_registration" ("academic_year_id", "status");

CREATE INDEX IF NOT EXISTS "course_registration_section_id_subject_id_semester_idx"
  ON "course_registration" ("section_id", "subject_id", "semester");

CREATE INDEX IF NOT EXISTS "application_status_updated_at_idx"
  ON "application" ("status", "updated_at");

CREATE INDEX IF NOT EXISTS "application_finance_status_updated_at_idx"
  ON "application" ("finance_status", "updated_at");

CREATE INDEX IF NOT EXISTS "application_registrar_status_updated_at_idx"
  ON "application" ("registrar_status", "updated_at");

CREATE INDEX IF NOT EXISTS "application_created_at_idx"
  ON "application" ("created_at");

CREATE INDEX IF NOT EXISTS "application_document_application_id_idx"
  ON "application_document" ("application_id");

CREATE INDEX IF NOT EXISTS "application_document_document_file_id_idx"
  ON "application_document" ("document_file_id");

CREATE INDEX IF NOT EXISTS "document_verification_application_document_id_idx"
  ON "document_verification" ("application_document_id");

CREATE INDEX IF NOT EXISTS "assessment_component_examination_id_subject_id_idx"
  ON "assessment_component" ("examination_id", "subject_id");

CREATE INDEX IF NOT EXISTS "student_mark_student_enrollment_id_status_idx"
  ON "student_mark" ("student_enrollment_id", "status");

CREATE INDEX IF NOT EXISTS "mark_submission_line_mark_submission_id_idx"
  ON "mark_submission_line" ("mark_submission_id");

CREATE INDEX IF NOT EXISTS "mark_submission_line_student_enrollment_id_idx"
  ON "mark_submission_line" ("student_enrollment_id");

CREATE INDEX IF NOT EXISTS "mark_approval_mark_submission_id_approval_stage_idx"
  ON "mark_approval" ("mark_submission_id", "approval_stage");

CREATE INDEX IF NOT EXISTS "invoice_application_id_idx"
  ON "invoice" ("application_id");

CREATE INDEX IF NOT EXISTS "invoice_status_issued_at_idx"
  ON "invoice" ("status", "issued_at");

CREATE INDEX IF NOT EXISTS "payment_application_id_idx"
  ON "payment" ("application_id");

CREATE INDEX IF NOT EXISTS "announcement_status_audience_scope_published_at_idx"
  ON "announcement" ("status", "audience_scope", "published_at");

CREATE INDEX IF NOT EXISTS "notification_recipient_user_id_read_at_created_at_idx"
  ON "notification" ("recipient_user_id", "read_at", "created_at");

CREATE INDEX IF NOT EXISTS "vacancy_status_closes_at_idx"
  ON "vacancy" ("status", "closes_at");

CREATE INDEX IF NOT EXISTS "recruitment_application_status_submitted_at_idx"
  ON "recruitment_application" ("status", "submitted_at");

CREATE INDEX IF NOT EXISTS "recruitment_application_candidate_id_idx"
  ON "recruitment_application" ("candidate_id");

CREATE INDEX IF NOT EXISTS "audit_log_created_at_idx"
  ON "audit_log" ("created_at");

CREATE INDEX IF NOT EXISTS "support_ticket_status_created_at_idx"
  ON "support_ticket" ("status", "created_at");

CREATE INDEX IF NOT EXISTS "support_ticket_requester_user_id_created_at_idx"
  ON "support_ticket" ("requester_user_id", "created_at");
