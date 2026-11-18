# Master Requirements Traceability Matrix

> **Source Authority:** MAFED Academy System Documentation — Chapters 2–16 & Appendices A3–A9  
> **Phase 1 Status:** All 136 tracked requirements, business rules, non-functional requirements, security controls, and database integrity constraints have `Implementation Status = Not started` and `Test Status = Not started`.

---

## 1. Functional Requirements (`FR-001` to `FR-025` & `REQ-ADM-01` to `REQ-ADM-10`)

| Requirement ID | Requirement | Source | Module | Implementation Status | Test ID | Test Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `FR-001` | Authentication, activation, login, logout and recovery | Sec 3.2, 4.1, 7.2 | `MOD-01` | Not started | `TC-001, TC-002, TC-003, TC-004, TC-075, TC-081, TC-082, TC-094` | Not started |
| `FR-002` | Authorisation at role, scope and record level | Sec 3.2, 7.3, Fig 4.5 | `MOD-01` | Not started | `TC-005, TC-006, TC-007, TC-008, TC-068, TC-076, TC-094, TC-096` | Not started |
| `FR-003` | Public school information and admission announcements | Sec 3.2, 4.2, 12.2 | `MOD-02, MOD-13` | Not started | `TC-009` | Not started |
| `FR-004` | Admission campaigns, applications, documents, verification, decisions and offers (`FR-004.1`..`004.7`) | Sec 3.2, 4.3, 16.1 | `MOD-02` | Not started | `TC-010, TC-011, TC-012, TC-013, TC-014, UAT-01` | Not started |
| `FR-005` | New, transfer, returning and stream-placement pathways | Sec 3.2, 4.4–4.6 | `MOD-02, MOD-03` | Not started | `TC-015, TC-016, TC-017, UAT-02` | Not started |
| `FR-006` | Permanent Student ID and academic-year enrollments | Sec 3.2, 5.1–5.3, Ch 13 | `MOD-03` | Not started | `TC-013, TC-015, TC-018, TC-019, TC-020, UAT-02` | Not started |
| `FR-007` | Verified parent and guardian links | Sec 3.2, 6.2, 16.5 | `MOD-05` | Not started | `TC-006, TC-021, TC-022, TC-023, TC-031, TC-050, UAT-03` | Not started |
| `FR-008` | Academic structure (years, terms, grades 9–12, streams 11–12, sections, subjects) | Sec 3.2, 7.3, 9.2 | `MOD-06` | Not started | `TC-024` | Not started |
| `FR-009` | Teacher recruitment, employee records and leadership appointments | Sec 3.2, 7.1–7.2, 16.2 | `MOD-07, MOD-11` | Not started | `TC-007, TC-025, TC-026, TC-027` | Not started |
| `FR-010` | Teacher assignments, timetable and teaching materials | Sec 3.2, 7.3–7.4 | `MOD-06, MOD-07, MOD-08` | Not started | `TC-027, TC-028` | Not started |
| `FR-011` | Attendance, explanations and controlled corrections | Sec 3.2, 5.7, 16.6 | `MOD-08` | Not started | `TC-029, TC-030, TC-031` | Not started |
| `FR-012` | Assignments, submissions, feedback and deadlines | Sec 3.2, 5.8, 7.4 | `MOD-08` | Not started | `TC-032, TC-033` | Not started |
| `FR-013` | Examinations, assessment components and marks entry | Sec 3.2, 7.5 | `MOD-09` | Not started | `TC-034, TC-035` | Not started |
| `FR-014` | Approvals, result publication and post-publication correction | Sec 3.2, 7.5, 16.3 | `MOD-09` | Not started | `TC-036, TC-037, TC-038, TC-039, TC-051, UAT-04` | Not started |
| `FR-015` | Fee structures, versioning, invoices and payment periods | Sec 3.2, 8.1–8.4, 10.3 | `MOD-10` | Not started | `TC-040, TC-041, TC-042` | Not started |
| `FR-016` | Payment verification, allocation, receipts, refunds and adjustments | Sec 3.2, 8.4–8.6, 16.4 | `MOD-10` | Not started | `TC-012, TC-043, TC-044, TC-045, TC-046, TC-047, TC-048, TC-049, TC-078, TC-084, UAT-05` | Not started |
| `FR-017` | Student and parent dashboards and authorised views | Sec 3.2, Ch 5, Ch 6 | `MOD-04, MOD-05` | Not started | `TC-035, TC-050, TC-051, TC-094` | Not started |
| `FR-018` | Announcements, notifications, requests, complaints and controlled messaging | Sec 3.2, Ch 12 | `MOD-13` | Not started | `TC-052, TC-053, TC-054, TC-072` | Not started |
| `FR-019` | Human-resource services: employee records, leave and HR reporting | Sec 3.2, Ch 9 | `MOD-11` | Not started | `TC-055, TC-056` | Not started |
| `FR-020` | Director approvals, Super Admin controls and IT support workflows | Sec 3.2, Ch 10, 14.2 | `MOD-12, MOD-01` | Not started | `TC-008, TC-057` | Not started |
| `FR-021` | Governance records and designated Board reviews | Sec 3.2, 13.1, 16.7 | `MOD-12` | Not started | `TC-058, TC-059, UAT-06` | Not started |
| `FR-022` | Keleme AI assistant with approved-source retrieval and authorisation | Sec 3.2, Ch 11, 16.8 | `MOD-14` | Not started | `TC-060, TC-061, TC-062, TC-063, TC-083, TC-089, TC-097, UAT-07` | Not started |
| `FR-023` | Phased student services — Digital ID QR, document requests, library, transport, lost & found | Sec 3.2, 5.9 | `MOD-16` | Not started | `TC-064, TC-065` | Not started |
| `FR-024` | Audit logs, backup, recovery and operational monitoring | Sec 3.2, Ch 14 | `MOD-16` | Not started | `TC-057, TC-066, TC-067, TC-077, TC-079, UAT-08` | Not started |
| `FR-025` | Role-filtered dashboards, reports and exports | Sec 3.2, Ch 15, Table 6.6 | `MOD-15` | Not started | `TC-068, TC-069, TC-088, TC-089` | Not started |
| `REQ-ADM-01` | Admission campaign & seat capacity configuration | Ch 4.2, FR-004.1 | `MOD-02` | Not started | `TC-009, TC-010` | Not started |
| `REQ-ADM-02` | Online application draft, validation & idempotent submission | Ch 4.3, FR-004.2 | `MOD-02` | Not started | `TC-010, TC-014, UAT-01` | Not started |
| `REQ-ADM-03` | Document upload, malware scan, advisory flags & officer verification | Ch 4.3, 10.5, FR-004.3 | `MOD-02` | Not started | `TC-011, TC-073, TC-074` | Not started |
| `REQ-ADM-04` | Conditional application-fee linkage and readiness verification gate | Ch 4.3, FR-004.4 | `MOD-02, MOD-10` | Not started | `TC-012` | Not started |
| `REQ-ADM-05` | Eligibility review and recorded admission decision with rejection reason | Ch 4.3, FR-004.5 | `MOD-02` | Not started | `TC-010, TC-011, UAT-01` | Not started |
| `REQ-ADM-06` | Seat reservation, dated offer issuance, applicant response & expiry | Ch 4.3, FR-004.6 | `MOD-02` | Not started | `TC-013` | Not started |
| `REQ-ADM-07` | Pre-enrollment minimum payment & Registrar official enrollment handoff | Ch 4.3, 16.1, FR-004.7 | `MOD-02, MOD-03` | Not started | `TC-013, UAT-02` | Not started |
| `REQ-ADM-08` | External transfer verification (`BR-010`) and returning-student registration (`BR-003`) | Ch 4.4–4.5, FR-005 | `MOD-02, MOD-03` | Not started | `TC-015, TC-016` | Not started |
| `REQ-ADM-09` | Internal Grade 10 to Grade 11 Natural/Social Science stream placement | Ch 4.6, FR-005 | `MOD-02, MOD-03, MOD-06` | Not started | `TC-017` | Not started |
| `REQ-ADM-10` | Append-only admissions audit trail across verifications, flags & decisions | Ch 4, Ch 14, FR-024 | `MOD-16, MOD-02` | Not started | `TC-066, TC-077` | Not started |

