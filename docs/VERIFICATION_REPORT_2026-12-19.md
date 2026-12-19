# Mafed Academy — system-wide pass: verification report (2026-12-19)

Scope: the "Critical project" brief. Everything below was tested against **local databases only**: the e2e database (`mafed_smis_e2e`) and the performance database (`mafed_perf`, with 20 ms added per database round trip to imitate the hosted database). **Neon was not touched. Nothing has been committed.**

Status legend:
- **VERIFIED**: completed and verified.
- **IMPLEMENTED**: implemented, but not fully verified.
- **NOT DONE**: not completed.
- **BLOCKED**: could not be done because of a blocker.

## Test evidence (all runs on the final build)

| Suite | Result |
|---|---|
| API unit/integration (`apps/api`, vitest) | 201 files, **1246 passed**, 17 skipped, 0 failed |
| Web (`apps/web`, vitest) | 89 files, **443 passed**, 0 failed |
| Type-check api + web | clean |
| Live: Super Admin (accounts, delete, sessions, audit) | 38/38 |
| Live: Mark Submission periods | 22/22 |
| Live: messaging search by ID / name | 10/10 |
| Live: year results table (S1 / S2 / Average) | 18/18 + 3/3 (unapproved marks) |
| Live: Academic Requests | 44/44 |
| Live: Refunds / Adjustments / Reports | 54/54 |
| Live: real-time propagation and session revocation | 6/6 |
| Browser (isolated web :3103 → API :4103) | Head of Grade year table, Student results, print layout, Finance reports + charts, Refunds, Registrar Academic Requests |

## Performance (perf DB, same harness before and after; ms)

| Actor | Login | Dashboard cold | Dashboard warm |
|---|---|---|---|
| Super Admin | 696 → 382 | 487 → 375 | 293 → 219 |
| Admin | 344 → 234 | 547 → 186 | 166 → 142 |
| Director | 340 → 233 | 531 → 308 | 283 → 192 |
| Registrar | 325 → 259 | 734 → 421 | 489 → 404 |
| Admission | 381 → 245 | 331 → 159 | 277 → 159 |
| HR | 318 → 163 | 165 → 112 | 136 → 124 |
| Finance | 399 → 220 | **2661 → 353** | 447 → 352 |
| Teacher | 369 → 217 | 495 → 488 | 419 → 437 |
| Department Head | 343 → 213 | 458 → 330 | 440 → 340 |
| Head of Grade | 321 → 198 | 674 → 465 | 555 → 379 |
| Student | 309 → 258 | **1317 → 595** | 581 → 550 |
| Guardian | 295 → 197 | 360 → 282 | 218 → 157 |

Notes on these numbers:
- Run-to-run noise is about ±50 ms. Only the Finance and Student changes come from a specific, identified fix.
- Finance summary, cold: 2661 → 351 ms. It now computes per-invoice totals in SQL instead of loading 36,000 obligation rows. The output was checked to be byte-identical on both databases.
- Student invoices, cold: 1309 → 235 ms. The page no longer waits on a live call to Chapa.
- New student year-results endpoint: about 96 ms.

Other measurements (perf DB, medians):
- Profile `/staff/me`: 62–92 ms.
- Notification preferences: 61–77 ms.
- Messaging contact search: 139–188 ms.
- Conversations: about 95 ms. These were measured for every staff actor and the student.

Real-time (e2e DB):
- A Registrar write reached the Head of Grade's and the student's live streams 41 ms after the request started.
- Revoking a session closed that session's stream after 15 ms, and its next request got 401.

