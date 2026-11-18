# Relational Database Design, Entity Dictionary & Integrity Constraints (`IC-01` to `IC-14`)

> **Source Authority:** MAFED Academy System Documentation — Chapter 5 (`Table 5.8`, `Table 5.9`, `Table 5.21`)  
> **Proposed Engine Baseline (`D-39` — Pending School Approval):** PostgreSQL 16 + Prisma ORM + Custom SQL Migration Triggers (`DBR-01`..`DBR-11`). All monetary columns use `NUMERIC(12,2)` in `ETB` (`BR-027`, `DR-03`); all timestamps use `TIMESTAMPTZ` (`UTC`, `DR-04`); primary keys use `UUID` (`gen_random_uuid()`).

---

## 1. Core Entity-Relationship Diagrams (`erDiagram`)

### 1.1 Identity, Student Lifecycle, Parent Linking & Appointments (`P-1`..`P-4`)

```mermaid
erDiagram
    person ||--o| user_account : "0..1 login (D-44)"
    person ||--o| employee : "staff profile"
    person ||--o| student : "permanent Student ID (IC-01)"
    person ||--o| guardian : "guardian profile"
    user_account ||--o{ user_role : "base roles"
    role ||--o{ user_role : "grants"
    role ||--o{ role_permission : "contains"
    permission ||--o{ role_permission : "defines"
    employee ||--o{ appointment : "dated Dept/Grade Head (IC-11)"
    employee ||--o{ teacher_assignment : "teaching scope (BR-017)"
    student ||--o{ student_enrollment : "1 per academic_year (IC-02)"
    academic_year ||--o{ student_enrollment : "enrolls"
    guardian ||--o{ parent_student_link : "verified link (IC-03, IC-04)"
    student ||--o{ parent_student_link : "linked child"
```

### 1.2 Examinations, Sequential Approvals & Immutable Published Results (`P-8`, `IC-05`, `IC-06`)

```mermaid
erDiagram
    examination ||--o{ assessment_component : "weighted parts"
    assessment_component ||--o{ student_mark : "working scores"
    mark_submission ||--o{ mark_submission_line : "locks submitted marks"
    mark_submission ||--o{ mark_approval : "Dept Head -> Grade Head (IC-05)"
    result_publication ||--o{ published_result : "immutable snapshot (IC-06)"
    result_publication ||--o{ correction_request : "post-pub v(N+1) (BR-020)"
```

### 1.3 Finance Versioning, Invoices, Payments & Allocations (`P-6`, `P-7`, `IC-07`..`IC-09`, `IC-12`, `IC-13`)

```mermaid
erDiagram
    fee_version ||--o{ fee_item : "Director-approved ETB rates"
    fee_version ||--o{ invoice : "issues prospective"
    invoice ||--o{ invoice_item : "line items"
    invoice ||--o{ monthly_obligation : "N periods (IC-12)"
    payment ||--o{ payment_event : "append-only history"
    payment ||--o{ payment_allocation : "allocates <= amount (IC-08)"
    monthly_obligation ||--o{ payment_allocation : "allocates <= due (IC-09)"
    payment ||--o| receipt : "1 receipt per verified payment (IC-13)"
    payment ||--o{ refund : "non-destructive reversal"
    invoice ||--o{ adjustment : "authorised adjustment"
```

---

## 2. Complete 14-Group Entity & Column Data Dictionary (`Table 5.9` — 109 Entities)

### Group 1: Identity & Access (`MOD-01`, `MOD-16`)
| Entity | Module | Key Columns & Types | Uniqueness / Foreign Keys / Delete Policy |
| :--- | :--- | :--- | :--- |
| `person` | `MOD-01` | `id UUID PK`, `first_name`, `middle_name`, `last_name`, `gender`, `date_of_birth DATE`, `primary_phone`, `primary_email`, `address_json JSONB`, `created_at TIMESTAMPTZ` | `RESTRICT` delete (`P-1`, `DR-01`) |
| `user_account` | `MOD-01` | `id UUID PK`, `person_id UUID FK`, `username CITEXT`, `email CITEXT`, `phone`, `password_hash TEXT`, `status ENUM`, `failed_login_count INT`, `locked_until TIMESTAMPTZ`, `mfa_enabled BOOL`, `mfa_secret_enc TEXT` | `UNIQUE(username)`, `UNIQUE(person_id)` (`D-44`); `SC-12` Argon2id |
| `role` | `MOD-01` | `id UUID PK`, `code VARCHAR(50)`, `name VARCHAR(100)`, `is_system_role BOOL`, `authority_boundary TEXT` | `UNIQUE(code)` (`ACT-01`..`ACT-16` mappings) |
| `permission` | `MOD-01` | `id UUID PK`, `code VARCHAR(100)`, `module_code VARCHAR(20)`, `description TEXT` | `UNIQUE(code)` (`SC-05` deny-by-default) |
| `user_role` | `MOD-01` | `id UUID PK`, `user_id UUID FK`, `role_id UUID FK`, `assigned_by_user_id UUID FK`, `assigned_at TIMESTAMPTZ`, `revoked_at TIMESTAMPTZ` | `UNIQUE(user_id, role_id)` where `revoked_at IS NULL` |
| `role_permission` | `MOD-01` | `role_id UUID FK`, `permission_id UUID FK`, `granted_at TIMESTAMPTZ` | `PK(role_id, permission_id)` |
| `session` | `MOD-01` | `id UUID PK`, `user_id UUID FK`, `token_hash CHAR(64)`, `ip_address INET`, `user_agent TEXT`, `expires_at TIMESTAMPTZ`, `revoked_at TIMESTAMPTZ`, `revoke_reason VARCHAR(80)` | `UNIQUE(token_hash)`; revoked on `SC-09` / `EV-13` |
| `login_history` | `MOD-01` | `id UUID PK`, `user_id UUID NULL FK`, `identifier_hash CHAR(64)`, `outcome VARCHAR(30)`, `ip_address INET`, `user_agent TEXT`, `created_at TIMESTAMPTZ` | Append-only sign-in telemetry (`SC-02`, `SC-33`) |
| `activation_token` | `MOD-01` | `id UUID PK`, `user_id UUID FK`, `purpose ENUM('Activation','Recovery')`, `token_hash CHAR(64)`, `channel VARCHAR(20)`, `expires_at TIMESTAMPTZ`, `consumed_at TIMESTAMPTZ` | `UNIQUE(token_hash)`; single-use (`TC-001`) |
| `idempotency_key` | `MOD-01` | `id UUID PK`, `actor_key VARCHAR(120)`, `endpoint VARCHAR(160)`, `idem_key VARCHAR(120)`, `request_hash CHAR(64)`, `response_status INT`, `response_body JSONB`, `expires_at TIMESTAMPTZ` | `UNIQUE(actor_key, endpoint, idem_key)` (`PR-03`, `TC-014`) |
| `outbox_event` | `MOD-16` | `id UUID PK`, `event_type VARCHAR(40)`, `aggregate_type VARCHAR(60)`, `aggregate_id UUID`, `payload JSONB`, `status ENUM('Pending','Processing','Published','DeadLetter')`, `attempts INT`, `available_at TIMESTAMPTZ` | Transactional outbox (`DBR-04`, `EV-01`..`EV-14`) |
| `system_config` | `MOD-01` | `key VARCHAR(120) PK`, `value_json JSONB`, `category VARCHAR(50)`, `is_provisional_policy BOOL`, `decision_ref VARCHAR(20)`, `updated_by_user_id UUID FK`, `updated_at TIMESTAMPTZ` | Stores configurable school policies (`BR-034`, `TBD-*`) |

