# Core Modelling Principles & Business Rules Register (`P-1`..`P-10`, `BR-001`..`BR-034`, `PR-01`..`PR-06`)

> **Source Authority:** MAFED Academy System Documentation — Chapter 2 (Section 2.4), Chapter 3 (Section 3.4), Chapter 5 (Section 5.4), Appendix A6  
> **Phase 1 Implementation Status:** `Not started` across runtime enforcement layers; every rule below defines the mandatory Phase 3–10 engineering contract.

---

## 1. Ten Core Domain Modelling Principles (`P-1` to `P-10`)

Every table, service, API endpoint, and UI screen in MAFED Academy SMIS must uphold these 10 foundational distinctions:

| Principle ID | Principle Statement | Forbidden Anti-Pattern | Canonical SMIS Representation |
| :--- | :--- | :--- | :--- |
| `P-1` | **Person != login account; Employee != user account.** | Merging human profile fields into `user_account` or creating accounts for unverified contacts. | Separate `person`, `employee`, `student`, `guardian`, and optional `user_account` (`0..1` per `D-44`). |
| `P-2` | **Role grants capabilities, not access to all records; Role != appointment.** | Allowing any `Teacher` to view all students, or creating `DepartmentHead` as a permanent second account. | `role` + `permission` grants capability; `teacher_assignment` and dated `appointment` (`BR-021`, `BR-022`) bind scope. |
| `P-3` | **Permanent Student ID != yearly enrollment.** | Issuing a new Student ID each academic year or overwriting `grade_id` on `student`. | `student.student_code` is minted once (`BR-002`, `IC-01`); `student_enrollment` tracks each `academic_year` (`BR-004`, `IC-02`). |
| `P-4` | **Parent account != verified relationship; Student ID alone never authorises a parent link.** | Auto-linking a guardian because they typed a valid `student_code`. | `parent_student_link` starts `Pending` and grants zero data until `Registrar` sets `Verified` + category flags (`BR-014`, `IC-04`). |
| `P-5` | **Application != enrolled student; Acceptance != official enrollment.** | Inserting applicants into `student` or granting full `ACT-11` portal access upon `Accepted`/`OfferAccepted`. | Pre-enrollment lives in `application` + `offer`; `student` is created only upon `Registrar` official enrollment (`BR-005`, `TC-013`). |
| `P-6` | **Payment attempt != verified payment; user's claim != proof of payment.** | Reducing invoice balances when a payer clicks "Pay" or uploads an unverified slip. | `Initiated`/`Pending` rows in `payment` have zero balance impact until `Verified` via signed callback or `Accountant` evidence review (`BR-007`). |
| `P-7` | **Payment != allocation to monthly obligations.** | Coupling a payment 1-to-1 to a single month so partial, multi-month, or advance payments break. | One verified `payment` links to `1..N` `payment_allocation` rows across `monthly_obligation` periods (`IC-08`, `IC-09`, `TC-045`). |
| `P-8` | **Submitted mark != approved or published result.** | Exposing `student_mark` directly to Student/Parent portals once a teacher clicks Save or Submit. | Working `student_mark` -> `mark_submission` -> `mark_approval` (Dept Head -> Head of Grade) -> immutable `published_result` (`IC-06`). |
| `P-9` | **Document upload != authenticity; file validation != officer verification.** | Treating a clean antivirus/MIME check or OCR flag as official document acceptance. | `document_file` tracks technical scan status (`SC-22`..`23`); `document_verification` records human officer decision (`BR-008`, `BR-031`). |
| `P-10` | **Important changes preserve history; corrections create versions/reversals rather than deletions.** | Running `UPDATE`/`DELETE` to erase past attendance, published grades, fee versions, or payments. | Append-only `attendance_correction`, versioned `result_publication`, `refund`/`adjustment` ledger rows, and `audit_log` (`IC-06`, `IC-14`). |

---

## 2. Official 34 Business Rules Register (`BR-001` to `BR-034`)

