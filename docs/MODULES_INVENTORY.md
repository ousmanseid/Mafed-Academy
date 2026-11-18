# Official 16-Module Inventory & Subsystem Boundaries

> **Source Authority:** MAFED Academy System Documentation — Appendix Table A4.1, Chapters 3–16  
> **Phase 1 Implementation Status:** All 16 modules (`MOD-01` to `MOD-16`) are currently `Not started` (requirements, boundaries, and entity ownership established in Phase 1).

---

## 1. Subsystem Dependency & Ownership Architecture

Within the proposed modular monolith (`D-35`), every backend domain module (`MOD-01`..`MOD-16`) owns an exclusive slice of relational entities and exposes an internal TypeScript service interface plus `/api/v1` HTTP controllers. Cross-module mutations occur only through public module service methods or transactional outbox events (`EV-01`..`EV-14`), never by direct cross-module table writes.

```mermaid
flowchart TD
    M01["MOD-01 Identity, Auth & RBAC"]
    M02["MOD-02 Admission & Enrollment"]
    M03["MOD-03 Student Identity & Lifecycle"]
    M04["MOD-04 Student Portal"]
    M05["MOD-05 Parent Portal & Linking"]
    M06["MOD-06 Academic Structure & Calendar"]
    M07["MOD-07 Recruitment, Staff & Appointments"]
    M08["MOD-08 Teaching: Attendance, Assignments, Materials"]
    M09["MOD-09 Exams, Marks, Approvals & Publication"]
    M10["MOD-10 Finance & Accounting (TBR Configurable)"]
    M11["MOD-11 HR & Employee Management"]
    M12["MOD-12 Governance, Admin & IT Support"]
    M13["MOD-13 Communication, Announcements & Requests"]
    M14["MOD-14 Keleme AI Assistant (Read-Only)"]
    M15["MOD-15 Reporting & Dashboards"]
    M16["MOD-16 Audit, Backup, Ops & Student Services"]

    M02 --> M03
    M02 --> M10
    M03 --> M04
    M03 --> M05
    M06 --> M07
    M07 --> M08
    M08 --> M09
    M11 --> M07
    M14 -. "Read-Only Scoped Queries" .-> M03
    M14 -. "Read-Only Scoped Queries" .-> M08
    M14 -. "Read-Only Scoped Queries" .-> M09
    M14 -. "Read-Only Scoped Queries" .-> M10
    M15 -. "Role-Scoped Read Projections" .-> M16
    M01 --> M16
```

---

## 2. Master Register of Official Modules (`MOD-01` to `MOD-16`, `Table A4.1`)

