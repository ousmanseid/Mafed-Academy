-- Additive system-wide performance indexes for hot filters, joins, sorting, and FK lookups.
-- Safe and idempotent (IF NOT EXISTS). Do NOT apply to production without authorization.

CREATE INDEX IF NOT EXISTS "system_config_category_updated_at_idx" ON "system_config"("category", "updated_at");
CREATE INDEX IF NOT EXISTS "student_enrollment_grade_id_status_idx" ON "student_enrollment"("grade_id", "status");
CREATE INDEX IF NOT EXISTS "parent_student_link_verification_status_is_active_created_a_idx" ON "parent_student_link"("verification_status", "is_active", "created_at");
CREATE INDEX IF NOT EXISTS "document_student_id_idx" ON "document"("student_id");
CREATE INDEX IF NOT EXISTS "disciplinary_case_academic_year_id_status_severity_idx" ON "disciplinary_case"("academic_year_id", "status", "severity");
CREATE INDEX IF NOT EXISTS "curriculum_grade_id_is_active_idx" ON "curriculum"("grade_id", "is_active");
CREATE INDEX IF NOT EXISTS "attendance_record_attendance_date_status_idx" ON "attendance_record"("attendance_date", "status");
CREATE INDEX IF NOT EXISTS "attendance_record_section_id_subject_id_attendance_date_per_idx" ON "attendance_record"("section_id", "subject_id", "attendance_date", "period_no");
CREATE INDEX IF NOT EXISTS "mark_submission_section_id_status_idx" ON "mark_submission"("section_id", "status");
CREATE INDEX IF NOT EXISTS "mark_submission_subject_id_status_idx" ON "mark_submission"("subject_id", "status");
CREATE INDEX IF NOT EXISTS "mark_submission_created_at_idx" ON "mark_submission"("created_at");
CREATE INDEX IF NOT EXISTS "published_result_result_publication_id_idx" ON "published_result"("result_publication_id");
CREATE INDEX IF NOT EXISTS "invoice_fee_version_id_status_idx" ON "invoice"("fee_version_id", "status");
CREATE INDEX IF NOT EXISTS "payment_created_at_idx" ON "payment"("created_at");
CREATE INDEX IF NOT EXISTS "payment_invoice_id_created_at_idx" ON "payment"("invoice_id", "created_at");
CREATE INDEX IF NOT EXISTS "reconciliation_record_status_created_at_idx" ON "reconciliation_record"("status", "created_at");
CREATE INDEX IF NOT EXISTS "reconciliation_record_payment_id_status_created_at_idx" ON "reconciliation_record"("payment_id", "status", "created_at");
CREATE INDEX IF NOT EXISTS "request_attachment_request_id_idx" ON "request_attachment"("request_id");
CREATE INDEX IF NOT EXISTS "notification_delivery_notification_id_idx" ON "notification_delivery"("notification_id");
CREATE INDEX IF NOT EXISTS "meeting_request_student_id_status_idx" ON "meeting_request"("student_id", "status");
CREATE INDEX IF NOT EXISTS "governance_decision_decided_at_idx" ON "governance_decision"("decided_at");
CREATE INDEX IF NOT EXISTS "recruitment_application_hired_employee_id_idx" ON "recruitment_application"("hired_employee_id");
CREATE INDEX IF NOT EXISTS "digital_id_card_student_enrollment_id_status_idx" ON "digital_id_card"("student_enrollment_id", "status");
CREATE INDEX IF NOT EXISTS "support_ticket_updated_at_idx" ON "support_ticket"("updated_at");
