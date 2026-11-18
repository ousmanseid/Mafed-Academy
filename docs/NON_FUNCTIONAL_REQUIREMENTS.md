# Non-Functional, Security, Data, Database & Constraint Registers

> **Source Authority:** MAFED Academy System Documentation — Sections 3.5–3.7, Chapter 5 (Database), Chapter 7 (Security), Appendix A4  
> **Phase 1 Implementation Status:** `Not started` across all non-functional, security, data, and database requirements. Quantitative capacity/SLA targets that depend on school sign-off are explicitly linked to open decisions (`TBD-17`, `TBD-20`, `D-60`, `D-67`) and source information gaps (`G-01`..`G-08`).

---

## 1. Non-Functional Requirements Register (`NFR-*` — 18 Official Items)

| NFR ID | Category | Official Requirement Specification | Verification / Test Link | Open Decision / Gap | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `NFR-SEC-01` | Security — Authentication & Transport | Enforce HTTPS/TLS 1.2+ in transit (`SC-01`), salted Argon2id/bcrypt password hashing (`SC-12`), identical login failure responses (`SC-03`), rate limiting/lockout (`SC-02`), and `HttpOnly`/`Secure`/`SameSite` session cookies (`SC-11`). | `TC-002`, `TC-003`, `TC-075`, `TC-081`, `TC-095` | `D-30`, `D-38`, `D-53`, `D-54` | Not started |
| `NFR-SEC-02` | Security — Multi-Layer Authorisation | Enforce server-side deny-by-default authorisation (`SC-04`, `SC-05`) across role, active appointment (`IC-11`), teaching/review scope (`SC-07`), and verified child category link (`BR-014`), returning uniform `404` for out-of-scope lookups (`SC-08`). | `TC-005`..`TC-008`, `TC-076`, `TC-096` | `TBD-14`, `TBD-15` | Not started |
| `NFR-SEC-03` | Security — Separation of Duties | Enforce `approver != submitter` on mark approvals (`SC-06`, `IC-05`), Director approval on fee versions and hiring (`BR-021`, `BR-023`), and technical-only boundaries on `Super Admin` and `IT Support` (`BR-030`, `SR-09`). | `TC-008`, `TC-025`, `TC-037`, `TC-040` | `TBD-12`, `D-55` | Not started |
| `NFR-SEC-04` | Security — Input, Callback & Output Hardening | Enforce strict DTO schema validation (`SC-20`), parameterised SQL queries (`SC-13`), CSRF protection (`SC-10`), HTML escaping & CSP (`SC-19`), and raw-body HMAC + timestamp replay verification on payment webhooks (`SC-14`, `SC-15`). | `TC-047`, `TC-048`, `TC-070`..`TC-072`, `TC-085` | `TBD-16` | Not started |
| `NFR-PRI-01` | Privacy & Data Minimisation | Protect student, guardian, applicant, and employee PII against public exposure (`BR-033`), over-fetching (`T-05`), cross-child leakage (`TC-022`, `TC-053`), and unredacted logging; align retention with Ethiopian legal requirements. | `TC-021`, `TC-053`, `TC-060`, `TC-097` | `TBD-20`, `D-47`, `D-48`, `G-07` | Not started |
| `NFR-AUD-01` | Auditability & Non-Repudiation | Record append-only `audit_log` entries inside the same database transaction (`SC-21`) for all sensitive state transitions, approvals, overrides, exports, and administrative actions (`BR-029`, `IC-14`). | `TC-057`, `TC-066`, `TC-077`, `UAT-08` | `D-48` | Not started |
| `NFR-INT-01` | Data & Workflow Integrity | Enforce formal state-machine transitions (`BR-028`, `PR-01`), historical preservation across academic years (`BR-012`), immutable published results (`IC-06`), and non-destructive financial/attendance corrections (`BR-024`, `IC-14`). | `TC-019`, `TC-029`, `TC-038`, `TC-046`, `TC-054` | — | Not started |
| `NFR-INT-02` | Concurrency & Idempotency | Prevent duplicate submissions, double-credited payment callbacks, seat overbooking, and obligation over-allocation under concurrent load via `Idempotency-Key` (`PR-03`), unique provider references (`IC-07`), and row-level DB locks (`T-23`). | `TC-014`, `TC-044`, `TC-049`, `TC-078` | — | Not started |
| `NFR-AVL-01` | Availability & Protected Academic Windows | Maintain reliable service availability during admission campaigns, daily attendance, examination mark entry, result publication, and monthly fee periods; prohibit disruptive maintenance during protected school windows. | Operational health & readiness checks | `TBD-17`, `D-63`, `D-66`, `G-06` | Not started |
| `NFR-PER-01` | Performance & Response Latency | Support responsive portal navigation, paginated list queries, indexed scope filtering, and asynchronous background offloading (notifications, exports, backups) calibrated to confirmed school user concurrency. | `TC-091` (load harness) | `D-60`, `G-06` | Not started |
| `NFR-SCL-01` | Scalability & Multi-Year Growth | Partition/index multi-year `student_enrollment`, `attendance_record`, `student_mark`, `payment`, and `audit_log` growth cleanly across successive academic years without degrading active-year queries. | `TC-019`, `TC-091` | `G-06` | Not started |
| `NFR-USB-01` | Usability & Role Clarity | Provide task-focused role portals (`UP-1`..`UP-11`), clear workflow status timelines, explicit confirmation dialogs for irreversible/official actions, and visible `Boundary of authority` cues. | `TC-092`, `UAT-01`..`UAT-08` | `D-50`, `D-51` | Not started |
| `NFR-USB-02` | Accessibility | Support full keyboard navigation, semantic ARIA labels, sufficient colour contrast, and non-colour-only status badges (icon + text + colour per `UP-7`), targeting WCAG 2.1 AA conformance. | `TC-092` | `D-52` | Not started |
| `NFR-LOC-01` | Localisation (Addis Ababa, Ethiopia Context) | Format all monetary values in Ethiopian Birr (`ETB` with 2 decimals, `BR-027`), use `Africa/Addis_Ababa` (`UTC+03:00`) display timezone (`UTC` storage), support configurable Gregorian / Ethiopian calendar display (`D-49`), and structure UI strings for English/Amharic localisation (`D-29`). | `TC-093` | `D-29`, `D-49` | Not started |
| `NFR-BKP-01` | Backup, Encryption & Recovery Verification | Automate encrypted backups of PostgreSQL and private document storage to an isolated destination with SHA-256 checksums (`backup_record`) and verified non-production restore rehearsals (`SC-32`). | `TC-067`, `TC-079`, `UAT-08` | `TBD-17`, `D-67` | Not started |
| `NFR-FIL-01` | Private File Handling & Malware Protection | Enforce strict MIME/magic-byte allow-lists and file size caps (`SC-22`), quarantine and malware-scan uploads prior to officer/student access (`SC-23`), and serve files exclusively via authorised server-checked endpoints (`SC-24`). | `TC-073`, `TC-074` | `D-40` | Not started |
| `NFR-MNT-01` | Maintainability & Policy Configurability | Maintain strict modular boundaries (`PKG-1`..`PKG-6`), externalised secrets (`SC-30`), dependency vulnerability auditing (`SC-31`), and database-driven policy configuration (`BR-034`) so school rule updates require zero schema rewrites. | `TC-080`, `TC-087`, `TC-094` | `D-35` | Not started |
| `NFR-AI-01` | Grounded AI Safety & Isolation | Restrict `Keleme` (`ACT-16`) to approved institutional knowledge chunks (`SC-26`), caller-scoped read-only APIs (`SC-25`, `SC-27`), output PII leak checks (`SC-28`), per-user rate quotas (`SC-34`), and explicit office escalation when rules are unconfirmed (`ERR-13`). | `TC-060`..`TC-063`, `TC-083`, `TC-089`, `TC-097` | `TBD-18`, `D-31` | Not started |

