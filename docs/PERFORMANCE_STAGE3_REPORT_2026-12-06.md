# Stage 3 report: performance stability and regression prevention (2026-12-06)

Base: commit `6251090` on `develop`. Nothing committed, pushed or deployed. Neon production was not
touched: every test ran against an isolated local PostgreSQL (`mafed_perf`), reached through a proxy
that adds a 20 ms round trip, with real rate limits and a production web build.

**There is no staging environment and no CI pipeline**, so "staging" tests ran on this local setup
and the regression gates are runnable test suites and scripts rather than CI jobs. This report does
not claim that loading problems are permanently eliminated. It shows what was measured, what was
fixed, what now guards against regressions and what remains.

## 1. Targets and measurement definitions

These are in `docs/PERFORMANCE_TARGETS_AND_MONITORING.md` (definitions, the target table, monitoring
and alerts), and `scripts/perf/budgets.json` holds them in machine-checkable form. Summary:

| Area | Measured P50 / P95 / P99 (60 users) | Target P95 |
|---|---|---|
| Login | 418 / 554 / 690 ms | ≤ 1.2 s |
| Login → dashboard complete | 619 / 1,138 / 1,234 ms | ≤ 2.0 s (P99 ≤ 2.5 s) |
| Navigation | 102 / 439 / 593 ms | ≤ 1.2 s |
| API, all requests | 135 / 605 / 1,551 ms | ≤ 1.8 s (P99 ≤ 2.5 s), errors ≤ 0.5 % |
| Admission submission / payment initiation | 1,684 / 415 ms (P95) | ≤ 2.5 s / ≤ 1.0 s |
| Executive report / board pack | 139 / 949 ms (P95) | ≤ 0.6 s / ≤ 1.5 s |
| DB operations per request | measured per endpoint | measured max + 2 |
| Concurrent users | 150 with no budget breach | ≥ 150 |

## 2. Regression tests created

| Test | What it prevents | Result |
|---|---|---|
| `apps/api/test/observability/performance-monitoring.spec.ts` (24 tests) | Covers metric registry, label-cardinality cap, route templates, Server-Timing, login and rate-limit counting, and Prisma instrumentation. That includes the two bugs found this stage: native-promise awaits not being counted, and `tx.$executeRaw` escaping its transaction. Also covers alert rules (a single spike does not alert, sustained degradation does, one queued-query burst is not "sustained"), web-vitals validation, and metrics-endpoint access control. | pass |
| `apps/api/test/performance/query-pattern-guard.spec.ts` | Ratchets against `query-pattern-baseline.json`: no file may gain unbounded `findMany` calls (383 today) or awaited Prisma calls inside loops (52 today, the N+1 pattern). Projection guards: the registrar guardian list and the IT Support account list may not load whole rows (password hashes included). | pass before the concurrent edit, see §9 |
| `apps/api/test/performance/unique-collision-retry.spec.ts` (4 tests) | Simultaneous admissions colliding on the application number; collisions on caller-supplied values are never retried. | pass |
| `apps/api/test/performance/perf-harness.spec.ts` (6 tests) | Covers the harness's production-host refusal, percentiles, Server-Timing parsing, all 15 actors, and the budget PASS/WARN/FAIL logic including N+1 detection and baseline regression. | pass |
| `apps/web/test/web-vitals-report.spec.ts` (5 tests) | The reporter sends only metric name, value and page path. Each page-load metric is sent once and attributed to the page that loaded. | pass |
| `apps/web/test/polling-guard.spec.ts` (2 tests) | Any network `setInterval` must be ≥ 30 s and check page visibility. | pass |
| `apps/worker/test/queue-memory.spec.ts` (4 tests) | Completed jobs must not accumulate in the worker's memory, and the dead-letter queue stays bounded. | pass |
| `scripts/perf/load-test.mjs` + `check-budgets.mjs` | End-to-end runs for authentication, all 15 actor dashboards and their pages, repeated navigation, registration (admission submission), finance (payment initiation), reports (executive overview, board pack), and critical endpoints with their DB query counts. FAIL output names the check, the measured value and the budget. | see §5 |

