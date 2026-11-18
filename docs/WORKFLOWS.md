# Institutional Workflows (`WF-01` to `WF-18`) & Formal State Machines

> **Source Authority:** MAFED Academy System Documentation — Chapter 16 (Sections 16.1–16.8), Chapters 4–13, Appendix Table A5.1  
> **State Engine Contract (`PR-01`, `BR-028`):** Every status mutation on a stateful entity passes through a deterministic state-transition guard verifying `(current_state, transition_action, caller_role_and_scope, domain_preconditions)`. Illegal transitions fail with HTTP `409` (`ERR-05`).

---

## 1. Master Register of 18 Institutional Workflows (`WF-01` to `WF-18`, `Table A5.1`)

| Workflow ID | Official Workflow Name | Source Sections | Participating Actors | State Progression & Critical Gate Conditions | Governing Rules / Decisions |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `WF-01` | **Admission to student portal** | 4.3, 16.1 | `ACT-13`, `ACT-05`, `ACT-07`, `ACT-04`, `ACT-03` | `Draft` -> `Submitted` -> `DocumentsIncomplete` / `UnderReview` -> `FeePending` -> `ReadyForDecision` (gated by verified docs & verified app fee `BR-008`) -> `Accepted` / `Rejected` / `WaitingList` -> `OfferIssued` (`seat_reservation` `IC-10`) -> `OfferAccepted` / `OfferDeclined` / `OfferExpired` -> `Enrolled` (gated by verified minimum enrollment payment `TBD-05` + `ACT-04` confirmation -> mints `Student ID` `BR-002` + `ACT-11` activation `BR-015`) or `Withdrawn`. | `BR-001`, `BR-002`, `BR-005`, `BR-008`, `BR-009`, `BR-015`, `BR-031`, `TBD-02`..`05`, `C-21`, `C-25` |
| `WF-02` | **Transfer admission** | 4.4 | `ACT-13`, `ACT-05`, `ACT-04`, Previous school (`INT-10`) | Grades 10–12 baseline (Grade 9 configurable pending `TBD-01`/`C-02`). Follows `WF-01` plus mandatory `transfer_record` verification (`BR-010`) and grade/stream `seat_capacity` check before `Enrolled`. | `BR-009`, `BR-010`, `TBD-01`, `TBD-07`, `C-02` |
| `WF-03` | **Returning-student registration** | 4.5 | `ACT-11`, `ACT-12`, `ACT-04`, `ACT-07` | Verifies identity before exposing any private student data -> checks promotion status (`TBD-09`) and configurable unpaid-obligation policy (`C-18`) -> reuses permanent `student_code` (`BR-003`) -> creates new academic-year `student_enrollment` (`BR-004`, `IC-02`). | `BR-003`, `BR-004`, `BR-012`, `TBD-09`, `C-18` |
| `WF-04` | **Grade 10 to Grade 11 stream placement** | 4.6 | `ACT-11`, `ACT-09`, `ACT-10`, `ACT-04`, `ACT-03` | Internal progression (`BR-011`, no external `application`) -> student submits ranked `stream_preference` (`Natural Science` / `Social Science`) -> academic & management review against configurable eligibility/ranking/capacity (`TBD-08`, `C-19`) -> `ACT-04` assigns Grade 11 `stream_id` & `section_id`. | `BR-011`, `BR-012`, `TBD-08`, `C-19` |
| `WF-05` | **Recruitment to teaching assignment** | 7.2, 16.2 | `ACT-13` (Candidate), `ACT-06`, Recruitment Committee, `ACT-03`, `ACT-09` | `Submitted` -> `UnderReview` -> `Shortlisted` / `Rejected` -> `InterviewScheduled` -> `InterviewCompleted` -> `AssessmentPending` -> `Selected` -> `ACT-03` `hiring_decision` approval (`BR-021`) -> `OfferIssued` -> `OfferAccepted` / `OfferDeclined` -> `Hired` -> mints `Employee ID` + single `user_account` (`P-1`) + `teacher_assignment`. | `P-1`, `BR-021`, `FR-009`, `FR-010` |
| `WF-06` | **Teaching to published result** | 7.5, 16.3 | `ACT-08`, `ACT-09`, `ACT-10`, `ACT-04`, `ACT-11`, `ACT-12` | `Draft` (working `student_mark`) -> `Submitted` (`ACT-08`) -> `ReturnedToTeacher` / `SubjectApproved` (`ACT-09`, `approver != submitter` `IC-05`) -> `ReturnedToDeptHead` / `GradeApproved` (`ACT-10`, `approver != submitter` `SC-06`, `TBD-14`) -> `Published` (`ACT-04` creates immutable `published_result` `IC-06` + `EV-06` notifications). | `P-8`, `BR-018`, `BR-019`, `IC-05`, `IC-06`, `TBD-12`, `TBD-14`, `C-13` |
| `WF-07` | **Monthly fee and payment** | 8.4, 16.4 | `ACT-12`, `ACT-13`, `INT-04`..`06`, `ACT-07`, `ACT-03` | `Initiated` -> `Pending` (zero balance change `BR-007`) -> `Confirmed` / `Failed` / `Timeout` / `Duplicate` -> `Verified` (signed callback `SC-14`..`16` and/or `ACT-07` evidence check `D-23`) -> `Allocated` (`1..N` `monthly_obligation` rows `IC-08`, `IC-09`) -> `Receipted` (`IC-13`) -> `Reversed` / `Refunded` (separate ledger records `BR-024`, `BR-025`). Flagged TBR (`C-06`). | `P-6`, `P-7`, `BR-007`, `BR-024`..`027`, `IC-07`..`09`, `IC-13`, `C-05`, `C-06`, `TBD-16`, `D-23`, `D-55` |
| `WF-08` | **Parent account linking** | 6.2, 16.5 | `ACT-12`, `ACT-04` | `Pending` (zero child access; `Student ID` alone never links `BR-014`) -> `ACT-04` identity & relationship verification -> `Verified` (enabling granular `academic_access`, `financial_access`, `notification_access` `IC-04`) / `Rejected` -> `Revoked` (immediate access cut-off). | `P-4`, `BR-013`, `BR-014`, `IC-03`, `IC-04`, `TBD-10`, `D-33` |
| `WF-09` | **Absence explanation and attendance correction** | 5.7, 16.6 | `ACT-08`, `ACT-11`, `ACT-12`, `ACT-04`, `ACT-10` | `ACT-08` records one of 6 statuses (`Present`, `Absent-Unexcused`, `Absent-Excused`, `Late`, `Partial-Day`, `Pending Review`) -> `ACT-11`/`ACT-12` submits `absence_explanation` (+ optional scanned file) -> authorised reviewer approves -> appends `attendance_correction` row with reason without deleting original `attendance_record` (`IC-14`). | `P-10`, `FR-011`, `BR-029`, `IC-14` |
| `WF-10` | **Account restriction and restoration** | 13.1, 16.7 | `ACT-03`, `ACT-15`, `ACT-01`, Account holder | Policy trigger & reason recorded -> `ACT-15`/policy review (`TBD-15`, `C-10`) -> recorded `governance_decision` -> `account_restriction` applied, account state `Restricted`, active sessions revoked (`EV-13`) -> holder notified -> `restriction_review` appeal -> restoration to `Active` preserving full history. | `FR-021`, `BR-028`, `BR-029`, `SC-09`, `TBD-15`, `C-10` |
| `WF-11` | **Keleme personalised answer** | 11.5, 16.8 | `ACT-01`..`ACT-15` -> `ACT-16` | Authenticate caller -> classify prompt (`public`, `role-specific`, `personal`) -> enforce backend RBAC & scope (`SC-25`) -> retrieve `Approved` `knowledge_chunk` items (`SC-26`) + authorised read-only DTOs (`SC-27`) -> generate grounded answer -> run output PII/policy leak validator (`SC-28`) -> return answer with source refs or escalate (`ERR-13`) to school office. | `FR-022`, `BR-031`, `BR-032`, `SC-25`..`28`, `SC-34`, `TBD-18` |
| `WF-12` | **Assignment creation, submission and feedback** | 5.8, 7.4 | `ACT-08`, `ACT-11`, `ACT-12` | `ACT-08` drafts & publishes `assignment` with due timestamp -> `ACT-11` uploads scanned `submission_file` creating versioned `assignment_submission` (`version_no = 1..N`, server timestamp, automatic `is_late` flag `D-25`) -> `ACT-08` records score & `feedback` -> visible to student & verified `academic_access` parent. | `FR-012`, `BR-016`, `BR-017`, `SC-22`..`24`, `D-25` |
| `WF-13` | **Leadership appointment and termination** | 7.1, 9.4 | `ACT-03`, `ACT-06`, `ACT-08` (`ACT-09`/`ACT-10`) | `Proposed` -> `ACT-03` decision -> `Active` (scoped to `department_id` or `grade_id`, `end_date >= start_date` `IC-11`) / `Rejected` -> `Suspended` -> `Ended` / `Revoked`. Reuses single `employee` & `user_account` (`BR-022`); ending immediately drops approval scope while preserving `Teacher` role. | `P-2`, `BR-021`, `BR-022`, `IC-11`, `TBD-11`, `TBD-12` |
| `WF-14` | **Fee version approval and activation** | 8.4, 10.3 | `ACT-07`, `ACT-03` | `ACT-07` drafts `Proposed` `fee_version` (`ETB` items + configurable `period_count`, default 10 `BR-026`) -> `ACT-03` returns (`Returned`) or approves (`Approved` -> `Active` on `effective_from` `BR-023`) -> `ACT-07` generates prospective `invoice` & `monthly_obligation` rows (`IC-12`) leaving prior invoices untouched (`BR-024`). | `BR-006`, `BR-023`, `BR-024`, `BR-026`, `BR-027`, `IC-12`, `C-09`, `C-12`, `D-46` |
| `WF-15` | **Announcement creation, review and publication** | 12.2 | `ACT-02`, `ACT-03`, `MOD-13` Worker | `Draft` (zero notifications `TC-052`) -> `PendingApproval` / `Scheduled` -> `Published` (dispatches audience-scoped `EV-11` notifications) -> `Expired` / `Withdrawn`. | `FR-003`, `FR-018`, `BR-033`, `SC-19` |
| `WF-16` | **Post-publication result correction** | 7.5 | `ACT-08`/`ACT-09`/`ACT-04`, Approver (`TBD-13`), `ACT-04` | `CorrectionRequested` with mandatory reason & evidence -> authorised review (`Approved` / `Rejected` per `TBD-13`) -> `ACT-04` publishes `result_publication` (`version_no + 1`) + new immutable `published_result` rows while retaining all prior versions (`IC-06`, `PR-05`). | `P-10`, `BR-020`, `IC-06`, `PR-05`, `TBD-13` |
| `WF-17` | **Request and complaint lifecycle** | 12.3 | `ACT-11`, `ACT-12`, `ACT-08`, Assigned staff | `Submitted` -> `UnderReview` -> `AwaitingInformation` (returns to `UnderReview` on reply) -> `Approved` / `Rejected` / `Assigned` -> `InProgress` -> `Completed` -> `Closed` (with owner, priority, SLA due date, escalation flag, and closure reason). | `FR-018`, `BR-028`, `BR-029` |
| `WF-18` | **Student lifecycle transitions** | 5.2, Ch 13 | `ACT-04`, `ACT-03` | Academic-year `student_enrollment` transitions: `Pending` -> `Active` -> `Repeating` / `Completed` (promoted or Grade 12 graduated) / `TransferredOut` / `Withdrawn`, preserving permanent `student_code` (`IC-01`), revoking active digital ID when leaving `Active` (`TC-064`), and never overwriting past years (`BR-012`). | `P-3`, `P-10`, `BR-002`..`004`, `BR-012`, `FR-006`, `FR-023` |