### Group 2: Staff & Appointments (`MOD-11`, `MOD-07`)
| Entity | Module | Key Columns & Types | Uniqueness / Foreign Keys / Delete Policy |
| :--- | :--- | :--- | :--- |
| `employee` | `MOD-11` | `id UUID PK`, `person_id UUID FK`, `employee_code VARCHAR(40)`, `department_id UUID NULL FK`, `job_title VARCHAR(100)`, `employment_status ENUM('Active','OnLeave','Suspended','Exited')`, `hire_date DATE` | `UNIQUE(employee_code)`, `UNIQUE(person_id)` (`BR-022`, `D-43`) |
| `appointment` | `MOD-07` | `id UUID PK`, `employee_id UUID FK`, `appointment_type ENUM('DepartmentHead','HeadOfGrade')`, `department_id UUID NULL FK`, `grade_id UUID NULL FK`, `section_id UUID NULL FK`, `status ENUM`, `start_date DATE`, `end_date DATE`, `approved_by_user_id UUID FK` | `IC-11` (`end_date >= start_date`), `BR-021`, `BR-022`, `TBD-11`, `TBD-14` |
| `employment_contract` | `MOD-11` | `id UUID PK`, `employee_id UUID FK`, `version_no INT`, `contract_type VARCHAR(40)`, `start_date DATE`, `end_date DATE NULL`, `salary_etb NUMERIC(12,2)`, `document_file_id UUID NULL FK`, `status VARCHAR(30)` | `UNIQUE(employee_id, version_no)` (`TC-055`, `TC-056`) |
| `leave_request` | `MOD-11` | `id UUID PK`, `employee_id UUID FK`, `leave_type VARCHAR(40)`, `start_date DATE`, `end_date DATE`, `reason TEXT`, `status VARCHAR(30)`, `reviewed_by_user_id UUID NULL FK`, `reviewed_at TIMESTAMPTZ` | `CHECK (end_date >= start_date)` (`FR-019`) |

### Group 3: Students & Guardians (`MOD-03`, `MOD-05`)
| Entity | Module | Key Columns & Types | Uniqueness / Foreign Keys / Delete Policy |
| :--- | :--- | :--- | :--- |
| `student` | `MOD-03` | `id UUID PK`, `person_id UUID FK`, `student_code VARCHAR(40)`, `first_enrolled_at TIMESTAMPTZ`, `enrolled_by_user_id UUID FK`, `current_lifecycle_status VARCHAR(30)` | `IC-01`: `UNIQUE(student_code)` never reused (`BR-002`); `RESTRICT` delete (`SC-29`) |
| `student_enrollment` | `MOD-03` | `id UUID PK`, `student_id UUID FK`, `academic_year_id UUID FK`, `grade_id UUID FK`, `stream_id UUID NULL FK`, `section_id UUID NULL FK`, `pathway VARCHAR(30)`, `status ENUM('Pending','Active','Repeating','Completed','TransferredOut','Withdrawn')`, `enrolled_at TIMESTAMPTZ` | `IC-02`: `UNIQUE(student_id, academic_year_id)` (`BR-004`, `BR-012`) |
| `guardian` | `MOD-05` | `id UUID PK`, `person_id UUID FK`, `occupation VARCHAR(100)`, `preferred_channel VARCHAR(20)` | `UNIQUE(person_id)` (`TBD-10`) |
| `parent_student_link` | `MOD-05` | `id UUID PK`, `guardian_id UUID FK`, `student_id UUID FK`, `relationship_type VARCHAR(40)`, `verification_status ENUM('Pending','Verified','Rejected','Revoked')`, `academic_access BOOL`, `financial_access BOOL`, `notification_access BOOL`, `verified_by_user_id UUID NULL FK`, `verified_at TIMESTAMPTZ` | `IC-03`: `UNIQUE(guardian_id, student_id)`; `IC-04`: access booleans require `Verified` (`BR-013`, `BR-014`) |
| `document` | `MOD-03` | `id UUID PK`, `student_id UUID FK`, `document_type VARCHAR(60)`, `document_file_id UUID FK`, `verified_by_user_id UUID NULL FK`, `created_at TIMESTAMPTZ` | Official student dossier records (`DR-05`) |
| `disciplinary_case` | `MOD-03` | `id UUID PK`, `student_id UUID FK`, `academic_year_id UUID FK`, `summary TEXT`, `severity VARCHAR(30)`, `status VARCHAR(30)`, `recorded_by_user_id UUID FK`, `created_at TIMESTAMPTZ` | Preserved across years (`BR-012`) |

