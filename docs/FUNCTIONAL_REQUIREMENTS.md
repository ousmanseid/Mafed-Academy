# Software Requirements Specification — Functional Requirements Register (`FR-001` to `FR-025` & `REQ-ADM-01` to `REQ-ADM-10`)

> **Source Authority:** MAFED Academy System Documentation — Chapter 3 (Sections 3.2–3.7), Chapter 4 (Admissions), Appendix A4  
> **Phase 1 Implementation Status:** `Not started` across all functional requirements (`FR-001`..`FR-025`, `REQ-ADM-01`..`REQ-ADM-10`).

---

## 1. Admissions Subsystem Detailed Requirements (`REQ-ADM-01` to `REQ-ADM-10`)

| Req ID | Parent FR | Requirement Specification | Governing Rules / Decisions | Module | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `REQ-ADM-01` | `FR-004.1` | **Admission Campaign & Capacity Governance:** Configure dated admission campaigns per academic year, pathway, grade, and Grade 11–12 stream, with approved `seat_capacity` limits (`ACT-03` policy approval, `ACT-05` operation per `C-23`). | `BR-009`, `BR-034`, `C-23` | `MOD-02` | Not started |
| `REQ-ADM-02` | `FR-004.2` | **Online Application Draft & Idempotent Submission:** Allow `ACT-13` applicants/parents to save multi-step drafts, submit with `Idempotency-Key`, and receive a unique immutable `application_number`. | `BR-001`, `PR-03`, `TC-010`, `TC-014` | `MOD-02` | Not started |
| `REQ-ADM-03` | `FR-004.3` | **Document Upload, Malware Scan & Officer Verification:** Enforce MIME/size allow-list and malware scan on uploaded files (`document_file`), run rule-based anomaly checks (`INT-08`) as advisory flags only, and require formal `ACT-05`/`ACT-04` `document_verification`. | `P-9`, `BR-008`, `BR-031`, `TBD-07`, `SC-22`..`24` | `MOD-02` | Not started |
| `REQ-ADM-04` | `FR-004.4` | **Conditional Application-Fee Gate:** Support configurable per-pathway application fee requirements (`TBD-03`, `D-27`, `C-17`); block `ReadyForDecision` transition until required application fee is `Verified`. | `P-6`, `BR-006`..`008`, `TBD-03`, `C-21` | `MOD-02`, `MOD-10` | Not started |
| `REQ-ADM-05` | `FR-004.5` | **Eligibility Review & Recorded Admission Decision:** Restrict outcome decisions (`Accepted`, `Rejected`, `WaitingList`) to `ReadyForDecision` applications by authorised decision-makers (`TBD-02`) with mandatory structured reason on rejection. | `BR-008`, `BR-028`, `TBD-02`, `UAT-01` | `MOD-02` | Not started |
| `REQ-ADM-06` | `FR-004.6` | **Seat Reservation, Offer Lifecycle & Expiry:** Issue time-bounded offers backed by `seat_reservation` (`IC-10`), track applicant `OfferAccepted` / `OfferDeclined` / automatic `OfferExpired` release, and promote waitlisted applicants within capacity. | `BR-005`, `BR-009`, `IC-10` | `MOD-02` | Not started |
| `REQ-ADM-07` | `FR-004.7` | **Official Enrollment Handoff Gate:** Prevent transition from `OfferAccepted` to `Enrolled` until minimum enrollment fee threshold (`TBD-05`) and required original/prior records are verified by `ACT-04` (`Registrar`). | `P-5`, `BR-005`, `TBD-05`, `TC-013` | `MOD-02`, `MOD-03` | Not started |
| `REQ-ADM-08` | `FR-005` | **Transfer & Returning-Student Pathways:** Support external transfer admission (`WF-02`: Grades 10–12 baseline, Grade 9 configurable per `TBD-01`/`C-02`) requiring `transfer_record` verification (`BR-010`), and returning-student annual re-registration (`WF-03`) reusing permanent `Student ID` (`BR-003`). | `BR-003`, `BR-010`, `TBD-01`, `C-02`, `C-18` | `MOD-02`, `MOD-03` | Not started |
| `REQ-ADM-09` | `FR-005` | **Grade 10 to Grade 11 Internal Stream Placement:** Capture Grade 10 student preferences between **Natural Science** and **Social Science**, evaluate configurable eligibility/ranking rules (`TBD-08`, `C-19`), and assign Grade 11 stream/section without external re-application (`WF-04`). | `BR-011`, `TBD-08`, `C-19`, `TC-017` | `MOD-02`, `MOD-03`, `MOD-06` | Not started |
| `REQ-ADM-10` | `FR-024` | **Immutable Admissions Audit Trail:** Record append-only `audit_log` entries for campaign changes, document verifications, advisory-flag dismissals (`D-56`), admission decisions, seat overrides, and enrollment confirmations. | `BR-029`, `SC-21`, `IC-14` | `MOD-16`, `MOD-02` | Not started |

---

## 2. Master Functional Requirements Specification (`FR-001` to `FR-025`)

