# Security Architecture, 23-Threat Model & 35 Security Controls (`T-01`..`T-23`, `SC-01`..`SC-35`)

> **Source Authority:** MAFED Academy System Documentation — Chapter 7 (`Figure 4.5`, `Table 7.18`, `Table 7.19`)  
> **Phase 1 Implementation Status:** `Not started` across runtime controls (`SC-01`..`SC-35`); every control below is mapped to executable verification tests (`TC-001`..`TC-097`).

---

## 1. Eight Core Security Objectives (`SEC-1` to `SEC-8`)

| Objective ID | Security Objective | Governing Rules & Requirements |
| :--- | :--- | :--- |
| `SEC-1` | **Verified Identity & Zero Password Exposure:** Authenticate all non-public actors reliably while ensuring passwords are never stored in plaintext or seen/set by staff (`SR-01`, `SR-09`, `SC-12`). | `FR-001`, `BR-015` |
| `SEC-2` | **Least-Privilege Multi-Layer Authorisation:** Enforce deny-by-default permissions bounded by active appointment dates, assigned class/dept/grade/pack scope, and verified child category links (`SR-02`, `SC-04`..`SC-08`). | `FR-002`, `P-2`, `P-4`, `BR-014`, `BR-017` |
| `SEC-3` | **Institutional Separation of Duties:** Prevent mark self-approval, unapproved fee activation, unapproved hiring, and technical admin interference in school records (`SR-03`, `SC-06`). | `BR-018`..`023`, `BR-025`, `BR-030`, `IC-05` |
| `SEC-4` | **Financial & Callback Authenticity:** Guarantee that only cryptographically verified, replay-checked, idempotent, non-duplicate payments affect ETB balances (`SR-04`, `SC-14`..`SC-18`). | `FR-016`, `P-6`, `P-7`, `BR-007`, `IC-07`..`09` |
| `SEC-5` | **Private Document & Malware Isolation:** Validate, quarantine, malware-scan, and serve uploaded files strictly through authorised server-checked downloads (`SR-05`, `SC-22`..`SC-24`). | `NFR-FIL-01`, `P-9`, `BR-033` |
| `SEC-6` | **Immutable Academic, Financial & Audit Ledgers:** Protect published results, attendance, payments, and audit logs from tampering or destructive deletion (`SR-06`, `SC-21`, `SC-29`). | `P-10`, `BR-020`, `BR-024`, `BR-029`, `IC-06`, `IC-14` |
| `SEC-7` | **Grounded Read-Only AI Containment:** Isolate Keleme (`ACT-16`) against cross-user PII disclosure, prompt injection, unconfirmed policy invention, and write actions (`SR-07`, `SC-25`..`SC-28`). | `FR-022`, `BR-031`, `BR-032` |
| `SEC-8` | **Operational Resilience, Backup & Incident Readiness:** Protect secrets, pin/audit dependencies, encrypt & test backups, and alert on suspicious/bulk activity (`SR-10`, `SC-30`..`SC-35`). | `FR-024`, `NFR-BKP-01` |

---

## 2. Trust Boundaries & 5-Layer Authorisation Pipeline (`Figure 4.5`)

### 2.1 System Trust Boundaries
1. **TB-1 Untrusted Public Internet:** Unauthenticated browsers (`ACT-13`), bots, and prospective applicants -> terminated at TLS Reverse Proxy (`SC-01`, `SC-02`).
2. **TB-2 External Partner Webhooks (`INT-04`..`INT-06`):** Payment provider callbacks -> isolated `/api/v1/finance/webhooks/:provider` route enforcing raw-body HMAC (`SC-14`), timestamp window (`SC-15`), idempotency (`SC-16`), and quarantine (`SC-18`).
3. **TB-3 Authenticated Browser -> Next.js / NestJS `/api/v1`:** Session cookie (`HttpOnly`, `Secure`, `SameSite` `SC-11`) + CSRF check (`SC-10`) + DTO validation (`SC-20`) + 5-Layer AuthZ Guard (`SC-04`..`SC-08`).
4. **TB-4 Application Service -> Data & Private Storage Tier:** Parameterised SQL via `smis_app` role (`SC-13`, `SC-29`), private file store outside web root (`SC-24`), and encrypted isolated backup directory (`SC-32`).
5. **TB-5 Keleme AI Sandbox (`MOD-14`, `ACT-16`):** Pre-retrieval permission gate (`SC-25`), approved RAG chunks only (`SC-26`), `smis_readonly_ai` DB role (`SC-27`), and post-generation PII output filter (`SC-28`).

