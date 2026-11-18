# Official Actors Inventory & RBAC Authority Matrix

> **Source Authority:** MAFED Academy System Documentation — Section 2.1, Table 3.3, Table 7.5, Appendix Table A3.1 & Table A3.2  
> **Conflict Resolution Note (`C-01`):** Source passages variously mention 14, 15, or 16 actors depending on whether time-bounded appointments (`ACT-09`, `ACT-10`) and system services (`ACT-16`) are counted alongside base roles. The official baseline resolves to **16 distinct institutional actors (`ACT-01` to `ACT-16`)**, where `ACT-09` and `ACT-10` are modelled as dated, scoped `appointment` records on an existing `Teacher` (`ACT-08`) employee/user account (`BR-021`, `BR-022`), and `ACT-16` (`Keleme AI Chatbot`) is a non-human read-only system actor (`BR-032`).

---

## 1. Identity, Account, Role, Appointment, and Scope Model (`Table 3.3`, `P-1`..`P-4`)

MAFED Academy SMIS separates **who a human is** from **how they authenticate** and **which records they may act upon**:

```mermaid
flowchart LR
    P["person (Human Identity)"] --> UA["user_account (0..1 Login Account)"]
    P --> EMP["employee (Staff Employment)"]
    P --> STU["student (Permanent Student ID)"]
    P --> GRD["guardian (Parent/Guardian Profile)"]
    UA --> UR["user_role (Base RBAC Capabilities)"]
    EMP --> APPT["appointment (Dated Dept/Grade Leadership)"]
    EMP --> TA["teacher_assignment (Year/Section/Subject Scope)"]
    GRD --> PSL["parent_student_link (Verified Child + Category Flags)"]
    STU --> ENR["student_enrollment (Per-Year Grade/Stream/Section)"]
```

| Concept | Database Entity | Architectural Rule | Governing Principles / Rules |
| :--- | :--- | :--- | :--- |
| **Human Identity** | `person` | Stores legal name, contact details, and demographics once; exists before or without login credentials (e.g., applicant, invited guardian, candidate). | `P-1`, `D-44` |
| **Login Account** | `user_account` | Holds authentication state (`PendingActivation`, `Active`, `Locked`, `Suspended`, `Restricted`, `Archived`), Argon2id password hash, and session bindings. | `P-1`, `FR-001`, `SC-12` |
| **Base Role** | `role`, `user_role` | Grants baseline capability codes (e.g., `marks.submit`, `payment.verify`), **never** blanket access to all rows in a table. | `P-2`, `FR-002`, `SC-05` |
| **Leadership Appointment** | `appointment` | Time-bounded (`start_date`..`end_date`), scoped (`department_id` or `grade_id`) grant for `ACT-09` or `ACT-10` approved by `ACT-03` without creating a second `employee` or `user_account`. | `P-2`, `BR-021`, `BR-022`, `IC-11` |
| **Teaching Scope** | `teacher_assignment` | Restricts `ACT-08` read/write operations to assigned `(academic_year_id, section_id, subject_id)` rosters only. | `BR-017`, `SC-07`, `SC-08` |
| **Verified Family Link** | `parent_student_link` | Requires `verification_status = 'Verified'` plus explicit boolean category flags (`academic_access`, `financial_access`, `notification_access`). Student ID alone grants zero access. | `P-4`, `BR-013`, `BR-014`, `IC-03`, `IC-04` |

---

## 2. Complete 16 Official Actors Register (`ACT-01` to `ACT-16`, `Table A3.1`)