### `FR-001` — Authentication, Activation, Login, Logout, and Recovery
- **Module:** `MOD-01` | **Priority:** Must | **Status:** `Not started`
- **Authorised Actors:** `ACT-01`..`ACT-15` (human portals); `ACT-14` (resend recovery link only)
- **Preconditions:** `user_account` exists in `PendingActivation` (for activation) or `Active` (for login/recovery).
- **Workflow & Exceptions:** One-time hashed `activation_token` sets user-chosen password (`Argon2id`, `SC-12`); login checks rate-limit/lockout (`SC-02`) and returns identical error text for unknown user vs wrong password (`SC-03`); `Locked`/`Suspended`/`Restricted` accounts are denied (`TC-004`); password reset revokes all active `session` rows (`SC-09`). `IT Support` (`ACT-14`) never sees or sets passwords (`SR-09`).
- **Affected Entities:** `person`, `user_account`, `activation_token`, `session`, `login_history`, `audit_log`
- **Acceptance Criteria:**
  - `AC-FR-001-01`: Expired or already-consumed activation/recovery token is rejected with `400/401` and leaves account state unchanged (`TC-001`).
  - `AC-FR-001-02`: Failed sign-in with unknown identifier vs wrong password produces identical response code and message, and triggers lockout after configured threshold (`TC-002`, `TC-075`).
  - `AC-FR-001-03`: Passwords are stored exclusively as salted Argon2id/bcrypt hashes; session cookies set `HttpOnly`, `Secure` (prod), and `SameSite` (`TC-003`, `TC-081`).
  - `AC-FR-001-04`: Locked/Suspended login is refused, and password reset immediately invalidates concurrent sessions across devices (`TC-004`, `TC-082`).

### `FR-002` — Authorisation at Role, Scope, and Record Level
- **Module:** `MOD-01` | **Priority:** Must | **Status:** `Not started`
- **Authorised Actors:** Enforced on all `ACT-01`..`ACT-16` requests (`UC-03`)
- **Preconditions:** Authenticated session (or unauthenticated public visitor context).
- **Workflow & Exceptions:** 5-layer server-side check (`SC-04`): (1) session validity, (2) account state, (3) explicit permission (`SC-05` deny-by-default), (4) active appointment/teaching/review scope (`SC-07`), (5) record link & separation-of-duties (`SC-06`). Out-of-scope single-record lookups return uniform `404 ERR-04` (`SC-08`).
- **Affected Entities:** `role`, `permission`, `user_role`, `role_permission`, `appointment`, `teacher_assignment`, `parent_student_link`, `audit_log`
- **Acceptance Criteria:**
  - `AC-FR-002-01`: Any endpoint lacking an explicit DB permission grant for the caller's role/appointment is denied by default (`TC-096`).
  - `AC-FR-002-02`: Out-of-scope record access by a Teacher, Student, Parent, or Board member returns uniform `404` indistinguishable from a nonexistent ID (`TC-005`, `TC-033`, `TC-059`, `TC-076`).
  - `AC-FR-002-03`: Ending or expiring a `Department Head` or `Head of Grade` `appointment` immediately revokes leadership approval permissions while preserving base `Teacher` access (`TC-007`, `TC-027`).
  - `AC-FR-002-04`: `Super Admin` and `IT Support` attempts to mutate academic marks, admissions, finance, or HR records are rejected with `403` and audited (`TC-008`, `BR-030`).

### `FR-003` — Public School Information and Admission Announcements
- **Module:** `MOD-02`, `MOD-13` | **Priority:** Must | **Status:** `Not started`
- **Authorised Actors:** `ACT-13` (read), `ACT-02` / `ACT-05` (draft/manage), `ACT-03` (approve policy)
- **Preconditions:** None for public read (`UC-04`).
- **Workflow & Exceptions:** Serves MAFED Academy profile, Grades 9–12 curriculum & stream overview, published announcements (`WF-15`), and active admission campaigns without leaking draft items or private records (`BR-033`).
- **Affected Entities:** `announcement`, `admission_campaign`, `school_event`
- **Acceptance Criteria:**
  - `AC-FR-003-01`: Unauthenticated visitors view published public announcements and open admission campaigns with Grade 9–12 / stream details.
  - `AC-FR-003-02`: `Draft`, `Expired`, `Withdrawn`, or internal-audience announcements and all private records remain strictly hidden from `ACT-13` (`TC-009`, `BR-033`).

### `FR-004` — Admission Campaigns, Applications, Documents, Verification, Decisions, and Offers
- **Module:** `MOD-02` | **Priority:** Must | **Status:** `Not started`
- **Sub-Requirements:**
  - `FR-004.1`: Campaign dates, pathways, eligible grades/streams, and `seat_capacity` (`REQ-ADM-01`).
  - `FR-004.2`: Multi-step application draft, validation, and idempotent submission (`REQ-ADM-02`).
  - `FR-004.3`: Document upload, malware scanning, advisory fraud checks, and officer verification (`REQ-ADM-03`).
  - `FR-004.4`: Application-fee linkage and readiness verification gate (`REQ-ADM-04`).
  - `FR-004.5`: Eligibility evaluation and recorded admission decision with reasons (`REQ-ADM-05`).
  - `FR-004.6`: Offer issuance, seat reservation (`IC-10`), applicant response, and expiry (`REQ-ADM-06`).
  - `FR-004.7`: Pre-enrollment clearance handoff to Registrar (`REQ-ADM-07`).