| Module ID | Official Module Name | Source Sections | Functional Requirements | Workflows | Primary Actors | Owned Database Entities | Priority & Phase Classification | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `MOD-01` | **Identity, authentication and access control** | Sec 3.1, 4.1, 7.1–7.4 | `FR-001`, `FR-002` | `WF-10` (session revoke) | `ACT-01`..`ACT-15` | `person`, `user_account`, `role`, `permission`, `user_role`, `role_permission`, `session`, `login_history`, `activation_token`, `idempotency_key`, `system_config` | **Must** — Core Foundation | Not started |
| `MOD-02` | **Admission and enrollment** | Ch 4 (4.1–4.6), Sec 10.5, 16.1 | `FR-003`, `FR-004` (`FR-004.1`..`004.7`), `FR-005`, `REQ-ADM-01`..`REQ-ADM-10` | `WF-01`, `WF-02`, `WF-03`, `WF-04` | `ACT-13`, `ACT-05`, `ACT-04`, `ACT-07`, `ACT-03` | `admission_campaign`, `seat_capacity`, `seat_reservation`, `application`, `application_document`, `document_file`, `document_verification`, `admission_decision`, `offer`, `transfer_record`, `stream_preference` | **Must** — Core Release | Not started |
| `MOD-03` | **Student identity and lifecycle** | Sec 4.5, 5.1–5.3, Ch 13 | `FR-006` | `WF-03`, `WF-04`, `WF-18` | `ACT-04`, `ACT-03`, `ACT-11` | `student`, `student_enrollment`, `document`, `disciplinary_case` | **Must** — Core Release | Not started |
| `MOD-04` | **Student portal** | Ch 5 (5.1–5.10) | `FR-017` | Consumes `WF-06`, `WF-07`, `WF-09`, `WF-12`, `WF-17` | `ACT-11` | Read/write orchestration facade over `MOD-03`, `MOD-06`, `MOD-08`, `MOD-09`, `MOD-10`, `MOD-13`, `MOD-16` (no duplicate tables) | **Must** — Core Release | Not started |
| `MOD-05` | **Parent / guardian portal and linking** | Ch 6 (6.1–6.5), Sec 16.5 | `FR-007`, `FR-017` | `WF-08` | `ACT-12`, `ACT-04` | `guardian`, `parent_student_link` | **Must** — Core Release | Not started |
| `MOD-06` | **Academic structure and calendar** | Sec 7.3, 9.2, 12.4 | `FR-008`, `FR-010` | Supports `WF-04`, `WF-06` | `ACT-02`, `ACT-03`, `ACT-04`, `ACT-08`..`ACT-12` | `academic_year`, `term`, `grade`, `stream`, `stream_grade`, `section`, `subject`, `department`, `curriculum`, `classroom`, `timetable`, `timetable_slot`, `calendar_event`, `school_event` | **Must** — Core Release | Not started |
| `MOD-07` | **Teacher recruitment, assignment and leadership appointments** | Sec 7.1–7.3, 9.4, 16.2 | `FR-009`, `FR-010` | `WF-05`, `WF-13` | `ACT-06`, `ACT-03`, `ACT-09`, `ACT-10`, `ACT-08` | `vacancy`, `candidate`, `recruitment_application`, `interview`, `evaluation`, `hiring_decision`, `appointment`, `teacher_assignment` | **Must** — Core Release | Not started |
| `MOD-08` | **Teaching operations: attendance, assignments, materials** | Sec 5.7, 5.8, 7.4, 16.6 | `FR-011`, `FR-012` | `WF-09`, `WF-12` | `ACT-08`, `ACT-09`, `ACT-10`, `ACT-11`, `ACT-12`, `ACT-04` | `teaching_material`, `attendance_record`, `attendance_correction`, `absence_explanation`, `assignment`, `assignment_submission`, `submission_file`, `feedback` | **Must** — Core Release | Not started |
| `MOD-09` | **Examinations, marks, approvals and publication** | Sec 7.5, 16.3 | `FR-013`, `FR-014` | `WF-06`, `WF-16` | `ACT-08`, `ACT-09`, `ACT-10`, `ACT-04`, `ACT-03`, `ACT-11`, `ACT-12` | `examination`, `assessment_component`, `student_mark`, `mark_submission`, `mark_submission_line`, `mark_approval`, `result_publication`, `published_result`, `correction_request` | **Must** — Core Release | Not started |
| `MOD-10` | **Finance and accounting** | Ch 8 (8.1–8.6), Sec 10.3, 16.4 | `FR-015`, `FR-016` | `WF-07`, `WF-14` | `ACT-07`, `ACT-03`, `ACT-12`, `ACT-11`, `ACT-13`, `ACT-04` | `fee_version`, `fee_item`, `invoice`, `invoice_item`, `monthly_obligation`, `payment`, `payment_event`, `provider_callback`, `payment_allocation`, `receipt`, `refund`, `adjustment`, `reconciliation_record` | **Must** — Configurable (`C-06` TBR) | Not started |
| `MOD-11` | **Human resources and employee management** | Ch 9 (9.1–9.5) | `FR-019` | Supports `WF-05`, `WF-13` | `ACT-06`, `ACT-03`, `ACT-08`..`ACT-10` | `employee`, `employment_contract`, `leave_request` | **Must** — Core Release | Not started |
| `MOD-12` | **Governance, administration and technical support** | Ch 10, Ch 13 (13.1–13.3), Sec 14.2, 16.7 | `FR-020` (Must), `FR-021` (Should) | `WF-10` | `ACT-01`, `ACT-02`, `ACT-03`, `ACT-14`, `ACT-15` | `governance_meeting`, `governance_decision`, `account_restriction`, `restriction_review`, `support_ticket` | **Must** (`FR-020`) / **Should** (`FR-021`, `TBD-15`) | Not started |
| `MOD-13` | **Communication, announcements and requests** | Ch 12 (12.1–12.4) | `FR-018` | `WF-15`, `WF-17` | `ACT-02`..`ACT-13` | `request`, `request_comment`, `request_attachment`, `announcement`, `notification`, `notification_delivery`, `conversation`, `message`, `meeting_request` | **Must** — Core Release | Not started |
| `MOD-14` | **Keleme AI assistant** | Ch 11 (11.1–11.6), Sec 16.8 | `FR-022` | `WF-11` | `ACT-16`, `ACT-01`, `ACT-02`, `ACT-08`..`ACT-13` | `ai_knowledge_document`, `knowledge_chunk`, `ai_interaction_log` | **Should / Phased** (Feature-switched per `TBD-18`) | Not started |
| `MOD-15` | **Reporting and dashboards** | Ch 15, Sec 6.4 (`Table 6.6`) | `FR-025` | Read-only analytics & export | `ACT-01`..`ACT-10`, `ACT-15` | `report_snapshot` | **Must** — Core Release | Not started |
| `MOD-16` | **Audit, backup, monitoring and operations; student services** | Sec 5.9, Ch 14 (14.1–14.4) | `FR-024` (Must), `FR-023` (Should), `REQ-ADM-10` | Operational jobs & phased services | `ACT-01`, `ACT-14`, `ACT-04`, `ACT-11`, `ACT-12` | Ops: `audit_log`, `outbox_event`, `backup_record`; Student services: `document_request`, `digital_id_card`, `library_resource`, `transport_information`, `lost_found_item` | **Must** (`FR-024`) / **Should & Phased** (`FR-023`, `TBD-19`) | Not started |

