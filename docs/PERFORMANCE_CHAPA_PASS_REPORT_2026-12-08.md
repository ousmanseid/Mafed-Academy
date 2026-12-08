# Chapa payments + performance pass — 2026-12-08

## 1. Environment and method

| Item | Value |
|---|---|
| Database | Local PostgreSQL 16 container `mafed-perf-pg2` (`mafed_perf`), never production |
| Dataset | 3,600 students, 7,256 user accounts, 288,808 attendance rows, 158,400 marks, 3,600 invoices, 3,602 payments |
| Network | `scripts/perf/latency-proxy.mjs` adds 10 ms each way (20 ms DB round trip, similar to a managed cloud DB) |
| API | Production build (`tsc`), single Node process, port 4102 |
| Tool | `scripts/perf/load-test.mjs --mode=actors` (each of the 15 seeded actor accounts logs in and walks its own dashboard pages) |
| Samples | 15 logins, 62 page navigations, 584 API requests per run; 0 errors in every run |

The numbers below come from the same tool, dataset and machine, before and after the change.
Per-endpoint p95 values are based on 5–15 samples each, so run-to-run variation of roughly ±100 ms is normal.
Only the changes explained by query-count reductions should be attributed to code.

## 2. Root cause found

Every teacher endpoint (`overview`, `students`, `lessons`, `assignments`, `materials`, `submissions`, `profile`) first resolved the teacher's teaching scope.
That took 9 queries in 4 sequential round trips, loading full `grade`, `stream` and `department` rows and counting enrollments per section.
The teacher dashboard fires 8 of these requests in parallel, so one page view cost about 70 queries.

`teacher/students` then loaded enrollments, students and persons in sequence.
It also ran a Prisma `groupBy` that bound every enrollment id as a separate parameter (about 1,350 ids for a teacher with 10 sections).

## 3. Changes (no change to response shapes)

| Change | File |
|---|---|
| Teacher scope resolved in one SQL statement (joins, plus a LATERAL enrollment count) | `apps/api/src/academic-ops/teacher-ops.service.ts` (`getEnrichedAssignmentsSql`) |
| Materials/lessons scope in one statement (slot count, first room, enrollment count) | `apps/api/src/academic-ops/teacher-materials.service.ts` (`getActiveAssignmentsEnrichedSql`) |
| Teacher roster, attendance summary and visible pastoral notes in 2 parallel statements | `teacher-ops.service.ts` (`listSectionStudentsSql`) |

The confidential-note rule is unchanged: a confidential note is visible only to the teacher who wrote it.
Unit-test mocks without `$queryRaw` keep using the previous Prisma path.

**Equivalence check:** 20 teacher-portal responses from 5 teacher accounts were captured from the old build and the new build.
They are identical apart from generation timestamps, with arrays compared order-insensitively.

`EXPLAIN ANALYZE` of the attendance aggregate for the largest teacher (1,350 enrollments, 108,000 rows) shows an index-only scan on `attendance_record (student_enrollment_id, status)` with 0 heap fetches, executing in 111 ms.
No new index is needed.

## 4. Results (actors mode, 20 ms DB RTT)

| Metric | Before p50 / p95 / p99 (ms) | After p50 / p95 / p99 (ms) |
|---|---|---|
| All API requests (584) | 111 / 555 / 929 | 95 / 408 / 672 |
| Page navigation (62) | 235 / 903 / 1,261 | 203 / 622 / 945 |
| Login → dashboard ready (15) | 614 / 1,586 / — | 568 / 1,312 / — |
| Login (15) | 285 / 758 / — | 265 / 436 / — |

Login code was not changed, and Argon2 parameters and session checks are untouched.
The login difference is run-to-run variance.

| Endpoint | p95 before → after (ms) | DB queries p95 before → after |
|---|---|---|
| GET teacher/students | 1,255 → 478 | 12 → 4 |
| GET teacher/overview | 745 → 606 | 19 → 12 |
| GET teacher/submissions | 667 → 408 | 10 → 3 |
| GET teacher/lessons | 633 → 385 | 10 → 3 |
| GET teacher/assignments | 618 → 407 | 10 → 3 |
| GET teacher/materials | 608 → 326 | 9 → 3 |
| GET teacher/profile | 606 → 469 | 10 → 3 |
| GET registrar/guardians | 902 → 944 | 12 → 12 (unchanged code) |
| GET superadmin/actors | 822 → 871 | 3 → 3 (unchanged code) |
| GET gradehead/attendance | 665 → 621 | 4 → 4 (unchanged code) |

Raw result files were kept outside the repository: `baseline-actors.json`, `after1-actors.json` and `after2-actors.json`.

## 5. Investigated, not changed

- **Notifications** (`GET communications/notifications`, loaded by every page layout) is already a single indexed query: `(recipient_user_id, read_at, created_at)` with `take: 50`. Its latency is request overhead, not the query.
- **registrar/guardians** queries run in 12–26 ms each (`EXPLAIN ANALYZE`). The remaining time is sequential Prisma relation loads (link → student → person → enrollment, then guardian → person → account). Collapsing these would mean re-implementing the full link row shape in raw SQL. It is a registrar-only page under 1 s, so it is left as a documented follow-up.
- **superadmin/actors** was already paged and filtered in SQL in the 2026-12-06 pass. It is 3 queries, with the cost in the window count over about 7,200 accounts.
- **No caching was added.** No student or financial data is cached across users.

## 6. Chapa payment flow verification

The Chapa sandbox itself could not be exercised because no Chapa test credentials are available in this environment (see the final report).
The flow was verified end to end against a local test double that implements the documented v2 API on an isolated database.
The test double covers hosted checkout, verify, the payment methods list and HMAC webhooks.

16/16 scenarios passed, including:
- the server-computed amount (a client-sent amount is ignored);
- concurrent checkout reuse;
- bad-signature rejection;
- the signed webhook leading to independent verification, FIFO allocation, invoice Paid and receipt;
- duplicate-webhook idempotency;
- guardian payment via callback;
- ownership denials;
- a failed attempt kept with retry allowed;
- amount-mismatch quarantine;
- finance search and the revenue flag;
- the reconciliation sweep.

## 7. Regression

| Check | Result |
|---|---|
| API unit/integration tests | 979 tests: 962 passed, 17 skipped, 0 failed |
| Web tests | 370 tests: 369 passed, 1 failed |
| API `tsc` build | Clean |
| Web `tsc --noEmit` | Clean |
| Web `next build` | Clean |
| SMIS E2E | 36/36 |
| Payment E2E | 16/16 |

- The API suite includes 10 new Chapa client tests. The allocation test was updated for the corrected enrollment-scoped invoice filter.
- The one web failure is `landing-redesign`, caused by an unrelated uncommitted change in `campus-location-section.tsx`.
- **Lint:** the repository has no ESLint configuration in any package, so `pnpm lint` cannot run. ESLint 10 finds no `eslint.config.*`, and `next lint` prompts to scaffold one. This was not changed here.