- **Authorised Actors:** `ACT-13`, `ACT-05`, `ACT-07`, `ACT-04`, `ACT-03` | **Workflow:** `WF-01` (`UC-05`..`UC-09`, `UC-13`)
- **Affected Entities:** `admission_campaign`, `seat_capacity`, `seat_reservation`, `application`, `application_document`, `document_file`, `document_verification`, `admission_decision`, `offer`
- **Acceptance Criteria:**
  - `AC-FR-004-01`: Complete submission assigns a unique `application_number` (`BR-001`), sets `Submitted`, and deduplicates retries sharing an `Idempotency-Key` (`TC-010`, `TC-014`).
  - `AC-FR-004-02`: Missing or unverified required documents keep status at `DocumentsIncomplete` and block `ReadyForDecision` (`TC-011`).
  - `AC-FR-004-03`: Unverified (`Pending`) application fees do not satisfy `BR-008` or reduce balances (`TC-012`).
  - `AC-FR-004-04`: Active seat reservations and enrollments never exceed approved `seat_capacity` (`IC-10`, `T-23`).
  - `AC-FR-004-05`: Accepting an offer (`OfferAccepted`) does not grant full enrolled `ACT-11` Student portal access prior to official Registrar enrollment (`TC-013`, `BR-005`).

### `FR-005` — New, Transfer, Returning, and Stream-Placement Pathways
- **Module:** `MOD-02`, `MOD-03` | **Priority:** Must | **Status:** `Not started`
- **Authorised Actors:** `ACT-13`, `ACT-11`, `ACT-12`, `ACT-05`, `ACT-04`, `ACT-09`, `ACT-10` | **Workflows:** `WF-01`..`WF-04` (`UC-10`..`UC-12`, `REQ-ADM-08`, `REQ-ADM-09`)
- **Preconditions:** Active target `academic_year`; verified identity for returning/internal students.
- **Workflow & Exceptions:** Supports (a) new Grade 9 intake, (b) external transfer (`Grades 10–12` baseline; `Grade 9` configurable `TBD-01`) gated by `transfer_record` verification (`BR-010`), (c) returning-student registration reusing permanent `Student ID` (`BR-003`) before exposing private info, and (d) internal Grade 10->11 stream placement (`Natural Science` / `Social Science`, `BR-011`).
- **Affected Entities:** `application`, `transfer_record`, `stream_preference`, `student`, `student_enrollment`
- **Acceptance Criteria:**
  - `AC-FR-005-01`: Returning student registration reuses the existing permanent `student_code` and creates a new `student_enrollment` for the target year (`TC-015`).
  - `AC-FR-005-02`: Transfer applicant with unverified prior school records is blocked from official enrollment (`TC-016`, `BR-010`).
  - `AC-FR-005-03`: Grade 10->11 stream placement records preferences and creates next-year streamed enrollment as internal progression without creating an external `application` (`TC-017`, `BR-011`).

### `FR-006` — Permanent Student ID and Academic-Year Enrollments
- **Module:** `MOD-03` | **Priority:** Must | **Status:** `Not started`
- **Authorised Actors:** `ACT-04` (`Registrar`), `ACT-03` (policy oversight) | **Workflows:** `WF-01`, `WF-03`, `WF-18` (`UC-13`, `UC-14`)
- **Preconditions:** `OfferAccepted` + verified minimum enrollment payment (`TBD-05`) + verified documents (new/transfer), or verified returning/promoted student.
- **Workflow & Exceptions:** Mints immutable `student_code` (`IC-01`, format configurable `D-43`) once per student lifetime (`BR-002`); creates exactly one `student_enrollment` per `(student_id, academic_year_id)` (`IC-02`, `BR-004`); tracks lifecycle transitions (`Pending`, `Active`, `Repeating`, `Completed`, `TransferredOut`, `Withdrawn`) without overwriting prior-year academic, attendance, or financial records (`BR-012`).
- **Affected Entities:** `student`, `student_enrollment`, `user_account`, `document`, `disciplinary_case`
- **Acceptance Criteria:**
  - `AC-FR-006-01`: Duplicate `student_enrollment` for the same student and academic year is rejected (`TC-018`, `IC-02`).
  - `AC-FR-006-02`: Enrolling a student in a subsequent year leaves all prior-year marks, attendance, and invoices intact (`TC-019`, `BR-012`).
  - `AC-FR-006-03`: Withdrawn or graduated `student_code` values are permanently retired and never reassigned (`TC-020`, `IC-01`).

### `FR-007` — Verified Parent and Guardian Links
- **Module:** `MOD-05` | **Priority:** Must | **Status:** `Not started`
- **Authorised Actors:** `ACT-12` (request/view), `ACT-04` (verify/revoke) | **Workflow:** `WF-08` (`UC-15`)
- **Preconditions:** Enrolled `student` and `guardian` identity record exist.
- **Workflow & Exceptions:** Supports many-to-many `parent_student_link` (`BR-013`). Submitting a `student_code` creates only a `Pending` request (`BR-014`). `ACT-04` verifies identity/relationship evidence to transition to `Verified` and sets granular category flags (`academic_access`, `financial_access`, `notification_access`, `IC-04`). Revocation (`Revoked`) immediately cuts off access.
- **Affected Entities:** `guardian`, `parent_student_link`, `audit_log`
- **Acceptance Criteria:**
  - `AC-FR-007-01`: Link request with `Student ID` alone stays `Pending` and exposes zero child data (`TC-006`, `TC-021`).
  - `AC-FR-007-02`: Guardian linked to multiple verified children switches active child context cleanly without cross-child data bleed (`TC-022`).
  - `AC-FR-007-03`: Category flags strictly gate academic vs financial views, and `Revoked` links immediately disappear from the parent portal (`TC-023`, `TC-050`, `IC-04`).