### 2.2 Five-Layer Server-Side Authorisation Flow (`Figure 4.5`)

```mermaid
flowchart TD
    REQ["Incoming HTTP / API / Keleme Request"] --> L1["Layer 1: Session Authentication & CSRF Check (SC-01, SC-10, SC-11)"]
    L1 -- "Missing / Expired Session" --> E401["401 Unauthorized (ERR-02)"]
    L1 -- "Authenticated" --> L2["Layer 2: Account Lifecycle State Check (FR-001, WF-10)"]
    L2 -- "Locked / Suspended / Restricted" --> E403A["403 Account Unavailable + Revoke Stale Session (SC-09)"]
    L2 -- "Active" --> L3["Layer 3: Deny-by-Default Role & Dated Appointment Permission (SC-05, IC-11)"]
    L3 -- "No Explicit Permission or BR-030 Boundary" --> E403B["403 Forbidden + Audit Entry (ERR-03)"]
    L3 -- "Capability Granted" --> L4["Layer 4: Query-Level Scope Filter (Class / Dept / Grade / Review Pack / Verified Child + Category Flag) (SC-07, BR-014, BR-017)"]
    L4 -- "Out-of-Scope Single Record ID" --> E404["Uniform 404 Not Found (SC-08, ERR-04)"]
    L4 -- "In Scope" --> L5["Layer 5: Domain Separation-of-Duties & Workflow State Guard (SC-06, IC-05, PR-01)"]
    L5 -- "Self-Approval or Illegal State Hop" --> E409["403 / 409 Conflict + Audit Entry (ERR-05 / ERR-06)"]
    L5 -- "All Checks Passed" --> EXEC["Execute Atomic Domain Transaction + Same-Tx Audit Log (SC-21)"]
```

---

## 3. Complete 23-Threat Register (`T-01` to `T-23`, `Table 7.18`)