---

## 3. Detailed Subsystem Boundary Rules

### 3.1 Core Identity & Access Boundary (`MOD-01`)
- Every incoming HTTP request and background job context resolves through `MOD-01` session authentication (`FR-001`) and 5-layer authorization (`FR-002`: Authentication -> Account State -> Role Permission -> Active Appointment / Scope -> Record Ownership/Link).
- `MOD-01` owns `idempotency_key` (`PR-03`) and `system_config` (`BR-034`) so feature flags (e.g., `keleme.enabled`, `student_services.*`, `finance.period_count`) are centrally governed and audited.

### 3.2 Admissions to Student Lifecycle Handoff (`MOD-02` -> `MOD-03` -> `MOD-04`/`MOD-05`)
- `MOD-02` owns pre-enrollment entities (`application`..`offer`). An accepted applicant remains in `MOD-02` (`BR-005`).
- Only when `ACT-04` (`Registrar`) executes `UC-13` (*Confirm official enrollment*) after checking document verification (`BR-008`) and minimum enrollment payment (`TBD-05` via `MOD-10` read API) does `MOD-03` mint a permanent `student` (`student_code`, `BR-002`) and an academic-year `student_enrollment` (`BR-004`), and trigger `MOD-01` student account activation (`BR-015`).
- Returning students (`WF-03`) and Grade 10->11 stream placements (`WF-04`) create a new `student_enrollment` row in `MOD-03` reusing the existing `student.id` (`BR-003`, `IC-02`) while leaving all historical rows untouched (`BR-012`).

### 3.3 Academic Structure, Teaching & Marks Separation (`MOD-06`..`MOD-09`, `MOD-11`)
- `MOD-06` defines the structural skeleton (`academic_year`, `term`, `grade`, `stream` restricted to Grades 11–12 via `stream_grade`, `section`, `subject`, `curriculum`, `timetable`).
- `MOD-11` owns employment (`employee`, `employment_contract`, `leave_request`), while `MOD-07` owns recruitment (`vacancy`..`hiring_decision`), teaching scope (`teacher_assignment`), and leadership `appointment` records (`ACT-09`, `ACT-10`).
- `MOD-08` handles daily classroom operations (`attendance_record`, `attendance_correction`, `assignment`..`feedback`).
- `MOD-09` isolates assessment grading and the 4-stage publication pipeline (`Draft` -> `Submitted` -> `SubjectApproved` -> `GradeApproved` -> `Published`). Students (`MOD-04`) and Parents (`MOD-05`) query **only** `published_result` snapshots (`IC-06`), never working `student_mark` rows (`TC-035`, `TC-036`).

### 3.4 Configurable Finance Boundary (`MOD-10`, `C-06` TBR)
- Because source finance workflows are marked **To Be Reviewed (`C-06`)**, `MOD-10` isolates fee calculation, period generation (`default = 10` periods per `BR-026`, configurable via `fee_version.period_count` per `D-46`), penalty toggles (`D-21`), and provider callback adapters (`INT-04`..`INT-06`, `TBD-16`).
- Other modules (`MOD-02` admissions fee check, `MOD-04`/`MOD-05` balance view) consume read-only balance/clearance DTOs from `MOD-10` and never query payment tables directly.

### 3.5 Grounded AI Sandboxing (`MOD-14`)
- `MOD-14` (`ACT-16` Keleme) runs under a dedicated read-only service boundary (`SC-25`..`SC-28`). It has **zero** write repositories on domain tables (`MOD-01`..`MOD-13`), writing only to `ai_interaction_log` (with PII minimization) while admin curation writes `ai_knowledge_document` and `knowledge_chunk`.

### 3.6 Cross-Cutting Audit, Operations & Phased Services (`MOD-16`)
- `audit_log` (`IC-14`, `SC-21`) is written inside the **same database transaction** as every sensitive domain mutation across `MOD-01`..`MOD-15`.
- Phased student services (`FR-023`: `document_request`, `digital_id_card`, `library_resource`, `transport_information`, `lost_found_item`) live behind module-level feature flags controlled by `system_config` (`TBD-19`) so core launch is never blocked by optional peripheral services.