---

## 2. Security Requirements Register (`SR-01` to `SR-10`)

| SR ID | Security Requirement | Linked Controls (`SC-*`) | Linked Tests (`TC-*`) | Status |
| :--- | :--- | :--- | :--- | :--- |
| `SR-01` | **Verified Identity Before Private Access:** Every private portal action requires an active authenticated session or verified one-time token; public visitors access public resources only (`BR-033`). | `SC-01`..`SC-04`, `SC-11`, `SC-12` | `TC-001`..`TC-004`, `TC-009` | Not started |
| `SR-02` | **Role + Appointment + Scope Enforcement:** Backend services must evaluate role capability, dated appointment validity, class/department/grade/pack scope, and verified child category links on every request. | `SC-04`, `SC-05`, `SC-07`, `SC-08` | `TC-005`..`TC-007`, `TC-023`, `TC-059`, `TC-076` | Not started |
| `SR-03` | **Institutional Separation of Duties:** No actor may self-approve submitted marks, self-approve fee versions, or cross technical/domain authority boundaries (`BR-018`, `BR-023`, `BR-030`). | `SC-06`, `SC-29` | `TC-008`, `TC-037`, `TC-040` | Not started |
| `SR-04` | **Payment Callback & Ledger Authenticity:** External payment callbacks must pass raw-body cryptographic signature verification, replay-window checks, idempotency, and unmatched quarantine before affecting balances. | `SC-14`..`SC-18` | `TC-043`, `TC-044`, `TC-047`, `TC-048`, `TC-084` | Not started |
| `SR-05` | **Private Document & Upload Security:** Uploaded admission, assignment, HR, and request attachments must be validated, malware-scanned, stored privately outside web root, and downloaded only after scope verification. | `SC-22`..`SC-24` | `TC-073`, `TC-074` | Not started |
| `SR-06` | **Tamper-Evident Append-Only Auditing:** Sensitive reads/exports and all state-changing domain/security events must write immutable `audit_log` rows protected from `UPDATE` and `DELETE`. | `SC-21`, `SC-29`, `SC-33` | `TC-066`, `TC-077`, `TC-088` | Not started |
| `SR-07` | **Keleme AI Guardrails & Read-Only Boundary:** Keleme must enforce caller permissions prior to retrieval, treat prompts/documents as untrusted data, block cross-user PII output, and possess zero write capabilities. | `SC-25`..`SC-28`, `SC-34` | `TC-060`..`TC-063`, `TC-083`, `TC-097` | Not started |
| `SR-08` | **Session Lifecycle & Revocation:** Password changes, role removals, account suspensions, and governance restrictions must immediately invalidate active sessions (`EV-13`). | `SC-09`, `SC-11` | `TC-057`, `TC-081`, `TC-082` | Not started |
| `SR-09` | **Zero Staff Password Visibility:** Neither `IT Support` (`ACT-14`) nor `Super Admin` (`ACT-01`) may view, set, or communicate plaintext passwords; recovery occurs strictly via user-completed one-time links (`BR-015`). | `SC-12`, `SC-04` | `TC-001`, `TC-003`, `TC-008` | Not started |
| `SR-10` | **Secrets, Backups & Supply-Chain Hygiene:** Credentials/keys must reside outside Git (`SC-30`), dependencies must be audited (`SC-31`), and backups must be encrypted and restore-tested (`SC-32`). | `SC-30`..`SC-32`, `SC-35` | `TC-067`, `TC-079`, `TC-080`, `TC-087`, `TC-090` | Not started |