**Enforcement Layer Legend:**
- `Domain`: NestJS domain service validation & invariant guards
- `DB`: PostgreSQL `UNIQUE`, `CHECK`, `FOREIGN KEY`, row locks, or SQL triggers (`IC-01`..`IC-14`)
- `Workflow`: State-machine transition guard (`PR-01`)
- `AuthZ`: 5-layer RBAC + appointment + scope + link guard (`SC-04`..`SC-08`)
- `Audit`: Same-transaction `audit_log` writer (`SC-21`)
- `Config`: Database-backed `system_config` / versioned policy table (`BR-034`)

| Rule ID | Official Business Rule | Modules | Enforcement Layers | DB / Sec / Open Refs | Test IDs | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `BR-001` | Unique application number per new applicant. | `MOD-02` | `Domain`, `DB`, `Audit` | `UNIQUE(application_number)`, `PR-03` | `TC-010`, `TC-014`, `UAT-01` | Not started |
| `BR-002` | One permanent Student ID per officially enrolled student; never reused. | `MOD-03` | `Domain`, `DB`, `Audit` | `IC-01`, `D-43` | `TC-020`, `UAT-02` | Not started |
| `BR-003` | Returning students reuse existing Student ID. | `MOD-02`, `MOD-03` | `Domain`, `Workflow`, `DB` | `IC-01`, `WF-03` | `TC-015`, `UAT-02` | Not started |
| `BR-004` | Separate student enrollment record per academic year. | `MOD-03` | `Domain`, `DB` | `IC-02` (`UNIQUE(student_id, academic_year_id)`) | `TC-018` | Not started |
| `BR-005` | Admission acceptance is not official enrollment. | `MOD-02`, `MOD-03` | `Domain`, `Workflow`, `AuthZ` | `P-5`, `TBD-05`, `WF-01` | `TC-013` | Not started |
| `BR-006` | Application, enrollment, educational, reinforcement and other fees are distinct categories. | `MOD-10`, `MOD-02` | `Domain`, `DB`, `Config` | `fee_item.category` enum, `TBD-03`, `TBD-04` | `TC-012`, `TC-041` | Not started |
| `BR-007` | Only verified or confirmed payments reduce outstanding balances. | `MOD-10` | `Domain`, `DB`, `Workflow`, `Audit` | `IC-07`..`IC-09`, `IC-13`, `D-23`, `C-05` | `TC-012`, `TC-043`..`045`, `UAT-05` | Not started |
| `BR-008` | Readiness requires required document verification and required application-fee verification (`TBD-03`). | `MOD-02` | `Domain`, `Workflow`, `Config` | `P-9`, `TBD-03`, `TBD-07`, `C-17` | `TC-011`, `TC-012` | Not started |
| `BR-009` | Seat allocation must not exceed approved capacity; reservations and expiry tracked (`TBD-02`). | `MOD-02` | `Domain`, `DB`, `Workflow`, `Config` | `IC-10`, `DBR-05` row lock, `TBD-02` | `TC-009`, `TC-010` | Not started |
| `BR-010` | Transfer academic history must be verified before being treated as official. | `MOD-02`, `MOD-03` | `Domain`, `Workflow`, `Audit` | `WF-02`, `TBD-01`, `TBD-07`, `C-02` | `TC-016` | Not started |
| `BR-011` | Grade 10 to 11 stream selection is internal progression, not external admission. | `MOD-02`, `MOD-03`, `MOD-06` | `Domain`, `Workflow`, `Config` | `WF-04`, `TBD-08`, `C-19` | `TC-017` | Not started |
| `BR-012` | Historical academic, attendance, behaviour and financial records are never overwritten by new-year enrollment. | `MOD-03`, `MOD-08`..`MOD-10` | `Domain`, `DB` | `DR-02`, `IC-02`, `IC-06`, `IC-14` | `TC-019` | Not started |
| `BR-013` | Many-to-many guardian-student links (one guardian -> several students; one student -> several guardians). | `MOD-05` | `Domain`, `DB` | `parent_student_link`, `IC-03` | `TC-022`, `UAT-03` | Not started |
| `BR-014` | Parent access requires verified relationship and category permission. | `MOD-05`, `MOD-01` | `AuthZ`, `Domain`, `DB`, `Audit` | `IC-03`, `IC-04`, `SC-07`, `SC-08` | `TC-006`, `TC-021`..`023`, `TC-050`, `UAT-03` | Not started |
| `BR-015` | Student accounts created after official enrollment; users set their own passwords. | `MOD-01`, `MOD-03` | `Workflow`, `Domain`, `AuthZ` | `SR-09`, `SC-12`, `TBD-10` | `TC-001`, `TC-003`, `TC-013` | Not started |
| `BR-016` | Students view own records but cannot edit protected official records or marks. | `MOD-01`, `MOD-04`, `MOD-09` | `AuthZ`, `Domain` | `SC-04`, `SC-07`, `SC-08` | `TC-033`, `TC-035`, `TC-051` | Not started |
| `BR-017` | Teachers access only assigned classes, subjects and students. | `MOD-01`, `MOD-07`..`MOD-09`, `MOD-15` | `AuthZ`, `Domain` | `SC-04`, `SC-07`, `SC-08` | `TC-005`, `TC-068` | Not started |
| `BR-018` | Teacher marks pass Department Head and Head of Grade approval before publication (`TBD-14`); teacher cannot approve own marks. | `MOD-09` | `Workflow`, `AuthZ`, `Domain`, `DB`, `Audit` | `IC-05`, `SC-06`, `TBD-12`, `TBD-14`, `C-13` | `TC-036`, `TC-037`, `TC-039`, `UAT-04` | Not started |
| `BR-019` | Registrar is the official publisher of approved results. | `MOD-09` | `Workflow`, `AuthZ`, `DB`, `Audit` | `IC-06`, `WF-06` | `TC-036`, `TC-039`, `UAT-04` | Not started |
| `BR-020` | Post-publication mark corrections require a controlled request and audit trail (`TBD-13`). | `MOD-09` | `Workflow`, `DB`, `Audit`, `Config` | `IC-06`, `PR-05`, `WF-16`, `TBD-13` | `TC-038` | Not started |
| `BR-021` | Director appoints and ends Department Heads and Heads of Grade; appointments have scope and dates. | `MOD-07`, `MOD-11` | `Workflow`, `AuthZ`, `DB`, `Audit` | `IC-11`, `WF-05`, `WF-13`, `TBD-11`, `TBD-12` | `TC-007`, `TC-025`, `TC-027` | Not started |
| `BR-022` | A leadership appointment does not create a duplicate employee or user account. | `MOD-07`, `MOD-01`, `MOD-11` | `Domain`, `DB` | `P-1`, `P-2`, `D-44` | `TC-026`, `TC-056` | Not started |
| `BR-023` | Fee changes require Director approval and effective-dated versioning (`C-09`). | `MOD-10` | `Workflow`, `AuthZ`, `Domain`, `Audit` | `WF-14`, `PR-04`, `C-09` | `TC-040`, `TC-042` | Not started |
| `BR-024` | Financial transactions are not silently deleted; corrections use reversals or adjustments. | `MOD-10` | `Domain`, `DB`, `Audit` | `SC-29`, `PR-02`, `DBR-03` | `TC-042`, `TC-046`, `TC-086` | Not started |
| `BR-025` | Refunds and sensitive adjustments require authorisation and audit history (`D-55`). | `MOD-10` | `Workflow`, `AuthZ`, `Audit`, `Config` | `SC-06`, `SC-21`, `D-55` | `TC-046`, `TC-066` | Not started |
| `BR-026` | Current annual fee schedule has 10 configurable payment periods (`C-03`, `C-07`, `D-46`). | `MOD-10` | `Domain`, `DB`, `Config` | `IC-12`, `C-03`, `C-07`, `C-26`, `D-46` | `TC-041` | Not started |
| `BR-027` | All financial amounts are displayed in Ethiopian Birr (`ETB`). | `MOD-10`, `MOD-04`, `MOD-05`, `MOD-15` | `Domain`, `DB`, `Config` | `DR-03`, `NFR-LOC-01` | `TC-041`, `TC-093` | Not started |
| `BR-028` | Status changes must follow defined workflow transitions and permissions. | All (`MOD-01`..`16`) | `Workflow`, `AuthZ`, `Domain`, `Audit` | `PR-01`, `SC-04` | `TC-039`, `TC-054`, `TC-058` | Not started |
| `BR-029` | Sensitive actions are recorded in append-only audit logs. | `MOD-16` + All | `Audit`, `DB` | `IC-14`, `SC-21`, `SC-29` | `TC-029`, `TC-057`, `TC-066`, `TC-077`, `UAT-08` | Not started |
| `BR-030` | IT Support (and Super Admin) does not gain academic, finance or HR school decision authority automatically. | `MOD-01`, `MOD-12` | `AuthZ`, `Audit` | `SC-04`..`06`, `SR-09` | `TC-008` | Not started |
| `BR-031` | AI/OCR/rule checks may assist with document checks as advisory flags only, never final admission decisions (`C-16`). | `MOD-02`, `MOD-14` | `Domain`, `Workflow`, `Audit` | `P-9`, `INT-07`, `INT-08`, `C-16`, `D-26` | `TC-011`, `TC-062` | Not started |
| `BR-032` | Keleme cannot bypass authorisation, approval or publication workflows. | `MOD-14` | `AuthZ`, `Domain`, `DB` | `SC-25`..`SC-28`, `DBR-11` (`smis_readonly_ai`) | `TC-060`..`TC-063`, `TC-097`, `UAT-07` | Not started |
| `BR-033` | No public visitor may access private student, parent, staff or financial records. | `MOD-01`, `MOD-02`, `MOD-13` | `AuthZ`, `Domain` | `SC-04`, `SC-05`, `SC-24` | `TC-009`, `TC-053`, `TC-074` | Not started |
| `BR-034` | School policies and fees must be configurable rather than hard-coded. | `MOD-01`, `MOD-02`, `MOD-09`, `MOD-10`, `MOD-12`, `MOD-16` | `Config`, `Domain` | `system_config`, `fee_version`, `TBD-01`..`20` | `TC-040`, `TC-041`, `TC-093` | Not started |