### `FR-008` — Academic Structure
- **Module:** `MOD-06` | **Priority:** Must | **Status:** `Not started`
- **Authorised Actors:** `ACT-02` (maintain), `ACT-03` (approve calendar/structure), `ACT-04` (view/use) | **Use Case:** `UC-16`
- **Preconditions:** Authorised admin/leadership session.
- **Workflow & Exceptions:** Configures `academic_year`, `term` (semesters/quarters), `grade` (`Grade 9`..`Grade 12`), `stream` (`Natural Science`, `Social Science` mapped via `stream_grade` exclusively to Grades 11–12), `section`, `department`, `subject`, `curriculum`, and `classroom`.
- **Affected Entities:** `academic_year`, `term`, `grade`, `stream`, `stream_grade`, `section`, `department`, `subject`, `curriculum`, `classroom`
- **Acceptance Criteria:**
  - `AC-FR-008-01`: Attaching a Grade 11–12 stream to a Grade 9 or Grade 10 section/enrollment is rejected by domain and relational validation (`TC-024`).
  - `AC-FR-008-02`: Academic years, terms, departments, subjects, and sections can be configured without modifying historical year structures.

### `FR-009` — Teacher Recruitment, Employee Records, and Leadership Appointments
- **Module:** `MOD-07`, `MOD-11` | **Priority:** Must | **Status:** `Not started`
- **Authorised Actors:** `ACT-06` (`HR Officer`), `ACT-03` (`School Director`), Recruitment Committee | **Workflows:** `WF-05`, `WF-13` (`UC-17`, `UC-18`, `UC-40`)
- **Preconditions:** Approved vacancy (for recruitment) or active `employee` teacher record (for appointment).
- **Workflow & Exceptions:** Manages `vacancy` -> `recruitment_application` -> `interview` -> `evaluation` -> `hiring_decision` requiring `ACT-03` approval (`BR-021`) before `OfferIssued` and `Hired` onboarding (minting `employee` + single `user_account`, `P-1`). `ACT-03` creates/ends dated, scoped `appointment` rows for `ACT-09` (`Department Head`) and `ACT-10` (`Head of Grade`) (`IC-11`) without duplicating `employee` or `user_account` (`BR-022`, `TBD-11`, `TBD-12`).
- **Affected Entities:** `vacancy`, `candidate`, `recruitment_application`, `interview`, `evaluation`, `hiring_decision`, `employee`, `appointment`
- **Acceptance Criteria:**
  - `AC-FR-009-01`: Issuing a teacher hiring offer or onboarding without recorded `ACT-03` approval is refused (`TC-025`, `BR-021`).
  - `AC-FR-009-02`: Appointing a teacher as `Department Head` or `Head of Grade` preserves a single `employee` ID and `user_account` (`TC-026`, `BR-022`).
  - `AC-FR-009-03`: Ending or expiring an `appointment` revokes leadership scope immediately while keeping teaching assignments intact (`TC-007`, `TC-027`, `IC-11`).

### `FR-010` — Teacher Assignments, Timetable, and Teaching Materials
- **Module:** `MOD-06`, `MOD-07`, `MOD-08` | **Priority:** Must | **Status:** `Not started`
- **Authorised Actors:** `ACT-02`, `ACT-09` (assign within dept), `ACT-03` (approve), `ACT-08` (upload materials), `ACT-11`/`ACT-12` (view) | **Use Cases:** `UC-19`, `UC-20`
- **Preconditions:** Active `academic_year`, `section`, `subject`, `classroom`, and `employee` (`Teacher`).
- **Workflow & Exceptions:** Links teachers to `(academic_year, section, subject)` via `teacher_assignment` (`D-45` co-teaching rule); builds `timetable` & `timetable_slot` enforcing zero teacher/section/classroom double-booking on publish; lets assigned teachers publish scoped `teaching_material` files (`SC-22`..`24`).
- **Affected Entities:** `teacher_assignment`, `timetable`, `timetable_slot`, `classroom`, `teaching_material`
- **Acceptance Criteria:**
  - `AC-FR-010-01`: Publishing a timetable containing a double-booked teacher, section, or classroom in the same period slot is blocked with an explicit conflict report (`TC-028`).
  - `AC-FR-010-02`: `teaching_material` upload and visibility are restricted to the assigned teacher and enrolled students/verified parents of that section (`BR-017`).

### `FR-011` — Attendance, Explanations, and Controlled Corrections
- **Module:** `MOD-08` | **Priority:** Must | **Status:** `Not started`
- **Authorised Actors:** `ACT-08` (record), `ACT-11`/`ACT-12` (view & submit explanation), `ACT-04`/`ACT-10` (review correction) | **Workflow:** `WF-09` (`UC-21`, `UC-22`)
- **Preconditions:** Active `student_enrollment` and `teacher_assignment`.
- **Workflow & Exceptions:** Supports 6 attendance statuses (`Present`, `Absent-Unexcused`, `Absent-Excused`, `Late`, `Partial-Day`, `Pending Review`). Students/verified parents submit `absence_explanation` with optional evidence. Recorded `attendance_record` rows cannot be deleted (`IC-14`); approved changes append an `attendance_correction` row preserving original status, reviewer, timestamp, and reason.
- **Affected Entities:** `attendance_record`, `absence_explanation`, `attendance_correction`, `audit_log`
- **Acceptance Criteria:**
  - `AC-FR-011-01`: Any attempt to `DELETE` a recorded `attendance_record` via API or DB application role is refused (`TC-029`, `IC-14`).
  - `AC-FR-011-02`: Approving an attendance correction creates a linked `attendance_correction` record with mandatory reason while retaining the original entry (`TC-030`).
  - `AC-FR-011-03`: Unlinked parents and out-of-scope teachers are denied attendance access (`TC-031`, `BR-014`, `BR-017`).

