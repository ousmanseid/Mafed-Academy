-- ==============================================================================
-- Migration: 16-Actor System-Wide Performance Indexes
-- Strictly additive & idempotent (CREATE INDEX IF NOT EXISTS). Zero destructive changes.
-- Eliminates full-table scans on auth/login, portal dashboards, mark entry, finance
-- obligations, requests, teacher rosters, guardian bundles, audit analytics & IT telemetry.
-- ==============================================================================

-- Authentication & IAM
CREATE INDEX IF NOT EXISTS "user_account_status_created_at_idx" ON "user_account" ("status", "created_at");
CREATE INDEX IF NOT EXISTS "user_account_username_lower_idx" ON "user_account" (LOWER("username"));
CREATE INDEX IF NOT EXISTS "user_account_email_lower_idx" ON "user_account" (LOWER("email"));
CREATE INDEX IF NOT EXISTS "person_primary_email_lower_idx" ON "person" (LOWER("primary_email"));
CREATE INDEX IF NOT EXISTS "user_role_role_id_revoked_at_idx" ON "user_role" ("role_id", "revoked_at");
CREATE INDEX IF NOT EXISTS "login_history_outcome_created_at_idx" ON "login_history" ("outcome", "created_at");
CREATE INDEX IF NOT EXISTS "login_history_user_id_created_at_idx" ON "login_history" ("user_id", "created_at");
CREATE INDEX IF NOT EXISTS "activation_token_user_id_consumed_at_expires_at_idx" ON "activation_token" ("user_id", "consumed_at", "expires_at");

-- HR & Employees
CREATE INDEX IF NOT EXISTS "employee_department_id_employment_status_idx" ON "employee" ("department_id", "employment_status");
CREATE INDEX IF NOT EXISTS "employment_contract_status_start_date_idx" ON "employment_contract" ("status", "start_date");
CREATE INDEX IF NOT EXISTS "leave_request_status_created_at_idx" ON "leave_request" ("status", "created_at");
CREATE INDEX IF NOT EXISTS "interview_recruitment_application_id_scheduled_at_idx" ON "interview" ("recruitment_application_id", "scheduled_at");
CREATE INDEX IF NOT EXISTS "interview_status_scheduled_at_idx" ON "interview" ("status", "scheduled_at");
CREATE INDEX IF NOT EXISTS "hiring_decision_recruitment_application_id_decided_at_idx" ON "hiring_decision" ("recruitment_application_id", "decided_at");

-- Admissions, Documents & Student Records
CREATE INDEX IF NOT EXISTS "student_academic_record_academic_year_id_grade_id_idx" ON "student_academic_record" ("academic_year_id", "grade_id");
CREATE INDEX IF NOT EXISTS "student_academic_record_academic_year_grade_semester_idx" ON "student_academic_record" ("academic_year", "grade", "semester");
CREATE INDEX IF NOT EXISTS "admission_campaign_status_closes_at_idx" ON "admission_campaign" ("status", "closes_at");
CREATE INDEX IF NOT EXISTS "admission_campaign_academic_year_id_status_idx" ON "admission_campaign" ("academic_year_id", "status");
CREATE INDEX IF NOT EXISTS "seat_reservation_status_expires_at_idx" ON "seat_reservation" ("status", "expires_at");
CREATE INDEX IF NOT EXISTS "seat_reservation_application_id_status_idx" ON "seat_reservation" ("application_id", "status");
CREATE INDEX IF NOT EXISTS "application_applicant_user_id_idx" ON "application" ("applicant_user_id");
CREATE INDEX IF NOT EXISTS "application_submitted_by_user_id_idx" ON "application" ("submitted_by_user_id");
CREATE INDEX IF NOT EXISTS "application_target_grade_id_status_idx" ON "application" ("target_grade_id", "status");
CREATE INDEX IF NOT EXISTS "document_file_sha256_hex_idx" ON "document_file" ("sha256_hex");
CREATE INDEX IF NOT EXISTS "document_file_scan_status_created_at_idx" ON "document_file" ("scan_status", "created_at");
CREATE INDEX IF NOT EXISTS "admission_decision_application_id_decided_at_idx" ON "admission_decision" ("application_id", "decided_at");
CREATE INDEX IF NOT EXISTS "offer_status_expires_at_idx" ON "offer" ("status", "expires_at");
CREATE INDEX IF NOT EXISTS "offer_application_id_status_idx" ON "offer" ("application_id", "status");
CREATE INDEX IF NOT EXISTS "transfer_record_application_id_idx" ON "transfer_record" ("application_id");