Example of a failure with evidence (stress run checked against the budgets):
```
FAIL  login -> dashboard p95: 4506 ms (budget 2000)
FAIL  GET /api/v1/teacher/students p95: 3058 ms (budget 1500)
131 checks: 48 pass, 32 warn, 51 fail   (exit code 1)
```
All realistic runs (10-150 users, 1,200 and 3,600 students) pass with 0 failures. Some WARNs are
near limits; the budgets were set from these runs.

## 3. Monitoring and alerts

Monitoring is built into the API with no new dependencies; full table in the targets document.
* Request latency and volume by route template; status classes; per-request DB time and query count
  in `Server-Timing`.
* DB operation latency by model and operation, error codes, pool timeouts, and in-flight versus
  `connection_limit` (pool saturation).
* CPU, RSS, heap ratio and event-loop lag, sampled every 15 s.
* Slow-request, slow-query and slow-background-job log lines, with timings only.
* Failed logins and 429 counts.
* Real-browser Web Vitals (TTFB, FCP, LCP, CLS, INP) by page template.
* Ten alert rules that fire after 5 minutes of sustained breach. Pool timeouts fire immediately.
  Each alert logs `PERF_ALERT` with an action and can go to an optional webhook; Prometheus
  equivalents are in `docs/monitoring/prometheus-alerts.yml`.
* Privacy: no request bodies, query arguments, usernames, IPs, tokens or student data appear in any
  metric or log line. Page paths and routes are reduced to templates (`:id`).

Verified live: correct route labels, DB metrics per model, `connection_limit` 20 detected, login
counters, vitals arriving from a real browser (204), the scrape endpoint 404 without a token, and
a teacher getting 403 on the operator endpoints. The `db_pool_saturation` alert fired during the
stress run, as intended.

## 4. All 15 actors in a real browser

Setup: the desktop app's Chromium pane, production web build (`next build`/`next start` on :3100),
API on :4102, 3,600 students, 20 ms DB round trip, one user at a time. Measured: click "Sign in" →
dashboard settled; three sidebar modules; return to the dashboard. API errors were 0 for every actor.

| Actor | Dashboard | Login → dashboard | API calls | Module navigation (ms) |
|---|---|---|---|---|
| ACT-01 Super Admin | /admin/super | 1,550 ms | 9 | 471 / 351 / 160 |
| ACT-02 Principal | /admin | 980 ms | 2 | 2 / 2 / 1 (data shared with dashboard) |
| ACT-03 Director | /director | 1,464 ms | 11 | 1 / 2 / 2 (shared; verified only `/auth/me` is called) |
| ACT-04 Registrar | /registrar | 1,517 ms | 4 | 571 / 484 / 458 |
| ACT-05 Admissions | /admissions/portal | 1,208 ms | 3 | 525 / 321 / 796 |
| ACT-06 HR | /hr | 1,397 ms | 13 | 49 / 2 / 281 |
| ACT-07 Finance | /finance | 997 ms | 5 | 319 / 26 / 254 |
| ACT-08 Teacher | /teacher | 2,517 ms | 10 | 2 / 956 / 1 |
| ACT-09 Dept head | /teacher | 2,181 ms | 10 | 2 / 935 / 157 |
| ACT-10 Grade head | /teacher | 2,210 ms | 10 | 2 / 971 / 670 |
| ACT-11 Student | /student | 1,154 ms | 3 | 2 / 2 / 2 |
| ACT-12 Parent | /parent | 1,639 ms | 3 | 2 / 2 / 140 |
| ACT-14 IT Support | /it-support | 3,647 → **3,170 ms** after fix | 11 | 102 / 1 / 1 |
| ACT-15 Board | /board | 856 ms | 2 | 1 / 1 / 1 |
| ACT-16 Auditor | /auditor | 1,091 ms | 3 | 397 / 1 / 150 |