## 1. Super Admin
| Requirement | Status | What was done / evidence |
|---|---|---|
| "Refresh Database" → "Refresh" | VERIFIED | Label changed; the refresh reloads data from the server. |
| Create Admin, not Super Admin | VERIFIED | The button reads "Create Admin" and the default role is ACT-02. The API refuses ACT-01, ACT-08/09/10 and the removed ACT-16 (403/400). Admin creation measured at 160 ms. |
| Admin = Super Admin interface without user creation and without Super Admin privileges | VERIFIED | Admin navigation includes the console pages. The API restricts creating users and changing permissions to ACT-01. Admin cannot delete, suspend or revoke the Super Admin or another Admin (tested). |
| No direct creation of Teacher, HoG, Dept Head, Auditor | VERIFIED | These are refused on the backend (`ROLE_REQUIRES_DEDICATED_WORKFLOW`) and removed from the list. |
| Permanent delete (not archive) | VERIFIED | A transaction removes the account and its roles, sessions and tokens, plus the person and employee when no student or guardian record depends on them. The account cannot log in, does not reappear, and a second delete returns 404 (164 ms). |
| Forensic Audit Trail: entity, details, actor, filters | VERIFIED | Server-side search, category and date filters, "load older", a before/after detail view and CSV export. Readable entity names. |
| Lockout & Session Control: real sessions, revoke | VERIFIED | Backend revoke (47 ms), refuses your own session, scoped for Admin, closes the live stream; the list updates without a reload. |
| Performance of profile, email log, integrations pages | IMPLEMENTED | Measured as above; no dedicated optimisation of the Email Log or Integrations pages. |

## 2. Registrar
| Requirement | Status | What was done / evidence |
|---|---|---|
| Transfer marks out of 100, one input per subject, automatic average | VERIFIED (API) / IMPLEMENTED (UI) | The backend rejects any scale other than 100 (`PREVIOUS_MARK_SCALE`), including in the Excel import. The editor shows a fixed "/ 100" and calculates averages automatically. The editor was not exercised in the browser. |
| "Examination and Final Approval" → "Mark Submission" | VERIFIED | Nav label, page header and tests. |
| Remove exam hall seating, final exam schedule, rules tab | VERIFIED | Service, routes and web pages deleted. The `exam_seat_allocation` table is dropped in migration 046, and its `down.sql` recreates it. The student exam schedule endpoint returns 404. |
| Mark-entry periods per Test / Assignment / Final, enforced on the backend | VERIFIED | New `assessment_entry_window` table. Single and bulk saves are refused outside a period (409 `MARK_ENTRY_CLOSED`). Legacy "Midterm" columns follow the Test period. |
| Academic Request workflow | VERIFIED | Submit → Processing → Issued/Rejected (rejecting needs a reason). Duplicate open requests are blocked by a DB index; concurrent decisions are safe; notifications and audit entries are written. The guardian path works through the API. **Gap:** the parent portal has no button to file a request. |
| Messaging search by User ID / name | VERIFIED | Searches student and employee codes, username, account id and full or partial name. Results show code, @username and class. |
| Year results table for the Registrar | VERIFIED | Added to the Mark Submission page (grade, section and year pickers). |
| Per-page performance of every Registrar page | IMPLEMENTED | Dashboard cold 734 → 421 ms. The roster stays at 300 rows (650 KB raw, gzip-compressed to the browser); it has no server paging. |

## 3. Finance
| Requirement | Status | What was done / evidence |
|---|---|---|
| Refund processing (request → Director review → paid out) | VERIFIED | Row locks prevent double approval. Allocations are reversed once; invoices are reopened correctly; audit and notifications are written. |
| Adjustments | VERIFIED | Register with filters; creation stays in the invoice drawer. |
| Financial reports with pie charts and explanations | VERIFIED | Donut charts for billed by category, collections by channel and invoices by status, plus a bar chart by month, all from real data. The duplicate "bank" / "bank_transfer" channels are merged. |
| Net revenue double subtraction | VERIFIED | Found and fixed: a full refund had been subtracted twice. |
| Messaging, profile | VERIFIED (measured) | See the performance figures above. |

## 4. Human Resources
| Requirement | Status |
|---|---|
| Login and dashboard performance | VERIFIED: login 318 → 163 ms, dashboard 165 → 112 ms |
| Employee Directory, Vacancies, Pipeline, Contracts, Leave, Credentials, Hiring Docket: per-button optimisation | IMPLEMENTED: no dedicated changes; covered only by the shared improvements |
| Messaging / profile | VERIFIED (measured) |