---

## 2. Formal State Machine Diagrams (`PR-01`)

### 2.1 `Application` Lifecycle (`WF-01`, `WF-02`, `C-25`)

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Submitted : Applicant submits (Idempotency-Key, BR-001)
    Draft --> Withdrawn : Applicant cancels
    Submitted --> DocumentsIncomplete : Missing/rejected document
    Submitted --> UnderReview : Required uploads present
    DocumentsIncomplete --> UnderReview : Applicant re-uploads
    UnderReview --> DocumentsIncomplete : Officer rejects document
    UnderReview --> FeePending : Docs verified, app fee unverified (TBD-03)
    UnderReview --> ReadyForDecision : Docs verified & no/verified app fee (BR-008)
    FeePending --> ReadyForDecision : App fee Verified (BR-007)
    ReadyForDecision --> Accepted : Authorised decision (TBD-02)
    ReadyForDecision --> WaitingList : Capacity full / waitlisted
    ReadyForDecision --> Rejected : Rejected with mandatory reason
    WaitingList --> Accepted : Seat opens within capacity (IC-10)
    Accepted --> OfferIssued : Registrar reserves seat & issues offer
    OfferIssued --> OfferAccepted : Applicant accepts before deadline
    OfferIssued --> OfferDeclined : Applicant declines (releases seat)
    OfferIssued --> OfferExpired : Deadline passes (releases seat)
    OfferAccepted --> Enrolled : Registrar confirms min fee (TBD-05) & enrollment (BR-002)
    Submitted --> Withdrawn : Applicant withdraws
    OfferAccepted --> Withdrawn : Applicant withdraws (releases seat)