The applicant (ACT-13) does not sign in. Their flow, the public admission submission, was measured
through the API: P95 1.7 s, and 20 simultaneous submissions all succeeded after the fix.

**Error recovery** (registrar, database link cut mid-session):
* After about 6.8 s the page shows "Connection to the server was interrupted (HTTP 503). You are
  still signed in; retrying automatically…" with a Retry button. There is no sign-out and no stuck
  spinner.
* When the database returned, the session check recovered automatically and the banner cleared.
* **Gap:** the page's own failed request is not retried, so the student list then showed "No
  students match the selected filter criteria." until the user navigated away and back, which did
  reload all 500 rows. The banner lives in the Stage 1 frozen `(authenticated)/layout.tsx`. The fix
  is to broadcast a "connection restored" event and have pages refetch, and it needs your approval
  to touch that file.

## 5. Concurrency results

All runs used real logins, real rate limits (one client IP per user, as behind distinct NATs) and a
20 ms DB round trip. Steady phase 60 s after a 20 s ramp.

| Run | Users | Login → dashboard P50/P95/P99 | Navigation P95 | API P50/P95/P99 | req/s | Errors | Logins |
|---|---|---|---|---|---|---|---|
| actors (15, 5 rounds) | 15 | 819 / 1,173 / 1,173 | 701 | 101 / 531 / 720 | – | 0 | 15/15 |
| load | 10 | 719 / 1,386 / 1,386 | 442 | 202 / 1,433 / 1,718 | 2.75 | 0 | 10/10 |
| load | 20 | 670 / 1,070 / 1,300 | 401 | 181 / 938 / 1,653 | 4.87 | 0 | 20/20 |
| load | 30 | 637 / 1,303 / 1,318 | 610 | 169 / 886 / 1,667 | 6.92 | 0 | 30/30 |
| load | 40 | 585 / 1,185 / 1,264 | 516 | 135 / 684 / 1,470 | 9.32 | 0 | 40/40 |
| load | 60 | 619 / 1,138 / 1,234 | 439 | 135 / 605 / 1,551 | 14.15 | 0 | 60/60 |
| load | 100 | 687 / 1,106 / 1,235 | 555 | 135 / 600 / 1,552 | 23.03 | 0 | 100/100 |
| load | 150 | 721 / 1,173 / 1,226 | 543 | 154 / 673 / 1,263 | 34.32 | 0 | 150/150 |
| stress (10x pace) | 100 | 1,328 / 4,506 / 5,396 | 2,281 | 740 / 2,166 / 2,760 | 110.0 | 0.05 % | 100/100 |
| stress (10x pace) | 200 | 7,193 / 12,971 / 15,339 | 7,091 | 2,125 / 6,271 / 7,719 | 111.4 | 0.01 % | 200/200 |

Every load run included simultaneous admission submissions every 3 s, parent payment initiations,
and executive-report and board-pack generation. At 150 users: applications 20/20 (P95 1,868 ms),
payments 49/49 (P95 537 ms), reports 13/13 (P95 287 ms), board packs 3/3 (P95 949 ms). The API P95
at 10 users is higher only because writes are a bigger share of a small run.

**Database growth** (1,200 → 3,600 students; 285k audit rows, 289k attendance rows, 423 MB):

| | 1,200 students | 3,600 students |
|---|---|---|
| Actors: login → dashboard P95 | 1,173 ms | 1,607 ms |
| Actors: navigation P95 | 701 ms | 876 ms |
| 60 users: login → dashboard P95 / navigation P95 / API P95 | 1,138 / 439 / 605 ms | 1,363 / 757 / 867 ms |
| `registrar/guardians` P95 | 680 ms | 1,172 ms (9.3 MB response) |
| `teacher/students` P95 | 740 ms | 995 ms |
| DB queries per request (all endpoints) | unchanged | unchanged |