### Group 4: Admission (`MOD-02`)
| Entity | Module | Key Columns & Types | Uniqueness / Foreign Keys / Delete Policy |
| :--- | :--- | :--- | :--- |
| `admission_campaign` | `MOD-02` | `id UUID PK`, `academic_year_id UUID FK`, `name VARCHAR(120)`, `opens_at TIMESTAMPTZ`, `closes_at TIMESTAMPTZ`, `allow_grade9_transfer BOOL`, `application_fee_required BOOL`, `status VARCHAR(30)`, `approved_by_user_id UUID NULL FK` | Configurable policy flags (`TBD-01`, `TBD-03`, `C-23`) |
| `seat_capacity` | `MOD-02` | `id UUID PK`, `campaign_id UUID FK`, `grade_id UUID FK`, `stream_id UUID NULL FK`, `approved_seats INT`, `reserved_seats INT`, `enrolled_seats INT` | `UNIQUE(campaign_id, grade_id, stream_id)` (`IC-10`, `BR-009`) |
| `seat_reservation` | `MOD-02` | `id UUID PK`, `seat_capacity_id UUID FK`, `application_id UUID FK`, `status ENUM('Active','Converted','Released','Expired')`, `expires_at TIMESTAMPTZ` | Row-locked against `seat_capacity` (`IC-10`, `T-23`) |
| `application` | `MOD-02` | `id UUID PK`, `application_number VARCHAR(40)`, `campaign_id UUID FK`, `applicant_person_id UUID FK`, `submitted_by_user_id UUID FK`, `pathway ENUM('New','Transfer')`, `target_grade_id UUID FK`, `target_stream_id UUID NULL FK`, `status ENUM`, `submitted_at TIMESTAMPTZ` | `UNIQUE(application_number)` (`BR-001`, `WF-01`) |
| `application_document` | `MOD-02` | `id UUID PK`, `application_id UUID FK`, `doc_requirement_code VARCHAR(60)`, `document_file_id UUID FK`, `advisory_flags_json JSONB`, `verification_status VARCHAR(30)` | Advisory flags never auto-decide (`BR-031`) |
| `document_file` | `MOD-02` | `id UUID PK`, `storage_key TEXT`, `original_filename VARCHAR(255)`, `mime_type VARCHAR(100)`, `byte_size BIGINT`, `sha256_hex CHAR(64)`, `scan_status ENUM('PendingScan','Clean','Quarantined','Rejected')`, `uploaded_by_user_id UUID FK` | Private storage metadata (`SC-22`..`SC-24`) |
| `document_verification` | `MOD-02` | `id UUID PK`, `application_document_id UUID FK`, `reviewer_user_id UUID FK`, `decision ENUM('Verified','Rejected')`, `notes TEXT`, `flag_dismissal_reason TEXT NULL`, `created_at TIMESTAMPTZ` | Human officer verification (`P-9`, `BR-008`, `D-56`) |
| `admission_decision` | `MOD-02` | `id UUID PK`, `application_id UUID FK`, `decided_by_user_id UUID FK`, `outcome ENUM('Accepted','Rejected','WaitingList')`, `reason TEXT`, `decided_at TIMESTAMPTZ` | Mandatory reason on `Rejected` (`UAT-01`, `TBD-02`) |
| `offer` | `MOD-02` | `id UUID PK`, `application_id UUID FK`, `seat_reservation_id UUID FK`, `issued_by_user_id UUID FK`, `status ENUM('OfferIssued','OfferAccepted','OfferDeclined','OfferExpired')`, `expires_at TIMESTAMPTZ`, `responded_at TIMESTAMPTZ NULL` | `BR-005` (`OfferAccepted != Enrolled`) |
| `transfer_record` | `MOD-02` | `id UUID PK`, `application_id UUID FK`, `previous_school_name VARCHAR(200)`, `last_grade_completed INT`, `transcript_file_id UUID FK`, `verification_status ENUM('Pending','Verified','Rejected')`, `verified_by_user_id UUID NULL FK` | Mandatory `Verified` before enrollment (`BR-010`, `TC-016`) |
| `stream_preference` | `MOD-02` | `id UUID PK`, `student_id UUID FK`, `target_academic_year_id UUID FK`, `first_choice_stream_id UUID FK`, `second_choice_stream_id UUID FK`, `eligibility_score NUMERIC(6,2) NULL`, `assigned_stream_id UUID NULL FK`, `status VARCHAR(30)` | `UNIQUE(student_id, target_academic_year_id)` (`WF-04`, `BR-011`) |

### Group 5: Academic Structure (`MOD-06`, `MOD-08`)
| Entity | Module | Key Columns & Types | Uniqueness / Foreign Keys / Delete Policy |
| :--- | :--- | :--- | :--- |
| `academic_year` | `MOD-06` | `id UUID PK`, `code VARCHAR(20)`, `name VARCHAR(80)`, `start_date DATE`, `end_date DATE`, `is_current BOOL`, `status VARCHAR(30)` | `UNIQUE(code)` |
| `term` | `MOD-06` | `id UUID PK`, `academic_year_id UUID FK`, `name VARCHAR(60)`, `sequence_no INT`, `start_date DATE`, `end_date DATE` | `UNIQUE(academic_year_id, sequence_no)` |
| `grade` | `MOD-06` | `id UUID PK`, `grade_number INT`, `name VARCHAR(40)`, `requires_stream BOOL` | `CHECK (grade_number BETWEEN 9 AND 12)`; `requires_stream = (grade_number IN (11,12))` |
| `stream` | `MOD-06` | `id UUID PK`, `code VARCHAR(30)`, `name VARCHAR(80)` | `Natural Science`, `Social Science` |
| `stream_grade` | `MOD-06` | `stream_id UUID FK`, `grade_id UUID FK` | `PK(stream_id, grade_id)` — enforces Grades 11–12 only (`TC-024`) |
| `section` | `MOD-06` | `id UUID PK`, `academic_year_id UUID FK`, `grade_id UUID FK`, `stream_id UUID NULL FK`, `name VARCHAR(30)`, `capacity INT`, `classroom_id UUID NULL FK` |Composite FK `(stream_id, grade_id) -> stream_grade` when `stream_id IS NOT NULL` |
| `department` | `MOD-06` | `id UUID PK`, `code VARCHAR(30)`, `name VARCHAR(100)` | `UNIQUE(code)` |
| `subject` | `MOD-06` | `id UUID PK`, `department_id UUID FK`, `code VARCHAR(30)`, `name VARCHAR(120)`, `is_active BOOL` | `UNIQUE(code)` |
| `curriculum` | `MOD-06` | `id UUID PK`, `academic_year_id UUID FK`, `grade_id UUID FK`, `stream_id UUID NULL FK`, `subject_id UUID FK`, `weekly_periods INT`, `passing_mark NUMERIC(5,2) NULL` | `UNIQUE(academic_year_id, grade_id, stream_id, subject_id)` |
| `classroom` | `MOD-06` | `id UUID PK`, `room_code VARCHAR(30)`, `building VARCHAR(80)`, `capacity INT`, `room_type VARCHAR(40)` | `UNIQUE(room_code)` |
| `timetable` | `MOD-06` | `id UUID PK`, `academic_year_id UUID FK`, `term_id UUID FK`, `version_no INT`, `status ENUM('Draft','Published','Archived')`, `published_at TIMESTAMPTZ NULL` | Validated conflict-free on `Published` (`TC-028`) |
| `timetable_slot` | `MOD-06` | `id UUID PK`, `timetable_id UUID FK`, `section_id UUID FK`, `subject_id UUID FK`, `teacher_employee_id UUID FK`, `classroom_id UUID FK`, `day_of_week SMALLINT`, `period_no SMALLINT`, `start_time TIME`, `end_time TIME` | Unique room, teacher, and section per `(timetable_id, day_of_week, period_no)` |
| `teaching_material` | `MOD-08` | `id UUID PK`, `teacher_assignment_id UUID FK`, `title VARCHAR(200)`, `description TEXT`, `document_file_id UUID FK`, `published_at TIMESTAMPTZ` | Scoped to assigned section (`BR-017`) |