---

## 2. Official Business Rules (`BR-001` to `BR-034`)

| Requirement ID | Requirement | Source | Module | Implementation Status | Test ID | Test Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `BR-001` | Unique application number per new applicant | Sec 3.4, A6 | `MOD-02` | Not started | `TC-010, TC-014, UAT-01` | Not started |
| `BR-002` | One permanent Student ID per officially enrolled student; never reused | Sec 3.4, A6 | `MOD-03` | Not started | `TC-020, UAT-02` | Not started |
| `BR-003` | Returning students reuse existing Student ID | Sec 3.4, 4.5 | `MOD-02, MOD-03` | Not started | `TC-015, UAT-02` | Not started |
| `BR-004` | Separate student enrollment record per academic year | Sec 3.4, 5.2 | `MOD-03` | Not started | `TC-018` | Not started |
| `BR-005` | Admission acceptance is not official enrollment | Sec 3.4, P-5 | `MOD-02, MOD-03` | Not started | `TC-013` | Not started |
| `BR-006` | Application, enrollment, educational, reinforcement and other fees are distinct categories | Sec 3.4, Ch 8 | `MOD-10, MOD-02` | Not started | `TC-012, TC-041` | Not started |
| `BR-007` | Only verified or confirmed payments reduce outstanding balances | Sec 3.4, P-6, Ch 8 | `MOD-10` | Not started | `TC-012, TC-043, TC-044, TC-045, UAT-05` | Not started |
| `BR-008` | Readiness requires required document verification and required application-fee verification (`TBD-03`) | Sec 3.4, 4.3 | `MOD-02` | Not started | `TC-011, TC-012` | Not started |
| `BR-009` | Seat allocation must not exceed approved capacity; reservations and expiry tracked (`TBD-02`) | Sec 3.4, 4.3 | `MOD-02` | Not started | `TC-010, TC-013` | Not started |
| `BR-010` | Transfer academic history must be verified before being treated as official | Sec 3.4, 4.4 | `MOD-02, MOD-03` | Not started | `TC-016` | Not started |
| `BR-011` | Grade 10 to 11 stream selection is internal progression, not external admission | Sec 3.4, 4.6 | `MOD-02, MOD-03, MOD-06` | Not started | `TC-017` | Not started |
| `BR-012` | Historical academic, attendance, behaviour and financial records are never overwritten by new-year enrollment | Sec 3.4, P-10 | `MOD-03, MOD-08..10` | Not started | `TC-019` | Not started |
| `BR-013` | Many-to-many guardian-student links | Sec 3.4, 6.2 | `MOD-05` | Not started | `TC-022, UAT-03` | Not started |
| `BR-014` | Parent access requires verified relationship and category permission | Sec 3.4, P-4, 6.2 | `MOD-05, MOD-01` | Not started | `TC-006, TC-021, TC-023, TC-050, UAT-03` | Not started |
| `BR-015` | Student accounts created after official enrollment; users set their own passwords | Sec 3.4, SR-09 | `MOD-01, MOD-03` | Not started | `TC-001, TC-003, TC-013` | Not started |
| `BR-016` | Students view own records but cannot edit protected official records or marks | Sec 3.4, Ch 5 | `MOD-01, MOD-04` | Not started | `TC-033, TC-035, TC-051` | Not started |
| `BR-017` | Teachers access only assigned classes, subjects and students | Sec 3.4, 7.3 | `MOD-01, MOD-07..09` | Not started | `TC-005, TC-068` | Not started |
| `BR-018` | Teacher marks pass Department Head and Head of Grade approval before publication (`TBD-14`); no self-approval | Sec 3.4, 7.5, 16.3 | `MOD-09` | Not started | `TC-036, TC-037, TC-039, UAT-04` | Not started |
| `BR-019` | Registrar is the official publisher of approved results | Sec 3.4, 7.5 | `MOD-09` | Not started | `TC-036, TC-039, UAT-04` | Not started |
| `BR-020` | Post-publication mark corrections require a controlled request and audit trail (`TBD-13`) | Sec 3.4, 7.5 | `MOD-09` | Not started | `TC-038` | Not started |
| `BR-021` | Director appoints and ends Department Heads and Heads of Grade; appointments have scope and dates | Sec 3.4, 7.1, 9.4 | `MOD-07, MOD-11` | Not started | `TC-007, TC-025, TC-027` | Not started |
| `BR-022` | A leadership appointment does not create a duplicate employee or user account | Sec 3.4, P-1, P-2 | `MOD-07, MOD-01` | Not started | `TC-026, TC-056` | Not started |
| `BR-023` | Fee changes require Director approval and effective-dated versioning (`C-09`) | Sec 3.4, 8.4, 10.3 | `MOD-10` | Not started | `TC-040, TC-042` | Not started |
| `BR-024` | Financial transactions are not silently deleted; corrections use reversals or adjustments | Sec 3.4, P-10, Ch 8 | `MOD-10` | Not started | `TC-042, TC-046, TC-086` | Not started |
| `BR-025` | Refunds and sensitive adjustments require authorisation and audit history (`D-55`) | Sec 3.4, Ch 8 | `MOD-10` | Not started | `TC-046, TC-066` | Not started |
| `BR-026` | Current annual fee schedule has 10 configurable payment periods (`C-03`, `C-07`, `D-46`) | Sec 3.4, Ch 8 | `MOD-10` | Not started | `TC-041` | Not started |
| `BR-027` | All financial amounts are displayed in Ethiopian Birr (`ETB`) | Sec 3.4, Ch 8 | `MOD-10, MOD-04, MOD-05` | Not started | `TC-041, TC-093` | Not started |
| `BR-028` | Status changes must follow defined workflow transitions and permissions | Sec 3.4, Ch 16 | `MOD-01..MOD-16` | Not started | `TC-039, TC-054, TC-058` | Not started |
| `BR-029` | Sensitive actions are recorded in append-only audit logs | Sec 3.4, Ch 14 | `MOD-16` | Not started | `TC-029, TC-057, TC-066, TC-077, UAT-08` | Not started |
| `BR-030` | IT Support (and Super Admin) does not gain academic, finance or HR school decision authority automatically | Sec 2.1, 3.4, 14.2 | `MOD-01, MOD-12` | Not started | `TC-008` | Not started |
| `BR-031` | AI/OCR/rule checks may assist with document checks as advisory flags only, never final admission decisions (`C-16`) | Sec 3.4, 10.5 | `MOD-02, MOD-14` | Not started | `TC-011, TC-062` | Not started |
| `BR-032` | Keleme cannot bypass authorisation, approval or publication workflows | Sec 3.4, Ch 11 | `MOD-14` | Not started | `TC-060, TC-061, TC-062, TC-063, TC-097, UAT-07` | Not started |
| `BR-033` | No public visitor may access private student, parent, staff or financial records | Sec 3.4, Ch 4, Ch 7 | `MOD-01, MOD-02, MOD-13` | Not started | `TC-009, TC-053, TC-074` | Not started |
| `BR-034` | School policies and fees must be configurable rather than hard-coded | Sec 3.4, A8 | `MOD-01, MOD-02, MOD-09, MOD-10` | Not started | `TC-040, TC-041, TC-093` | Not started |

