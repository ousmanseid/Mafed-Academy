# Role-Scoped Reporting, Analytics & Dashboard Register (`FR-025`, `MOD-15`)

> **Source Authority:** MAFED Academy System Documentation — Chapter 15 (Reporting & Analytics), Section 6.4 (`Table 6.6`), Stitch Reference `docs/design-references/stitch-super-admin-console.jpg`  
> **Phase 1 Implementation Status:** `Not started` across all dashboard endpoints and export generators.

---

## 1. Universal Reporting & Export Governance Rules (`FR-025`)

Every dashboard summary card, analytical chart, and downloadable export in MAFED Academy SMIS enforces five non-negotiable rules:
1. **Mandatory Query-Level Scope Filtering (`SC-07`, `BR-017`, `BR-014`):** Reports apply the exact same `MOD-01` scope predicates as transactional screens. For example, a `Teacher` (`ACT-08`) exporting a class roster or mark sheet receives **only** students enrolled in their active `teacher_assignment` sections (`TC-068`).
2. **Authoritative Server Generation Timestamp (`AC-FR-025-02`, `TC-069`):** Every dashboard API response, `report_snapshot` row, CSV header block, and PDF footer stamps `generated_at` in ISO-8601 `UTC` alongside formatted `Africa/Addis_Ababa` local time and the active `academic_year` / `term` filter.
3. **Ethiopian Birr (`ETB`) & Published-Only Academic Projections (`BR-027`, `P-8`):** Financial reports display fixed-point two-decimal `ETB` amounts separating `Verified` collections from `Pending` attempts (`BR-007`). Student/parent-facing academic summaries read exclusively from immutable `published_result` snapshots (`IC-06`, `TC-051`).
4. **Same-Transaction Audit & Bulk-Export Alerting (`SC-21`, `SC-33`):** Generating or downloading sensitive or bulk reports writes an `audit_log` entry recording `actor_user_id`, `report_code`, `scope_filter_json`, `row_count`, and `reason` (where required, e.g., Super Admin audit range export), raising a security alert to `ACT-01` when bulk thresholds are crossed (`TC-088`).
5. **Per-User Export Quotas (`SC-34`):** Heavy report generation and CSV/PDF exports enforce sliding-window rate limits, returning `429 ERR-14` with `Retry-After` on abuse (`TC-089`).

---

## 2. Per-Actor Dashboard KPIs & Overview Widgets (`Table 6.6` & Stitch Baseline)