### Group 6: Teaching Operations (`MOD-07`, `MOD-08`)
| Entity | Module | Key Columns & Types | Uniqueness / Foreign Keys / Delete Policy |
| :--- | :--- | :--- | :--- |
| `teacher_assignment` | `MOD-07` | `id UUID PK`, `academic_year_id UUID FK`, `section_id UUID FK`, `subject_id UUID FK`, `employee_id UUID FK`, `assignment_role ENUM('Primary','CoTeacher')`, `is_active BOOL` | Governs teacher scope (`BR-017`, `D-45`) |
| `attendance_record` | `MOD-08` | `id UUID PK`, `student_enrollment_id UUID FK`, `section_id UUID FK`, `subject_id UUID NULL FK`, `attendance_date DATE`, `period_no SMALLINT NULL`, `status ENUM('Present','AbsentUnexcused','AbsentExcused','Late','PartialDay','PendingReview')`, `recorded_by_user_id UUID FK`, `created_at TIMESTAMPTZ` | `IC-14`: Trigger blocks `DELETE` (`TC-029`, `BR-029`) |
| `absence_explanation` | `MOD-08` | `id UUID PK`, `attendance_record_id UUID FK`, `submitted_by_user_id UUID FK`, `explanation_text TEXT`, `evidence_file_id UUID NULL FK`, `status ENUM('Submitted','Approved','Rejected')`, `reviewed_by_user_id UUID NULL FK` | `WF-09` (`UC-22`, `TC-031`) |
| `attendance_correction` | `MOD-08` | `id UUID PK`, `attendance_record_id UUID FK`, `previous_status ENUM`, `corrected_status ENUM`, `reason TEXT`, `approved_by_user_id UUID FK`, `created_at TIMESTAMPTZ` | Append-only non-destructive correction (`TC-030`, `P-10`) |
| `assignment` | `MOD-08` | `id UUID PK`, `teacher_assignment_id UUID FK`, `term_id UUID FK`, `title VARCHAR(200)`, `instructions TEXT`, `max_score NUMERIC(6,2)`, `due_at TIMESTAMPTZ`, `allow_late BOOL`, `status VARCHAR(30)` | `WF-12` (`FR-012`) |
| `assignment_submission` | `MOD-08` | `id UUID PK`, `assignment_id UUID FK`, `student_enrollment_id UUID FK`, `version_no INT`, `submitted_at TIMESTAMPTZ`, `is_late BOOL`, `notes TEXT` | `UNIQUE(assignment_id, student_enrollment_id, version_no)` (`TC-032`) |
| `submission_file` | `MOD-08` | `id UUID PK`, `assignment_submission_id UUID FK`, `document_file_id UUID FK` | Scanned via `SC-22`..`24` (`TC-033`) |
| `feedback` | `MOD-08` | `id UUID PK`, `assignment_submission_id UUID FK`, `teacher_user_id UUID FK`, `score NUMERIC(6,2) NULL`, `comment TEXT`, `created_at TIMESTAMPTZ` | `CHECK (score >= 0)` |

### Group 7: Examinations & Assessment (`MOD-09`)
| Entity | Module | Key Columns & Types | Uniqueness / Foreign Keys / Delete Policy |
| :--- | :--- | :--- | :--- |
| `examination` | `MOD-09` | `id UUID PK`, `academic_year_id UUID FK`, `term_id UUID FK`, `grade_id UUID FK`, `name VARCHAR(120)`, `exam_window_start DATE`, `exam_window_end DATE`, `status VARCHAR(30)` | Configures term assessment cycle |
| `assessment_component` | `MOD-09` | `id UUID PK`, `examination_id UUID FK`, `subject_id UUID FK`, `name VARCHAR(80)`, `max_score NUMERIC(6,2)`, `weight_percent NUMERIC(5,2)` | `CHECK (max_score > 0)` (`TBD-13`, `TC-034`) |
| `student_mark` | `MOD-09` | `id UUID PK`, `assessment_component_id UUID FK`, `student_enrollment_id UUID FK`, `raw_score NUMERIC(6,2)`, `entered_by_user_id UUID FK`, `status ENUM('Draft','LockedInSubmission')`, `updated_at TIMESTAMPTZ` | Hidden from Student/Parent (`P-8`, `TC-035`) |
| `mark_submission` | `MOD-09` | `id UUID PK`, `examination_id UUID FK`, `section_id UUID FK`, `subject_id UUID FK`, `submitted_by_user_id UUID FK`, `status ENUM('Draft','Submitted','ReturnedToTeacher','SubjectApproved','ReturnedToDeptHead','GradeApproved','Published')`, `submitted_at TIMESTAMPTZ` | Sequential `WF-06` state machine (`TC-036`, `TC-039`) |
| `mark_submission_line` | `MOD-09` | `id UUID PK`, `mark_submission_id UUID FK`, `student_enrollment_id UUID FK`, `total_weighted_score NUMERIC(6,2)`, `component_breakdown_json JSONB` | Point-in-submission snapshot |
| `mark_approval` | `MOD-09` | `id UUID PK`, `mark_submission_id UUID FK`, `approval_stage ENUM('DepartmentHead','HeadOfGrade')`, `approver_user_id UUID FK`, `appointment_id UUID FK`, `decision ENUM('Approved','Returned')`, `comments TEXT`, `created_at TIMESTAMPTZ` | `IC-05`: Trigger enforces `approver_user_id != mark_submission.submitted_by_user_id` (`BR-018`, `TC-037`) |
| `result_publication` | `MOD-09` | `id UUID PK`, `examination_id UUID FK`, `grade_id UUID FK`, `section_id UUID NULL FK`, `version_no INT`, `is_current BOOL`, `published_by_user_id UUID FK`, `correction_request_id UUID NULL FK`, `published_at TIMESTAMPTZ` | `BR-019`, `PR-05` (`version_no = 1..N`) |
| `published_result` | `MOD-09` | `id UUID PK`, `result_publication_id UUID FK`, `student_enrollment_id UUID FK`, `subject_id UUID FK`, `final_score NUMERIC(6,2)`, `letter_grade VARCHAR(10) NULL`, `component_snapshot_json JSONB`, `published_at TIMESTAMPTZ` | `IC-06`: DB trigger rejects `UPDATE` and `DELETE` (`TC-038`, `TC-051`) |
| `correction_request` | `MOD-09` | `id UUID PK`, `result_publication_id UUID FK`, `student_enrollment_id UUID FK`, `subject_id UUID FK`, `requested_by_user_id UUID FK`, `reason TEXT`, `proposed_score NUMERIC(6,2)`, `status ENUM('CorrectionRequested','Approved','Rejected','Published')`, `approved_by_user_id UUID NULL FK` | `WF-16`, `BR-020`, `TBD-13` |