### `FR-012` — Assignments, Submissions, Feedback, and Deadlines
- **Module:** `MOD-08` | **Priority:** Must | **Status:** `Not started`
- **Authorised Actors:** `ACT-08` (create/grade), `ACT-11` (submit/view), `ACT-12` (view if `academic_access`) | **Workflow:** `WF-12` (`UC-23`)
- **Preconditions:** Active `teacher_assignment` and enrolled `ACT-11` student in target `section`.
- **Workflow & Exceptions:** Teacher publishes `assignment` with due timestamp, max score, and late-submission policy. Student uploads `assignment_submission` (`submission_file` scanned via `SC-22`..`24`); resubmissions increment `version_no` with server timestamp and automatic `is_late` flag (`D-25`). Teacher records `feedback` and score.
- **Affected Entities:** `assignment`, `assignment_submission`, `submission_file`, `feedback`
- **Acceptance Criteria:**
  - `AC-FR-012-01`: Student resubmissions preserve prior versions with distinct server timestamps, incrementing `version_no`, and accurate `is_late` tagging (`TC-032`).
  - `AC-FR-012-02`: Students requesting another student's submission or feedback receive a uniform `404` (`TC-033`, `SC-08`).

### `FR-013` — Examinations, Assessment Components, and Marks Entry
- **Module:** `MOD-09` | **Priority:** Must | **Status:** `Not started`
- **Authorised Actors:** `ACT-08` (enter/save draft/submit), `ACT-09`/`ACT-02` (assessment structure per `TBD-13`) | **Workflow:** `WF-06` (`UC-24`)
- **Preconditions:** Configured `examination` and `assessment_component` weights (`TBD-13`); active `teacher_assignment`.
- **Workflow & Exceptions:** Validates numeric bounds (`0 <= score <= max_score`) and component weight totals; stores working `student_mark` rows in `Draft` until teacher creates `mark_submission` (`Submitted`). Working/draft marks remain invisible to students and parents (`P-8`).
- **Affected Entities:** `examination`, `assessment_component`, `student_mark`, `mark_submission`, `mark_submission_line`
- **Acceptance Criteria:**
  - `AC-FR-013-01`: Marks below zero or exceeding `assessment_component.max_score` are rejected with `400 ERR-01` (`TC-034`).
  - `AC-FR-013-02`: `Draft` marks in `student_mark` are strictly hidden from `ACT-11` Student and `ACT-12` Parent endpoints (`TC-035`).

### `FR-014` — Approvals, Result Publication, and Post-Publication Correction
- **Module:** `MOD-09` | **Priority:** Must | **Status:** `Not started`
- **Authorised Actors:** `ACT-09` (subject approve/return), `ACT-10` (grade approve/return), `ACT-04` (publish), `ACT-03`/`ACT-04` (post-publication correction `TBD-13`) | **Workflows:** `WF-06`, `WF-16` (`UC-25`..`UC-28`)
- **Preconditions:** `mark_submission` in `Submitted` state.
- **Workflow & Exceptions:** Sequential gates: (1) `ACT-09` `Department Head` reviews -> `SubjectApproved` or `ReturnedToTeacher` (`approver_user_id != submitter_user_id`, `IC-05`); (2) `ACT-10` `Head of Grade` reviews -> `GradeApproved` or `ReturnedToDeptHead` (`approver != submitter`, `SC-06`, `TBD-14`); (3) `ACT-04` `Registrar` publishes (`BR-019`) -> creates `result_publication` (`version_no = 1`) and immutable `published_result` rows (`IC-06`). Post-publication changes (`WF-16`) require approved `correction_request` (`BR-020`) producing `version_no = 2` while retaining version 1.
- **Affected Entities:** `mark_submission`, `mark_approval`, `result_publication`, `published_result`, `correction_request`, `audit_log`
- **Acceptance Criteria:**
  - `AC-FR-014-01`: Submitted/approved marks remain hidden from students/parents until `ACT-04` completes official publication, and missing approvals block publication with `409 APPROVALS_INCOMPLETE` (`TC-036`, `TC-039`).
  - `AC-FR-014-02`: Self-approval by a teacher holding a `Department Head` or `Head of Grade` appointment is rejected by both service logic and DB constraint `IC-05` (`TC-037`).
  - `AC-FR-014-03`: Direct `UPDATE` or `DELETE` on `published_result` is blocked by DB trigger `IC-06`; approved `correction_request` creates a new `result_publication` version retaining prior versions (`TC-038`).