| Actor ID | Official Actor Name | Account Classification | Authorised Responsibilities | Explicit Authority Boundaries & Prohibitions | Primary Modules |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `ACT-01` | **Super Admin** | Privileged system account | Global technical configuration, role-permission administration, security monitoring, backup/restore execution, audit log oversight & range export, escalated IT security handling. | **No school-policy or domain authority (`BR-030`):** Cannot approve admissions, alter marks, publish results, verify/modify payments, approve fees, or edit HR/employment records. Every action is logged (`BR-029`). | `MOD-01`, `MOD-12`, `MOD-15`, `MOD-16` |
| `ACT-02` | **Admin** | Staff account with assigned permissions | Operational master-data maintenance within assigned scope: academic structure (`academic_year`, `grade`, `stream`, `section`, `subject`, `classroom`), timetable building (`UC-20`), school announcements (`UC-36`). | Cannot approve admissions, issue Student IDs, approve or publish results, verify or alter financial records, or override school policy (`C-09`). | `MOD-06`, `MOD-12`, `MOD-13`, `MOD-15` |
| `ACT-03` | **School Director** | School leadership account | Institutional policy governance, fee-version approval (`BR-023`), admission campaign policy approval (`C-23`), academic calendar approval, Department Head & Head of Grade appointments (`BR-021`), teacher hiring approval (`UC-40`). | Does not silently edit operational records or record raw cash/payment transactions directly; acts through formal recorded approvals (`BR-028`, `BR-029`). | `MOD-02`, `MOD-06`, `MOD-07`, `MOD-10`, `MOD-11`, `MOD-12`, `MOD-15` |
| `ACT-04` | **Registrar** | Official records staff account | Official student records, permanent `Student ID` issuance (`BR-002`), official enrollment confirmation (`UC-13`), transfer history verification (`BR-010`), seat reservation & offer issuance, guardian link verification (`WF-08`), final result package verification & official publication (`BR-019`), official transcripts/documents (`FR-023`). | Must not modify financial ledger transactions, verify fees, or alter staff employment/payroll records. Cannot publish results lacking Dept Head and Head of Grade approvals (`TC-039`). | `MOD-02`, `MOD-03`, `MOD-05`, `MOD-09`, `MOD-15`, `MOD-16` |
| `ACT-05` | **Admission Officer** | Admissions staff account | Admission campaign operation (`C-23`), applicant queue triage, uploaded document authenticity review (`P-9`), eligibility assessment, fraud-flag review, and admission outcome recommendation (`WF-01`, `WF-02`). | Cannot generate permanent `Student ID`s, cannot confirm official enrollment (`BR-005`), cannot verify payments, and must treat automated OCR/rule checks strictly as advisory flags (`BR-031`). | `MOD-02`, `MOD-13`, `MOD-15` |
| `ACT-06` | **HR Officer** | HR staff account | Vacancy publication, candidate screening & interview coordination (`WF-05`), `employee` master records, employment contracts, leave administration (`UC-39`), staff onboarding initiation, HR operational reports. | Final teacher hiring decision belongs exclusively to `ACT-03` (`BR-021`, `TC-025`); cannot grant privileged system roles or edit student academic/financial data. | `MOD-07`, `MOD-11`, `MOD-15` |
| `ACT-07` | **Accountant** | Finance staff account | Fee structure proposals (`WF-14`), invoice & payment-period generation (`UC-30`), payment evidence/callback verification (`BR-007`), obligation allocation (`UC-32`), receipt issuance, authorised refunds/adjustments (`BR-025`), reconciliation & finance reports. | Cannot mark any payment verified without valid provider callback or recorded payment evidence (`P-6`); cannot activate fee changes without `ACT-03` approval (`BR-023`, `TC-040`); cannot delete transactions (`BR-024`). | `MOD-02`, `MOD-10`, `MOD-15` |
| `ACT-08` | **Teacher** | Employee user account | Teaching assigned classes/subjects, recording daily/period attendance (`UC-21`), uploading teaching materials, publishing assignments & grading submissions (`WF-12`), configuring/entering assessment marks & submitting for approval (`UC-24`). | Strictly scoped to active `teacher_assignment` classes/subjects/students (`BR-017`, `TC-005`); cannot approve own marks (`BR-018`), cannot publish results, and cannot delete recorded attendance (`IC-14`). | `MOD-07`, `MOD-08`, `MOD-09`, `MOD-13`, `MOD-15` |
| `ACT-09` | **Department Head** | Teacher with active dated `appointment` (`BR-021`, `BR-022`) | Reviewing and approving/returning teacher-submitted subject marks within appointed department (`UC-25`), proposing/managing department teacher-subject assignments (`UC-19`), departmental academic coverage oversight. | Scope strictly bounded to appointed `department_id` and active appointment dates (`TC-027`); **cannot approve own submitted marks** (`BR-018`, `IC-05`, `TC-037`). | `MOD-07`, `MOD-08`, `MOD-09`, `MOD-15` |
| `ACT-10` | **Head of Grade** | Teacher with active dated `appointment` (`BR-021`, `BR-022`) | Grade-wide academic coordination, attendance/syllabus coverage monitoring, Grade 10->11 stream review participation, and second-tier grade result package approval/return (`UC-26`, `TBD-14`). | Scope strictly bounded to appointed `grade_id` (or section per `C-13`/`TBD-14`) and active appointment dates (`TC-007`); **cannot approve own submitted marks** (`BR-018`, `SC-06`). | `MOD-07`, `MOD-08`, `MOD-09`, `MOD-15` |
| `ACT-11` | **Student** | Student portal account (post-enrollment `BR-015`) | Viewing own profile, timetable, attendance, teaching materials, assignments, **published** results only (`TC-035`, `TC-036`), fee balances/receipts, digital ID (`FR-023`); submitting assignments (`UC-23`), absence explanations (`UC-22`), stream preferences (`WF-04`), and formal requests (`UC-37`). | Cannot edit official identity, enrollment status, attendance records, or marks (`BR-016`); zero visibility into other students' submissions or records (`SC-08`, `TC-033`). | `MOD-03`, `MOD-04`, `MOD-08`, `MOD-09`, `MOD-10`, `MOD-13`, `MOD-14`, `MOD-16` |
| `ACT-12` | **Parent / Guardian** | Parent portal account | Viewing linked children's dashboards via verified child switcher (`UC-35`), gated per child by `academic_access`, `financial_access`, and `notification_access` (`BR-014`); initiating payments (`UC-31`), submitting absence explanations (`UC-22`), requests/complaints (`UC-37`), and linking requests (`UC-15`). | Zero access from `Student ID` alone (`BR-014`, `TC-006`, `TC-021`); revoked/pending links immediately hide child data (`TC-050`); category flags block unauthorized tabs (`TC-023`). | `MOD-05`, `MOD-08`, `MOD-09`, `MOD-10`, `MOD-13`, `MOD-14` |
| `ACT-13` | **Public Visitor / Applicant** | Unauthenticated visitor or applicant account | Viewing public school profile, academic programmes, and published admission campaigns (`UC-04`); creating applicant account, saving/submitting admission applications (`UC-05`), uploading required documents, paying application fee, tracking status, responding to offers (`UC-09`). | Not an enrolled student (`P-5`, `TC-013`); zero access to internal announcements (`TC-009`) or private student, parent, staff, or financial data (`BR-033`). | `MOD-02`, `MOD-13`, `MOD-14` |
| `ACT-14` | **IT Support Officer** | Technical support account | Managing support ticket queue (`UC-42`), diagnosing account/device issues, triggering self-service activation/recovery link resends, logging operational incidents, escalating security events to `ACT-01`. | **Zero academic, finance, or HR edit authority (`BR-030`, `TC-008`)**; **never views, sets, or resets plaintext passwords (`SR-09`)**. | `MOD-01`, `MOD-12`, `MOD-16` |
| `ACT-15` | **School Board / Management Committee** | Governance member / controlled meeting role | Reviewing designated governance case packs (`UC-43`), recording high-level governance decisions, approving/reviewing policy-gated account restrictions and appeals (`WF-10`, `UC-48`, `TBD-15`). | Access strictly restricted to records explicitly attached to an assigned governance review pack (`SC-07`, `TC-059`); powers require formal school policy configuration (`TBD-15`, `C-09`, `C-24`). | `MOD-12`, `MOD-15` |
| `ACT-16` | **Keleme AI Chatbot** | Non-human system service / AI interface | Answering public, role-specific, and authorised personal queries (`UC-44`, `WF-11`) grounded strictly in approved `knowledge_chunk` sources and read-only backend services checked against the caller's session permissions; guiding portal navigation; escalating unconfirmed policy queries to the responsible school office (`ERR-13`). | **Not a human decision-maker (`BR-031`, `BR-032`):** Read-only execution context (`SC-27`); cannot create, update, approve, submit, or delete any domain record (`TC-062`), cannot disclose another person's data (`TC-060`), and cannot invent unapproved rules (`TC-061`). | `MOD-14` |