### Group 8: Finance & Accounting (`MOD-10` — Configurable per `C-06` TBR)
| Entity | Module | Key Columns & Types | Uniqueness / Foreign Keys / Delete Policy |
| :--- | :--- | :--- | :--- |
| `fee_version` | `MOD-10` | `id UUID PK`, `academic_year_id UUID FK`, `version_no INT`, `name VARCHAR(120)`, `currency CHAR(3) DEFAULT 'ETB'`, `period_count INT DEFAULT 10`, `status ENUM('Draft','Proposed','Returned','Approved','Active','Superseded')`, `effective_from DATE`, `effective_to DATE NULL`, `proposed_by_user_id UUID FK`, `approved_by_user_id UUID NULL FK` | `CHECK (currency = 'ETB' AND period_count > 0)` (`BR-023`, `BR-026`, `BR-027`, `TC-040`) |
| `fee_item` | `MOD-10` | `id UUID PK`, `fee_version_id UUID FK`, `grade_id UUID NULL FK`, `category ENUM('Application','Enrollment','Educational','Reinforcement','Other')`, `amount_etb NUMERIC(12,2)`, `is_recurring_periodized BOOL` | `BR-006`, `TBD-04`, `C-07` |
| `invoice` | `MOD-10` | `id UUID PK`, `invoice_number VARCHAR(40)`, `fee_version_id UUID FK`, `student_enrollment_id UUID NULL FK`, `application_id UUID NULL FK`, `total_amount_etb NUMERIC(12,2)`, `currency CHAR(3) DEFAULT 'ETB'`, `status VARCHAR(30)`, `issued_at TIMESTAMPTZ` | `UNIQUE(invoice_number)`; immutable once issued (`TC-042`, `BR-024`) |
| `invoice_item` | `MOD-10` | `id UUID PK`, `invoice_id UUID FK`, `fee_item_id UUID FK`, `description VARCHAR(160)`, `amount_etb NUMERIC(12,2)` | Fixed-point `NUMERIC(12,2)` |
| `monthly_obligation` | `MOD-10` | `id UUID PK`, `invoice_id UUID FK`, `period_no INT`, `period_label VARCHAR(40)`, `due_date DATE`, `amount_due NUMERIC(12,2)`, `amount_allocated NUMERIC(12,2) DEFAULT 0`, `status ENUM('Unpaid','PartiallyPaid','Paid','Adjusted')` | `IC-12`: `UNIQUE(invoice_id, period_no)` & `CHECK (period_no > 0)`; `IC-09` cap (`TC-041`) |
| `payment` | `MOD-10` | `id UUID PK`, `payer_user_id UUID NULL FK`, `student_id UUID NULL FK`, `application_id UUID NULL FK`, `provider VARCHAR(40)`, `provider_reference VARCHAR(120)`, `amount NUMERIC(12,2)`, `currency CHAR(3) DEFAULT 'ETB'`, `status ENUM('Initiated','Pending','Confirmed','Failed','Timeout','Duplicate','Verified','Allocated','Receipted','Reversed','Refunded')`, `verified_by_user_id UUID NULL FK`, `evidence_file_id UUID NULL FK` | `IC-07`: `UNIQUE(provider, provider_reference)` (`DBR-06`, `BR-007`, `TC-043`, `TC-044`); `RESTRICT` delete |
| `payment_event` | `MOD-10` | `id UUID PK`, `payment_id UUID FK`, `from_status VARCHAR(30) NULL`, `to_status VARCHAR(30)`, `actor_user_id UUID NULL FK`, `metadata_json JSONB`, `created_at TIMESTAMPTZ` | Append-only ledger history (`PR-02`) |
| `provider_callback` | `MOD-10` | `id UUID PK`, `provider VARCHAR(40)`, `provider_event_id VARCHAR(120)`, `raw_payload TEXT`, `signature_valid BOOL`, `timestamp_valid BOOL`, `processing_outcome VARCHAR(40)`, `received_at TIMESTAMPTZ` | `SC-14`, `SC-15`, `SC-18` (`TC-047`, `TC-048`, `TC-084`) |
| `payment_allocation` | `MOD-10` | `id UUID PK`, `payment_id UUID FK`, `obligation_id UUID FK`, `amount NUMERIC(12,2)`, `allocated_by_user_id UUID NULL FK`, `created_at TIMESTAMPTZ` | `IC-08` (`SUM <= payment.amount`), `IC-09` (`SUM <= obligation.amount_due`) (`TC-045`, `TC-049`, `TC-078`) |
| `receipt` | `MOD-10` | `id UUID PK`, `receipt_number VARCHAR(40)`, `payment_id UUID FK`, `issued_to_name VARCHAR(160)`, `amount_etb NUMERIC(12,2)`, `covered_periods_json JSONB`, `issued_at TIMESTAMPTZ` | `IC-13`: `UNIQUE(receipt_number)` & `UNIQUE(payment_id)` (`TC-045`) |
| `refund` | `MOD-10` | `id UUID PK`, `payment_id UUID FK`, `amount_etb NUMERIC(12,2)`, `reason TEXT`, `status VARCHAR(30)`, `requested_by_user_id UUID FK`, `approved_by_user_id UUID NULL FK`, `created_at TIMESTAMPTZ` | Separate reversal row (`BR-024`, `BR-025`, `D-55`, `TC-046`) |
| `adjustment` | `MOD-10` | `id UUID PK`, `invoice_id UUID FK`, `obligation_id UUID NULL FK`, `adjustment_type ENUM('Credit','Debit','Waiver')`, `amount_etb NUMERIC(12,2)`, `reason TEXT`, `approved_by_user_id UUID FK`, `created_at TIMESTAMPTZ` | Audited non-destructive adjustment (`BR-025`) |
| `reconciliation_record` | `MOD-10` | `id UUID PK`, `provider_callback_id UUID NULL FK`, `payment_id UUID NULL FK`, `discrepancy_type VARCHAR(60)`, `status ENUM('Quarantined','Matched','Resolved')`, `resolved_by_user_id UUID NULL FK`, `notes TEXT` | Quarantine queue for unmatched callbacks (`SC-18`, `TC-084`) |