---

## 3. Data Requirements Register (`DR-01` to `DR-06`)

| DR ID | Data Requirement | Architectural Rule | Governing Principles / Rules | Status |
| :--- | :--- | :--- | :--- | :--- |
| `DR-01` | **Canonical Person & Identifier Separation:** Separate `person`, `user_account`, permanent `student_code`, per-year `student_enrollment`, `application_number`, and `employee_code`. | Never overload email or username as primary foreign key; never reuse retired `student_code` values (`IC-01`). | `P-1`, `P-3`, `P-5`, `BR-001`..`BR-004`, `D-43` | Not started |
| `DR-02` | **Multi-Year Historical Preservation:** Preserve academic marks, attendance, disciplinary cases, appointments, contracts, and financial ledgers across academic years without destructive overwrite. | Annual progression creates new `student_enrollment` / `invoice` records linked to `academic_year_id`. | `P-10`, `BR-012`, `TC-019` | Not started |
| `DR-03` | **Exact Monetary Arithmetic & Currency:** Store all financial figures using fixed-point `NUMERIC(12,2)` (never floating-point) tagged with `ETB` currency (`BR-027`). | Enforce `IC-08`, `IC-09`, `IC-12`, `IC-13` on allocations, periods, and receipts. | `P-6`, `P-7`, `BR-006`, `BR-007`, `BR-024`..`BR-027` | Not started |
| `DR-04` | **Temporal & Effective-Dated Versioning:** Store all timestamps in `TIMESTAMPTZ` (`UTC`), render in `Africa/Addis_Ababa`, and attach `effective_from`/`effective_to` or `version_no` to fee versions, appointments, submissions, and published results. | Enables deterministic point-in-time reconstruction and auditability. | `PR-04`, `PR-05`, `BR-020`, `BR-021`, `BR-023`, `IC-11` | Not started |
| `DR-05` | **Document Metadata vs Binary Storage Separation:** Store relational metadata, SHA-256 checksum, MIME type, scan status, and officer `document_verification` in PostgreSQL while storing binaries in private non-public storage. | File validation (`Clean` scan) never implies authenticity (`Verified` officer review). | `P-9`, `BR-008`, `BR-031`, `SC-22`..`SC-24` | Not started |
| `DR-06` | **Retention, Archival & Soft-Deletion Discipline:** Prohibit hard `DELETE` on official academic, attendance, financial, governance, and audit entities (`PR-06`, `SC-29`); apply retention/archival schedules per record class once confirmed by school policy. | Operational status transitions (`Archived`, `Withdrawn`, `Expired`) replace row deletion. | `P-10`, `PR-06`, `TBD-17`, `TBD-20`, `D-48` | Not started |

