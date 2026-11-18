-- ==============================================================================
-- Migration: Composite Scope Indexes for Low-Latency Query Execution
-- Requirement: DBR-08, SC-07, NFR-PER-01
-- ==============================================================================

-- Scope filtering indexes for Teacher / Student / Parent queries
CREATE INDEX IF NOT EXISTS idx_teacher_assignment_scope
  ON teacher_assignment (academic_year_id, employee_id, section_id, subject_id);

CREATE INDEX IF NOT EXISTS idx_attendance_scope
  ON attendance_record (section_id, attendance_date, status);

CREATE INDEX IF NOT EXISTS idx_assignment_submission_scope
  ON assignment_submission (student_enrollment_id, assignment_id);

CREATE INDEX IF NOT EXISTS idx_published_result_lookup
  ON published_result (student_enrollment_id, result_publication_id);

CREATE INDEX IF NOT EXISTS idx_parent_link_verified_lookup
  ON parent_student_link (guardian_id, verification_status, academic_access, financial_access);

CREATE INDEX IF NOT EXISTS idx_monthly_obligation_due
  ON monthly_obligation (invoice_id, status, due_date);

CREATE INDEX IF NOT EXISTS idx_payment_verification_queue
  ON payment (status, provider, created_at);

CREATE INDEX IF NOT EXISTS idx_audit_log_query
  ON audit_log (event_category, target_entity, target_id, created_at);