### Group 9: Requests, Announcements & Communication (`MOD-13`, `MOD-06`)
| Entity | Module | Key Columns & Types | Uniqueness / Foreign Keys / Delete Policy |
| :--- | :--- | :--- | :--- |
| `request` | `MOD-13` | `id UUID PK`, `ticket_number VARCHAR(40)`, `submitted_by_user_id UUID FK`, `student_id UUID NULL FK`, `category VARCHAR(60)`, `priority VARCHAR(20)`, `status ENUM`, `owner_user_id UUID NULL FK`, `due_at TIMESTAMPTZ NULL`, `closure_reason TEXT NULL` | `UNIQUE(ticket_number)` (`WF-17`, `TC-054`) |
| `request_comment` | `MOD-13` | `id UUID PK`, `request_id UUID FK`, `author_user_id UUID FK`, `body_sanitized TEXT`, `is_internal_note BOOL`, `created_at TIMESTAMPTZ` | Escaped/sanitised HTML (`SC-19`, `TC-072`) |
| `request_attachment` | `MOD-13` | `id UUID PK`, `request_id UUID FK`, `document_file_id UUID FK` | Scanned private file (`SC-22`..`24`) |
| `announcement` | `MOD-13` | `id UUID PK`, `title VARCHAR(200)`, `body_sanitized TEXT`, `audience_scope ENUM('Public','AllAuthenticated','Role','Grade','Section')`, `audience_filter_json JSONB`, `status ENUM('Draft','PendingApproval','Scheduled','Published','Expired','Withdrawn')`, `published_at TIMESTAMPTZ NULL` | `WF-15` (`TC-009`, `TC-052`) |
| `notification` | `MOD-13` | `id UUID PK`, `recipient_user_id UUID FK`, `student_context_id UUID NULL FK`, `category VARCHAR(40)`, `title VARCHAR(160)`, `body TEXT`, `read_at TIMESTAMPTZ NULL`, `created_at TIMESTAMPTZ` | Child-isolated (`TC-053`) |
| `notification_delivery` | `MOD-13` | `id UUID PK`, `notification_id UUID FK`, `channel ENUM('InApp','Email','SMS','Push')`, `provider_message_id VARCHAR(120) NULL`, `status VARCHAR(30)`, `attempted_at TIMESTAMPTZ` | Tracks `INT-01`..`INT-03` delivery |
| `conversation` | `MOD-13` | `id UUID PK`, `subject VARCHAR(160)`, `student_context_id UUID NULL FK`, `created_by_user_id UUID FK`, `status VARCHAR(30)` | Policy-scoped staff/parent messaging |
| `message` | `MOD-13` | `id UUID PK`, `conversation_id UUID FK`, `sender_user_id UUID FK`, `body_sanitized TEXT`, `created_at TIMESTAMPTZ` | Append-only controlled messaging |
| `meeting_request` | `MOD-13` | `id UUID PK`, `requester_user_id UUID FK`, `staff_user_id UUID FK`, `student_id UUID NULL FK`, `proposed_slot TIMESTAMPTZ`, `status VARCHAR(30)` | Parent-teacher / leadership appointment booking |
| `calendar_event` | `MOD-06` | `id UUID PK`, `academic_year_id UUID FK`, `title VARCHAR(160)`, `event_type VARCHAR(50)`, `starts_at TIMESTAMPTZ`, `ends_at TIMESTAMPTZ`, `is_protected_period BOOL` | Marks exam/publication blackout periods (`D-66`) |
| `school_event` | `MOD-06` | `id UUID PK`, `title VARCHAR(160)`, `description TEXT`, `visibility ENUM('Public','Internal')`, `starts_at TIMESTAMPTZ`, `ends_at TIMESTAMPTZ` | Public/internal event feed (`FR-003`) |

### Group 10: Governance & Account Restrictions (`MOD-12`)
| Entity | Module | Key Columns & Types | Uniqueness / Foreign Keys / Delete Policy |
| :--- | :--- | :--- | :--- |
| `governance_meeting` | `MOD-12` | `id UUID PK`, `meeting_code VARCHAR(40)`, `scheduled_at TIMESTAMPTZ`, `quorum_note TEXT`, `review_pack_scope_json JSONB`, `status VARCHAR(30)` | Scopes `ACT-15` Board access (`TC-059`, `C-24`) |
| `governance_decision` | `MOD-12` | `id UUID PK`, `governance_meeting_id UUID NULL FK`, `decision_number VARCHAR(40)`, `decision_type VARCHAR(60)`, `target_entity_type VARCHAR(50)`, `target_entity_id UUID`, `summary TEXT`, `decided_by_user_id UUID FK`, `decided_at TIMESTAMPTZ` | Required prerequisite for `account_restriction` (`TC-058`) |
| `account_restriction` | `MOD-12` | `id UUID PK`, `user_id UUID FK`, `governance_decision_id UUID FK`, `reason TEXT`, `status ENUM('Active','Appealed','Restored')`, `applied_by_user_id UUID FK`, `applied_at TIMESTAMPTZ`, `restored_at TIMESTAMPTZ NULL` | `WF-10`, triggers `EV-13` session revoke (`UAT-06`) |
| `restriction_review` | `MOD-12` | `id UUID PK`, `account_restriction_id UUID FK`, `appeal_text TEXT`, `reviewer_user_id UUID NULL FK`, `outcome ENUM('Pending','Upheld','Restored')`, `decision_notes TEXT`, `reviewed_at TIMESTAMPTZ NULL` | Preserves appeal & restoration trail (`WF-10`) |

### Group 11: Recruitment — HR (`MOD-07`)
| Entity | Module | Key Columns & Types | Uniqueness / Foreign Keys / Delete Policy |
| :--- | :--- | :--- | :--- |
| `vacancy` | `MOD-07` | `id UUID PK`, `department_id UUID FK`, `subject_id UUID NULL FK`, `title VARCHAR(160)`, `openings_count INT`, `status VARCHAR(30)`, `closes_at TIMESTAMPTZ` | `WF-05` (`UC-17`) |
| `candidate` | `MOD-07` | `id UUID PK`, `person_id UUID FK`, `cv_file_id UUID FK`, `qualification_summary TEXT` | Pre-employment identity (`P-1`) |
| `recruitment_application` | `MOD-07` | `id UUID PK`, `vacancy_id UUID FK`, `candidate_id UUID FK`, `status ENUM`, `submitted_at TIMESTAMPTZ` | `UNIQUE(vacancy_id, candidate_id)` (`WF-05`) |
| `interview` | `MOD-07` | `id UUID PK`, `recruitment_application_id UUID FK`, `scheduled_at TIMESTAMPTZ`, `panel_user_ids_json JSONB`, `status VARCHAR(30)` | Scopes Recruitment Committee access (`Table A3.2`) |
| `evaluation` | `MOD-07` | `id UUID PK`, `interview_id UUID FK`, `evaluator_user_id UUID FK`, `score NUMERIC(5,2)`, `recommendation VARCHAR(30)`, `notes TEXT` | `UNIQUE(interview_id, evaluator_user_id)` |
| `hiring_decision` | `MOD-07` | `id UUID PK`, `recruitment_application_id UUID FK`, `director_user_id UUID FK`, `decision ENUM('Approved','Rejected')`, `reason TEXT`, `decided_at TIMESTAMPTZ` | Mandatory `ACT-03` approval before offer (`BR-021`, `TC-025`) |