| Actor | Portal Dashboard | Primary KPI Strip & Analytical Widgets | Scope & Boundary Enforcement |
| :--- | :--- | :--- | :--- |
| `ACT-01` **Super Admin** | Super Admin Console (`stitch-super-admin-console.jpg`) | **KPIs:** Active Accounts, Privileged Roles count, Failed Logins (24h), Locked / Suspended Accounts, Last Encrypted Backup time & size.<br>**Widgets:** 14-day Sign-in Activity chart, Account Status donut, Backup Health (RPO, Retention, Restore Test date), Recent Security Events, Audit Trail feed, Role Coverage bars. | Technical telemetry only — zero student marks, individual fee ledgers, or HR salary figures (`BR-030`). |
| `ACT-02` **Admin** | Academic & Operations Console | Active Academic Year/Term status, Configured Sections & Classrooms, Timetable Conflict check count, Published vs Scheduled Announcements, Open Admin Requests. | Scoped to master-data & communication domains (`MOD-06`, `MOD-13`). |
| `ACT-03` **School Director** | Executive Leadership Dashboard | Total Enrolled Students (Grades 9–12 & Streams), Pending Executive Approvals (Fee Versions `WF-14`, Hiring `WF-05`, Leadership Appointments `WF-13`, Campaigns), Verified ETB Collection Rate, School-wide Attendance %, Result Publication Progress. | Institution-wide executive read aggregates + formal approval queue (`FR-020`). |
| `ACT-04` **Registrar** | Official Records & Enrollment Console | OfferAccepted Awaiting Enrollment count, Seat Capacity vs Reserved vs Enrolled by Grade/Stream (`IC-10`), Pending Guardian Link Verifications (`WF-08`), Grade-Approved Result Packages Ready to Publish (`WF-06`), Open Official Document Requests. | Official student/academic records only; zero financial mutation controls. |
| `ACT-05` **Admission Officer** | Admissions Queue Dashboard | Submitted Applications by Pathway (`New`, `Transfer`), `DocumentsIncomplete` Queue, `UnderReview` Document Verification Queue, Advisory Flagged Uploads (`BR-031`), `ReadyForDecision` Queue. | Pre-enrollment `application` scope only (`MOD-02`). |
| `ACT-06` **HR Officer** | Human Resources Dashboard | Active Staff Headcount by Department, Open Vacancies & Candidate Pipeline (`WF-05`), Pending Leave Requests (`UC-39`), Expiring Contracts & Appointments (`IC-11`). | HR & recruitment entities only (`MOD-07`, `MOD-11`). |
| `ACT-07` **Accountant** | Finance & Reconciliation Console | Verified `ETB` Collections (Today / Period / YTD), Outstanding `ETB` Receivables across 10 Periods (`BR-026`), `Pending` Evidence Verification Queue, Quarantined Provider Callbacks (`SC-18`), Pending Refunds/Adjustments (`D-55`). | All balances exclude `Initiated`/`Pending` attempts (`BR-007`, `TC-043`). |
| `ACT-08` **Teacher** | Teacher Classroom Workspace | Today's Assigned Timetable Periods, Pending Attendance Sections, Unreviewed Assignment Submissions (`WF-12`), Mark Submissions (`Draft` / `ReturnedToTeacher`), Assigned Student Alerts. | Strictly filtered by `teacher_assignment` (`BR-017`, `TC-005`). |
| `ACT-09` **Department Head** | Department Academic Console | Department Subject Mark Submissions Awaiting Approval (`UC-25`), Teacher Assignment Coverage in Department, Department Assessment Progress & Anomaly Flags (`D-56`). | Active `DepartmentHead` `appointment` scope (`IC-11`); self-submissions flagged non-approvable (`IC-05`). |
| `ACT-10` **Head of Grade** | Grade Coordination Console | Grade-wide Attendance Trends, Pending Absence Corrections (`WF-09`), Subject Approvals Completed vs Pending, Grade Result Packages Ready for `GradeApproved` (`UC-26`), Stream Preference Summary (Grade 10). | Active `HeadOfGrade` `appointment` scope (`TBD-14`, `TC-007`). |
| `ACT-11` **Student** | Student Portal (`UC-34`) | Today's Timetable, Term Attendance %, Upcoming/Due Assignments, Latest **Published** Results (`TC-051`), Current `ETB` Fee Balance & Receipts, Unread Announcements. | Own `student_id` & `student_enrollment` only (`BR-016`). |
| `ACT-12` **Parent / Guardian** | Parent Portal (`UC-35`) | Verified Child Switcher (`TC-022`) -> Selected Child's Attendance, Assignments & **Published** Results (if `academic_access`) + `ETB` Obligations, Payment Initiation & Receipts (if `financial_access`). | Strictly `Verified` `parent_student_link` rows + category booleans (`BR-014`, `TC-023`, `TC-050`). |
| `ACT-14` **IT Support Officer** | IT Support Desk | Open Support Tickets by Priority, Escalated Security Incidents, Locked Account Count, System Health Status. | Technical ticket metadata only (`BR-030`, `SR-09`). |
| `ACT-15` **School Board** | Governance Review Portal | Scheduled Governance Meetings, Assigned Governance Case Packs (`UC-43`), Pending Account Restriction / Appeal Reviews (`WF-10`). | Strictly records attached to assigned `governance_meeting` pack (`TC-059`). |

---

## 3. Authorised Institutional Report & Export Catalogue (`MOD-15`)