---

## 3. Non-Functional Requirements (`NFR-*` — 18 Items)

| Requirement ID | Requirement | Source | Module | Implementation Status | Test ID | Test Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `NFR-SEC-01` | Authentication, password hashing, cookie & TLS transport security | Sec 3.5, Ch 7 | `MOD-01` | Not started | `TC-002, TC-003, TC-075, TC-081, TC-095` | Not started |
| `NFR-SEC-02` | Multi-layer role, appointment, scope & verified-link authorisation | Sec 3.5, Ch 7 | `MOD-01` | Not started | `TC-005, TC-006, TC-007, TC-076, TC-096` | Not started |
| `NFR-SEC-03` | Institutional separation of duties across approvals & technical roles | Sec 3.5, Ch 7 | `MOD-01, MOD-09, MOD-10` | Not started | `TC-008, TC-025, TC-037, TC-040` | Not started |
| `NFR-SEC-04` | Input validation, SQL parameterisation, XSS/CSRF & webhook HMAC hardening | Sec 3.5, Ch 7 | `MOD-01, MOD-10, MOD-13` | Not started | `TC-047, TC-048, TC-070, TC-071, TC-072, TC-085` | Not started |
| `NFR-PRI-01` | Student, parent, applicant & employee privacy and PII minimisation | Sec 3.5, Ch 7 | `MOD-01..MOD-16` | Not started | `TC-021, TC-053, TC-060, TC-097` | Not started |
| `NFR-AUD-01` | Same-transaction append-only audit trail (`audit_log`) | Sec 3.5, Ch 14 | `MOD-16` | Not started | `TC-057, TC-066, TC-077, UAT-08` | Not started |
| `NFR-INT-01` | Workflow state integrity & multi-year non-destructive history | Sec 3.5, Ch 5, Ch 16 | `MOD-03, MOD-08..10` | Not started | `TC-019, TC-029, TC-038, TC-046, TC-054` | Not started |
| `NFR-INT-02` | Concurrency locks & idempotency across submissions, seats & payments | Sec 3.5, Ch 5 | `MOD-01, MOD-02, MOD-10` | Not started | `TC-014, TC-044, TC-049, TC-078` | Not started |
| `NFR-AVL-01` | Service availability & protected academic calendar windows (`D-66`) | Sec 3.5, Ch 14 | `MOD-06, MOD-16` | Not started | `TC-067, TC-091` | Not started |
| `NFR-PER-01` | API & portal latency under school concurrency targets (`D-60`, `G-06`) | Sec 3.5, Ch 8 | `MOD-01..MOD-16` | Not started | `TC-091` | Not started |
| `NFR-SCL-01` | Multi-year relational indexing and cohort scalability | Sec 3.5, Ch 5 | `MOD-03, MOD-08..10, MOD-16` | Not started | `TC-019, TC-091` | Not started |
| `NFR-USB-01` | Role-focused portals, confirmation modals & authority boundary cues | Sec 3.5, Ch 6 | `MOD-04, MOD-05, apps/web` | Not started | `TC-092, UAT-01..UAT-08` | Not started |
| `NFR-USB-02` | Keyboard navigation, ARIA labels & non-colour-only status indicators (`UP-7`) | Sec 3.5, Ch 6 | `apps/web` | Not started | `TC-092` | Not started |
| `NFR-LOC-01` | `ETB` currency formatting, Addis Ababa timezone & Gregorian/Ethiopian calendar (`D-49`) | Sec 3.5, Ch 6, Ch 8 | `packages/shared, apps/web` | Not started | `TC-093` | Not started |
| `NFR-BKP-01` | Encrypted isolated backups with SHA-256 checksums & restore verification | Sec 3.5, Ch 14 | `MOD-16` | Not started | `TC-067, TC-079, UAT-08` | Not started |
| `NFR-FIL-01` | Upload allow-list, quarantine, malware scanning & private download guard | Sec 3.5, Ch 7 | `MOD-02, MOD-08, MOD-16` | Not started | `TC-073, TC-074` | Not started |
| `NFR-MNT-01` | Modular monolith boundaries, externalised secrets, pinned deps & configurable rules | Sec 3.5, Ch 4 | `MOD-01..MOD-16` | Not started | `TC-080, TC-087, TC-094` | Not started |
| `NFR-AI-01` | Grounded read-only Keleme safety, permission gate & office escalation | Sec 3.5, Ch 11 | `MOD-14` | Not started | `TC-060, TC-061, TC-062, TC-063, TC-083, TC-089, TC-097` | Not started |

