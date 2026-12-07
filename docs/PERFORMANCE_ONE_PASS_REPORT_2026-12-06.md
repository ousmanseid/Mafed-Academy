# One-pass performance, fetching and loading report (2026-12-06)

**Scope and honesty notes.** Everything below was run **locally**: API built from this working tree
(port 4102), production web build (port 3100), PostgreSQL 16 in Docker behind a proxy adding a
**20 ms round trip** per database packet, `connection_limit=20`, synthetic data (**3,600 students,
~7,200 accounts**, 327k attendance rows, 180k marks). **Neon was not touched; nothing was deployed,
committed or pushed.** Load tests are real HTTP sessions against the real API (simulated users, real
requests). Browser checks used a real browser against the production web build. None of this is a
production measurement: staging acceptance testing is still required (section 10).

## 1. Root causes found

| # | Problem | Root cause |
|---|---|---|
| 1 | 4 API test files failing | `@Optional()` used in `it-support.service.ts` without importing it (parallel edit) |
| 2 | IT Support dashboard slow (2.7 s, 2 MB) | Every dashboard load downloaded **all** user accounts for the password page |
| 3 | Registrar guardians 9.3 MB | All guardians and links returned on every load; no limit, no totals |
| 4 | Super Admin actors 4 MB | All users returned; status filter compared `ACTIVE` with `Active` (never matched); role column empty (`actorCode` not mapped) |
| 5 | Data not refreshing after an outage | Pages kept their failed/empty state; the client cache could still serve pre-outage data; nothing re-read once the server came back unless the user acted |
| 6 | Department Head overview 2.1 s, analytics 1.4 s | Every mark of the department (tens of thousands of rows) loaded into Node to compute an average |
| 7 | Teacher students 1.5 s | Attendance counts per enrollment scanned heap rows (no covering index; `COUNT(id)`) |
| 8 | Admission submission waiting on SMTP | Confirmation email awaited inside the request |
| 9 | Real-user page metrics never arrived | Web app had no `/api/v1/observability/web-vitals` route; browser POSTs got 404 |

## 2. Fixes implemented

* **IT Support:** password-page accounts removed from the dashboard bundle; loaded on that page only,
  server-side search over username, email, name and role, `limit` (default 200, max 1000),
  `x-total-count` header, "Showing X of Y", stale-response guard, reload after a recovery link is sent.