### `FR-015` — Fee Structures, Versioning, Invoices, and Payment Periods
- **Module:** `MOD-10` | **Priority:** Must (Configurable per `C-06` TBR) | **Status:** `Not started`
- **Authorised Actors:** `ACT-07` (`Accountant` propose/generate), `ACT-03` (`Director` approve) | **Workflow:** `WF-14` (`UC-29`, `UC-30`)
- **Preconditions:** Active `academic_year`; distinct fee categories (`Application`, `Enrollment`, `Educational/Tuition`, `Reinforcement`, `Other`, `BR-006`).
- **Workflow & Exceptions:** `ACT-07` drafts `fee_version` + `fee_item` in `ETB` (`BR-027`) with configurable `period_count` (default `10` per `BR-026`, `C-03`, `D-46`) and grade-specific schedules (`TBD-04`, `C-07`). Activation requires `ACT-03` approval and effective dates (`BR-023`). Invoice generation creates `invoice`, `invoice_item`, and `period_count` `monthly_obligation` rows (`IC-12`) without mutating earlier invoices (`BR-024`).
- **Affected Entities:** `fee_version`, `fee_item`, `invoice`, `invoice_item`, `monthly_obligation`, `audit_log`
- **Acceptance Criteria:**
  - `AC-FR-015-01`: Activating or invoicing from a `Proposed` `fee_version` lacking `ACT-03` approval is refused (`TC-040`, `BR-023`).
  - `AC-FR-015-02`: Generating an educational-fee invoice from an approved `30,000.00 ETB`, 10-period version creates 10 `monthly_obligation` rows of `3,000.00 ETB` (`TC-041`, `IC-12`).
  - `AC-FR-015-03`: Approving a new `fee_version` applies prospectively from its effective date and never alters previously issued invoices (`TC-042`, `BR-024`).

### `FR-016` — Payment Verification, Allocation, Receipts, Refunds, and Adjustments
- **Module:** `MOD-10` | **Priority:** Must (Configurable per `C-06` TBR) | **Status:** `Not started`
- **Authorised Actors:** `ACT-12`/`ACT-13` (initiate), `ACT-07` (verify, allocate, receipt, refund/adjust), `ACT-03` (co-approve threshold `D-55`) | **Workflow:** `WF-07` (`UC-31`..`UC-33`)
- **Preconditions:** Open `invoice` / `monthly_obligation` or application fee item.
- **Workflow & Exceptions:** `Initiated`/`Pending` payments never reduce balances (`BR-007`). Callbacks (`INT-04`..`06`) pass raw-body HMAC (`SC-14`), timestamp window (`SC-15`), unique `(provider, provider_reference)` (`IC-07`, `SC-16`), and unmatched quarantine (`SC-18`); verification follows configurable auto-callback vs `ACT-07` review policy (`D-23`, `C-05`). Verified payments allocate across 1..N `monthly_obligation` rows (`IC-08`, `IC-09` row-locked against `T-23`), mint one unique `receipt` (`IC-13`), and handle corrections strictly via `refund` / `adjustment` (`BR-024`, `BR-025`).
- **Affected Entities:** `payment`, `payment_event`, `provider_callback`, `payment_allocation`, `receipt`, `refund`, `adjustment`, `reconciliation_record`
- **Acceptance Criteria:**
  - `AC-FR-016-01`: `Initiated`/`Pending` payments leave outstanding balances unchanged; duplicate callbacks are idempotent without double-crediting (`TC-043`, `TC-044`).
  - `AC-FR-016-02`: Invalid HMAC signatures (`401`) and stale-timestamp callbacks are rejected; unmatched valid callbacks are quarantined for reconciliation (`TC-047`, `TC-048`, `TC-084`).
  - `AC-FR-016-03`: Multi-period payment allocates accurately across obligations without exceeding `payment.amount` (`IC-08`) or `obligation.amount_due` (`IC-09`) even under concurrency, and lists covered periods on one `receipt` (`TC-045`, `TC-049`, `TC-078`).
  - `AC-FR-016-04`: Refunds and adjustments preserve the original `payment` row, enforce authorisation (`BR-025`), and record append-only audit logs (`TC-046`).

### `FR-017` — Student and Parent Dashboards and Authorised Views
- **Module:** `MOD-04`, `MOD-05` | **Priority:** Must | **Status:** `Not started`
- **Authorised Actors:** `ACT-11` (`Student`), `ACT-12` (`Parent / Guardian`) | **Use Cases:** `UC-34`, `UC-35`
- **Preconditions:** Active `ACT-11` enrollment (`BR-015`) or `ACT-12` with >=1 `Verified` `parent_student_link` (`BR-014`).
- **Workflow & Exceptions:** `ACT-11` sees own timetable, attendance summary, upcoming assignments, published results, ETB fee summary, and announcements. `ACT-12` uses an explicit verified-child switcher displaying only `Verified` links and enforcing per-child `academic_access` / `financial_access` / `notification_access` flags.
- **Affected Entities:** Read projections over `student_enrollment`, `parent_student_link`, `timetable_slot`, `attendance_record`, `assignment`, `published_result`, `monthly_obligation`, `announcement`
- **Acceptance Criteria:**
  - `AC-FR-017-01`: Parent with 2 `Verified` and 1 `Revoked`/`Pending` link sees only the 2 verified children and only permitted category tabs (`TC-023`, `TC-050`).
  - `AC-FR-017-02`: Student and parent result views return exclusively `published_result` snapshots and never draft/unapproved marks (`TC-035`, `TC-036`, `TC-051`).