---

## 4. Security Controls (`SC-01` to `SC-35`)

| Requirement ID | Requirement | Source | Module | Implementation Status | Test ID | Test Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `SC-01` | TLS transport encryption & HSTS | Table 7.19 | `MOD-01, Infra` | Not started | `TC-095` | Not started |
| `SC-02` | Rate limiting & temporary account lockout | Table 7.19 | `MOD-01` | Not started | `TC-004, TC-075` | Not started |
| `SC-03` | Identical login failure messages | Table 7.19 | `MOD-01` | Not started | `TC-002` | Not started |
| `SC-04` | Server-side authorisation on every operation | Table 7.19 | `MOD-01` | Not started | `TC-005, TC-008, TC-055` | Not started |
| `SC-05` | Deny-by-default permission policy | Table 7.19 | `MOD-01` | Not started | `TC-096` | Not started |
| `SC-06` | Service-layer separation-of-duties check | Table 7.19 | `MOD-01, MOD-09, MOD-10` | Not started | `TC-008, TC-025, TC-037, TC-040` | Not started |
| `SC-07` | Query-level scope filtering | Table 7.19 | `MOD-01..MOD-15` | Not started | `TC-005, TC-023, TC-050, TC-059, TC-068` | Not started |
| `SC-08` | Uniform 404 for out-of-scope records | Table 7.19 | `MOD-01` | Not started | `TC-005, TC-033, TC-076` | Not started |
| `SC-09` | Session revocation on password/role/suspension change | Table 7.19 | `MOD-01, MOD-12` | Not started | `TC-057, TC-082` | Not started |
| `SC-10` | CSRF protection on state-changing requests | Table 7.19 | `MOD-01` | Not started | `TC-070` | Not started |
| `SC-11` | `HttpOnly` / `Secure` / `SameSite` session cookies | Table 7.19 | `MOD-01` | Not started | `TC-081` | Not started |
| `SC-12` | Argon2id / bcrypt salted password hashing | Table 7.19 | `MOD-01` | Not started | `TC-001, TC-003` | Not started |
| `SC-13` | Parameterised database queries only | Table 7.19 | `MOD-01..MOD-16` | Not started | `TC-071` | Not started |
| `SC-14` | Raw-body provider callback HMAC signature verification | Table 7.19 | `MOD-10` | Not started | `TC-047` | Not started |
| `SC-15` | Callback timestamp window & replay protection | Table 7.19 | `MOD-10` | Not started | `TC-048` | Not started |
| `SC-16` | Unique provider reference & idempotency keys | Table 7.19 | `MOD-01, MOD-02, MOD-10` | Not started | `TC-014, TC-044` | Not started |
| `SC-17` | Payment amount/currency match & allocation caps | Table 7.19 | `MOD-10` | Not started | `TC-049, TC-078` | Not started |
| `SC-18` | Unmatched callback quarantine & reconciliation | Table 7.19 | `MOD-10` | Not started | `TC-084` | Not started |
| `SC-19` | Output encoding & Content Security Policy (CSP) | Table 7.19 | `MOD-13, apps/web` | Not started | `TC-072` | Not started |
| `SC-20` | Schema & domain input validation | Table 7.19 | `MOD-01..MOD-16` | Not started | `TC-034, TC-072, TC-085` | Not started |
| `SC-21` | Same-transaction append-only audit log | Table 7.19 | `MOD-16` | Not started | `TC-057, TC-065, TC-066, TC-077` | Not started |
| `SC-22` | File allow-list, size & quarantine controls | Table 7.19 | `MOD-02, MOD-08, MOD-16` | Not started | `TC-073` | Not started |
| `SC-23` | Malware scan before file availability | Table 7.19 | `MOD-16` | Not started | `TC-073` | Not started |
| `SC-24` | Private storage & authorised streamed/short-lived download | Table 7.19 | `MOD-02, MOD-16` | Not started | `TC-074` | Not started |
| `SC-25` | Permission check before Keleme personal retrieval | Table 7.19 | `MOD-14` | Not started | `TC-060` | Not started |
| `SC-26` | Context minimisation & approved RAG sources only | Table 7.19 | `MOD-14` | Not started | `TC-061, TC-083, TC-097` | Not started |
| `SC-27` | User/retrieved text treated as data & read-only AI tools | Table 7.19 | `MOD-14` | Not started | `TC-062, TC-063` | Not started |
| `SC-28` | AI output validation & PII-minimised interaction logs | Table 7.19 | `MOD-14` | Not started | `TC-097` | Not started |
| `SC-29` | Least-privilege DB roles & no delete on official tables | Table 7.19, Table 5.21 | `MOD-16, prisma/` | Not started | `TC-029, TC-038, TC-077, TC-086` | Not started |
| `SC-30` | Secret storage outside repository & key rotation | Table 7.19 | `MOD-01, Infra` | Not started | `TC-080` | Not started |
| `SC-31` | Pinned dependencies & automated vulnerability scanning | Table 7.19 | `Monorepo CI` | Not started | `TC-087` | Not started |
| `SC-32` | Encrypted separate backups & non-production restore testing | Table 7.19 | `MOD-16` | Not started | `TC-067, TC-079` | Not started |
| `SC-33` | Privileged, bulk-export & audit-tamper alerting | Table 7.19 | `MOD-15, MOD-16` | Not started | `TC-088` | Not started |
| `SC-34` | Rate & resource quotas on exports and Keleme AI | Table 7.19 | `MOD-14, MOD-15` | Not started | `TC-089` | Not started |
| `SC-35` | Security incident response workflow | Table 7.19 | `MOD-12, MOD-16` | Not started | `TC-090` | Not started |