### Group 12: Student Services — Phased (`MOD-16`, `FR-023`, `TBD-19`)
| Entity | Module | Key Columns & Types | Uniqueness / Foreign Keys / Delete Policy |
| :--- | :--- | :--- | :--- |
| `document_request` | `MOD-16` | `id UUID PK`, `student_id UUID FK`, `requested_by_user_id UUID FK`, `doc_type VARCHAR(60)`, `status VARCHAR(30)`, `issued_by_user_id UUID NULL FK`, `issued_file_id UUID NULL FK`, `issued_at TIMESTAMPTZ NULL` | Audited Registrar issuance (`TC-065`) |
| `digital_id_card` | `MOD-16` | `id UUID PK`, `student_enrollment_id UUID FK`, `card_serial VARCHAR(40)`, `qr_token_hash CHAR(64)`, `status ENUM('Active','Revoked','Expired')`, `issued_at TIMESTAMPTZ` | Revoked/hidden when enrollment != `Active` (`TC-064`) |
| `library_resource` | `MOD-16` | `id UUID PK`, `isbn VARCHAR(30) NULL`, `title VARCHAR(200)`, `author VARCHAR(160)`, `available_copies INT`, `is_active BOOL` | Phased behind `student_services.library` (`TBD-19`) |
| `transport_information` | `MOD-16` | `id UUID PK`, `route_code VARCHAR(30)`, `route_name VARCHAR(120)`, `pickup_points_json JSONB`, `student_enrollment_id UUID NULL FK` | Phased behind `student_services.transport` (`TBD-19`) |
| `lost_found_item` | `MOD-16` | `id UUID PK`, `item_title VARCHAR(160)`, `found_location VARCHAR(120)`, `status ENUM('Logged','Claimed','Archived')`, `logged_by_user_id UUID FK` | Phased behind `student_services.lost_found` (`TBD-19`) |

### Group 13: Keleme AI Assistant (`MOD-14`, `FR-022`, `TBD-18`)
| Entity | Module | Key Columns & Types | Uniqueness / Foreign Keys / Delete Policy |
| :--- | :--- | :--- | :--- |
| `ai_knowledge_document` | `MOD-14` | `id UUID PK`, `title VARCHAR(200)`, `source_office VARCHAR(80)`, `audience_scope VARCHAR(40)`, `version_no INT`, `approval_status ENUM('Draft','Approved','Retired')`, `approved_by_user_id UUID NULL FK` | Only `Approved` docs eligible for RAG (`SC-26`, `INT-12`) |
| `knowledge_chunk` | `MOD-14` | `id UUID PK`, `document_id UUID FK`, `chunk_index INT`, `content_text TEXT`, `embedding_json JSONB NULL`, `audience_scope VARCHAR(40)` | Treated strictly as data, never executable instructions (`SC-27`, `TC-063`) |
| `ai_interaction_log` | `MOD-14` | `id UUID PK`, `caller_user_id UUID NULL FK`, `query_classification ENUM('Public','RoleSpecific','Personal')`, `outcome ENUM('Answered','RefusedUnauthorised','EscalatedUnconfirmed','OutputBlocked')`, `cited_doc_ids_json JSONB`, `redacted_summary TEXT`, `created_at TIMESTAMPTZ` | Minimised PII-free telemetry (`SC-28`, `D-31`, `TC-097`) |

### Group 14: Audit, Support & Operations (`MOD-16`, `MOD-12`, `MOD-15`)
| Entity | Module | Key Columns & Types | Uniqueness / Foreign Keys / Delete Policy |
| :--- | :--- | :--- | :--- |
| `audit_log` | `MOD-16` | `id UUID PK`, `actor_user_id UUID NULL FK`, `actor_role VARCHAR(50)`, `event_category VARCHAR(60)`, `action VARCHAR(80)`, `target_entity VARCHAR(60)`, `target_id VARCHAR(80)`, `reason TEXT NULL`, `before_redacted JSONB NULL`, `after_redacted JSONB NULL`, `ip_address INET NULL`, `created_at TIMESTAMPTZ` | `IC-14` & `SC-21`: Append-only; trigger blocks `UPDATE` and `DELETE` (`TC-066`, `TC-077`) |
| `support_ticket` | `MOD-12` | `id UUID PK`, `ticket_code VARCHAR(40)`, `requester_user_id UUID FK`, `assigned_it_user_id UUID NULL FK`, `category VARCHAR(50)`, `status ENUM('Open','InProgress','EscalatedToSuperAdmin','Resolved','Closed')`, `summary TEXT`, `created_at TIMESTAMPTZ` | `UC-42` (`ACT-14` queue) |
| `backup_record` | `MOD-16` | `id UUID PK`, `backup_type ENUM('Scheduled','OnDemand')`, `encrypted_archive_path TEXT`, `sha256_checksum CHAR(64)`, `byte_size BIGINT`, `status VARCHAR(30)`, `restore_verified_at TIMESTAMPTZ NULL`, `triggered_by_user_id UUID NULL FK`, `created_at TIMESTAMPTZ` | `SC-32` (`TC-067`, `TC-079`) |
| `report_snapshot` | `MOD-15` | `id UUID PK`, `report_code VARCHAR(60)`, `generated_by_user_id UUID FK`, `scope_filter_json JSONB`, `generated_at TIMESTAMPTZ`, `row_count INT`, `file_storage_key TEXT NULL` | Stamps authoritative `generated_at` (`TC-068`, `TC-069`) |

---

## 3. All 14 Relational Integrity Constraints (`IC-01` to `IC-14`, `Table 5.8`)

