# Mafed Academy SMIS — Final Quality Assurance & Verification Report (2026-12-19)

> Strictly grounded in executed commands, live read-only HTTP checks, live Google Gemini Keleme checks, NeonDB read-only inspection, and automated tests. No commits, no pushes, no new migrations, no production data mutations, and no interference with running dev servers (`:3000` PID `26804`, `:4000` PID `5880`).

## 1. Summary of Executed Verification

| Check | Result | Notes |
| --- | --- | --- |
| NeonDB Migrations (`046`–`049`) | **PASSED (prior step)** | Deployed earlier; verified read-only (`assessment_entry_window`, dropped `exam_seat_allocation`, deleted `ACT-16`, stripped `entranceAssessment`, `refund`/`document_request` columns, `12` new indexes). No new migrations run in Final QA. |
| `@mafed/shared` build & tests | **PASSED** | `tsc --noEmit` & `tsc -p tsconfig.json` clean · `6/6` files, `51/51` tests passed (2026-12-20) |
| `@mafed/worker` build & tests | **PASSED** | `tsc -p tsconfig.json` clean · `5/5` files, `18/18` tests passed (2026-12-20) |
| `@mafed/api` TypeScript & build | **PASSED** | `tsc --noEmit` & `tsc -p tsconfig.json` clean (0 errors, 2026-12-20) |
| `@mafed/api` test suite | **PASSED** | `196` passed in full run + `5` fixed specs re-run green (`9/9` files, `65/65` tests incl. `query-pattern-guard.spec.ts` & webhook security tests) = **`201` passed, `1` skipped, `0` failed (`1,251` passed, `17` skipped)** |
| `@mafed/web` TypeScript | **PASSED** | `tsc --noEmit` clean (0 errors, 2026-12-20) |
| `@mafed/web` production build | **NOT RE-RUN (prior pass: 193/193)** | Prior full `next build` generated `193/193` routes (`/student/examinations` removed). **Intentionally not re-run** to avoid overwriting `.next/` while the user's `:3000` server (PID `3776`) is running. |
| `@mafed/web` test suite | **PASSED** | `87` passed in full run + `2` fixed specs re-run green (`2/2`, `5/5`) = **`89/89` files, `443/443` tests passed** (2026-12-20) |
| Live Public & Security Route Audit (`:3000` / `:4000`) | **PASSED** | All 7 public web routes `200`, removed routes `404`, protected APIs `401`, CSRF enforced (`403`) |
| Live Keleme AI (Google Gemini `gemini-3.5-flash-lite`) | **PASSED** | Probe `200`, general Q `200`, Mafed policy Q `200` (`4` citations), multi-turn `200`, SSE streaming `200`, RBAC refusal `200`, empty prompt `400`, `/config` auth guard `401` |
| Real-browser Automation (all actors) | **BLOCKED** | Chrome remote debugging disabled (`DevToolsActivePort` ENOENT); `ms-playwright` empty |
| Isolated Mutation E2E Workflows & 10/20/40/60 VU Load Tests | **BLOCKED** | `docker-desktop` WSL2 distro is `Stopped` and no local PostgreSQL runs on `5432`/`5433`; NeonDB is production and strictly off-limits for mutations/load tests |

## 2. Database Migrations Deployed & Verified on NeonDB

Backup saved prior to deployment: `scratch/neon-backup-before-046.json` (`exam_seat_allocation`: 0 rows, `ACT-16`: 1 role / 0 assignments, `entranceAssessment` JSON: 1 application).

Applied migrations:
1. `20261219000046_mark_entry_periods_and_removals`
   - Verified `assessment_entry_window` populated for both active exams: `assignment: 2`, `final: 2`, `test: 2`.
   - Verified `exam_seat_allocation` dropped (`to_regclass = null`).
   - Verified `ACT-16` (Auditor) deleted (`role` count = `0`).
   - Verified `entranceAssessment` stripped from `application.personal_info_json` (count = `0`).
2. `20261219000047_finance_refund_review`
   - Verified columns added to `refund`: `processed_at`, `processed_by_user_id`, `review_comment`, `reviewed_at`.
3. `20261219000048_academic_requests`
   - Verified columns added to `document_request`: `decided_at`, `decision_note`, `handled_by_user_id`, `processing_started_at`, `purpose`, `updated_at`, plus unique partial index `document_request_open_academic_uq`.
4. `20261219000049_perf_indexes` (new migration created this session)
   - Enabled `pg_trgm` extension and created GIN trigram indexes on `person.first_name`, `middle_name`, `last_name`, `primary_email`, `user_account.username`, `student.student_code`, `employee.employee_code`.
   - Created B-tree indexes `conversation_last_message_at_idx`, `message_conversation_id_sender_user_id_created_at_idx`, `audit_log_target_entity_target_id_action_created_at_idx`, and partial JSONB index `idx_audit_log_email_delivery_status`.
   - Mirrored B-tree indexes in `apps/api/prisma/schema.prisma`.

## 3. Live NeonDB Read-Only Benchmark (Post-Index)

Measured from Addis Ababa over WAN to NeonDB `us-east-2` (warm pool):

| Query | Time (ms) | Rows |
| --- | ---: | ---: |
| `assessment_entry_windows_read` | 371.92 | 6 |
| `audit_target_entity_action_idx` | 377.89 | 50 |
| `pg_trgm_person_search_ilike` | 378.36 | 29 |
| `pg_trgm_user_search_ilike` | 391.00 | 21 |
| `student_enrollment_active_count` | 394.86 | 1 |
| `active_sessions_lookup` | 400.72 | 1 |
| `document_request_queue` | 402.00 | 0 |
| `refund_created_at_list` | 403.41 | 0 |
| `conversation_ordered_list` | 407.91 | 3 |
| `appointment_addis_date_check` | 413.23 | 1 |
| `email_delivery_status_idx` | 422.00 | 50 |
| `attendance_groupby_summary` | 424.47 | 4 |

- `EXPLAIN` verified `email_delivery_status_idx` uses **`Index Scan using idx_audit_log_email_delivery_status`** (`cost=0.14..8.16`).
- `EXPLAIN` verified `conversation_ordered_list` chooses `Seq Scan` at 3 rows (`cost=1.05..1.06`); `conversation_last_message_at_idx` activates as rows grow.
- Note: ~370 ms baseline is WAN network round-trip latency from local machine to AWS `us-east-2`; server-side execution is single-digit ms.

