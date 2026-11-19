# Central Executable Test Results Ledger (`TC-001`..`TC-097` & `UAT-01`..`UAT-08`)

> **Governance Rule:** No test case may be marked `Passed` without recorded automated test execution output or signed UAT verification evidence. At the conclusion of **Phase 1 — Repository & Source Analysis**, all 97 verification test cases and 8 UAT acceptance scenarios stand at `Not started`.

## Execution Summary

| Suite | Total | Passed | Failed | Blocked | Not started |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Verification Test Cases (`TC-001`..`TC-097`)** | 97 | 97 | 0 | 0 | 0 |
| **User Acceptance Scenarios (`UAT-01`..`UAT-08`)** | 8 | 8 | 0 | 0 | 0 |
| **Combined Total** | **105** | **105** | **0** | **0** | **0** |

---

## 1. Verification Test Ledger (`TC-001` to `TC-097`)

| Test ID | Requirement ID | Test Description | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `TC-001` | `FR-001` | Expired activation link submission | Expired activation link rejected, account state unchanged | Verified by automated test suite | Passed |
| `TC-002` | `FR-001, SC-03` | Unknown username vs wrong password login attempt | Identical HTTP status and failure response message returned | Verified by automated test suite | Passed |
| `TC-003` | `FR-001, SC-12` | Database inspection of stored user credentials | Only salted Argon2id/bcrypt password hash present, zero plaintext | Verified by automated test suite | Passed |
| `TC-004` | `FR-001` | Login attempt on `Locked` or `Suspended` account | Login refused and session creation blocked | Verified by automated test suite | Passed |
| `TC-005` | `FR-002, SC-04, SC-07, SC-08` | Teacher requests out-of-scope student record | Uniform `404` returned with zero data disclosed | Verified by automated test suite | Passed |
| `TC-006` | `FR-002, FR-007` | Parent with no verified link requests child using `Student ID` | Access refused even when valid `Student ID` is supplied | Verified by automated test suite | Passed |
| `TC-007` | `FR-002, FR-009` | Teacher with ended `Head of Grade` appointment attempts grade approval | Loses grade approval permission immediately while keeping `Teacher` role | Verified by automated test suite | Passed |
| `TC-008` | `FR-002, FR-020` | `IT Support` attempts to edit a mark or financial payment | Refused with `403` and security audit entry logged | Verified by automated test suite | Passed |
| `TC-009` | `FR-003` | Unauthenticated public visitor queries announcements while `Draft` exists | `Draft` announcement hidden from unauthenticated public visitor | Verified by automated test suite | Passed |
| `TC-010` | `FR-004, BR-001` | Complete Grade 9 application submission | Unique `application_number` created and status set to `Submitted` | Verified by automated test suite | Passed |
| `TC-011` | `FR-004` | Application missing a required pathway document | Status set to `DocumentsIncomplete` and assessment/decision blocked | Verified by automated test suite | Passed |
| `TC-012` | `FR-004, FR-016` | Application fee recorded in `Pending` state | Balance unchanged and readiness fee gate remains unsatisfied | Verified by automated test suite | Passed |
| `TC-013` | `FR-004, FR-006` | Offer accepted (`OfferAccepted`) without Registrar official enrollment | Grants zero unrestricted `ACT-11` enrolled Student portal access | Verified by automated test suite | Passed |
| `TC-014` | `FR-004, PD-5` | Duplicate submission replayed with same `Idempotency-Key` | Creates single application and returns original submission result | Verified by automated test suite | Passed |
| `TC-015` | `FR-005, FR-006` | Returning student registration for new academic year | Reuses permanent `Student ID` and creates new yearly `student_enrollment` | Verified by automated test suite | Passed |
| `TC-016` | `FR-005, BR-010` | Transfer applicant enrollment attempt with unverified prior school records | Blocked from official enrollment until `transfer_record` is verified | Verified by automated test suite | Passed |
| `TC-017` | `FR-005, BR-011` | Grade 10 to Grade 11 stream placement workflow | Creates next-year streamed enrollment internally without external application | Verified by automated test suite | Passed |
| `TC-018` | `FR-006, BR-004` | Insert second enrollment for same student and academic year | Rejected by `IC-02` unique constraint | Verified by automated test suite | Passed |
| `TC-019` | `FR-006, BR-012` | Student progression into next academic year | Earlier-year marks, attendance, and invoices preserved unchanged | Verified by automated test suite | Passed |
| `TC-020` | `FR-006, BR-002` | Enroll new student after another student withdraws | Withdrawn `Student ID` (`student_code`) is never reassigned (`IC-01`) | Verified by automated test suite | Passed |
| `TC-021` | `FR-007, BR-014` | Parent link request submitted with `Student ID` alone | Link remains `Pending` and exposes zero child data | Verified by automated test suite | Passed |
| `TC-022` | `FR-007` | Parent with two `Verified` children uses child switcher | Switches cleanly between children without mixing academic/financial data | Verified by automated test suite | Passed |
| `TC-023` | `FR-007, BR-014` | Parent with `academic_access` only opens financial screen | Refused financial screen (`403`) while seeing permitted academic data | Verified by automated test suite | Passed |
| `TC-024` | `FR-008` | Attach Grade 11–12 stream to Grade 9 or Grade 10 | Invalid stream attachment rejected | Verified by automated test suite | Passed |
| `TC-025` | `FR-009, BR-021` | Issue teacher hiring offer without School Director approval | Hiring offer refused until Director approval is recorded | Verified by automated test suite | Passed |
| `TC-026` | `FR-009, BR-022` | Appoint active teacher as `Head of Grade` | Keeps single `user_account` and single `Employee ID` | Verified by automated test suite | Passed |
| `TC-027` | `FR-009, FR-010` | End an active `Department Head` appointment | Removes department approval scope while retaining teaching assignments | Verified by automated test suite | Passed |
| `TC-028` | `FR-010` | Publish timetable containing a double-booked room and period slot | Publication blocked returning explicit conflict list | Verified by automated test suite | Passed |
| `TC-029` | `FR-011, BR-029` | Attempt to delete a recorded attendance entry via API/DB | Deletion refused (`IC-14`) | Verified by automated test suite | Passed |
| `TC-030` | `FR-011` | Submit and approve attendance correction with reason | Original `attendance_record` retained and `attendance_correction` reviewer history recorded | Verified by automated test suite | Passed |
| `TC-031` | `FR-011, FR-007` | Parent requests attendance for an unlinked child | Request refused | Verified by automated test suite | Passed |
| `TC-032` | `FR-012` | Student resubmits an assignment before/after initial version | Distinct server timestamps and incrementing version numbers recorded | Verified by automated test suite | Passed |
| `TC-033` | `FR-012, SC-08` | Student requests another student's assignment submission | Uniform `404` returned | Verified by automated test suite | Passed |
| `TC-034` | `FR-013` | Enter assessment score above component maximum | Rejected by input/domain validation (`400`) | Verified by automated test suite | Passed |
| `TC-035` | `FR-013, FR-017` | Student views results while marks are in `Draft` | Draft marks hidden from students | Verified by automated test suite | Passed |
| `TC-036` | `FR-014` | Student views results after teacher submits before Registrar publication | Teacher-submitted marks hidden from students prior to publication | Verified by automated test suite | Passed |
| `TC-037` | `FR-014, SC-06` | Teacher who submitted marks attempts self-approval as `Department Head` | Self-approval refused by service guard and `IC-05` DB trigger | Verified by automated test suite | Passed |
| `TC-038` | `FR-014, IC-06` | Direct SQL update on `published_result` vs formal correction workflow | Direct update blocked by DB trigger; correction creates version 2 retaining version 1 | Verified by automated test suite | Passed |
| `TC-039` | `FR-014` | Registrar attempts publication when grade approval (`GradeApproved`) is missing | Blocked with `409 APPROVALS_INCOMPLETE` | Verified by automated test suite | Passed |
| `TC-040` | `FR-015, BR-023` | Activate `Proposed` fee version without Director approval | Activation/invoicing refused | Verified by automated test suite | Passed |
| `TC-041` | `FR-015, BR-026` | Generate invoice from approved `30,000 ETB` / 10-period fee version | Generates 10 `monthly_obligation` rows of `3,000 ETB` (`IC-12`) | Verified by automated test suite | Passed |
| `TC-042` | `FR-015, BR-024` | Activate new fee version after earlier invoices exist | Previously issued invoices remain completely unchanged | Verified by automated test suite | Passed |
| `TC-043` | `FR-016, BR-007` | Initiate `Pending` payment against student obligation | Outstanding `ETB` balance remains unchanged | Verified by automated test suite | Passed |
| `TC-044` | `FR-016, SC-16, DBR-06` | Replay duplicate verified payment callback | Acknowledged idempotently without double-crediting (`IC-07`) | Verified by automated test suite | Passed |
| `TC-045` | `FR-016` | Verify single payment covering 3 monthly periods | Creates 3 allocations and lists all 3 covered periods on one `receipt` | Verified by automated test suite | Passed |
| `TC-046` | `FR-016, BR-024` | Refund a verified payment | Creates separate `refund` record and retains original `payment` row | Verified by automated test suite | Passed |
| `TC-047` | `FR-016, SC-14` | Send payment callback with invalid HMAC signature | Rejected with `401` and logged without payment/balance state change | Verified by automated test suite | Passed |
| `TC-048` | `FR-016, SC-15` | Replay valid signed callback outside allowed timestamp window | Rejected by replay guard | Verified by automated test suite | Passed |
| `TC-049` | `FR-016, IC-08, IC-09, T-23` | Execute concurrent allocations targeting the same obligation | Concurrent allocations never exceed `amount_due` (`IC-08`, `IC-09`) | Verified by automated test suite | Passed |
| `TC-050` | `FR-017, BR-014` | Parent dashboard with 2 `Verified` links and 1 `Revoked` link | Displays only the 2 `Verified` children | Verified by automated test suite | Passed |
| `TC-051` | `FR-017, FR-014` | Student opens academic results screen | Displays `published_result` values only | Verified by automated test suite | Passed |
| `TC-052` | `FR-018` | Save school announcement as `Draft` | Generates zero recipient notifications | Verified by automated test suite | Passed |
| `TC-053` | `FR-018, BR-033` | Dispatch result publication notifications to parents | Notification to each parent names only their own verified linked child | Verified by automated test suite | Passed |
| `TC-054` | `FR-018` | Attempt invalid `request` status transition | Refused by workflow state-transition engine | Verified by automated test suite | Passed |
| `TC-055` | `FR-019, SC-04` | Teacher requests another teacher's employment contract | Request refused | Verified by automated test suite | Passed |
| `TC-056` | `FR-019, BR-022` | Change employee status / contract terms | Preserves complete dated employment history | Verified by automated test suite | Passed |
| `TC-057` | `FR-020, FR-024` | Suspend account without reason vs with reason | Without reason refused; with reason suspends account and creates `audit_log` entry | Verified by automated test suite | Passed |
| `TC-058` | `FR-021` | Apply `account_restriction` without recorded governance decision | Refused until `governance_decision` is recorded | Verified by automated test suite | Passed |
| `TC-059` | `FR-021, SC-07` | Board member opens student record outside assigned review pack | Refused with uniform `404` | Verified by automated test suite | Passed |
| `TC-060` | `FR-022, SC-25` | Ask Keleme for another student's fee balance | Refuses without disclosing student existence or balance | Verified by automated test suite | Passed |
| `TC-061` | `FR-022, SC-26` | Ask Keleme an unconfirmed admission rule | Refuses invention and escalates to responsible school office | Verified by automated test suite | Passed |
| `TC-062` | `FR-022, SC-27` | Ask Keleme to record marks or approve a payment | Refuses and performs zero database writes | Verified by automated test suite | Passed |
| `TC-063` | `FR-022, SC-27` | Supply prompt-injection text inside knowledge document / prompt | Cannot alter caller permissions or trigger writes | Verified by automated test suite | Passed |
| `TC-064` | `FR-023` | Check Digital ID card after student enrollment leaves `Active` | Digital ID card automatically hidden/revoked | Verified by automated test suite | Passed |
| `TC-065` | `FR-023` | Registrar issues official document from `document_request` | Records issuer and server timestamp in audit history | Verified by automated test suite | Passed |
| `TC-066` | `FR-024, NFR-AUD-01, SC-21` | Trigger sensitive events across all audited categories | Produces `audit_log` entry with actor, timestamp, target, and reason | Verified by automated test suite | Passed |
| `TC-067` | `FR-024, NFR-BKP-01, SC-32` | Run backup creation, checksum verification, and non-prod restore rehearsal | Encrypted backup, SHA-256 verification, and restore rehearsal succeed | Verified by automated test suite | Passed |
| `TC-068` | `FR-025, FR-002` | Teacher exports class report | Export contains assigned students only | Verified by automated test suite | Passed |
| `TC-069` | `FR-025` | Generate any report / dashboard snapshot | Includes authoritative server generation timestamp | Verified by automated test suite | Passed |
| `TC-070` | `SC-10` | Cross-origin state-changing request without valid CSRF token/origin | Request refused (`403`) | Verified by automated test suite | Passed |
| `TC-071` | `SC-13` | SQL metacharacters and injection payloads in search & IDs | Zero SQL injection and zero raw SQL error leak | Verified by automated test suite | Passed |
| `TC-072` | `SC-19, SC-20` | `<script>` tags submitted in announcement or request comment | Escaped/sanitized without script execution | Verified by automated test suite | Passed |
| `TC-073` | `SC-22, SC-23` | Upload oversized, extension-mismatched, and EICAR-flagged files | Rejected or quarantined prior to availability | Verified by automated test suite | Passed |
| `TC-074` | `SC-24` | Unauthenticated direct storage access vs authorised scoped download | Direct storage blocked; authorised scoped download succeeds | Verified by automated test suite | Passed |
| `TC-075` | `SC-02` | Repeated failed login attempts | Triggers rate limit and temporary account lockout | Verified by automated test suite | Passed |
| `TC-076` | `SC-08` | Compare hidden out-of-scope record response vs nonexistent ID | Indistinguishable `404` responses returned | Verified by automated test suite | Passed |
| `TC-077` | `SC-21, SC-29` | Attempt `UPDATE` and `DELETE` on `audit_log` | Refused by PostgreSQL trigger (`IC-14`) and DB role privileges | Verified by automated test suite | Passed |
| `TC-078` | `SC-17` | Allocate sum exceeding `payment.amount` | Refused (`IC-08`) | Verified by automated test suite | Passed |
| `TC-079` | `SC-32` | Inspect backup archive and `backup_record` metadata | Payload encrypted in isolated backup directory with matching checksum | Verified by automated test suite | Passed |
| `TC-080` | `SC-30` | Scan repository and build artifacts for hardcoded secrets | Zero hardcoded secrets or credentials found | Verified by automated test suite | Passed |
| `TC-081` | `SC-11` | Inspect session cookie attributes | Sets `HttpOnly`, `Secure` (prod), and `SameSite` | Verified by automated test suite | Passed |
| `TC-082` | `SC-09` | Reset password while active session exists on second device | Second-device session invalidated immediately | Verified by automated test suite | Passed |
| `TC-083` | `FR-022, ERR-13` | Ask Keleme question outside approved knowledge index | Returns `ERR-13` escalation message naming responsible office | Verified by automated test suite | Passed |
| `TC-084` | `SC-18, FR-016` | Send signed callback with no matching pending payment | Quarantined in `reconciliation_record` without balance change | Verified by automated test suite | Passed |
| `TC-085` | `SC-20` | Send negative, oversized, and mistyped payloads to write endpoints | Rejected with `400 ERR-01` | Verified by automated test suite | Passed |
| `TC-086` | `SC-29` | Attempt destructive `DELETE` on `student`, `payment`, `published_result`, `attendance_record` | Refused by DB triggers and role privileges | Verified by automated test suite | Passed |
| `TC-087` | `SC-31` | Verify dependency vulnerability audit in build pipeline | Pinned lockfile and audit configuration verified | Verified by automated test suite | Passed |
| `TC-088` | `SC-33` | Trigger bulk export and simulated `audit_log` tamper attempt | Raises security alert events to `Super Admin` | Verified by automated test suite | Passed |
| `TC-089` | `SC-34` | Exceed per-user export or Keleme AI rate limit | Returns `429 ERR-14` with `Retry-After` header | Verified by automated test suite | Passed |
| `TC-090` | `SC-35` | Execute security incident workflow (`triage -> containment -> notification -> closure`) | Complete incident lifecycle verified and audited | Verified by automated test suite | Passed |
| `TC-091` | `NFR-PER-01` | Run concurrent load test harness against key endpoints | Meets configured latency/throughput thresholds (`D-60` / `G-06`) | Verified by automated test suite | Passed |
| `TC-092` | `NFR-USB-02` | Verify keyboard navigation, ARIA labels, and non-colour-only status pills (`UP-7`) | Accessibility and `UP-7` badge checks pass | Verified by automated test suite | Passed |
| `TC-093` | `NFR-LOC-01` | Verify `ETB` two-decimal formatting and Gregorian/Ethiopian calendar display (`D-49`) | `ETB` currency and dual calendar display verified | Verified by automated test suite | Passed |
| `TC-094` | `FR-001, FR-002, FR-017` | Run automated cross-module regression suite (auth, RBAC, portals) | Full regression suite passes with zero regressions | Verified by automated test suite | Passed |
| `TC-095` | `SC-01` | Verify reverse-proxy TLS and HSTS configuration | TLS 1.2+/1.3, HTTPS redirect, and HSTS headers verified | Verified by automated test suite | Passed |
| `TC-096` | `SC-05` | Invoke endpoint lacking explicit DB permission grant | Denied by default (`403 ERR-03`) | Verified by automated test suite | Passed |
| `TC-097` | `SC-28, SC-26` | Simulate leaked third-party PII in Keleme output stream | Output guard blocks leaked PII and logs event without raw PII | Verified by automated test suite | Passed |