### `FR-018` — Announcements, Notifications, Requests, Complaints, and Controlled Messaging
- **Module:** `MOD-13` | **Priority:** Must | **Status:** `Not started`
- **Authorised Actors:** `ACT-02`..`ACT-13` | **Workflows:** `WF-15`, `WF-17` (`UC-36`..`UC-38`)
- **Preconditions:** Authenticated session (except public read of published public announcements).
- **Workflow & Exceptions:** Announcements (`WF-15`: `Draft` -> `Scheduled`/`PendingApproval` -> `Published` -> `Expired`/`Withdrawn`) fan out audience-scoped `notification` + `notification_delivery` via outbox (`EV-11`, `C-11`, `C-12`). Structured requests/complaints (`WF-17`) enforce state transitions (`Submitted` -> `UnderReview` -> `AwaitingInformation` -> `Approved`/`Rejected`/`Assigned` -> `InProgress` -> `Completed`/`Closed`) with owner, priority, SLA due date, escalation, and closure reason. Controlled `conversation`/`message` and `meeting_request` enforce role/scope pairing.
- **Affected Entities:** `announcement`, `notification`, `notification_delivery`, `request`, `request_comment`, `request_attachment`, `conversation`, `message`, `meeting_request`
- **Acceptance Criteria:**
  - `AC-FR-018-01`: Saving an announcement as `Draft` dispatches zero recipient notifications (`TC-052`).
  - `AC-FR-018-02`: Personalised academic/financial notifications to parents name and deliver strictly to verified guardians of that specific student (`TC-053`, `BR-033`).
  - `AC-FR-018-03`: Invalid `request` state transitions are rejected by the workflow engine (`TC-054`, `BR-028`), and user comments sanitize/escape HTML (`TC-072`).

### `FR-019` — Human-Resource Services: Employee Records, Leave, and HR Reporting
- **Module:** `MOD-11` | **Priority:** Must | **Status:** `Not started`
- **Authorised Actors:** `ACT-06` (`HR Officer`), `ACT-03` (`School Director`), `ACT-08`..`ACT-10` (own profile & leave requests) | **Use Case:** `UC-39`
- **Preconditions:** Authorised HR, Director, or self-service employee session.
- **Workflow & Exceptions:** Maintains `employee` master profile (`D-43` Employee ID), dated `employment_contract` history, status changes (`Active`, `OnLeave`, `Suspended`, `Exited`), and `leave_request` submission/approval workflow without exposing confidential contracts to peer staff.
- **Affected Entities:** `employee`, `employment_contract`, `leave_request`, `audit_log`
- **Acceptance Criteria:**
  - `AC-FR-019-01`: An employee requesting another employee's contract or HR file is denied (`TC-055`, `SC-04`, `SC-08`).
  - `AC-FR-019-02`: Employee status and contract updates preserve complete dated history rather than overwriting prior records (`TC-056`, `P-10`).

### `FR-020` — Director Approvals, Super Admin Controls, and IT Support Workflows
- **Module:** `MOD-12`, `MOD-01` | **Priority:** Must | **Status:** `Not started`
- **Authorised Actors:** `ACT-03` (`School Director`), `ACT-01` (`Super Admin`), `ACT-14` (`IT Support Officer`) | **Use Cases:** `UC-40`, `UC-41`, `UC-42`
- **Preconditions:** Privileged or support role session (MFA policy `D-30`).
- **Workflow & Exceptions:** Centralises `ACT-03` executive approval queue (fee versions, hiring, appointments, campaign/calendar policies); provides `ACT-01` account/role management requiring mandatory reason on suspension (`EV-13` session revoke) while enforcing `BR-030` technical-only boundary; provides `ACT-14` `support_ticket` triage, recovery link resend (`SR-09`), and escalation to `ACT-01`.
- **Affected Entities:** `user_account`, `user_role`, `support_ticket`, `system_config`, `audit_log`
- **Acceptance Criteria:**
  - `AC-FR-020-01`: Suspending an account without a reason is rejected; valid suspension records an `audit_log` entry and revokes active sessions (`TC-057`, `SC-09`).
  - `AC-FR-020-02`: Neither `ACT-01` nor `ACT-14` can view/set passwords (`SR-09`) or edit academic, admission, finance, or HR domain records (`TC-008`, `BR-030`).

### `FR-021` — Governance Records and Designated Board Reviews
- **Module:** `MOD-12` | **Priority:** Should (Policy-dependent `TBD-15`, `D-24`, `C-09`, `C-24`) | **Status:** `Not started`
- **Authorised Actors:** `ACT-15` (`School Board / Management Committee`), `ACT-03` (`Director`), `ACT-01` (technical enforcement of recorded restriction) | **Workflow:** `WF-10` (`UC-43`, `UC-48`)
- **Preconditions:** Formal governance case pack or account-restriction trigger recorded.
- **Workflow & Exceptions:** Records `governance_meeting` and `governance_decision` packs; gates formal `account_restriction` (`WF-10`) on a recorded governance/policy decision; revokes restricted sessions (`EV-13`); delivers notice and supports `restriction_review` appeal and restoration preserving history.
- **Affected Entities:** `governance_meeting`, `governance_decision`, `account_restriction`, `restriction_review`, `audit_log`
- **Acceptance Criteria:**
  - `AC-FR-021-01`: Applying a formal governance `account_restriction` without a recorded `governance_decision` and reason is refused (`TC-058`).
  - `AC-FR-021-02`: `ACT-15` Board members can view only records explicitly linked to their assigned governance review pack; all other student/staff lookups return `404` (`TC-059`, `SC-07`).