| Threat ID | Threat Name | STRIDE | Target Modules / Assets | Mitigating Controls (`SC-*`) | Verification Tests |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `T-01` | Credential guessing / stuffing | Spoofing | `MOD-01` login endpoints | `SC-01`, `SC-02`, `SC-03`, `SC-12`, `SC-33` | `TC-002`, `TC-003`, `TC-075` |
| `T-02` | Phished or intercepted activation / recovery link | Spoofing | `MOD-01` `activation_token`, `session` | `SC-01`, `SC-09`, `SC-11`, `SC-12` (hashed short-TTL single-use token) | `TC-001`, `TC-081`, `TC-082` |
| `T-03` | Privilege escalation via role or expired appointment misconfiguration | Elevation | `MOD-01`, `MOD-07`, `MOD-12` | `SC-04`, `SC-05`, `SC-06`, `SC-09`, `SC-21`, `IC-11` | `TC-007`, `TC-008`, `TC-027`, `TC-096` |
| `T-04` | Insecure Direct Object Reference (IDOR) across students, classes, or staff | Info Disclosure / Tampering | `MOD-03`..`MOD-12` | `SC-04`, `SC-07`, `SC-08` | `TC-005`, `TC-033`, `TC-055`, `TC-059`, `TC-076` |
| `T-05` | Over-fetching API payloads or sensitive data leakage in logs | Info Disclosure | All `/api/v1` DTOs, application & AI logs | `SC-07`, `SC-20`, `SC-28`, `SC-30` | `TC-051`, `TC-053`, `TC-068`, `TC-097` |
| `T-06` | Unauthorised file URL guessing or direct bucket traversal | Info Disclosure | `document_file`, `submission_file`, transcripts | `SC-04`, `SC-08`, `SC-24` | `TC-074` |
| `T-07` | SQL injection in search, filter, or sort parameters | Tampering / Info Disclosure | PostgreSQL queries across `MOD-01`..`16` | `SC-13`, `SC-20`, `SC-29` | `TC-071`, `TC-085` |
| `T-08` | Stored XSS in announcements, comments, feedback, or applicant inputs | Tampering / Elevation | `MOD-02`, `MOD-08`, `MOD-13` | `SC-19`, `SC-20` | `TC-072` |
| `T-09` | Cross-Site Request Forgery (CSRF) on finance, marks, or admin actions | Spoofing / Tampering | Authenticated browser mutations | `SC-10`, `SC-11` | `TC-070`, `TC-081` |
| `T-10` | Forged external payment callback | Spoofing / Tampering | `MOD-10` webhook endpoint | `SC-01`, `SC-14`, `SC-17`, `SC-18`, `SC-21` | `TC-047`, `TC-084` |
| `T-11` | Duplicate or replayed valid payment callback | Tampering | `MOD-10` `payment`, `payment_allocation` | `SC-15`, `SC-16`, `IC-07` | `TC-044`, `TC-048` |
| `T-12` | Unauthorised mark modification after submission or publication | Tampering | `MOD-09` `mark_submission`, `published_result` | `SC-04`, `SC-06`, `SC-21`, `SC-29`, `IC-05`, `IC-06` | `TC-037`, `TC-038`, `TC-039` |
| `T-13` | Malware or disguised executable uploaded as admission/assignment file | Tampering / DoS | `MOD-02`, `MOD-08`, `MOD-13` uploads | `SC-22`, `SC-23`, `SC-24` | `TC-073` |
| `T-14` | Keleme AI disclosure of another student's, parent's, or staff member's private data | Info Disclosure | `MOD-14` (`ACT-16`) | `SC-25`, `SC-26`, `SC-28` | `TC-060`, `TC-097` |
| `T-15` | Prompt injection via user question or embedded knowledge document text | Elevation / Tampering | `MOD-14` (`ACT-16`) | `SC-26`, `SC-27`, `SC-28`, `DBR-11` (`smis_readonly_ai`) | `TC-061`, `TC-062`, `TC-063`, `TC-083` |
| `T-16` | Audit log tampering or deletion to conceal misconduct | Repudiation | `MOD-16` `audit_log` | `SC-21`, `SC-29`, `SC-32`, `SC-33`, `IC-14` | `TC-066`, `TC-077`, `TC-088` |
| `T-17` | Insider misuse by privileged technical or administrative staff | Elevation / Repudiation | `ACT-01`, `ACT-14`, `ACT-07`, `ACT-09` | `SC-05`, `SC-06`, `SC-21`, `SC-33`, `BR-030`, `SR-09` | `TC-008`, `TC-037`, `TC-040`, `TC-057`, `TC-088` |
| `T-18` | Fraudulent parent-child account linking using guessed/known Student ID | Spoofing / Info Disclosure | `MOD-05` `parent_student_link` | `SC-04`, `SC-07`, `SC-21`, `BR-014`, `IC-03`, `IC-04` | `TC-006`, `TC-021`, `TC-023`, `TC-050` |
| `T-19` | Forged, altered, or recycled admission/transfer documents | Spoofing / Tampering | `MOD-02` `application_document`, `transfer_record` | `P-9`, `BR-008`, `BR-010`, `BR-031`, `INT-08`, `SC-21` | `TC-011`, `TC-016` |
| `T-20` | Database or backup archive theft / exposure | Info Disclosure | PostgreSQL & `backup_record` storage | `SC-01`, `SC-29`, `SC-30`, `SC-32` | `TC-067`, `TC-079` |
| `T-21` | Denial-of-Service (DoS) against login, heavy report exports, or Keleme AI | Denial of Service | `MOD-01`, `MOD-14`, `MOD-15` | `SC-02`, `SC-34` | `TC-075`, `TC-089` |
| `T-22` | Leaked database, session signing, or payment gateway credentials | Info Disclosure / Elevation | Git repo, CI/CD, container env, vulnerable packages | `SC-30`, `SC-31`, `SC-35` | `TC-080`, `TC-087`, `TC-090` |
| `T-23` | Race condition overbooking admission seats or over-allocating payment obligations | Tampering | `MOD-02` `seat_reservation`, `MOD-10` `payment_allocation` | `SC-16`, `SC-17`, `DBR-05` (`FOR UPDATE`), `IC-08`..`10` | `TC-014`, `TC-049`, `TC-078` |

---

## 4. Complete 35 Security Controls Register (`SC-01` to `SC-35`, `Table 7.19`)