---

## 3. Proposed Technical Invariant Rules (`PR-01` to `PR-06`)

> **Status:** Proposed Engineering Implementation Baseline (derived from Source Chapter 4/5 architectural guidance; supports `BR-001`..`BR-034` without assuming unconfirmed school policy).

| Proposed Rule ID | Rule Name | Engineering Specification | Supported Business Rules |
| :--- | :--- | :--- | :--- |
| `PR-01` | **Formal State-Transition Engine** | Centralise allowed `(from_state, event, actor_permission) -> to_state` maps for `Application`, `StudentEnrollment`, `Payment`, `MarkSubmission`, `Appointment`, `Announcement`, `Request`, and `AccountLifecycle`; reject illegal hops with `409 ERR-05`. | `BR-005`, `BR-018`..`021`, `BR-028` |
| `PR-02` | **Immutable Financial Ledger Events** | Record every payment state change in append-only `payment_event` alongside `payment`, `payment_allocation`, `refund`, and `adjustment`, prohibiting destructive balance edits. | `P-6`, `P-7`, `BR-007`, `BR-024`, `BR-025` |
| `PR-03` | **Scoped Idempotency Keys** | Require `Idempotency-Key` headers on application submission, payment initiation, invoice generation, and result publication; persist `(key_hash, actor_id, endpoint, request_hash, response_snapshot)` in `idempotency_key` (`TC-014`). | `BR-001`, `BR-007`, `NFR-INT-02` |
| `PR-04` | **Effective-Dated Policy & Fee Versioning** | Store `effective_from`, `effective_to`, `version_no`, and `approved_by_user_id` on `fee_version`, `curriculum`, and `appointment` so historical records bind to the exact policy version active when issued. | `BR-012`, `BR-021`, `BR-023`, `BR-034` |
| `PR-05` | **Versioned Immutable Published Results** | Snapshot published grades into `result_publication` (`version_no`, `is_current`) + immutable `published_result` rows (`IC-06`); approved post-publication corrections (`WF-16`) mint `version_no + 1` and archive prior snapshot metadata without deleting rows. | `P-8`, `P-10`, `BR-019`, `BR-020` |
| `PR-06` | **Strict Non-Deletion / Archival Guard** | Enforce `ON DELETE RESTRICT`, revoke SQL `DELETE` privileges from the runtime `smis_app` DB user on official tables (`SC-29`), and use explicit status/archival fields (`D-48`) instead of destructive deletion. | `P-10`, `BR-012`, `BR-024`, `BR-029` |