**Temporary database failure** (30 users, database link dropped for 8 s at 45 s): requests in the
outage window waited and then failed with 503. In the 5-second buckets, 5 + 2 errors and P95
peaking at 8.9 s. Service returned to normal P95 (≈ 500 ms) within 10-15 s of the database coming
back, with no restart, no stuck connections and every user still logged in. Overall error rate was
1.4 %. The read-retry layer logged 106 transient-error retries; 7 requests (503) failed in total.

## 6. Capacity limits

* **One API instance tops out at ≈ 110-117 requests/s** with `connection_limit=20` and a 20 ms
  database round trip, which is about 480 users at the realistic rate of 0.23 req/s per user.
  Evidence:
  * Throughput was flat from 100 to 200 stressed users.
  * Up to 414 Prisma operations were queued on 20 connections.
  * PostgreSQL CPU was only 1-2 cores and its sessions were mostly idle.
  * API CPU was 1.2-3.5 cores (login hashing during ramp-up).

  The bottleneck is connections × round trips:
  ceiling ≈ `connection_limit ÷ (queries per request × round trip)`.
* Errors stayed ≈ 0 at saturation. The failure mode is rising latency, which the
  `db_pool_saturation` and `api_latency_p95_high` alerts report.
* Production adds the users' own internet latency. The production database round trip, likely more
  than 20 ms from the API host, lowers the ceiling proportionally. Re-measure on staging.

## 7. Architecture review: fixed, guarded, remaining

**Fixed this stage (each with a test):**
1. **Prisma instrumentation (new code) ran `tx.$executeRaw` / `tx.$queryRaw` outside interactive
   transactions.** It applied the original method to the base client. This would have silently
   broken advisory locks, including the existing one in `attendance-absence-threshold.service.ts`.
   It now uses the real receiver. Verified with a live probe and a regression test.
2. **Instrumentation missed every awaited read** (native promise `await` bypasses `then`). It
   reported 2 queries where PostgreSQL saw 27. Fixed and tested.
3. **Concurrent admission submissions failed with 409** because `count + 1` application numbers
   collided: 15 of 20 failed in a burst, and 1-10 of 20 under load. Numbers are now assigned inside
   the insert transaction under a transaction-scoped advisory lock (the pattern already used for
   attendance), with a collision retry as a safety net. Now 20/20 succeed with unique sequential
   numbers.
4. **False `db_pool_saturation` alerts:** the window max made one 15-second burst look sustained for
   5 minutes. Pool and event-loop gauges now use the window median.
5. **IT Support dashboard** loaded every user account with full person and user rows, including
   password hashes, for a list that needs 10 fields. It now uses a narrow projection: 2.70 → 2.14 s
   in the browser, and hashes are no longer loaded.
6. **Web Vitals:** each page load was reported up to 3 times, and the login page's LCP was recorded
   against later dashboards. Now one sample per page load, on the right page. LCP reads 476 ms
   instead of 1.8-7.3 s.
7. **Worker memory:** completed jobs were retained forever in the in-memory queue. They are now
   dropped, and the dead-letter queue is capped at 500.
8. **Registrar guardian list** loaded whole person/student/enrollment rows. It now uses a projection
   with the response unchanged; this was done earlier in this stage.
9. **Load harness:** it let the Principal (ACT-02) call board-pack generation, and the API correctly
   answered 403. The harness now only uses actors that are allowed.

**Reviewed, no change needed:**
* No new N+1: query counts per request were identical at 1,200 and 3,600 students.
* `parents/portal` makes a fixed 15 queries regardless of payment history.
* Polling is guarded (≥ 30 s, visibility-aware).
* Duplicate requests on navigation: sub-pages of the director, principal, board and student
  workspaces reuse dashboard data (only `/auth/me` on navigation).