* **Registrar guardians:** `limit` (default 100, max 1000), accurate `totals` for every tab, "X of Y"
  headings, "Show more" (+200). The enrollment guardian picker asks for 1,000.
  * **Follow-up (same day):** search, status filter, ordering (newest first, ties broken by id), exact
    totals (`COUNT(*) OVER()`) and the limit now run in PostgreSQL: one page query per tab plus one
    stats aggregate. Only the rows on the page are then loaded in full.
  * It searches the same fields as before, and `%`, `_` and `\` are escaped so they match literally.
  * Activation-email status is now looked up for the listed guardians themselves. Before, only the
    250 newest dispatches overall were checked, so older guardians showed none.
  * The response shape is unchanged.
* **Super Admin actors:** server-side `limit`/`offset`, status groups, search also over phone and
  middle name, accurate `total` (window count) and per-role counts, stable sort
  (`created_at DESC, id`). Pre-existing bugs fixed: status filter and role column/filter/counts.
* **Outage recovery** (frozen authenticated layout untouched):
  * The global fetch interceptor tracks API reads. A network error, 502, 503 or 504 marks the
    connection degraded. While it is degraded, the failed read is retried with backoff
    (3 s → 30 s, paused while the tab is hidden, capped at about 30 minutes; GET only, so nothing
    can change).
  * The first successful read clears the client cache and fires `smis:connection-restored`.
  * The root layout's `ConnectionRecoveryBoundary` then remounts the page once, so it reloads
    current data.
* **Department Head:** mark statistics (count, average, pass rate per subject) computed by one SQL
  aggregate; the code falls back to the old computation only for mocked clients in tests.
* **Teacher students:** new covering index `attendance_record (student_enrollment_id, status)`
  (additive migration `20261206000025_…`, `IF NOT EXISTS`); query uses `COUNT(*)` so it is index-only.
* **Admission confirmation email:**
  * Sent after the response, in the background, with 3 attempts (now, +5 s, +30 s). Invalid
    addresses are not retried.
  * Duplicates are prevented by the mailer's existing `dedupeKey`
    (`adm_submit_<number>_<email>`). Every attempt is in the email delivery audit, where failed
    sends stay retryable by staff.
  * The response keeps its fields: `emailSent: false`, plus a new `emailQueued: true`. No frontend
    reads these fields.
* **Web vitals:** added the missing web proxy route.

**Decisions (no change made):**

* **Application numbers stay on the transaction-scoped advisory lock** and are not moved to a
  PostgreSQL sequence. A sequence also leaves gaps when a transaction rolls back, but the business
  rule is gap-free numbers in order. The unique-collision retry stays as a safety net.
* **pgbouncer and Neon pooling were not changed.** `buildPooledDatabaseUrl` lives in the frozen
  `prisma.service.ts`. Stage 2 found that its `pgbouncer=true` wrapper is the main cause of pool
  saturation; that change still needs separate approval and a staging test.
* **No Redis.**

## 3. Files changed in this pass

API:
* `apps/api/src/it-support/it-support.service.ts`, `it-support.controller.ts`
* `apps/api/src/parents/guardian-management.service.ts`, `registrar-guardians.controller.ts`
* `apps/api/src/iam/iam.service.ts` (`listActors` only), `iam.controller.ts`
* `apps/api/src/academic-ops/leadership-ops.service.ts`, `teacher-ops.service.ts`
* `apps/api/src/portals/enrollment-workflow.service.ts`
* `apps/api/prisma/schema.prisma` (one `@@index`)
* new `apps/api/prisma/migrations/20261206000025_attendance_enrollment_status_index/migration.sql`
* `apps/api/test/academic-ops/teacher-students-pastoral.spec.ts` (mock shape)

Web:
* `apps/web/src/lib/use-itsupport-store.ts`
* `apps/web/src/app/(authenticated)/it-support/passwords/page.tsx`
* `apps/web/src/app/api/v1/itsupport/passwords/route.ts`
* `apps/web/src/lib/server/api-proxy.ts` (forwards `x-total-count`)
* `apps/web/src/app/(authenticated)/registrar/guardians/page.tsx`
* `apps/web/src/components/registrar/enrollment-and-import-panels.tsx`
* `apps/web/src/app/(authenticated)/admin/super/page.tsx`
* `apps/web/src/lib/client-fetch-security.ts`
* `apps/web/src/app/layout.tsx`
* new `apps/web/src/lib/connection-recovery.ts`
* new `apps/web/src/components/ui/connection-recovery-boundary.tsx`
* new `apps/web/src/app/api/v1/observability/web-vitals/route.ts`
* new `apps/web/test/connection-recovery.spec.ts`

Files not touched:
* Frozen Stage 1 files.
* Other contributors' pending edits: `staff-profile.service.ts`, the admissions documents and
  auditor pages, and the IAM role-session invalidation.

## 4. Database and query changes

* One new index (above). Measured with EXPLAIN ANALYZE on half the school's enrollments:
  281 ms → 107 ms.
* Two in-memory aggregations replaced by SQL aggregates (Department Head overview and analytics).
* Four list endpoints are now bounded and return accurate totals (IT Support accounts, guardians,
  actors, plus the existing 500-row registrar cap).
* Queries per request did not grow on any endpoint (query-pattern guard).

## 5. Frontend loading

* The IT Support dashboard no longer downloads every account.
* Guardians and actors lists show bounded pages with totals and "Show more".
* After an outage, pages reload themselves with fresh data and never show the pre-outage cache.
  Verified in a real browser:
  * Cut the database → "Show more" returned 503.
  * Restored the database and did nothing → the page remounted by itself and showed fresh data
    ("100 of 3604").

## 6. All 15 actors (HTTP verification + actors-mode load run, 3,600 students)

* Every actor (ACT-01 … ACT-16 except the anonymous applicant) logged in and loaded `/auth/me`.
  Per-actor endpoint results are **identical to Stage 3**.
* Cross-actor access results are **identical to Stage 3**: no access was widened.

Login → dashboard (API), in ms:

| Actor | ms |
|---|---|
| ACT-01 | 1,523 |
| ACT-02 | 1,000 |
| ACT-03 | 1,082 |
| ACT-04 | 1,004 |
| ACT-05 | 1,001 |
| ACT-06 | 653 |
| ACT-07 | 895 |
| ACT-08 | 1,749 |
| ACT-09 | 1,073 |
| ACT-10 | 1,087 |
| ACT-11 | 928 |
| ACT-12 | 1,312 |
| ACT-14 | 800 |
| ACT-15 | 848 |
| ACT-16 | 1,044 |

Actors budget check: 121 checks, 0 fail.

## 7. Before and after

Single requests, 3,600 students:

| Endpoint | Before | After |
|---|---|---|
| `itsupport/passwords` (every IT Support dashboard load) | 2.7 s, 2 MB | not loaded by the dashboard; page: ≤ 200 rows |
| `registrar/guardians` (default page) | 9.3 MB | 265 KB, ~0.6-0.9 s (after the SQL follow-up; it was ~1.5-1.7 s with in-memory paging); page SQL ≈ 35 ms in PostgreSQL |
| `registrar/guardians?q=<student code>` | (whole list filtered in Node) | 16 KB, 0.7-0.9 s; totals equal independent SQL counts |
| `superadmin/actors` | 4 MB | 114 KB, 650-740 ms |
| `depthead/overview` | 2,112 ms | < 380 ms (left the slowest-12 list) |
| `depthead/analytics` | 1,413 ms | < 380 ms |
| `teacher/students` | 1,508 ms | 1,020-1,067 ms |

Load test, 60 users, like-for-like at 3,600 students:

| Metric | Stage 3 | Now |
|---|---|---|
| Login → dashboard P95 | 1,363 ms | 1,350 ms |
| API P95 | 867 ms | 752 ms |
| API P99 | 1,732 ms | 1,545 ms |

Load runs now (realistic think time, 0 errors and 100 % successful logins in every run):

| Users | Login → dashboard P50/P95/P99 | API P95 | Req/s | Budgets |
|---|---|---|---|---|
| 10 | 867 / 1,706 / 1,706 | 781 | 2.4 | 0 fail |
| 20 | 755 / 1,380 / 1,436 | 736 | 4.5 | 0 fail |
| 30 | 924 / 1,536 / 1,580 | 694 | 6.8 | 0 fail |
| 40 | 719 / 1,353 / 1,387 | 593 | 9.1 | 0 fail |
| 60 (+ writes, reports) | 704 / 1,350 / 1,483 | 752 | 14.0 | 0 fail (65 pass, 15 warn) |
| 150 (+ writes, reports) | 996 / 1,975 / 2,911 | 694 | 34.2 | **2 fail** (see 9) |

At 150 users:

| Operation | P95 |
|---|---|
| Admission submission | 1,728 ms |
| Payment initiation | 521 ms |
| Executive report | 287 ms |
| Board pack | 750 ms |

## 8. Tests

| Suite | Result |
|---|---|
| API (vitest) | 903 passed, 17 skipped, **1 failed** (after the guardians follow-up, incl. 4 new paging tests) |
| API `tsc` | clean |
| Web (vitest) | 357 passed (73 files), including 6 recovery tests |
| Web `tsc` | clean |
| Web production build | compiled successfully |
| Worker (vitest) | 18 passed |
| Worker `tsc` | clean |
| Shared (vitest) | 22 passed |

About the API failure and the skips:

* The failing test is the query-pattern guard. It flags a new unbounded
  `userRole.findMany` in `iam.service.ts`'s role update. That line is **another contributor's
  uncommitted change**, not this pass. The guard is working as designed and was left failing on
  purpose, so the owner sees it. The fix is to bound or batch that query.
* The 17 skipped API tests are skipped by the suite's own conditions; they were not counted as
  passing.

Browser:

* Outage recovery was checked end to end, as described in section 5.
* A full browser click-through of all 15 actors was **not** repeated in this pass. Stage 3's
  browser run stands, and in this pass the actors were verified over HTTP (section 6).

## 9. Remaining blockers and limits

* **150 users at 3,600 students:**
  * **Login → dashboard P99 is 2,911 ms** (budget 2,500) and P95 is 1,975 ms (budget 2,000). The
    150-user budget came from a run at 1,200 students, so this is the first 150-user run at triple
    the data.
  * **`teacher/timetable`** made 7 queries once, against a budget of 5. Its P95 is still 3; the
    likely cause is a session cache reload, not N+1.
  * Budgets were not loosened.
* **`registrar/guardians`:**
  * Search and paging now run in SQL (about 0.9 s per default page).
  * What remains is round-trip latency: Prisma loads the page rows' relations in sequential
    queries.
  * `limit=1000` (used by the enrollment guardian picker) still takes about 1.7 s for 2.6 MB.
  * The web page was not re-tested in the browser after this follow-up: its contract is unchanged,
    and it was verified at the API level against independent SQL counts.
* `registrar/students` and `registrar/enrollments` (about 1 MB each, capped at 500 rows) and
  `admissions/applications` (632 KB) still need server-side paging. This needs coordinated
  frontend work and was not done, to avoid breaking the registrar workflows.
* `director/circulars` returns all circulars (300 rows = 241 KB) and should eventually be paged.
* The guardians page keeps its previous rows when "Show more" fails, without an error message.
  Automatic recovery then reloads it.
* The background confirmation email is in-process. If the API restarts within the ~35 s retry
  window, the remaining attempts are lost; the failure is still recorded in the delivery audit.
  A worker-backed outbox would remove this gap, but the worker's notification path does not yet
  send the branded email.
* Throughput ceiling is about 110-117 req/s per instance at 20 ms DB latency (Stage 3).
* The pgbouncer change from Stage 2 is still awaiting approval.
* Loading problems are reduced and guarded, **not permanently eliminated**.

## 10. Staging acceptance

**Required.** Before production:

1. Apply migration `…000025` on staging.
2. Re-run `scripts/perf` against staging with Neon latency.
3. Click through all 15 actors.
4. Test an outage on staging.
5. Confirm admission emails arrive with no duplicates.