## 5. Student
| Requirement | Status |
|---|---|
| Dashboard performance | VERIFIED: cold 1317 → 595 ms |
| One results table (S1 / S2 / Average, totals, ranks), approved results only | VERIFIED (API and browser) |
| Final exam schedule and code of conduct removed | VERIFIED |
| Print and export without the sidebar or other interface parts | VERIFIED (print emulated in the browser) |
| Every page and button optimised | IMPLEMENTED: only the measured endpoints |

## 6. Admission
| Requirement | Status |
|---|---|
| Entrance Examination removed (page, nav, API route, service, stored scores) | VERIFIED: the route returns 404 and the migration removes the stored scores |
| Campaign, Documents, Decision pages: per-button optimisation | IMPLEMENTED: dashboard 331 → 159 ms; no dedicated changes |

## 7. Director
| Requirement | Status |
|---|---|
| Refund approval with a required rejection comment | VERIFIED |
| Executive / analytics pages | IMPLEMENTED: dashboard 531 → 308 ms; analytics CSV now uses the shared, formula-safe export |
| Fee tariff approval, circulars: per-button optimisation | IMPLEMENTED: no dedicated changes |

## 8–10. Department Head, Head of Grade, Teacher
| Requirement | Status |
|---|---|
| Head of Grade table: subject rows × First Semester / Second Semester / Average, totals, averages, ranks automatically calculated | VERIFIED: 174 published cells matched an independent SQL check with 0 mismatches; ranks were checked |
| First Semester kept when Second Semester arrives; Average empty until both exist | VERIFIED |
| Incomplete semesters not totalled or ranked | VERIFIED |
| Marks received but not approved are shown to HoG and Registrar as UNAPPROVED, never to students | VERIFIED |
| Previous-school marks shown in the same table, marked as previous school, out of 100, never overwritten, not ranked against MAFED students | VERIFIED |
| Ranks within section and within grade | VERIFIED: both are shown, the section rank first |
| Teacher sees own sections and subjects; Dept Head sees the department's subjects; scope enforced | VERIFIED |
| Real-time update of the table | VERIFIED: about 41 ms |
| Gradebook bug: a requested exam outside the latest 50 was replaced by another | VERIFIED fixed |
| HoG attendance (about 470 ms with simulated latency) | NOT DONE: the cost is sorting about 72,000 attendance rows; open item |
| Teacher gradebook | IMPLEMENTED: about 440 ms; not reduced |

## 11. Messaging (all actors)
VERIFIED. Search by ID, username or name; the picked recipient's details are shown; contact search took 139–188 ms for every actor measured.

## 12. Profile (all actors)
VERIFIED (measured). Profile took 62–92 ms and preferences 61–77 ms. No defects found, so no changes were made.

## 13. System-wide performance
See the tables above. Measured, not estimated. Many individual buttons were **not** measured one by one.

## 14. Removed functionality
| Item | Status |
|---|---|
| Auditor role (ACT-16): code, navigation, permissions, the `/auditor` route, the role row | VERIFIED: migration 046 revokes its sessions and archives auditor-only accounts. Old audit rows display as "Auditor (retired role)". |
| Exam hall seating, final exam schedule, rules | VERIFIED |
| Entrance Examination | VERIFIED |

## 15. Database and migrations
| Migration | Purpose | e2e | perf | Neon |
|---|---|---|---|---|
| 046 mark_entry_periods_and_removals | Entry periods (with backfill for active exams), drops the seating table, Auditor cleanup, strips entrance scores. Has `down.sql`. | applied | applied | **not applied** |
| 047 finance_refund_review | Refund review/process columns and indexes; additive only | applied | applied | **not applied** |
| 048 academic_requests | Request workflow columns, a unique index on open requests, a status check | applied | applied | **not applied** |

Before applying 046 to Neon, take a `pg_dump` of `exam_seat_allocation`, `user_role`, `role` and `application`. The migration drops one table and edits the stored application JSON.