| Report Code | Report Title | Domain Module | Authorised Actors | Mandatory Scope Filter (`SC-07`) | Formats | Audit & Quota Rules |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `REP-SEC-01` | Security & Audit Range Export | `MOD-16` | `ACT-01` | Date range + event category; mandatory export `reason` (`stitch-super-admin-console.jpg`) | `CSV`, `PDF` | `audit_log` written (`AUD-*`), bulk alert (`SC-33`), quota (`SC-34`) |
| `REP-ADM-01` | Admission Campaign Funnel & Seat Utilisation | `MOD-02` | `ACT-03`, `ACT-04`, `ACT-05` | Campaign, pathway, grade (9–12), stream (11–12) | `CSV`, `PDF` | Stamps `generated_at` (`TC-069`), audited |
| `REP-ADM-02` | Grade 10 to 11 Stream Placement Matrix | `MOD-02`, `MOD-03` | `ACT-03`, `ACT-04`, `ACT-09`, `ACT-10` | Target academic year; Grade 10->11 cohort | `CSV`, `PDF` | Audited; respects `TBD-08` criteria |
| `REP-STU-01` | Official Enrollment Roster & Lifecycle Summary | `MOD-03` | `ACT-03`, `ACT-04`, `ACT-02` (summary), `ACT-10` (appointed grade) | Academic year, grade, stream, section; `ACT-10` restricted to appointed grade | `CSV`, `PDF` | Audited; bulk alert (`TC-088`) |
| `REP-TCH-01` | Assigned Class Attendance & Roster Export | `MOD-08` | `ACT-08`, `ACT-09`, `ACT-10`, `ACT-04` | `ACT-08` strictly restricted to active `teacher_assignment` sections (`TC-068`) | `CSV`, `PDF` | Stamps `generated_at` (`TC-069`), audited (`TC-068`) |
| `REP-EXM-01` | Subject Mark Verification & Approval Sheet | `MOD-09` | `ACT-08` (own), `ACT-09` (dept), `ACT-10` (grade), `ACT-04` | Scoped to caller's exact teaching/department/grade assignment | `CSV`, `PDF` | Clearly watermarks `UNPUBLISHED` until `ACT-04` publishes |
| `REP-EXM-02` | Official Published Grade Result & Report Card | `MOD-09` | `ACT-04`, `ACT-03`, `ACT-10` (grade), `ACT-11` (self), `ACT-12` (verified `academic_access`) | Reads **only** immutable `published_result` (`IC-06`, `TC-051`) | `PDF`, `CSV` (staff) | Stamps `result_publication.version_no` & `generated_at` |
| `REP-FIN-01` | ETB Fee Collection, Period Aging & Receivables | `MOD-10` | `ACT-07`, `ACT-03` | Academic year, grade, fee category, period `1..N` (`ETB`, `BR-027`) | `CSV`, `PDF` | Separates `Verified` vs `Pending` (`BR-007`); audited |
| `REP-FIN-02` | Gateway Callback & Quarantine Reconciliation Report | `MOD-10` | `ACT-07`, `ACT-03` | Provider (`Telebirr`, `CBE Birr`, `Bank`), date window, `Quarantined` items (`SC-18`) | `CSV`, `PDF` | Audited (`TC-084`) |
| `REP-FIN-03` | Student Statement of Account & Official Receipt PDF | `MOD-10` | `ACT-07`, `ACT-11` (self), `ACT-12` (verified `financial_access`) | Own student or verified `financial_access` child (`TC-023`) | `PDF` | Lists covered periods on receipt (`IC-13`, `TC-045`) |
| `REP-HR-01` | Staff Directory, Active Appointments & Leave Summary | `MOD-11`, `MOD-07` | `ACT-06`, `ACT-03` | Department, employment status, active `appointment` dates | `CSV`, `PDF` | Salary/contract columns restricted to `ACT-06`/`ACT-03` (`TC-055`) |
| `REP-GOV-01` | Governance Decisions, Requests SLA & Operations Pack | `MOD-12`, `MOD-13` | `ACT-03`, `ACT-15` (assigned pack only) | `ACT-15` restricted strictly to `governance_meeting` pack (`TC-059`) | `PDF` | Stamps `generated_at` (`TC-069`), audited |