* Event-loop lag stayed below 150 ms at 3.5 cores.
* Heap stayed below 2 % of its limit.
* No P2024 pool timeouts in any run.

## 8. Remaining bottlenecks (not fixed: need an API contract or frozen-file change, or approval)

| # | Bottleneck | Evidence | Recommendation |
|---|---|---|---|
| 1 | `GET /registrar/guardians` returns every guardian and every link **three times** (`historyLinks`, `allLinks`, `guardians[].links`) | 9.3 MB (1.06 MB gzipped) and 1.2 s at 3,600 students; grows linearly | Paginate server-side and drop the duplicate arrays, with a matching registrar page change |
| 2 | `GET /superadmin/actors` and `GET /itsupport/passwords` list every account | 4.0 MB and 2.0 MB; IT Support dashboard 3.2 s | Paginate and search server-side; load the recovery list only when its tab opens |
| 3 | Admission submission ≈ 1.7 s, about 20 sequential DB round trips plus a synchronous confirmation email; serialised during number assignment | 40-way burst: 3 × 503 | Parallelise the independent lookups; send the email through the existing outbox; use a database sequence for application numbers (schema change) |
| 4 | Teacher-workspace dashboards (ACT-08/09/10) 2.2-2.5 s | 10 calls; `teacher/students`, `teacher/materials`, `teacher/lessons` 0.5-1.0 s each | Combine the overview calls or cache per section |
| 5 | After a connection outage, pages keep their failed or empty state until navigation | browser test §4 | Needs approval to edit the frozen `(authenticated)/layout.tsx` |
| 6 | 383 unbounded `findMany` calls remain (ratcheted, cannot grow) | baseline file | Bound the largest lists progressively, starting with #1 and #2 |
| 7 | Batch `$transaction([reads])` fails because the frozen `PrismaService` read-retry wrapper returns native promises | found in Stage 3; no current caller | Keep batch transactions to writes, or adjust the frozen file with approval |
| 8 | `pgbouncer=true` auto-added by `buildPooledDatabaseUrl` (Stage 2 finding) | still awaiting approval | as proposed in Stage 2 |

## 9. Exact files changed (uncommitted, on top of `6251090`)

Modified:
* `.env.example` (+17): monitoring, alert and threshold variables
* `apps/api/src/app.module.ts` (+4/−2): `ObservabilityModule`; `RequestMetricsMiddleware` first in the chain
* `apps/api/src/config/env.config.ts` (+18): validated monitoring variables
* `apps/api/src/parents/guardian-management.service.ts` (+34/−7): guardian list projections
* `apps/api/src/portals/enrollment-workflow.service.ts` (+28/−3): number assignment under advisory lock and collision retry
* `apps/api/src/it-support/it-support.service.ts`: `listRecoverableAccounts` projection (+12/−3).
  The `sessionService` / `@Optional()` lines in the same file are **not from this stage** (see build
  results)
* `apps/web/src/app/layout.tsx` (+2): `<WebVitalsReporter />`
* `apps/worker/src/main.ts` (+19): tick timing / slow-job logging
* `apps/worker/src/queue/queue.service.ts` (+64/−2): bounded memory and job timings
* `package.json` (+3): `perf:actors`, `perf:load`, `perf:check`

New:
* `apps/api/src/common/unique-collision-retry.ts`
* `apps/api/src/observability/`: `alert-rules.ts`, `metrics-registry.ts`, `observability.controller.ts`,
  `observability.module.ts`, `performance-metrics.service.ts`, `performance-monitor.service.ts`,
  `prisma-instrumentation.ts`, `process-sampler.ts`, `request-metrics.middleware.ts`
* `apps/api/test/observability/performance-monitoring.spec.ts`
* `apps/api/test/performance/`: `perf-harness.spec.ts`, `query-pattern-baseline.json`,
  `query-pattern-guard.spec.ts`, `source-scan.ts`, `unique-collision-retry.spec.ts`