-- Academic Structure, Timetable & Teaching Ops
CREATE INDEX IF NOT EXISTS "section_academic_year_id_is_active_grade_id_idx" ON "section" ("academic_year_id", "is_active", "grade_id");
CREATE INDEX IF NOT EXISTS "subject_department_id_is_active_idx" ON "subject" ("department_id", "is_active");
CREATE INDEX IF NOT EXISTS "curriculum_academic_year_id_grade_id_idx" ON "curriculum" ("academic_year_id", "grade_id");
CREATE INDEX IF NOT EXISTS "timetable_academic_year_id_term_id_status_idx" ON "timetable" ("academic_year_id", "term_id", "status");
CREATE INDEX IF NOT EXISTS "timetable_slot_teacher_employee_id_day_of_week_period_no_idx" ON "timetable_slot" ("teacher_employee_id", "day_of_week", "period_no");
CREATE INDEX IF NOT EXISTS "timetable_slot_section_id_day_of_week_period_no_idx" ON "timetable_slot" ("section_id", "day_of_week", "period_no");
CREATE INDEX IF NOT EXISTS "teacher_assignment_section_id_subject_id_is_active_idx" ON "teacher_assignment" ("section_id", "subject_id", "is_active");
CREATE INDEX IF NOT EXISTS "teaching_material_teacher_assignment_id_published_at_idx" ON "teaching_material" ("teacher_assignment_id", "published_at");
CREATE INDEX IF NOT EXISTS "attendance_record_recorded_by_user_id_attendance_date_idx" ON "attendance_record" ("recorded_by_user_id", "attendance_date");
CREATE INDEX IF NOT EXISTS "absence_explanation_attendance_record_id_status_idx" ON "absence_explanation" ("attendance_record_id", "status");
CREATE INDEX IF NOT EXISTS "absence_explanation_status_created_at_idx" ON "absence_explanation" ("status", "created_at");
CREATE INDEX IF NOT EXISTS "attendance_correction_attendance_record_id_created_at_idx" ON "attendance_correction" ("attendance_record_id", "created_at");
CREATE INDEX IF NOT EXISTS "assignment_teacher_assignment_id_status_due_at_idx" ON "assignment" ("teacher_assignment_id", "status", "due_at");
CREATE INDEX IF NOT EXISTS "assignment_term_id_status_idx" ON "assignment" ("term_id", "status");
CREATE INDEX IF NOT EXISTS "submission_file_assignment_submission_id_idx" ON "submission_file" ("assignment_submission_id");
CREATE INDEX IF NOT EXISTS "feedback_assignment_submission_id_created_at_idx" ON "feedback" ("assignment_submission_id", "created_at");

-- Examinations & Marks
CREATE INDEX IF NOT EXISTS "examination_academic_year_id_term_id_grade_id_idx" ON "examination" ("academic_year_id", "term_id", "grade_id");
CREATE INDEX IF NOT EXISTS "examination_status_exam_window_start_idx" ON "examination" ("status", "exam_window_start");
CREATE INDEX IF NOT EXISTS "mark_submission_status_examination_id_idx" ON "mark_submission" ("status", "examination_id");
CREATE INDEX IF NOT EXISTS "result_publication_examination_id_grade_id_is_current_idx" ON "result_publication" ("examination_id", "grade_id", "is_current");
CREATE INDEX IF NOT EXISTS "correction_request_status_created_at_idx" ON "correction_request" ("status", "created_at");
CREATE INDEX IF NOT EXISTS "correction_request_result_publication_id_idx" ON "correction_request" ("result_publication_id");