### `FR-022` — Keleme AI Assistant with Approved-Source Retrieval and Authorisation
- **Module:** `MOD-14` | **Priority:** Should / Phased (Feature-switched `TBD-18`) | **Status:** `Not started`
- **Authorised Actors:** `ACT-16` serving `ACT-01`..`ACT-15` | **Workflow:** `WF-11` (`UC-44`)
- **Preconditions:** `keleme.enabled = true` in `system_config` (`TBD-18`).
- **Workflow & Exceptions:** Classifies query (`public`, `role-specific`, `personal`), verifies caller's backend permissions before retrieving any personal read-only data (`SC-25`), retrieves only `Approved` `knowledge_chunk` items (`SC-26`), treats user/document text strictly as untrusted data with zero write tools (`SC-27`), validates output against cross-user PII leak (`SC-28`), and returns source citations or escalates unconfirmed/missing policy questions (`ERR-13`) to the responsible school office.
- **Affected Entities:** `ai_knowledge_document`, `knowledge_chunk`, `ai_interaction_log`
- **Acceptance Criteria:**
  - `AC-FR-022-01`: Queries for another student's/user's private data are refused without confirming record existence or leaking PII (`TC-060`, `TC-097`).
  - `AC-FR-022-02`: Questions about unconfirmed (`TBD-*`) or unindexed policies refuse invention and name the responsible MAFED Academy office (`TC-061`, `TC-083`).
  - `AC-FR-022-03`: Requests or prompt-injection payloads attempting to record marks, approve payments, or alter permissions perform zero writes (`TC-062`, `TC-063`, `BR-032`).

### `FR-023` — Phased Student Services (Digital ID QR, Document Requests, Library, Transport, Lost & Found)
- **Module:** `MOD-16` | **Priority:** Should / Phased (`TBD-19`) | **Status:** `Not started`
- **Authorised Actors:** `ACT-11`, `ACT-12`, `ACT-04`, `ACT-02` | **Use Case:** `UC-45`
- **Preconditions:** Sub-feature flag enabled in `system_config` (`TBD-19`); `Active` `student_enrollment` for active student card.
- **Workflow & Exceptions:** Issues revocable `digital_id_card` QR verification tokens tied to `Active` enrollment; manages formal `document_request` (transcripts, enrollment letters) issued by `ACT-04` with audit trail; provides phased `library_resource`, `transport_information`, and `lost_found_item` sub-modules.
- **Affected Entities:** `digital_id_card`, `document_request`, `library_resource`, `transport_information`, `lost_found_item`, `audit_log`
- **Acceptance Criteria:**
  - `AC-FR-023-01`: `digital_id_card` is automatically revoked/hidden when the student's `student_enrollment` leaves `Active` status (`TC-064`).
  - `AC-FR-023-02`: Official `document_request` issuance by `ACT-04` records issuer identity, document serial, and timestamp in `audit_log` (`TC-065`).

### `FR-024` — Audit Logs, Backup, Recovery, and Operational Monitoring
- **Module:** `MOD-16` | **Priority:** Must | **Status:** `Not started`
- **Authorised Actors:** `ACT-01` (`Super Admin`), `ACT-14` (`IT Support` read operational health) | **Use Case:** `UC-46` (`REQ-ADM-10`)
- **Preconditions:** Privileged `ACT-01` session for backup/audit controls.
- **Workflow & Exceptions:** Writes append-only `audit_log` rows inside the same DB transaction for all sensitive operations (`SC-21`, `IC-14`); blocks `UPDATE`/`DELETE` on `audit_log` (`SC-29`); executes encrypted database + private-upload backups recording SHA-256 checksums in `backup_record` (`SC-32`); supports non-production restore verification rehearsals and security anomaly alerts (`SC-33`).
- **Affected Entities:** `audit_log`, `backup_record`, `outbox_event`
- **Acceptance Criteria:**
  - `AC-FR-024-01`: Every sensitive action writes a complete `audit_log` row (`actor`, `timestamp`, `entity`, `target_id`, `action`, `reason`), and DB triggers reject any `UPDATE`/`DELETE` on `audit_log` (`TC-066`, `TC-077`).
  - `AC-FR-024-02`: Encrypted backup job writes isolated backup artifacts with verified checksums in `backup_record` and passes non-production restore rehearsal (`TC-067`, `TC-079`).

### `FR-025` — Role-Filtered Dashboards, Reports, and Exports
- **Module:** `MOD-15` | **Priority:** Must | **Status:** `Not started`
- **Authorised Actors:** `ACT-01`..`ACT-10`, `ACT-15` | **Use Case:** `UC-47`
- **Preconditions:** Authenticated role with reporting permission and scope.
- **Workflow & Exceptions:** Renders role-specific KPI cards (`Table 6.6`) and generates CSV/PDF reports filtered by the caller's exact scope (`SC-07`), stamped with server generation timestamp, rate-limited (`SC-34`), recorded in `report_snapshot` where applicable, and audited on sensitive/bulk export (`SC-33`).
- **Affected Entities:** `report_snapshot`, `audit_log`
- **Acceptance Criteria:**
  - `AC-FR-025-01`: Exported reports strictly enforce query-level scope (e.g., `ACT-08` class export includes assigned students only) and write an `audit_log` record (`TC-068`, `TC-088`).
  - `AC-FR-025-02`: Every generated dashboard snapshot and exported report includes its authoritative server generation timestamp (`TC-069`).