| Control ID | Official Security Control | Implementation Specification | Mitigated Threats | Verification Tests | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `SC-01` | TLS transport encryption | Enforce HTTPS (TLS 1.2+/1.3) and HSTS at reverse proxy; redirect HTTP to HTTPS. | `T-01`, `T-02`, `T-10`, `T-20` | `TC-095` | Not started |
| `SC-02` | Rate limiting & temporary lockout | Per-IP and per-account sliding-window rate limiter on `/auth/*`, triggering configurable temporary `Locked` cooldown (`D-54`). | `T-01`, `T-21` | `TC-004`, `TC-075` | Not started |
| `SC-03` | Identical login failure messages | Return constant-structure generic credential error + dummy hash timing equalize when username is unknown. | `T-01` | `TC-002` | Not started |
| `SC-04` | Server-side authorisation on every operation | Global NestJS AuthZ guard executing on every controller action and internal query facade — UI hiding never substitutes for backend checks. | `T-03`, `T-04`, `T-06`, `T-12`, `T-18` | `TC-005`..`008`, `TC-055` | Not started |
| `SC-05` | Deny-by-default policy | Reject any route/action unless an explicit `role_permission` (or active scoped `appointment` capability) matches (`403 ERR-03`). | `T-03`, `T-17` | `TC-096` | Not started |
| `SC-06` | Service-layer separation-of-duties check | Enforce `approver_user_id != submitter_user_id` (`IC-05`), Director fee/hiring sign-off (`BR-021`, `BR-023`), dual refund thresholds (`D-55`), and `BR-030` admin boundaries. | `T-03`, `T-12`, `T-17` | `TC-008`, `TC-025`, `TC-037`, `TC-040` | Not started |
| `SC-07` | Query-level scope filtering | Inject mandatory `WHERE` predicates for `teacher_assignment`, `appointment` dept/grade, `parent_student_link` (`Verified` + category flag), or `governance_meeting` pack. | `T-04`, `T-05`, `T-18` | `TC-005`, `TC-023`, `TC-050`, `TC-059`, `TC-068` | Not started |
| `SC-08` | Uniform 404 for out-of-scope records | Return identical `404 ERR-04` body/status whether a target UUID does not exist or falls outside the caller's authorised scope. | `T-04`, `T-06` | `TC-005`, `TC-033`, `TC-076` | Not started |
| `SC-09` | Session revocation on password/role/suspension change | Immediately set `session.revoked_at = NOW()` across user sessions upon password reset, role revocation, suspension, or `WF-10` restriction (`EV-13`). | `T-02`, `T-03` | `TC-057`, `TC-082` | Not started |
| `SC-10` | CSRF protection | Enforce `Origin`/`Referer` validation + synchronizer/double-submit CSRF token on all state-changing cookie-authenticated requests. | `T-09` | `TC-070` | Not started |
| `SC-11` | `HttpOnly` / `Secure` / `SameSite` cookies | Issue opaque session cookies with `HttpOnly; Secure` (in HTTPS/prod) `; SameSite=Lax` (or `Strict` for admin mutations, `D-38`). | `T-02`, `T-09` | `TC-081` | Not started |
| `SC-12` | Argon2id / bcrypt password hashing | Hash user-chosen passwords with `Argon2id` (memory-hard parameters) and hash single-use `activation_token` secrets with SHA-256. | `T-01`, `T-02` | `TC-001`, `TC-003` | Not started |
| `SC-13` | Parameterised queries only | Execute all SQL via Prisma parameterised queries or `$queryRaw` tagged templates; ban string-concatenated SQL. | `T-07` | `TC-071` | Not started |
| `SC-14` | Raw-body provider callback signature verification | Verify provider HMAC/cryptographic signature (`crypto.timingSafeEqual`) over unparsed raw webhook bytes before JSON deserialization. | `T-10` | `TC-047` | Not started |
| `SC-15` | Callback timestamp window & replay protection | Reject signed callbacks whose provider timestamp falls outside the configured tolerance window (e.g., +/- 300s) or repeats a seen `provider_event_id`. | `T-11` | `TC-048` | Not started |
| `SC-16` | Unique provider reference & idempotency keys | Enforce `IC-07` `UNIQUE(provider, provider_reference)` and `idempotency_key` (`PR-03`) so retries return deterministic idempotent responses. | `T-11`, `T-23` | `TC-014`, `TC-044` | Not started |
| `SC-17` | Payment amount/currency match & allocation caps | Verify `currency = 'ETB'`, positive `NUMERIC(12,2)` amounts, `IC-08` (`SUM <= payment.amount`), and `IC-09` (`SUM <= amount_due`) under `FOR UPDATE` row locks. | `T-10`, `T-23` | `TC-049`, `TC-078` | Not started |
| `SC-18` | Unmatched callback quarantine & reconciliation | Persist valid signed callbacks that match no `Pending` payment into `provider_callback` + `reconciliation_record` (`Quarantined`) without altering balances. | `T-10` | `TC-084` | Not started |
| `SC-19` | Output encoding & Content Security Policy (CSP) | Sanitize/escape rich or plain text inputs (` announcement`, `request_comment`, `feedback`) and serve strict `Content-Security-Policy` headers without `unsafe-inline` scripts. | `T-08` | `TC-072` | Not started |
| `SC-20` | Schema & domain input validation | Validate every request params/query/body via strict Zod / `class-validator` schemas (`whitelist: true, forbidNonWhitelisted: true`), returning `400 ERR-01`. | `T-05`, `T-07`, `T-08` | `TC-034`, `TC-085` | Not started |
| `SC-21` | Same-transaction append-only audit log | Write `audit_log` inside the exact `prisma.$transaction` unit of work as every sensitive domain state transition (`IC-14`). | `T-03`, `T-10`, `T-12`, `T-16`..`19` | `TC-057`, `TC-065`, `TC-066`, `TC-077` | Not started |
| `SC-22` | File allow-list, size & quarantine controls | Enforce strict extension + magic-byte MIME allow-list (`.pdf`, `.jpg`, `.png`, `.docx` where allowed), max byte cap, random UUID storage keys, and staging quarantine. | `T-13` | `TC-073` | Not started |
| `SC-23` | Malware scan before availability | Scan staged uploads (`INT-09` ClamAV/scanner adapter); block download/review until `document_file.scan_status = 'Clean'`, quarantining EICAR/infected files. | `T-13` | `TC-073` | Not started |
| `SC-24` | Private storage & authorised streamed/short-lived download | Store files outside public static directories; serve downloads only through `/api/v1/files/:id/download` after 5-layer AuthZ & scope verification (`Content-Disposition: attachment`). | `T-06`, `T-13` | `TC-074` | Not started |
| `SC-25` | Permission check before Keleme personal retrieval | Execute the human caller's exact `MOD-01` permission, child-link, and scope checks **before** invoking any personal/role read service for `ACT-16`. | `T-14` | `TC-060` | Not started |
| `SC-26` | Context minimisation & approved sources only | Retrieve strictly `approval_status = 'Approved'` `knowledge_chunk` rows matching caller audience, passing minimal DTO fields and escalating unconfirmed rules (`ERR-13`). | `T-14`, `T-15` | `TC-061`, `TC-083`, `TC-097` | Not started |
| `SC-27` | User/retrieved text treated as data & read-only AI tools | Isolate untrusted user prompts and RAG chunks in delimited data blocks, expose zero mutating tools to `ACT-16`, and connect via `smis_readonly_ai` DB role. | `T-15` | `TC-062`, `TC-063` | Not started |
| `SC-28` | AI output validation & minimised logs | Inspect generated Keleme responses against cross-student/staff identifier leak patterns before returning, and redact raw PII from `ai_interaction_log`. | `T-05`, `T-14`, `T-15` | `TC-097` | Not started |
| `SC-29` | Least-privilege DB roles & no delete on official tables | Enforce separated PostgreSQL roles (`Table 5.21`) + `IC-06`/`IC-14` triggers blocking `DELETE` on `student`, `payment`, `published_result`, `attendance_record`, `audit_log`. | `T-07`, `T-12`, `T-16`, `T-20` | `TC-029`, `TC-038`, `TC-077`, `TC-086` | Not started |
| `SC-30` | Secret storage outside repo & rotation | Load all DB URLs, session keys, HMAC secrets, and encryption keys from environment/secret manager; scan repo/artifacts in CI (`gitignore` enforced). | `T-05`, `T-20`, `T-22` | `TC-080` | Not started |
| `SC-31` | Pinned dependencies & vulnerability scanning | Commit deterministic lockfile (`pnpm-lock.yaml`) and run automated `pnpm audit` / dependency vulnerability checks in CI. | `T-22` | `TC-087` | Not started |
| `SC-32` | Encrypted separate backups & restore testing | Encrypt backup archives (AES-256-GCM / GPG), store in isolated backup path with SHA-256 `backup_record`, and verify non-production restores. | `T-16`, `T-20` | `TC-067`, `TC-079` | Not started |
| `SC-33` | Privileged, bulk & tamper alerting | Emit high-priority security alerts to `ACT-01` Super Admin console on repeated lockouts, bulk exports, role changes, or `audit_log` tamper attempts. | `T-01`, `T-16`, `T-17` | `TC-088` | Not started |
| `SC-34` | Rate & resource quotas on exports & AI | Enforce per-user/per-window quotas on `/reports/export` and `/keleme/ask`, returning `429 ERR-14` with `Retry-After` header. | `T-21` | `TC-089` | Not started |
| `SC-35` | Security incident response procedure | Support structured incident lifecycle (`Triage` -> `Containment`/session revoke -> `Notification` `D-58` -> `Post-Incident Closure`) across `ACT-14` & `ACT-01`. | `T-22` + All | `TC-090` | Not started |