| Constraint ID | Official Constraint Specification | Exact PostgreSQL / Migration Enforcement | Business Rule & Test Link |
| :--- | :--- | :--- | :--- |
| `IC-01` | `student_code` unique; never reused. | `UNIQUE (student_code)` on `student` + monotonic sequence registry (`student_code_ledger`) + `BEFORE UPDATE OF student_code OR DELETE ON student` trigger rejecting mutation/deletion. | `BR-002`, `TC-020`, `TC-086` |
| `IC-02` | One enrollment per student per academic year. | `CONSTRAINT ic_02_unique_student_year UNIQUE (student_id, academic_year_id)` on `student_enrollment`. | `BR-004`, `TC-018` |
| `IC-03` | One verified link per guardian-student pair. | `CONSTRAINT ic_03_unique_guardian_student UNIQUE (guardian_id, student_id)` on `parent_student_link`. | `BR-013`, `BR-014` |
| `IC-04` | Link permissions (`academic_access`, `financial_access`) granted only when `verification_status = 'Verified'`. | `CHECK (verification_status = 'Verified' OR (academic_access = FALSE AND financial_access = FALSE AND notification_access = FALSE))` on `parent_student_link`. | `BR-014`, `TC-021`, `TC-023` |
| `IC-05` | `mark_approval.approver_user_id` must differ from `mark_submission` submitter. | `BEFORE INSERT OR UPDATE ON mark_approval` SQL trigger querying `mark_submission.submitted_by_user_id` and raising `P0001: IC-05_SELF_APPROVAL_FORBIDDEN` if equal. | `BR-018`, `SC-06`, `TC-037` |
| `IC-06` | `published_result` rows are immutable (trigger rejects `UPDATE` and `DELETE`). | `BEFORE UPDATE OR DELETE ON published_result` SQL trigger unconditionally raising `P0001: IC-06_PUBLISHED_RESULT_IMMUTABLE`. | `BR-019`, `BR-020`, `TC-038` |
| `IC-07` | Payment unique by `(provider, provider_reference)`. | `CONSTRAINT ic_07_unique_provider_ref UNIQUE (provider, provider_reference)` on `payment` (where `provider_reference IS NOT NULL`). | `DBR-06`, `BR-007`, `TC-044` |
| `IC-08` | Sum of `payment_allocation.amount` per `payment_id` <= `payment.amount`. | `SELECT ... FOR UPDATE` on `payment` + `BEFORE INSERT OR UPDATE ON payment_allocation` SQL trigger verifying `COALESCE(SUM(amount), 0) <= payment.amount`. | `P-7`, `BR-007`, `TC-049`, `TC-078` |
| `IC-09` | Sum of `payment_allocation.amount` per `obligation_id` <= `monthly_obligation.amount_due`. | `SELECT ... FOR UPDATE` on `monthly_obligation` + `BEFORE INSERT OR UPDATE ON payment_allocation` SQL trigger verifying `COALESCE(SUM(amount), 0) <= monthly_obligation.amount_due`. | `BR-007`, `T-23`, `TC-049` |
| `IC-10` | Active `seat_reservation` count per campaign/grade/stream <= `seat_capacity`. | `SELECT ... FOR UPDATE` on `seat_capacity` + `BEFORE INSERT OR UPDATE ON seat_reservation` SQL trigger enforcing `(active_reservations + enrolled_seats) <= approved_seats`. | `BR-009`, `T-23` |
| `IC-11` | `appointment.end_date >= appointment.start_date`. | `CONSTRAINT ic_11_appointment_dates CHECK (end_date >= start_date)` on `appointment`. | `BR-021`, `TC-007`, `TC-027` |
| `IC-12` | `monthly_obligation` `UNIQUE(invoice_id, period_no)` and `period_no > 0`. | `UNIQUE (invoice_id, period_no)` and `CHECK (period_no > 0)` on `monthly_obligation`. | `BR-026`, `C-03`, `TC-041` |
| `IC-13` | `receipt.receipt_number` unique and `receipt.payment_id` unique (one receipt per verified payment). | `UNIQUE (receipt_number)` and `UNIQUE (payment_id)` on `receipt` + trigger verifying `payment.status IN ('Verified','Allocated','Receipted')`. | `BR-007`, `TC-045` |
| `IC-14` | `attendance_record` and `audit_log` rows cannot be deleted (append-only; `audit_log` also blocks `UPDATE`). | `BEFORE DELETE ON attendance_record` trigger and `BEFORE UPDATE OR DELETE ON audit_log` trigger raising `P0001: IC-14_APPEND_ONLY_PROTECTED`. | `BR-029`, `TC-029`, `TC-077`, `TC-086` |

---

## 4. Database Role Separation (`Table 5.21`, `SC-29`, `DBR-11`) & Retention Classes

| PostgreSQL Role | Consumer | Granted Privileges | Revoked / Blocked Privileges |
| :--- | :--- | :--- | :--- |
| `smis_migrator` | CI / Deployment Runner only | Schema DDL, index/trigger creation (`prisma migrate deploy`). | Never used by runtime web/API/worker containers. |
| `smis_app` | `apps/api` & `apps/worker` | `SELECT`, `INSERT`, and scoped `UPDATE` on mutable operational tables; `INSERT` + `SELECT` only on `audit_log`, `published_result`, `payment_event`. | **Zero** DDL; **Zero** `DELETE` on `student`, `student_enrollment`, `attendance_record`, `published_result`, `payment`, `receipt`, `audit_log` (`TC-077`, `TC-086`). |
| `smis_readonly_ai` | `MOD-14` Keleme Read Service | `SELECT` only on approved RAG & scoped read views (`SC-27`). | **Zero** `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, or `EXECUTE` on mutating functions (`TC-062`). |
| `smis_backup` | `MOD-16` Backup Job | Read-consistent `pg_dump` / snapshot privileges (`SC-32`). | **Zero** write privileges on domain data. |

**Retention & Archival Classes (`DR-06`, `D-48`, `TBD-17`, `TBD-20`):**
1. **Permanent Institutional Ledger:** `student`, `student_enrollment`, `published_result`, `result_publication`, `transfer_record`, `document_request` — retained permanently (configurable per Ethiopian Ministry of Education / school statutes `TBD-20`).
2. **Financial & Tax Ledger:** `fee_version`, `invoice`, `monthly_obligation`, `payment`, `payment_allocation`, `receipt`, `refund`, `adjustment` — immutable financial retention (`D-48`).
3. **Security & Governance Audit:** `audit_log`, `governance_decision`, `account_restriction` — append-only retention with encrypted archival tiers.
4. **Transient Operational State:** `activation_token`, expired `session`, expired `idempotency_key`, Minimised `ai_interaction_log` (`D-31`) — TTL-governed cleanup/archival per `system_config`.

---

## 5. Legacy Data Migration Reconciliation Controls (`RC-01` to `RC-07`)

Before importing historical MAFED Academy spreadsheets/registers into staging or production (`G-08`, `D-62`), migration scripts must pass all 7 reconciliation controls:
- `RC-01` **Row-Count & Checksum Parity:** Source CSV/register record counts per grade/section match staged `person` + `student` + `student_enrollment` counts 100%.
- `RC-02` **Permanent Student ID Uniqueness Audit:** Zero duplicate or recycled `student_code` values (`IC-01`).
- `RC-03` **Academic Structure & Stream Validity Check:** Zero Grade 9–10 rows carrying Grade 11–12 streams (`TC-024`); every Grade 11–12 student mapped to `Natural Science` or `Social Science`.
- `RC-04` **Financial Opening-Balance Trial Balance:** Sum of migrated `invoice` obligations minus migrated `Verified` `payment_allocation` and `adjustment` rows equals Accountant-signed ETB student balance control totals to `0.00 ETB` variance.
- `RC-05` **Guardian Link Quarantine:** Unverified legacy parent phone/email contacts import as `Pending` (or require explicit Registrar sign-off batch) so zero unverified guardian accounts gain automatic portal access (`BR-014`).
- `RC-06` **Historical Published Marks Freeze:** Migrated prior-year transcripts load into read-only `result_publication` / `published_result` snapshots (`IC-06`) attributed to a signed migration batch record.
- `RC-07` **Dry-Run Sign-Off & Rollback Snapshot:** Full encrypted pre-migration `backup_record` (`SC-32`) plus written reconciliation sign-off from `Registrar` (`ACT-04`), `Accountant` (`ACT-07`), and `School Director` (`ACT-03`, `D-61`).