-- Finance & Student Services
CREATE INDEX IF NOT EXISTS "fee_version_status_effective_from_idx" ON "fee_version" ("status", "effective_from");
CREATE INDEX IF NOT EXISTS "fee_item_fee_version_id_grade_id_idx" ON "fee_item" ("fee_version_id", "grade_id");
CREATE INDEX IF NOT EXISTS "invoice_item_invoice_id_idx" ON "invoice_item" ("invoice_id");
CREATE INDEX IF NOT EXISTS "monthly_obligation_status_due_date_idx" ON "monthly_obligation" ("status", "due_date");
CREATE INDEX IF NOT EXISTS "payment_event_payment_id_created_at_idx" ON "payment_event" ("payment_id", "created_at");
CREATE INDEX IF NOT EXISTS "payment_allocation_payment_id_idx" ON "payment_allocation" ("payment_id");
CREATE INDEX IF NOT EXISTS "payment_allocation_obligation_id_idx" ON "payment_allocation" ("obligation_id");
CREATE INDEX IF NOT EXISTS "refund_status_created_at_idx" ON "refund" ("status", "created_at");
CREATE INDEX IF NOT EXISTS "refund_payment_id_idx" ON "refund" ("payment_id");
CREATE INDEX IF NOT EXISTS "adjustment_invoice_id_created_at_idx" ON "adjustment" ("invoice_id", "created_at");
CREATE INDEX IF NOT EXISTS "document_request_status_created_at_idx" ON "document_request" ("status", "created_at");
CREATE INDEX IF NOT EXISTS "document_request_student_id_created_at_idx" ON "document_request" ("student_id", "created_at");
CREATE INDEX IF NOT EXISTS "digital_id_card_status_issued_at_idx" ON "digital_id_card" ("status", "issued_at");

-- Communications, Governance & IT Infrastructure
CREATE INDEX IF NOT EXISTS "request_status_created_at_idx" ON "request" ("status", "created_at");
CREATE INDEX IF NOT EXISTS "request_submitted_by_user_id_created_at_idx" ON "request" ("submitted_by_user_id", "created_at");
CREATE INDEX IF NOT EXISTS "request_student_id_status_idx" ON "request" ("student_id", "status");
CREATE INDEX IF NOT EXISTS "request_comment_request_id_created_at_idx" ON "request_comment" ("request_id", "created_at");
CREATE INDEX IF NOT EXISTS "meeting_request_staff_user_id_proposed_slot_idx" ON "meeting_request" ("staff_user_id", "proposed_slot");
CREATE INDEX IF NOT EXISTS "meeting_request_requester_user_id_created_at_idx" ON "meeting_request" ("requester_user_id", "created_at");
CREATE INDEX IF NOT EXISTS "restriction_review_outcome_created_at_idx" ON "restriction_review" ("outcome", "created_at");
CREATE INDEX IF NOT EXISTS "restriction_review_account_restriction_id_idx" ON "restriction_review" ("account_restriction_id");
CREATE INDEX IF NOT EXISTS "it_workstation_status_last_seen_at_idx" ON "it_workstation" ("status", "last_seen_at");
CREATE INDEX IF NOT EXISTS "network_access_point_status_idx" ON "network_access_point" ("status");
CREATE INDEX IF NOT EXISTS "hardware_asset_status_warranty_until_idx" ON "hardware_asset" ("status", "warranty_until");
CREATE INDEX IF NOT EXISTS "software_license_status_expires_at_idx" ON "software_license" ("status", "expires_at");