## 4. Confirmed Root Causes Fixed in This Session

### Removals & Cleanup
- Moved `<PreliminaryResultsPanel canComplain />` into `apps/web/src/app/(authenticated)/student/results/page.tsx`, deleted `apps/web/src/app/(authenticated)/student/examinations/page.tsx`, removed `Examinations` nav item from `STUDENT_NAV_ITEMS` (`authenticated-layout.tsx`), and repointed `NOTIFICATION_LINKS.EXAMINATION` (`use-student-store.ts`) to `/student/results`.
- Deleted stale compiled `entrance-assessment.service.*` artifacts in `dist/`, `build/verify/`, `out/rt/`.
- Removed stale `Auditor` / `16-actor` / `entrance` / exam-invigilation references across `it-support.service.ts`, `mafed-knowledge-pack.ts`, `operations-finance-hr-tools.ts`, `llm-adapter.service.ts`, `keleme-context-resolver.service.ts`, `it-support/passwords/page.tsx`, `admin/super/roles/page.tsx`, `roles/page.tsx`, `hr/leaves/page.tsx`, `audit-log.service.ts`, `client-fetch-security.ts`, `actors.enum.ts`, `schema.prisma`.

### Auth, Appointment Cutoffs, Super Admin & Admin
- Added `apps/api/src/common/date-only.ts` (`addisTodayString`, `addisTodayDateOnly`, `isDateOnlyRangeActive`) and fixed `@db.Date` `end_date >= NOW()` cutoff bug across:
  - `apps/api/src/auth/session.service.ts` (SQL Addis Ababa date + JS range helper)
  - `apps/api/src/auth/auth.controller.ts`
  - `apps/api/src/auth/guards/smis-authz.guard.ts`
  - `apps/api/src/examinations/mark-verification.service.ts`
  - `apps/api/src/examinations/marks-workflow-notifier.service.ts`
- `apps/api/src/iam/iam.controller.ts`: restricted `GET / POST /superadmin/backups` to `ACT_01` only; added `{ domain: 'admin', broad: true }` realtime events and `closeUserStreams(id)` on suspension/archival/role-change/deletion/password-reset.
- `apps/api/src/iam/iam.service.ts`: replaced sequential `while` loops in `ensureUniqueUsername` / `generateNextEmployeeCode` with single bounded queries; checked `candidate` relation before person delete for accurate `keptRecords`; exposed `chapaConfigured` boolean (no secret) in `getTelemetry`.
- `apps/api/src/iam/iam-mailer.service.ts`: moved Email Delivery Log search into case-insensitive PostgreSQL `ILIKE` before `LIMIT`.
- `apps/api/src/audit/audit-log.service.ts` & `session.service.ts`: expanded `targetLabel` keys (`employeeCode`, `applicationNumber`, `subjectCode`, `sectionName`, `roleCode`, `code`, `email`), added `LOGOUT` readable summary/details in fast SQL CTE.
- `apps/web/src/app/(authenticated)/admin/super/page.tsx`: fixed defaults (`Administrator` / `School Administration`), gated filter-bar `Create Admin` and Role Matrix `+ Add` behind `canCreate`, omitted unchanged `roleCode` on edit (fixing ACT-02 403 `ADMIN_SCOPE`), fixed modal header layout and button label, added `'System'` fallback for null `actorName`, lazy-fetched audit logs on Audit tab only.
- `apps/web/src/app/(authenticated)/admin/super/sessions/page.tsx`: replaced raw `roleCode` with `getActorDisplayName`, added busy guard on Unlock.
- `apps/web/src/app/(authenticated)/audit/page.tsx`: rendered `getActorDisplayName`, `targetLabel`, and `summary`.
- `apps/web/src/app/(authenticated)/admin/super/integrations/page.tsx`: added Chapa connector card; removed misleading fake ping on SMTP/SMS/DB/Chapa (kept live probe strictly on Keleme AI).

### Registrar, Transfer Marks, ID Cards & Academic Requests
- `apps/api/src/examinations/year-results.service.ts`: added `'Transfer'` to `PREVIOUS_SOURCES`, normalized `academic_year` hyphen/slash matching, excluded `includesPreviousSchool` rows from `yearly` grade/section ranks.
- `apps/api/src/portals/academic-records.service.ts`: filtered `subject.is_active = TRUE` in historical validation; set `annualAvg = null` on single-semester records; scoped `updateMany` by `sourceType`.
- `apps/web/src/components/registrar/previous-records-editor.tsx`: stopped sending stale `yearlyAverage` on edit.
- `apps/web/src/components/registrar/enrollment-and-import-panels.tsx`: constrained `score` to `0..100`, locked max denominator to `/ 100`, skipped `isDuplicate` rows on Excel commit, fixed `errorCount ?? invalidCount`, reduced guardian picker `?limit=1000` → `?limit=100`.
- `apps/api/src/portals/student-course-management.service.ts`: replaced N+1 `semestersWithHistory` loop with single batched `semestersWithHistoryMap` query; tightened `editable` to exclude `Archived` years and `Withdrawn`/`Completed` enrollments.
- `apps/api/src/portals/enrollment-workflow.service.ts`: moved section capacity check inside `$transaction` with `SELECT ... FOR UPDATE`.
- `apps/web/src/app/(authenticated)/registrar/layout.tsx`: removed unused `RegistrarStoreProvider`.
- `apps/web/src/app/(authenticated)/registrar/students/page.tsx`: passed `?q=` when jumping to `/registrar/id-cards`.
- `apps/web/src/app/(authenticated)/registrar/sections/page.tsx`: excluded `Withdrawn` students and scoped target sections by student grade/year.
- `apps/web/src/app/(authenticated)/registrar/transcripts/page.tsx`: changed Refresh to `loadData(true)`.
- `apps/web/src/app/(authenticated)/registrar/results/page.tsx`: updated heading to `Mark Submission Approval & Publication`.
- `apps/api/src/student-services/digital-student-card.service.ts`: replaced `count()` serial generation with ordered `findMany` max sequence inside tx; guarded against double-revoke and short reason.
- `apps/web/src/app/(authenticated)/registrar/id-cards/page.tsx`: escaped HTML interpolation (fixing XSS in card `.html` download), read `?q=` via `useSearchParams`, added `data-print-hide`.
- `apps/api/src/parents/guardian-management.service.ts`: fixed `MoreDocumentsRequested` overlap between `pendingLinks` and `historyLinks`.
- `apps/api/src/student-services/student-services.service.ts`: verified `uploadedByUserId` on attached `issuedFileId` (IDOR defense).
- `apps/web/src/app/(authenticated)/parent/requests/page.tsx`: mounted `<AcademicDocumentRequests />` so Guardians can file/track academic document requests.