---

## 4. Database Requirements Register (`DBR-01` to `DBR-11`)

| DBR ID | Database Requirement | Technical Enforcement | Linked `IC-*` / `TC-*` | Status |
| :--- | :--- | :--- | :--- | :--- |
| `DBR-01` | **ACID Relational Engine & Referential Integrity:** Use an ACID-compliant relational DBMS (PostgreSQL 16 proposed `D-39`) with explicit foreign keys (`ON DELETE RESTRICT` on official records). | Prisma schema + SQL migration DDL. | `TC-086` | Not started |
| `DBR-02` | **Database-Level Invariant Enforcement:** Critical domain invariants (`IC-01`..`IC-14`) must be enforced via DB `UNIQUE`, `CHECK`, and SQL triggers, not solely application code. | Custom SQL migration triggers & constraints. | `IC-01`..`IC-14`, `TC-018`, `TC-037`, `TC-038`, `TC-077` | Not started |
| `DBR-03` | **Append-Only Protection on Official & Audit Tables:** Database triggers and least-privilege DB roles (`SC-29`) must reject `UPDATE`/`DELETE` on `audit_log` and `published_result`, and reject `DELETE` on `attendance_record`, `payment`, and `student`. | `BEFORE UPDATE OR DELETE` PostgreSQL triggers + role grants (`Table 5.21`). | `IC-06`, `IC-14`, `TC-029`, `TC-038`, `TC-077`, `TC-086` | Not started |
| `DBR-04` | **Transactional Audit & Outbox Atomicity:** Domain state mutations, `audit_log` rows (`SC-21`), and `outbox_event` dispatches (`EV-01`..`EV-14`) must commit or roll back atomically in one DB transaction. | Unit-of-work transaction wrapper (`prisma.$transaction`). | `TC-066` | Not started |
| `DBR-05` | **Pessimistic / Optimistic Concurrency Control:** Protect seat capacity reservations (`IC-10`) and payment-to-obligation allocations (`IC-08`, `IC-09`) with `SELECT ... FOR UPDATE` or serializable checks to defeat race conditions (`T-23`). | Row-level locking in `MOD-02` & `MOD-10` transaction blocks. | `IC-08`..`IC-10`, `TC-049` | Not started |
| `DBR-06` | **Payment & Submission Idempotency Uniqueness:** Enforce `UNIQUE(provider, provider_reference)` on `payment` (`IC-07`), unique `receipt_number`/`payment_id` on `receipt` (`IC-13`), and scoped `idempotency_key` uniqueness (`PR-03`). | Composite `UNIQUE` indexes. | `IC-07`, `IC-13`, `TC-014`, `TC-044` | Not started |
| `DBR-07` | **Fixed-Point Financial Precision:** Represent all currency amounts, obligations, allocations, refunds, and adjustments as `NUMERIC(12,2)` with `CHECK (amount >= 0)` where appropriate. | PostgreSQL `NUMERIC(12,2)` columns + check constraints. | `TC-041`, `TC-078`, `TC-085` | Not started |
| `DBR-08` | **Scope-Aligned Composite Indexing:** Index foreign keys and frequent scope predicates (`(student_id, academic_year_id)`, `(guardian_id, verification_status)`, `(section_id, date)`, `(actor_user_id, created_at)`). | Declarative indexes across all 14 entity groups. | `TC-091` | Not started |
| `DBR-09` | **Versioned Reproducible Schema Migrations:** Track every DDL and trigger change in version-controlled migrations with reconciliation controls (`RC-01`..`RC-07`) for legacy data import. | `prisma/migrations/` + verification scripts. | `D-39`, `D-62` | Not started |
| `DBR-10` | **Encrypted Backups & Point-in-Time Recovery Readiness:** Support automated logical/physical backups with SHA-256 checksums (`backup_record`) and WAL archiving readiness (`TBD-17`, `D-67`). | `MOD-16` backup service + isolated backup mount (`SC-32`). | `TC-067`, `TC-079` | Not started |
| `DBR-11` | **Separated Database Role Privileges:** Separate migration/DDL owner role from runtime `smis_app` role, `smis_readonly_ai` role (used by Keleme read queries), and `smis_backup` role (`Table 5.21`, `SC-29`). | SQL role provisioning script. | `TC-062`, `TC-077`, `TC-086` | Not started |