---

## 5. Database Integrity Constraints (`IC-01` to `IC-14`)

| Requirement ID | Requirement | Source | Module | Implementation Status | Test ID | Test Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `IC-01` | `student_code` unique and permanently retired (never reused) | Table 5.8 (`BR-002`) | `MOD-03` | Not started | `TC-020, TC-086, UAT-02` | Not started |
| `IC-02` | One enrollment per student per academic year (`UNIQUE(student_id, academic_year_id)`) | Table 5.8 (`BR-004`) | `MOD-03` | Not started | `TC-018` | Not started |
| `IC-03` | One link row per guardian-student pair (`UNIQUE(guardian_id, student_id)`) | Table 5.8 (`BR-014`) | `MOD-05` | Not started | `TC-021, TC-022` | Not started |
| `IC-04` | Category permissions (`academic_access`, `financial_access`) granted only when `Verified` | Table 5.8 (`BR-014`) | `MOD-05` | Not started | `TC-021, TC-023, TC-050` | Not started |
| `IC-05` | `mark_approval.approver_user_id` must differ from `mark_submission` submitter | Table 5.8 (`BR-018`) | `MOD-09` | Not started | `TC-037, UAT-04` | Not started |
| `IC-06` | `published_result` rows are immutable (DB trigger rejects `UPDATE` and `DELETE`) | Table 5.8 (`BR-019`, `BR-020`) | `MOD-09` | Not started | `TC-038, TC-086` | Not started |
| `IC-07` | Payment unique by `(provider, provider_reference)` | Table 5.8 (`DBR-06`, `BR-007`) | `MOD-10` | Not started | `TC-044` | Not started |
| `IC-08` | Sum of `payment_allocation.amount` per `payment_id` <= `payment.amount` | Table 5.8 (`P-7`, `BR-007`) | `MOD-10` | Not started | `TC-049, TC-078` | Not started |
| `IC-09` | Sum of `payment_allocation.amount` per `obligation_id` <= `monthly_obligation.amount_due` | Table 5.8 (`BR-007`) | `MOD-10` | Not started | `TC-049` | Not started |
| `IC-10` | Active `seat_reservation` + enrolled count per campaign/grade/stream <= `seat_capacity` | Table 5.8 (`BR-009`) | `MOD-02` | Not started | `TC-010, TC-013` | Not started |
| `IC-11` | `appointment.end_date >= appointment.start_date` | Table 5.8 (`BR-021`) | `MOD-07` | Not started | `TC-007, TC-027` | Not started |
| `IC-12` | `monthly_obligation` `UNIQUE(invoice_id, period_no)` and `period_no > 0` | Table 5.8 (`BR-026`, `C-03`) | `MOD-10` | Not started | `TC-041` | Not started |
| `IC-13` | `receipt.receipt_number` unique and `receipt.payment_id` unique (one receipt per verified payment) | Table 5.8 (`BR-007`) | `MOD-10` | Not started | `TC-045` | Not started |
| `IC-14` | `attendance_record` and `audit_log` rows cannot be deleted (append-only) | Table 5.8 (`BR-029`) | `MOD-08, MOD-16` | Not started | `TC-029, TC-077, TC-086` | Not started |