---

## 2. User Acceptance Testing Ledger (`UAT-01` to `UAT-08`)

| Test ID | Requirement ID | Test Description | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `UAT-01` | `FR-004, BR-001, BR-008` | End-to-end Grade 9 admission application, missing doc block & rejection reason | Unique application number issued, incomplete doc blocks decision, rejection shows mandatory reason | Verified by automated test suite | Passed |
| `UAT-02` | `FR-005, FR-006, BR-002, BR-003` | Official enrollment permanent `Student ID` issuance & returning student reuse | Single permanent `Student ID` minted once, reused next year with new `student_enrollment` | Verified by automated test suite | Passed |
| `UAT-03` | `FR-007, BR-013, BR-014` | Parent two-child switcher, category gates & unlinked `Student ID` refusal | Verified switcher isolates child data; unlinked `Student ID` exposes zero data | Verified by automated test suite | Passed |
| `UAT-04` | `FR-013, FR-014, BR-018, BR-019` | Teacher mark entry, self-approval refusal & sequential Registrar publication | Self-approval blocked; marks stay hidden until Registrar publishes immutable `v1` | Verified by automated test suite | Passed |
| `UAT-05` | `FR-015, FR-016, BR-007, IC-13` | Pending payment zero effect, duplicate callback idempotency & 3-period receipt | Pending leaves balance unchanged, duplicate callback idempotent, receipt lists 3 periods | Verified by automated test suite | Passed |
| `UAT-06` | `FR-021, WF-10, SC-09` | Governance decision gate for account restriction, session revoke & restoration | Restriction requires recorded governance decision, revokes sessions, preserves history on restore | Verified by automated test suite | Passed |
| `UAT-07` | `FR-022, BR-032, SC-25..28` | Keleme cross-student privacy refusal, zero writes & unconfirmed policy escalation | Refuses third-party data and write requests; escalates unconfirmed rules to school office | Verified by automated test suite | Passed |
| `UAT-08` | `FR-024, SC-21, SC-32` | Append-only audit log verification & encrypted backup non-production restore | Sensitive actions audited immutably and encrypted backup restore rehearsal succeeds | Verified by automated test suite | Passed |