---

## 5. System & Institutional Constraints (`CON-A` to `CON-F`)

| Constraint ID | Constraint Title | Specification & Engineering Impact |
| :--- | :--- | :--- |
| `CON-A` | **Institutional Context (Addis Ababa Secondary Structure)** | System serves **MAFED Academy** in Addis Ababa, Ethiopia across **Grades 9–12**, with General Secondary in Grades 9–10 and **Natural Science / Social Science** streams in Grades 11–12 (`TC-024`), using `ETB` currency (`BR-027`). |
| `CON-B` | **Provisional Finance Specification (`C-06` TBR)** | Source Chapter 8 financial rules are explicitly marked **To Be Reviewed (TBR)**; fee items, period counts (baseline 10, `BR-026`), due dates, penalties (`D-21`), and callback verification modes (`D-23`) must be data-driven (`BR-034`). |
| `CON-C` | **Uneven Guardian Digital Connectivity (`TBD-10`, `C-20`)** | Not all guardians possess personal email addresses or desktop computers; onboarding must support configurable SMS/staff-assisted Registrar verification (`D-33`) and responsive mobile-friendly parent portals (`D-51`). |
| `CON-D` | **Strict Human Decision Authority (`BR-030`..`BR-032`)** | Neither technical administrators (`ACT-01`, `ACT-14`) nor automated/AI subsystems (`ACT-16`, `INT-07`, `INT-08`) may make admission, academic grading, hiring, governance, or financial approval decisions. |
| `CON-E` | **Pending External Gateway & Hosting Contracts (`TBD-16`..`TBD-18`, `D-37`)** | Live Telebirr (`INT-04`), CBE Birr (`INT-05`), bank APIs (`INT-06`), SMS gateways (`INT-02`), and AI inference hosting (`INT-11`) await commercial school agreements; adapters must support clean mock/sandbox and manual-evidence fallback modes. |
| `CON-F` | **Regulatory & Retention Alignment (`TBD-20`)** | Student academic transcripts, financial receipts, HR records, and personal data handling must accommodate Ethiopian education and data-protection retention rules via configurable archival policies (`D-48`). |