* `apps/web/src/components/ui/web-vitals-reporter.tsx`, `apps/web/src/lib/web-vitals-report.ts`
* `apps/web/test/polling-guard.spec.ts`, `apps/web/test/web-vitals-report.spec.ts`
* `apps/worker/test/queue-memory.spec.ts`
* `docs/monitoring/prometheus-alerts.yml`, `docs/PERFORMANCE_TARGETS_AND_MONITORING.md`, this report
* `scripts/perf/`: `README.md`, `budgets.json`, `load-test.mjs`, `check-budgets.mjs`, `lib.mjs`,
  `actors.mjs`, `dataset.sql`, `growth.sql`, `setup-local-db.sh`, `latency-proxy.mjs`, `.gitignore`
  (`results/` is ignored)

Unchanged as required: the Stage 1 frozen files (`prisma.service.ts`, `(authenticated)/layout.tsx`,
`dashboard/page.tsx` and their specs). No dependency added. No authorization rule weakened. The new
operator endpoints are limited to ACT-01 and ACT-14, and the scrape endpoint is token-only. No mock
data in application code (synthetic data exists only in the isolated perf database scripts).

## 10. Build and test results

| Check | Result |
|---|---|
| API vitest | 886 passed, 18 skipped. **4 files fail to load** (`app.module.spec`, `it-support.spec`, `query-pattern-guard.spec`, `halid-modules-security.spec`) with `ReferenceError: Optional is not defined`. Cause: an edit made in parallel during this session (not part of Stage 3) added `@Optional() sessionService` to `it-support.service.ts` without importing `Optional` from `@nestjs/common`. These files passed before that edit. |
| API `tsc --noEmit` | 1 error, the same missing `Optional` import |
| Web vitest | 354 passed (72 files) |
| Web `tsc --noEmit` | 0 errors |
| Web production build | compiled successfully (identical `src` built in a separate worktree, so the dev server's `.next` was not overwritten) |
| Worker vitest / `tsc` | 18 passed / 0 errors |
| Shared vitest | 22 passed |
| API build (`tsc` to a scratch output dir, used by every test run above) | succeeded before the parallel edit |
| ESLint | not run: the repo has no ESLint configuration (ESLint 9 refuses to run; `next lint` would create one interactively) |

Other files changed in the working tree during this session that are **not** part of Stage 3:
`apps/api/src/iam/iam.service.ts`, `apps/api/src/staff/staff-profile.service.ts`,
`apps/web/src/app/(authenticated)/admissions/documents/page.tsx`,
`apps/web/src/app/(authenticated)/auditor/page.tsx`, and the `sessionService` lines in
`it-support.service.ts`.

## Production-readiness assessment

* **Ready, with measured headroom, for the expected load profile.** 150 concurrent users with
  realistic behaviour, including simultaneous admissions, payments and reports, stayed within every
  budget with zero errors. The ceiling of one API instance at the tested latency is about 3× that.
* **Resilient to short database outages.** Affected requests fail with 503 rather than hanging, users
  stay signed in, and service recovers by itself within about 15 s. One UI gap is listed in §8 #5.
* **Observable.** Latency, errors, DB time, pool pressure, process health, slow jobs, logins and real
  user page performance are measured, and sustained degradation raises an actionable alert.
* **Guarded against regression.** Query-pattern ratchets, projection guards, budget checks with
  baseline comparison, and tests for every bug fixed in this stage. Running them on each release is
  manual until CI exists.
* **Not yet proven on production-like infrastructure.** All numbers come from a local machine with a
  simulated 20 ms DB round trip. Before relying on them, run `pnpm perf:actors` and `pnpm perf:load`
  on staging and re-baseline the budgets.
* **Will degrade as the school grows** unless the unpaginated lists (§8 #1, #2) are fixed. They are
  the main growth risk; everything else held steady between 1,200 and 3,600 students.