---

## 3. Additional External & Ad Hoc Participants (`Table A3.2`)

These participants interact with institutional workflows without holding a standalone permanent internal actor ID outside `ACT-01`..`ACT-16`:

| Participant | Nature | Workflow Touchpoints | System Boundary & Controls |
| :--- | :--- | :--- | :--- |
| **Recruitment Committee** | Ad hoc internal evaluation panel | `WF-05` (`UC-17`): Conducts candidate interviews and records structured `evaluation` scores. | Members authenticate via their existing staff `user_account` with scoped interview-panel assignment; hiring approval still requires `ACT-03` (`BR-021`). |
| **Previous School** | External educational institution | `WF-02` (`UC-10`, `INT-10`): Issues transcripts/transfer clearance verified during transfer admission (`TBD-07`). | External party; records enter SMIS via applicant upload + `ACT-04`/`ACT-05` formal `transfer_record` verification (`BR-010`, `TC-016`). |
| **Payment Providers / Banks** | External financial gateways (Telebirr `INT-04`, CBE Birr `INT-05`, Banks `INT-06`) | `WF-07` (`UC-31`, `UC-32`): Send signed asynchronous payment callbacks or issue bank deposit references (`TBD-16`). | Machine-to-machine webhook endpoint isolated behind HMAC signature check (`SC-14`), timestamp replay guard (`SC-15`), idempotency (`SC-16`), and quarantine (`SC-18`). |
| **Parent Without Account** | Prospective / unlinked guardian | `WF-01`, `WF-08` (`UC-15`, `TBD-10`, `D-33`): Contact details captured on student enrollment; invited via email/SMS or assisted Registrar verification. | Holds zero system access until `user_account` is activated (`FR-001`) AND `parent_student_link` reaches `Verified` (`BR-014`). |