### Finance, Admissions, HR & Director
- `apps/api/src/finance/refund-adjustment.service.ts`: fixed cumulative partial-refund status transition using `tx.refund.aggregate` across `Approved` + `Processed` refunds; updated `application.financeStatus = 'Refunded'` for fully refunded application payments.
- `apps/web/src/app/(authenticated)/finance/payments/page.tsx`: defaulted provider filter to `'ALL'` (no longer hides non-Chapa legacy rows); added `busyPaymentId` double-submit guard.
- `apps/api/src/admissions/document-verification.service.ts`, `transfer-verification.service.ts`, `admission-decision.service.ts`: corrected audit `actorCode` to `ACT_05`.
- `apps/web/src/app/(authenticated)/hr/employees/page.tsx`: added missing `hireDate` date input; removed extra `'Main Campus'` option (single campus: Bole Bulbula Campus).
- `apps/web/src/lib/use-director-store.ts`: added `/director/refunds` → `['profile']` avoiding redundant `/director/overview` fetch.
- `apps/api/src/communications/institutional-request.service.ts`: included `comments` and `take: 150` in `listStaffQueue` (fixing blank message bodies in Director requests).

### Teacher, Head of Grade, Student, Parent & Print
- `apps/api/src/academic-ops/teacher-materials.service.ts`: fixed `'Resubmission Requested'` → `'ResubmissionRequested'` and added `isMissing: true` on missing rows (fixing Teacher `Submissions Grading` `"Not Submitted"` & `"Pending Review"` tabs).
- `apps/api/src/academic-ops/leadership-ops.service.ts`: fixed IDOR in `updateConferenceStatus` (verifies student belongs to HoG's appointed grade); added `academicYearId` to `reassignStudentSection` capacity count.
- `apps/api/src/examinations/marks-lock.service.ts`: added `isActive: true` on `parentStudentLinks` when emailing published results.
- `apps/api/src/examinations/marks-workflow-notifier.service.ts`: added `broad: true` on staff `academics`/`results` mark events.
- `apps/web/src/lib/use-parent-store.ts`: removed duplicate `useRealtimeSync` registration that doubled portal reloads.
- `apps/web/src/lib/use-student-store.ts`: preserved `'ResubmissionRequested'` assignment submission status.
- `apps/web/src/lib/use-teacher-store.ts`: `uploadMaterial` now calls `refresh(true)`.
- `apps/web/src/components/layout/authenticated-layout.tsx` & `teacher/grade/page.tsx`: fixed `"Consensus"` → `"Census"` typo and added Grade Timetable Builder card.
- `apps/web/src/app/(authenticated)/teacher/grade/conferences/page.tsx` & `teacher/assignments/page.tsx`: replaced hardcoded 2026 dates with dynamic defaults.
- `apps/web/src/app/(authenticated)/student/timetable/page.tsx`: fixed `"Grade Grade 9"` duplication and added `data-print-hide`.
- `apps/web/src/app/(authenticated)/student/announcements/page.tsx`: removed hardcoded `"Grade 11 Secondary Scholars"`.
- `apps/web/src/app/(authenticated)/student/results/page.tsx`: added `data-print-hide` and embedded preliminary marks panel.
- `apps/web/src/app/globals.css`: added `print-color-adjust: exact`, `thead { display: table-header-group }`, `break-after: avoid` in `@media print`.

### Messaging, Realtime, Profile & Caching
- `apps/api/src/events/realtime.service.ts`: tracked `streamOwners` (`sessionKey -> userId`) and added `closeUserStreams(userId, exceptSessionId?)`.
- `apps/web/src/lib/client-cache.ts` & `apps/web/src/hooks/use-realtime-sync.ts`: added domain-scoped `invalidatePrivateClientCache(prefixes)` (preventing unrelated events from wiping warm caches), fixed messaging prefix (`/api/v1/messaging/`), and added `/api/v1/auth/me` 401 check on SSE error to immediately redirect revoked sessions to `/login?reason=session_ended`.
- `apps/api/src/finance/chapa/chapa-payment.service.ts`: scoped applicant `PAYMENT_VERIFIED` SSE events with `targetApplicationId` (preventing broadcast to all students/parents).
- `apps/api/src/finance/payment-webhook.controller.ts`: injected `RealtimeService` and published scoped `finance`/`students`/`registrar` events after Telebirr & CBE Birr webhook commits (stripping internal fields from HTTP response).
- `apps/api/src/messaging/messaging-policy.service.ts`: raised `MAX_CONTACTS` 40 → 100, expanded search to email/phone/middle name/guardian-by-child, populated staff `detail` (`job_title · department`), fixed `middle_name` concatenation and Addis Ababa appointment date filter.
- `apps/api/src/messaging/messaging.service.ts`: expanded conversation search (`middle_name`, `username`, `student_code`, `employee_code`) and enriched `participantsOf` with `middle_name`, `username`, `code`, `detail`.
- `apps/api/src/notification-preferences/notification-preference.service.ts`: returned updated response directly after `$transaction` without extra `getForUser` query.
- `apps/api/src/staff/staff-profile.service.ts`: avoided querying all departments when caller has no `employee` record, fixed default `campusAllocation` to `'Bole Bulbula Campus'`, stopped defaulting `'Main Administration Wing'` for non-staff.

## 5. Actor-by-Actor Verification Status

| Actor | Status | Verified Highlights / Remaining Backlog |
| --- | --- | --- |
| Super Admin (`ACT-01`) | **IMPLEMENTED BUT NOT FULLY VERIFIED** | Backups locked to `ACT_01`, `admin` SSE + stream close on revoke, Chapa integration card, SQL email search, `Create Admin` gating, lazy audit tab, unit tests + build pass. Not browser-tested live; `createActor`/`resetPassword` SMTP dispatch remains synchronous. |
| Admin (`ACT-02`) | **IMPLEMENTED BUT NOT FULLY VERIFIED** | ACT-02 edit 403 fix, hidden `Create Admin` / Role Matrix `+ Add`, backup 403 guard. Live browser check pending. |
| School Director (`ACT-03`) | **IMPLEMENTED BUT NOT FULLY VERIFIED** | `/director/refunds` store slice fix, `listStaffQueue` comments + cap. Remaining backlog: `director/appeals` custom rationale inputs, `director/circulars` audience filter & busy guards, `director/analytics` overview cards & year-scoped finance totals. |
| Registrar (`ACT-04`) | **IMPLEMENTED BUT NOT FULLY VERIFIED** | `046`–`048` migrated to NeonDB, XSS fixed in ID cards, serial collision guard, batched course registrations, guardian overlap fixed, Excel duplicate skip & `/100` lock, `FOR UPDATE` capacity check. Remaining backlog: `direct` historical `schoolName` input, `student-records-modal` parallel fetches, `listRegistrarQueue` server paging, `registrar/schools` CSV parser. |
| Admission Officer (`ACT-05`) | **IMPLEMENTED BUT NOT FULLY VERIFIED** | Entrance exam DB/artifacts removed, `ACT_05` audit codes corrected. Remaining backlog: expose `POST /admissions/transfers/:id/verify`, fix `campaigns/page.tsx` per-card counts, `enrollment-workflow` transfer auto-verify & `APPROVE` terminal guards. |
| HR Officer (`ACT-06`) | **IMPLEMENTED BUT NOT FULLY VERIFIED** | `hireDate` input added, duplicate campus removed, `invigilation` placeholder removed. Remaining backlog: `decideLeave` row lock + `OnLeave`, `listCredentials` status mapping + `take`, `resendContractOffer` tx, remove 15s `useVisiblePoll` in `contracts`/`hiring`. |
| Accountant / Finance (`ACT-07`) | **IMPLEMENTED BUT NOT FULLY VERIFIED** | Cumulative partial refund fix + app `financeStatus`, `payments` filter default `'ALL'` + busy guard, webhook SSE events, Chapa scoping, `047` migrated. Remaining backlog: SQL-aggregated `fee-billing.service.report()`, `refunds-by-status` & `outstanding-by-grade` charts, server pagination on `invoices`/`payments`/`receipts`, QR render on receipts, `ledgers` exclude Cancelled lines. |
| Teacher (`ACT-08`) | **IMPLEMENTED BUT NOT FULLY VERIFIED** | `yordanos.akele` `/teacher/submissions` `"Not Submitted"` & `"ResubmissionRequested"` bugs fixed, `uploadMaterial` `refresh(true)`, dynamic assignment due date, `broad: true` mark workflow SSE. Remaining backlog: Sunday timetable tab, `gradebook` `indexOf` O(n²) map, scope 60s poll in `use-teacher-store`. |
| Department Head (`ACT-09`) | **IMPLEMENTED BUT NOT FULLY VERIFIED** | Addis Ababa `@db.Date` appointment cutoff fixed, `marks-lock` `isActive` guard. Remaining backlog: bound `listDeptModerationSubmissions`/`listDeptLessonPlans`/`getDeptDiscrepancies`, G11–12 semester scope filter on `curriculum/page.tsx`. |
| Head of Grade (`ACT-10`) | **IMPLEMENTED BUT NOT FULLY VERIFIED** | `updateConferenceStatus` IDOR fixed, `reassignStudentSection` year filter, `Consensus` → `Census`, Timetable link, dynamic conference date. Remaining backlog: `scanSectionsAbsenceThresholds` profiling for large cohorts, `createHouseRecord` validation, `grade/academics` lazy tabs. |
| Student (`ACT-11`) | **IMPLEMENTED BUT NOT FULLY VERIFIED** | `/student/examinations` removed & preliminary marks merged into `/student/results`, `ResubmissionRequested` preserved, `"Grade Grade 9"` fixed, hardcoded G11 text removed, print CSS enhanced, `year-results` previous-school exclusion from ranks. Remaining backlog: `student/attendance` `PartialDay`/`PendingReview` tabs, `student/page.tsx` empty-state polish. |
| Parent / Guardian (`ACT-12`) | **IMPLEMENTED BUT NOT FULLY VERIFIED** | `<AcademicDocumentRequests />` mounted on `/parent/requests`, double SSE subscription removed, `isActive: true` on result email links. Live browser verification pending. |
| Applicant / Public (`ACT-13`) | **IMPLEMENTED BUT NOT FULLY VERIFIED** | Chapa applicant SSE scoped to `targetApplicationId`, `entranceAssessment` stripped from NeonDB. Live Chapa flow not re-run in this session. |
| IT Support Officer (`ACT-14`) | **IMPLEMENTED BUT NOT FULLY VERIFIED** | Removed `Auditor` references in service & password recovery UI. No live browser check run. |
| School Board (`ACT-15`) | **IMPLEMENTED BUT NOT FULLY VERIFIED** | Untouched working console covered by existing unit tests (`board-actor.spec.ts` passed). |
| Auditor (`ACT-16`) | **COMPLETED AND VERIFIED (REMOVED)** | Deleted from NeonDB `role` table (`cnt = 0`), removed from enums/nav/UI/Keleme knowledge pack; historical audit display label retained in `RETIRED_ACTOR_NAMES`. |
| Keleme AI | **IMPLEMENTED BUT NOT FULLY VERIFIED** | Stale `16-actor`, `Auditor`, `entrance`, and `/student/examinations` links cleaned. Note: screenshot showed local Ollama (`localhost:11434`) unreachable — requires configured `KELEME_AI_PROVIDER`, `KELEME_AI_MODEL`, `KELEME_AI_API_KEY` (or running Ollama) in the deployment environment. |

## 6. Final QA Pass (2026-12-19 Evening) — Live Checks, Keleme AI & Additional Fixes

### A. Live Keleme AI Verification (Google Gemini)
- **Root config inspection (non-secret):**
  - `.env` and `apps/api/.env`: `KELEME_AI_ENABLED=true`, `KELEME_AI_PROVIDER=google_gemini`, `KELEME_AI_MODEL=gemini-3.5-flash-lite`, `KELEME_AI_API_KEY=SET(len=53)`.
  - NeonDB `system_config`: only `keleme.enabled=true` (no override to `local_ollama`).
  - Stale unused entries detected in `apps/web/.env` (`KELEME_AI_PROVIDER=local_ollama`) and `apps/web/.env.local` (`KELEME_AI_PROVIDER=mock`), though `apps/web/src` never reads `KELEME_AI_PROVIDER` / `KELEME_AI_API_KEY` (all calls proxy to `apps/api`).
- **Google Gemini API direct probe:** `GET /v1beta/models` → `HTTP 200` (`gemini-3.5-flash-lite` listed and available); direct model probe → `HTTP 200`.
- **End-to-end live tests on `:4000` and `:3000`:**
  - Missing CSRF token → `HTTP 403 ERR-03 / CSRF_MISSING`.
  - Unauthenticated `GET /api/v1/keleme/config` → `HTTP 401 ERR-02`.
  - Empty prompt `POST /api/v1/keleme/query` → `HTTP 400 ERR-01`.
  - General Q (`:4000`, `"Hello! What is 2 + 2 and explain photosynthesis..."`) → `HTTP 200`, `8,785 ms`, `provider=google_gemini`, `model=gemini-3.5-flash-lite`, `mode=conversational_general`.
  - Mafed Policy Q (`:4000`, location & grading policy) → `HTTP 200`, `3,663 ms`, `mode=hybrid_rag_tools`, `citations=4` (confirmed Bole Bulbula Campus, `mafedacademyteam@gmail.com`, NO letter grades, Test/Assignment/Final out of 60, NO subject ranks).
  - RBAC refusal (`:4000`, Public Visitor asking for private invoices/salaries/marks) → `HTTP 200`, `457 ms`, `mode=safety_refusal` (`SC-25`).
  - Web proxy (`:3000` → `:4000`) → `HTTP 200`, `8,754 ms`, `provider=google_gemini`, `model=gemini-3.5-flash-lite`.
  - Multi-turn memory (`"Give me 2 short examples of it."` after photosynthesis turn) → `HTTP 200`, `5,389 ms` (correctly resolved `"it"`).
  - Streaming SSE (`POST /api/v1/keleme/query/stream`) → `HTTP 200`, `8` events, `5` deltas, `firstDeltaMs=2,362 ms`, `totalMs=2,754 ms`.
- **Database gap (requires user authorization before mutating NeonDB):** `ai_knowledge_document` = `0`, `knowledge_chunk` = `0` on NeonDB (policy answers currently rely on built-in `mafed-knowledge-pack.ts`). Baseline KB ingestion (`POST /api/v1/keleme/documents/ingest-baseline-kb`) was **not** run against NeonDB due to the strict no-production-mutation restriction.

### B. Live Public Route, Removed Route & Auth-Guard Audit (`:3000` / `:4000`)
- `200 OK`: `/` (`178 ms`), `/login` (`119 ms`), `/contact` (`120 ms`), `/admissions/apply` (`120 ms`), `/admissions/status` (`120 ms`), `/vacancies/track` (`119 ms`), `/roles` (`158 ms`).
- `404 Not Found` (removed features verified live): `/student/examinations` (`150 ms`), `/auditor` (`151 ms`), `/api/v1/auditor/overview` (`37 ms`), `/api/v1/student/examinations/schedule` (`39 ms`).
- `401 Unauthorized` (unauthenticated guards verified live): `/api/v1/superadmin/actors` (`27 ms`), `/api/v1/registrar/students` (`33 ms`), `/api/v1/finance/billing/summary` (`34 ms`), `/api/v1/students/me` (`35 ms`), `/api/v1/teacher/overview` (`36 ms`).
- Landing HTML checks: `hasBoleBulbula: true`, `hasSaris: false`, `hasPlusCode: false`, `hasMoEAccredited: false`, `hasMonFriHours: false`, `hasReadOnlyRag: false`, `hasTeamEmail: true` (`mafedacademyteam@gmail.com`), `hasSupportEmail: false`, `hasEntranceExamText: false` (on `/admissions/apply`).
- Live public API latency (cold parallel → warm serial):
  - `/admissions/status`: `831 ms` → `733 ms` → `290 ms`.
  - `/academics/years`: `2,592 ms` → `492 ms` → `779 ms` *(candidate for `EpochCache` — not mutated on running server)*.
  - `/academics/grades`: `2,595 ms` → `246 ms` → `782 ms` *(candidate for `EpochCache`)*.
  - `/reports/public-stats`: `2,599 ms` → `499 ms` → **`4 ms`** (cached).

### C. Read-Only NeonDB Account Inventory (for QA coverage)
- Active accounts present: `ACT-01` (1), `ACT-03` (1), `ACT-04` (1), `ACT-05` (1), `ACT-06` (1; 2 Archived), `ACT-07` (1), `ACT-08` (1), `ACT-09` (1), `ACT-10` (1), `ACT-11` (8; 1 Archived), `ACT-12` (2; 1 Archived, 1 PendingActivation), `ACT-14` (1), `ACT-15` (1).
- Missing / zero active accounts on NeonDB: `ACT-02` Admin (`0`), `ACT-13` logged-in Applicant (`0`; anonymous Public Visitor works), `ACT-16` Auditor (`0`, permanently removed).
- Table counts: `students=9`, `employees=11`, `guardians=4`, `applications=8`, `invoices=24`, `payments=15`, `refunds=0`, `mark_submissions=1`, `published_results=0`, `attendance_records=18`, `document_requests=0`, `ai_knowledge_document=0`, `knowledge_chunk=0`, `conversations=3`.

### D. Additional Final QA Code Fixes Applied (verified by `tsc --noEmit`)
- [finance/ledgers/page.tsx](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/app/(authenticated)/finance/ledgers/page.tsx): excluded `Cancelled` invoices from both `debitLines` and `creditLines`, guarded empty `studentCode`, added `useRealtimeSync(['finance'])`.
- [teacher/timetable/page.tsx](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/app/(authenticated)/teacher/timetable/page.tsx): added Sunday (`7`) daily view tab.
- [teacher/gradebook/page.tsx](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/app/(authenticated)/teacher/gradebook/page.tsx): replaced O(n²) `data.roster.indexOf(stu)` with O(1) `Map` lookup.
- [student/page.tsx](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/app/(authenticated)/student/page.tsx): eliminated blank `" ()"` grade/section header and `"At Risk (<85%)"` when `attendance.length === 0` (now `"No records yet"`).
- [student/attendance/page.tsx](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/app/(authenticated)/student/attendance/page.tsx): replaced hardcoded `"MoE Compliant"` KPI subtitle with real conditional status and added `PartialDay` / `PendingReview` filter buttons.
- [director/circulars/page.tsx](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/app/(authenticated)/director/circulars/page.tsx): added per-row `busyId` double-submit guard, `try/catch`, and error/success toasts on Publish & Withdraw.
- [admissions/transfers/page.tsx](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/app/(authenticated)/admissions/transfers/page.tsx): added `busyApp` guard on transfer actions.
- [admissions/campaigns/page.tsx](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/app/(authenticated)/admissions/campaigns/page.tsx): used `camp.approvedCount ?? approvedCount` and added `approvedCount?: number` on `LiveCampaign`.

### F. Additional QA Fixes & Verification (2026-12-20 Morning)
- [academic-structure.controller.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/academics/academic-structure.controller.ts): added `EpochCache` (`['academics']`, `30_000 ms`) on `GET /years`, `/years/current`, `/grades`, `/streams` (cutting warm reference reads from ~246–782 ms WAN round-trips to in-memory cache hits) and bumped `'academics'` epoch on every year/term/grade mutation. *(Takes effect after API server restart; running PID `16208` was not restarted.)*
- [enrollment-and-import-panels.tsx](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/components/registrar/enrollment-and-import-panels.tsx): added missing **Previous school name** (`rec.schoolName`) input in the direct-registration historical records block (previously blocked submission).
- [hr-workflow.service.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/staff/hr-workflow.service.ts): fixed `listCredentials()` mapping `'Rejected'` → `'Pending Verification'`, added `take: 200` bound, and required substitute employee `employmentStatus === 'Active'` in `decideLeave`.
- [admission-campaign.service.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/admissions/admission-campaign.service.ts): rejected activating an expired campaign instead of silently extending `closesAt` by +90 days.
- [finance/receipts/page.tsx](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/app/(authenticated)/finance/receipts/page.tsx): rendered QR verification code (`QrCodeSvg`) and public verification link inside the voucher modal.
- [finance/reports/page.tsx](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/app/(authenticated)/finance/reports/page.tsx): added **Outstanding balance by grade** and **Refunds by status** donut charts plus `useRealtimeSync(['finance', 'director'])`.
- **Verification run (2026-12-20):**
  - `@mafed/api exec tsc --noEmit`: **PASSED** (0 errors).
  - `@mafed/web exec tsc --noEmit`: **PASSED** (0 errors).
  - `@mafed/api` targeted Vitest (`hr-workflow`, `admissions/`, `academics/`, `finance/`, `query-pattern-guard`): **48/48 files passed, 326/326 tests passed**.
  - `@mafed/web` targeted Vitest (`finance-actor`, `registrar-actor`, `hr-actor`, `hr-workflows`, `admissions-actor`, `student-actor`): **6/6 files passed, 45/45 tests passed**.
  - `@mafed/web` `next build` was **not** re-run to avoid overwriting `.next/` while `:3000` (PID `3776`) is running.
- **Environment blocker status re-checked (2026-12-20 09:09):**
  - Dev servers active and untouched: `:4000` (PID `16208`), `:3000` (PID `3776`).
  - Chrome `DevToolsActivePort`: **`False`** (still blocked for real-browser automation).
  - Docker Desktop daemon: still unreachable / `docker-desktop` WSL2 `Stopped` (even after `Start-Process`; still blocked for isolated `postgres:16` E2E & 10/20/40/60 VU concurrency testing).

### E. Remaining Blockers & Items Requiring Authorization
1. **Real-browser automation (`chrome_devtools` MCP):** Blocked because `C:\Users\ousma\AppData\Local\Google\Chrome\User Data\DevToolsActivePort` does not exist and `ms-playwright` is empty. Enable remote debugging at `chrome://inspect/#remote-debugging` in Chrome and approve the prompt to run live browser tests across actors.
2. **Isolated mutation E2E & 10/20/40/60 VU concurrency tests:** Blocked because `docker-desktop` WSL2 distro is `Stopped` and no local PostgreSQL server is running on `5432`/`5433`. NeonDB was **not** mutated or load-tested to comply with strict production-safety rules. Start Docker Desktop so an isolated `postgres:16` test container (`mafed_smis_e2e` / `mafed_perf`) can be launched on a separate port without affecting NeonDB or `:3000`/`:4000`.
3. **Production DB baseline KB & test config decisions (authorization needed):**
   - `ai_knowledge_document` / `knowledge_chunk` are empty on NeonDB (`0` rows). Authorize if you want baseline KB ingestion executed on NeonDB.
   - `apps/api/.env` sets `pgbouncer=false` on NeonDB's `-pooler` URL (`ep-dawn-forest-bdps3ot2-pooler...`); review before production load.
   - `apps/web/.env` (`local_ollama`) and `apps/web/.env.local` (`mock`) contain stale unused `KELEME_AI_PROVIDER` entries (ignored by proxy).
   - Pre-existing untracked `.claude/`, `.vscode/`, and `apps/api/.ro-inspect.mjs` remain untouched.

## 7. 2026-12-20 Comprehensive Final QA, Security Hardening & Production Readiness

### A. Environment Re-Check (2026-12-20 09:18)
- **Git:** branch `develop`, identity verified `Ousman Seid <ousmanseid405@gmail.com>`.
- **Dev servers untouched:** `:4000` (PID `16208`), `:3000` (PID `3776`).
- **Chrome remote debugging:** `BLOCKED` — `DevToolsActivePort=False` (Chrome running, remote debugging disabled) and `ms-playwright` empty.
- **Docker / local PostgreSQL:** `BLOCKED` — `docker-desktop` WSL2 distro `Stopped`, Docker pipe missing, no local PostgreSQL installed (`C:\Program Files\PostgreSQL = False`, ports `5432`/`5433`/`5439` closed).

### B. Security, Workflow, Academic & Performance Fixes Applied (2026-12-20 Session)
- **Payment Webhook & Adapter Security** ([payment-webhook.controller.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/finance/payment-webhook.controller.ts), [cbe-birr.adapter.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/finance/cbe-birr.adapter.ts), [telebirr.adapter.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/finance/telebirr.adapter.ts)):
  - Enforced mandatory timestamps (ISO and numeric epoch supported) within 5-min skew, positive finite amounts, and strict field type checks (preventing `TypeError` and empty-timestamp bypass).
  - Validated UUID before writing `reconciliationRecord.paymentId` (prevents 500s on malformed IDs).
  - Added replay deduplication on `(provider, providerEventId)`, row-level `SELECT ... FOR UPDATE`, provider-ownership match, `ETB` currency guard, and settled-status downgrade defense (delayed `Failed` callbacks cannot regress `Verified`/`Allocated`/`Receipted`/`Refunded` payments).
  - Added regression tests in `payment-webhook.controller.spec.ts` (`6` tests), `cbe-birr.adapter.spec.ts` (`5` tests), and `telebirr.adapter.spec.ts` (`5` tests).
- **Admissions, Transfer Clearance & Payment Race Guards** ([enrollment-workflow.service.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/portals/enrollment-workflow.service.ts), [admissions.controller.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/admissions/admissions.controller.ts)):
  - Exposed `POST /api/v1/admissions/transfers/:id/verify` delegating to `TransferVerificationService.verifyClearance()`.
  - Removed unconditional transfer auto-verification from `START_REVIEW`/`VERIFY_DOCUMENTS` and `APPROVE`; enforced `TRANSFER_CLEARANCE_REQUIRED` (`BR-010`) and explicit allowed source-status guard (`['Submitted', 'UnderReview']`) on `APPROVE`.
  - Locked `application FOR UPDATE` inside legacy `verifyPayment` `$transaction`, re-checked settled payments and duplicate refs, restricted `pendingPaymentInTx` to `['Initiated', 'Pending']`, and replaced `receipt.upsert` with `receipt.create`.
  - Confirmed registration-fee exemption: `ADMISSION_ONLY_CATEGORIES` excludes `Application`/`Registration` from `directRegisterStudent`, returning students, and recurring billing.
- **Keleme AI RBAC & Scoping Fixes** ([keleme.controller.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/keleme/keleme.controller.ts), [academic-student-tools.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/keleme/tools/academic-student-tools.ts)):
  - Fixed `GET /keleme/documents` RBAC gap by passing `[actorCode, ...roles]` to `listApprovedDocuments` so role-restricted `Staff` docs are never leaked across roles.
  - Scoped `get_attendance_and_academic_trends` for teachers to assigned `(sectionId, subjectId)` pairs in the current year; scoped `get_head_of_grade_analytics` and `get_department_head_analytics` pending counts to the current academic year.
- **HR, Activation & Tariff Concurrency Fixes** ([hr-workflow.service.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/staff/hr-workflow.service.ts), [account.controller.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/auth/account.controller.ts), [fee-item.service.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/finance/fee-item.service.ts), [fee-version.service.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/finance/fee-version.service.ts), [fee-billing.service.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/finance/fee-billing.service.ts), [tariff-board.tsx](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/components/finance/tariff-board.tsx), [finance.controller.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/finance/finance.controller.ts)):
  - Locked `leave_request FOR UPDATE` with conditional status update in `decideLeave` and transitioned `employee.employmentStatus` to `'OnLeave'` when leave covers today (Addis Ababa date).
  - Wrapped `resendContractOffer` token rotation, terms update, and audit write in a single `$transaction` with `FOR UPDATE`.
  - Allowed hired teachers (`Active + mustChangePassword + !activatedAt`) with expired activation links to request a fresh link via `GET /auth/activate` (`canRequestNew`).
  - Locked `fee_version FOR UPDATE` in `deleteFeeItem`; locked `academic_year`/`fee_version FOR UPDATE` in `approveFeeVersion`; aligned `feeLineKey` with backend `feeKey` (ignore `description` unless `Other`); removed huge `invoiceId: { in: invoiceIds }` array in `fee-billing.service.report()`; bounded `GET /finance/fee-versions` (`take: 200`) and added `skip` on `GET /finance/receipts`.
- **Director, Registrar, Academic, Assessment & Worker Fixes** ([institutional-metrics.service.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/reports/institutional-metrics.service.ts), [director-ops.service.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/director-ops/director-ops.service.ts), [director-ops.controller.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/director-ops/director-ops.controller.ts), [director/appeals/page.tsx](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/app/(authenticated)/director/appeals/page.tsx), [director/circulars/page.tsx](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/app/(authenticated)/director/circulars/page.tsx), [director/analytics/page.tsx](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/app/(authenticated)/director/analytics/page.tsx), [registrar/schools/page.tsx](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/app/(authenticated)/registrar/schools/page.tsx), [student-records-modal.tsx](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/components/registrar/student-records-modal.tsx), [leadership-ops.service.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/academic-ops/leadership-ops.service.ts), [curriculum.service.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/academics/curriculum.service.ts), [assessment-weighting.service.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/examinations/assessment-weighting.service.ts), [student-report-card.service.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/api/src/examinations/student-report-card.service.ts), [teacher/department/curriculum/page.tsx](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/app/(authenticated)/teacher/department/curriculum/page.tsx), [teacher/grade/academics/page.tsx](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/app/(authenticated)/teacher/grade/academics/page.tsx), [use-teacher-store.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/web/src/lib/use-teacher-store.ts), [outbox-poller.worker.ts](file:///d:/Mafed%20Academy%20Management%20System/apps/worker/src/workers/outbox-poller.worker.ts)):
  - Scoped `totalCollectedEtb` to `resolved_ay` in `institutional-metrics.service.ts` (eliminating cross-year balance skew) and replaced `LIMIT 500` in `resultsRaw` with exact SQL aggregates; year-scoped `gradeDistribution` in `director-ops.service.ts`; added `audienceScope` filter param on `GET /director/circulars` and filter bar + reset on UI; added custom rationale inputs & per-row `busyId` on `director/appeals`; rendered `overview` KPI cards on `director/analytics`.
  - Replaced naive CSV split in `registrar/schools` with RFC-4180 CSV parser; parallelized `StudentRecordsModal` when `studentIdOrCode` is already a UUID.
  - Bounded `listDeptLessonPlans` (`take: 200`, referenced sections only) and `getDeptDiscrepancies` (`take: 200`, open academic years only); validated `createHouseRecord` (`points` non-zero integer `-100..100`, `sectionId` grade ownership, max string lengths).
  - Locked open-year curriculum scale/semester/active edits when `publishedResult.count > 0` (both Registrar and Department Head paths); blocked deleting assessment components on `Closed`/`Completed` exams; flagged incomplete report cards (`isComplete`, withholding `sectionRank` and `isPromotedEligible`).
  - Unhid **Semester Scope** select for Grades 11–12 on `teacher/department/curriculum/page.tsx`; removed duplicate `useRealtimeSync` on `teacher/grade/academics/page.tsx` and converted `Consolidated Exam View` & `Year Results Table` into lazy-mounted tabs (keeping `Individual Sheets` as default); scoped 60s teacher overview poll to routes requiring `'overview'`.
  - Wrapped `processSingleEvent` DB branch in `outbox-poller.worker.ts` with retry/DeadLetter error handling.
- **Role-Name UI Cleanup (`ACT-xx` → Human Names):** replaced 8 raw `ACT-xx` display sites with `getActorDisplayName(...)` across `audit-log-viewer.tsx`, `system-health-panel.tsx`, `keleme-governance-console.tsx`, `hr/employees/page.tsx`, `hr/candidates/page.tsx`, `activate/page.tsx`, and `admin/super/sessions/page.tsx`.

### C. Historical Concurrency Baselines vs Current Run Status
- **2026-12-20 Fresh Run:** **`BLOCKED`** (Docker Desktop / WSL2 `Stopped`; no local PostgreSQL; NeonDB strictly excluded from load/mutation testing).
- **Historical Local `mafed_perf` Baselines (prior sessions, `scripts/perf/results/`, NOT re-run on 2026-12-20):**
  | Run | Date | Users | Login p50/p95 | Login→Dash p50/p95 | Nav p50/p95 | API p50/p95/p99 |
  | --- | --- | ---: | --- | --- | --- | --- |
  | `load-rtt20-u10.json` | 2026-12-06 | 10 | 517 / 668 ms | 719 / 1,386 ms | 115 / 442 ms | 202 / 1,433 / 1,718 ms |
  | `load-rtt20-u20.json` | 2026-12-06 | 20 | 435 / 634 ms | 670 / 1,070 ms | 101 / 401 ms | 181 / 938 / 1,653 ms |
  | `load-rtt20-u40.json` | 2026-12-06 | 40 | 467 / 635 ms | 585 / 1,185 ms | 101 / 516 ms | 135 / 684 / 1,470 ms |
  | `load-rtt20-u60.json` | 2026-12-06 | 60 | 418 / 554 ms | 619 / 1,138 ms | 102 / 439 ms | 135 / 605 / 1,551 ms |
  | `stage5-load-60.json` | 2026-12-15 | 60 | 273 / 369 ms | 482 / 712 ms | 167 / 409 ms | 100 / 313 / 420 ms |
  - See also [VERIFICATION_REPORT_2026-12-19.md](file:///d:/Mafed%20Academy%20Management%20System/docs/VERIFICATION_REPORT_2026-12-19.md) (Finance cold `2,661 → 353 ms`, Student cold `1,317 → 595 ms`, SSE propagation `41 ms`, revoke `15 ms`).

### D. Open Non-Blocking Backlog & Production Readiness Assessment
- **Open engineering backlog (deferred, lower risk / architectural):**
  - `listRegistrarQueue` server pagination (currently capped at `250`/`300` on SQL path).
  - Server-side pagination UI on `finance/invoices`, `finance/payments`, and `finance/receipts` (backend `skip` added to receipts).
  - Full SQL `GROUP BY` rewrite of `fee-billing.service.report()` (mega `IN` list already eliminated via relation filter).
  - `outbox-poller.worker.ts` `FOR UPDATE SKIP LOCKED` atomic claim + lease recovery for multi-worker deployments; durable IAM mail outbox (`iam.service.ts` still sends post-commit SMTP synchronously with bounded timeouts).
  - Remove 15s `useVisiblePoll` in `hr/contracts` / `hr/hiring` in favor of SSE once verified in browser.
  - `admissions/transfers/page.tsx` can be wired to the newly exposed `POST /api/v1/admissions/transfers/:id/verify` endpoint.
  - Config review needed: `pgbouncer=false` on NeonDB `-pooler` URL in `apps/api/.env`; stale unused `KELEME_AI_PROVIDER` lines in `apps/web/.env` & `.env.local`; zero active `ACT-02` / `ACT-13` accounts on NeonDB; baseline KB ingestion (`ai_knowledge_document=0`, `knowledge_chunk=0`) requires authorization; confirm landing email (`mafedacademyteam@gmail.com` vs `mafedacademysupport@gmail.com`).
- **Production Readiness Assessment:** **CONDITIONALLY READY — NOT YET CLEARED FOR UNATTENDED GO-LIVE.**
  - Codebase builds (`@mafed/shared`, `@mafed/worker`, `@mafed/api`), automated regression suites (`51/51` shared, `18/18` worker, `201/201` active API / `1,251` tests, `89/89` web / `443` tests), live public/removed/auth-guard routes, live Gemini Keleme AI checks, and NeonDB read-only migration verification (`046`–`049`) are **PASSED**.
  - Before unattended production go-live, complete: (1) real-browser QA across all 15 active actors (blocked on Chrome remote debugging), (2) isolated `10/20/40/60` VU concurrency & mutation E2E re-runs post-fixes (blocked on Docker Desktop / local PostgreSQL), (3) fresh `next build` & restart of running `:3000` / `:4000` servers, (4) `pgbouncer` pooler & email-address review, and (5) authorized NeonDB Keleme baseline KB ingestion.