```

### 2.2 `StudentEnrollment` Lifecycle (`WF-03`, `WF-04`, `WF-18`)

```mermaid
stateDiagram-v2
    [*] --> Pending : Created via WF-01 / WF-03 / WF-04 (IC-02)
    Pending --> Active : Registrar activates academic-year enrollment
    Active --> Completed : Promoted or Grade 12 Graduated (TBD-09)
    Active --> Repeating : Retained in same grade next year (TBD-09)
    Active --> TransferredOut : Official transfer clearance issued
    Active --> Withdrawn : Formal withdrawal recorded
    Pending --> Withdrawn : Cancelled prior to attendance
```

### 2.3 `Payment` Lifecycle (`WF-07`, `BR-007`)

```mermaid
stateDiagram-v2
    [*] --> Initiated : Payer starts payment (Idempotency-Key)
    Initiated --> Pending : Awaiting gateway callback or evidence (0 balance impact)
    Pending --> Failed : Gateway rejects
    Pending --> Timeout : Expiry window elapses
    Pending --> Duplicate : Duplicate reference detected (IC-07)
    Pending --> Confirmed : Valid HMAC callback received (SC-14..16)
    Pending --> Verified : Accountant verifies payment evidence (D-23)
    Confirmed --> Verified : Auto-verified or Accountant-confirmed (D-23, C-05)
    Verified --> Allocated : Row-locked obligation allocation (IC-08, IC-09)
    Allocated --> Receipted : Unique receipt issued (IC-13)
    Verified --> Reversed : Authorised reversal entry (BR-024, BR-025)
    Receipted --> Refunded : Separate authorised refund record (BR-024, D-55)