---

## 4. Full 16-Actor RBAC & Scope Authority Matrix (`Table 7.5`)

**Legend:**
- `C/W` = Create / Write (within authorised scope)
- `R` = Read (global for role domain)
- `R(S)` = Read strictly scoped (own record, assigned class/dept/grade, verified child + category flag, or review pack)
- `W(S)` = Write / Submit strictly scoped (own record or assigned class/dept/grade)
- `APP` = Formal Workflow Approve / Return (`approver != submitter` enforced where applicable)
- `PUB` = Official Publication authority
- `VER` = Formal Officer Verification authority
- `—` = Denied by default (`SC-05`; returns `403 ERR-03` or uniform `404 ERR-04` per `SC-08`)

| Capability / Domain Resource | ACT-01 Super Admin | ACT-02 Admin | ACT-03 Director | ACT-04 Registrar | ACT-05 Admission | ACT-06 HR | ACT-07 Accountant | ACT-08 Teacher | ACT-09 Dept Head | ACT-10 Grade Head | ACT-11 Student | ACT-12 Parent | ACT-13 Visitor/App | ACT-14 IT Support | ACT-15 Board | ACT-16 Keleme AI |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **System Config, Roles & Backups (`MOD-01`, `MOD-16`)** | `C/W` | — | `R` | — | — | — | — | — | — | — | — | — | — | `R(S)` | — | — |
| **IT Support Tickets & Recovery Resend (`MOD-12`)** | `R/W` | — | — | — | — | — | — | `W(S)` | `W(S)` | `W(S)` | `W(S)` | `W(S)` | — | `C/W` | — | — |
| **Public School & Campaign Info (`MOD-02`, `FR-003`)** | `R` | `C/W` | `APP` | `R` | `R/W` | `R` | `R` | `R` | `R` | `R` | `R` | `R` | `R` | `R` | `R` | `R` |
| **Admission Applications & Docs (`MOD-02`, `WF-01`)** | — | — | `R/APP` | `R/VER` | `R/VER` | — | `R(S)` | — | — | — | — | `W(S)` | `W(S)` | — | — | — |
| **Permanent Student ID & Official Enrollment (`MOD-03`)** | — | `R(S)` | `R` | `C/W/VER` | `R(S)` | — | `R(S)` | `R(S)` | `R(S)` | `R(S)` | `R(S)` | `R(S)` | — | — | `R(S)` | `R(S)`* |
| **Parent-Student Link Verification (`MOD-05`, `WF-08`)** | — | — | `R` | `VER/W` | — | — | — | — | — | — | `R(S)` | `W(S)` | — | — | — | — |
| **Academic Structure & Timetable (`MOD-06`)** | — | `C/W` | `APP` | `R` | `R` | — | — | `R(S)` | `R(S)` | `R(S)` | `R(S)` | `R(S)` | — | — | — | `R(S)`* |
| **Staff Recruitment & Employee Records (`MOD-07`, `MOD-11`)** | — | — | `APP` | — | — | `C/W` | `R(S)` | `R(S)` | `R(S)` | `R(S)` | — | — | `W(S)` | — | `R(S)` | — |
| **Leadership Appointments (`MOD-07`, `WF-13`)** | — | `R` | `C/APP` | `R` | — | `R/W` | — | `R(S)` | `R(S)` | `R(S)` | — | — | — | — | `R` | — |
| **Teacher Subject Assignments (`MOD-07`, `UC-19`)** | — | `C/W` | `APP` | `R` | — | `R` | — | `R(S)` | `W(S)` | `R(S)` | — | — | — | — | — | — |
| **Attendance & Corrections (`MOD-08`, `WF-09`)** | — | `R(S)` | `R` | `R/VER` | — | — | — | `W(S)` | `R(S)` | `R(S)/APP` | `R(S)/W(S)` | `R(S)/W(S)` | — | — | — | `R(S)`* |
| **Assignments, Submissions & Feedback (`MOD-08`, `WF-12`)** | — | — | `R` | — | — | — | — | `W(S)` | `R(S)` | `R(S)` | `W(S)` | `R(S)` | — | — | — | `R(S)`* |
| **Marks Entry & Submission (`MOD-09`, `UC-24`)** | — | — | — | — | — | — | — | `W(S)` | `W(S)`† | `W(S)`† | — | — | — | — | — | — |
| **Subject Mark Approval (`MOD-09`, `UC-25`)** | — | — | `R` | `R` | — | — | — | — | `APP`‡ | — | — | — | — | — | — | — |
| **Grade Result Package Approval (`MOD-09`, `UC-26`)** | — | — | `R` | `R` | — | — | — | — | — | `APP`‡ | — | — | — | — | — | — |
| **Official Result Publication & Correction (`MOD-09`, `UC-27`)** | — | — | `APP`§ | `PUB` | — | — | — | `R(S)` | `R(S)` | `R(S)` | `R(S)` | `R(S)` | — | — | — | `R(S)`* |
| **Fee Version Proposal & Approval (`MOD-10`, `WF-14`)** | — | — | `APP` | `R` | — | — | `C/W` | — | — | — | `R(S)` | `R(S)` | `R(S)` | — | `R` | `R(S)`* |
| **Invoices, Payment Verification & Receipts (`MOD-10`, `WF-07`)** | — | — | `R/APP`‖ | `R(S)` | `R(S)` | — | `C/VER/W` | — | — | — | `R(S)` | `R(S)/W(S)` | `W(S)` | — | — | `R(S)`* |
| **Announcements, Requests & Messaging (`MOD-13`)** | `R` | `C/PUB` | `C/APP/PUB` | `R/W(S)` | `R/W(S)` | `R/W(S)` | `R/W(S)` | `R/W(S)` | `R/W(S)` | `R/W(S)` | `R/W(S)` | `R/W(S)` | `R` | `R/W(S)` | `R(S)` | `R(S)`* |
| **Governance Packs & Account Restrictions (`MOD-12`, `WF-10`)** | `W`¶ | — | `C/APP` | `R(S)` | — | — | — | — | — | — | `R(S)` | `R(S)` | — | — | `R(S)/APP` | — |
| **Audit Log Inspection (`MOD-16`, `FR-024`)** | `R` | — | `R(S)` | — | — | — | — | — | — | — | — | — | — | `R(S)` | `R(S)` | — |

**Matrix Footnotes:**
- `*` `ACT-16` (`Keleme AI Chatbot`) never holds independent data rights; it executes read-only tool calls strictly bound to the authenticated human caller's verified role and record scope (`SC-25`..`SC-28`), and never performs writes (`BR-032`).
- `†` `ACT-09` and `ACT-10` enter marks only in their underlying `ACT-08` (`Teacher`) capacity for classes they personally teach.
- `‡` Separation-of-duties rule (`BR-018`, `SC-06`, `IC-05`): `approver_user_id != submitter_user_id` is enforced in both service logic and PostgreSQL trigger; an alternate approver policy applies (`TBD-12`) when a Department Head or Head of Grade teaches a class in their own scope.
- `§` Post-publication result correction authority is configurable pending `TBD-13` (`Director` + `Registrar` dual control baseline).
- `‖` Sensitive refunds/adjustments above configurable thresholds require dual authorisation (`BR-025`, `D-55`).
- `¶` Technical execution of account restriction requires a recorded governance/policy decision (`WF-10`, `TC-058`, `TBD-15`).