---

## 6. Source Information Gaps Register (`G-01` to `G-08`)

The 281-page source documentation identifies 8 quantitative/operational gaps requiring MAFED Academy confirmation before production cutover:

| Gap ID | Missing Source Information | Related Open Decisions | Safe Interim Engineering Baseline |
| :--- | :--- | :--- | :--- |
| `G-01` | Exact current & 3-year projected student, section, teacher, and guardian headcount per grade/stream. | `TBD-02`, `D-60` | Parameterise `seat_capacity` per campaign/grade/stream; design schema & indexes for multi-thousand student scale without hard caps. |
| `G-02` | Official approved ETB fee amounts per grade/category, due dates, installment rules, and late-payment penalties. | `TBD-03`..`TBD-06`, `D-21`, `D-27`, `D-28`, `D-34` | Seed sample fee versions strictly in non-production dev/test data; require `ACT-03` approval of real `fee_version` before live invoicing. |
| `G-03` | Signed technical specifications & merchant credentials for Telebirr, CBE Birr, bank channels, and SMS/email gateways. | `TBD-10`, `TBD-16` | Implement pluggable `PaymentProviderAdapter` and `NotificationChannelAdapter` interfaces with deterministic local sandbox simulators + manual Accountant receipt evidence flow. |
| `G-04` | Confirmed subject-specific assessment component weights, promotion cutoffs, supplementary exam rules, and Grade 11 stream ranking formula. | `TBD-08`, `TBD-09`, `TBD-13`, `D-22`, `C-04`, `C-19` | Store assessment weights per `(academic_year, grade, subject)` and stream/promotion rules in configurable rule JSON (`system_config`), keeping the 50-point source example disabled/provisional until approved. |
| `G-05` | Formal School Board charter defining quorum, escalation triggers, account-restriction authority, and post-publication mark correction sign-off. | `TBD-13`, `TBD-15`, `D-24`, `C-09`, `C-10`, `C-24` | Require structured `governance_decision` reference (`FR-021`) with configurable approver role list in `system_config`. |
| `G-06` | Target concurrency peaks, response-time SLAs, uptime %, RTO, RPO, and protected academic calendar blackout dates. | `TBD-17`, `D-60`, `D-63`, `D-66`, `D-67` | Provide configurable k6/autocannon load test thresholds (`TC-091`) and configurable nightly + on-demand encrypted backup schedules (`NFR-BKP-01`). |
| `G-07` | Confirmed Ethiopian statutory citations governing student/employee data retention, breach reporting, and cross-border hosting residency. | `TBD-20`, `D-37`, `D-48`, `D-58` | Default to zero destructive deletes (`DR-06`), self-hostable Docker Compose topology (`D-37`), and configurable per-class retention rules (`D-48`). |
| `G-08` | Legacy spreadsheets/registers inventory, data quality profile, and cutover migration window at MAFED Academy. | `D-61`, `D-62` | Define idempotent staging import scripts and reconciliation controls `RC-01`..`RC-07` in [`docs/DATABASE_DESIGN.md`](DATABASE_DESIGN.md). |