```

### 2.4 `MarkSubmission` & Result Publication Lifecycle (`WF-06`, `WF-16`)

```mermaid
stateDiagram-v2
    [*] --> Draft : Teacher enters student_mark (hidden from students)
    Draft --> Submitted : Teacher submits package (EV-05)
    Submitted --> ReturnedToTeacher : Dept Head returns with reason
    ReturnedToTeacher --> Submitted : Teacher revises & resubmits
    Submitted --> SubjectApproved : Dept Head approves (approver != submitter, IC-05)
    SubjectApproved --> ReturnedToDeptHead : Head of Grade returns with reason
    ReturnedToDeptHead --> ReturnedToTeacher : Dept Head returns to Teacher
    ReturnedToDeptHead --> SubjectApproved : Dept Head re-approves
    SubjectApproved --> GradeApproved : Head of Grade approves (approver != submitter, SC-06)
    GradeApproved --> Published : Registrar publishes immutable v1 snapshot (IC-06)
    Published --> CorrectionRequested : Formal post-publication request (BR-020)
    CorrectionRequested --> Published : Approved -> mints immutable v(N+1) retaining v(1..N)
```

### 2.5 Leadership `Appointment` Lifecycle (`WF-13`, `BR-021`, `BR-022`)

```mermaid
stateDiagram-v2
    [*] --> Proposed : HR / Director drafts Dept Head or Head of Grade scope
    Proposed --> Active : School Director approves (end_date >= start_date, IC-11)
    Proposed --> Rejected : School Director declines
    Active --> Suspended : Temporary pause recorded by Director
    Suspended --> Active : Reinstated within term dates
    Active --> Ended : Scheduled end_date reached or completed
    Active --> Revoked : Early termination by Director (revokes approval scope immediately)
    Suspended --> Revoked : Terminated by Director
```

### 2.6 `Request` / Complaint Lifecycle (`WF-17`, `FR-018`)

```mermaid
stateDiagram-v2
    [*] --> Submitted : Actor submits request/complaint
    Submitted --> UnderReview : Triage officer opens item
    UnderReview --> AwaitingInformation : Officer requests clarification
    AwaitingInformation --> UnderReview : Submitter provides info
    UnderReview --> Rejected : Closed as invalid/declined with reason
    UnderReview --> Approved : Direct approval granted
    UnderReview --> Assigned : Routed to responsible owner with due date
    Assigned --> InProgress : Owner begins resolution
    Approved --> InProgress : Fulfilment started
    InProgress --> Completed : Resolution delivered
    Completed --> Closed : Verified & closed with closure reason
    Rejected --> Closed : Formal closure recorded
```

### 2.7 `AccountLifecycle` (`FR-001`, `FR-020`, `WF-10`)

```mermaid
stateDiagram-v2
    [*] --> PendingActivation : Account provisioned (activation_token issued)
    PendingActivation --> Active : User sets own Argon2id password (UC-01, BR-015)
    Active --> Locked : Rate-limit / failed login threshold reached (SC-02)
    Locked --> Active : Lockout cooldown expires or self-service password reset
    Active --> Suspended : Super Admin security suspension with reason (EV-13, TC-057)
    Suspended --> Active : Security clearance & restoration recorded
    Active --> Restricted : Governance decision applied (WF-10, EV-13, TC-058)
    Restricted --> Active : Appeal / restriction_review approved (preserves history)
    Active --> Archived : Lifecycle exit / retention archival (PR-06, never deleted)
```
