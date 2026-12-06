# MAFED Academy: system audit and remediation report (2026-12-06)

Scope: the whole-system audit, repair, optimisation and verification brief.

Ground rules followed throughout:
- Nothing was committed, pushed or deployed. All work is uncommitted in the working tree, next to the earlier uncommitted work, which was left untouched.
- Only the local test databases were used: Postgres `mafed-perf-pg2` (port 15433) and PgBouncer (port 16432), with the databases `mafed_perf` and `mafed_e2e`. Production Neon was not connected to.
- No new dependencies. No mock users, fake data or hardcoded credentials were added to the source.
- Authentication and password policy are unchanged: Argon2id, 64 MB, t=3, p=4.
- The dev servers on ports 3000 and 4000 were not touched. All test servers I started (API on 4102, web on 3100) have been stopped.

---

## 1. Confirmed problems found

| # | Area | Problem | Severity |
|---|------|---------|----------|
| P1 | Auth / performance | **Logins behind a shared IP were rate-limited as one user.** Express `trust proxy` was not set, so every user reaching the API through the Next.js proxy, or a school NAT, shared one rate-limit bucket. The guard also hardcoded 5 auth requests per minute and ignored `RATE_LIMIT_AUTH_MAX`. With 30 users on one IP, only 10 could log in (231 responses of 429), and login-to-dashboard p50 was 48 s. | Critical |
| P2 | Authorization | Teachers (ACT-08/09) could read and write attendance for **any** section. They could also submit period attendance under another teacher's `employeeId`. | High |
| P3 | Authorization | `GET /registrar/students` (the full student roster with contact details) was open to Teacher, Department Head and Head of Grade. The operations-portal `students` and `examinations/marks*` endpoints were also open to Teacher. | High |
| P4 | Authorization | Teachers could read **any** student's academic history, any mark submission, and request mark corrections for any enrollment. There was no check that they teach that section or subject. | High |
| P5 | Privacy | Anyone could look up an application's status, applicant name and documents knowing only the application number. Anyone could also RESUBMIT someone else's application. | High |
| P6 | Integrity | An application or bank slip could attach **any** existing uploaded file by its id, including other people's documents. | High |
| P7 | Finance | Students, parents and applicants could see other people's payments and receipts by id, and could start payments with an arbitrary `payerUserId` or target. Parent access to finance routes did not require `financialAccess` on the parent link. | High |
| P8 | Privacy | Public receipt verification revealed the payer's name and the amount to anyone who knew the receipt number. | Medium |
| P9 | Privacy | Digital student card verification matched an 8-character token prefix, which can be guessed. | Medium |
| P10 | Authorization | Any signed-in user could open any institutional request by id, including internal staff notes, and could post comments marked as "internal notes". | Medium |
| P11 | Authorization | Any signed-in user could open any disciplinary case by id. Any signed-in user could read Draft or restricted announcements by id. | Medium |
| P12 | Privacy / performance | The teacher student list returned **every** teacher's confidential pastoral notes. It also ran two attendance aggregate queries where one was enough, and loaded whole person rows. | Medium |
| P13 | Database | `prisma/migrations/migration_lock.toml` was missing, so `prisma migrate diff` and drift checks could not run. The Neon performance indexes were not fully represented in migration history. | Medium |
| P14 | Production config (found in an earlier stage) | `pgbouncer=true` on the Neon pooled URL causes Prisma pool saturation (P2024) under load. | High; **needs your approval**, see §11 |

## 2. Root causes

- **P1:** The API was deployed behind a proxy without `trust proxy`, and the limiter guard re-implemented limits with constants instead of reading `RateLimiterService` config. Auth buckets were keyed by IP only, so a NAT of 60 students counted as one attacker.
- **P2–P4, P10, P11:** Endpoints relied only on `@RequireActor` role checks. Nothing checked whether the record belongs to, or is assigned to, the caller.
- **P5, P6:** The application tracking and resubmit flows assumed the application number was secret. File attachment trusted any client-supplied file id.
- **P7:** Self-service finance endpoints accepted the target and payer from the request body. The guard's parent-link check did not consider the finance-specific permission bit.
- **P8, P9:** The verification endpoints returned full details without proof of holding the document. The QR prefix check was too short.
- **P12:** The query did not apply note confidentiality, and it was written as two passes.
- **P13:** The lock file was never committed. Indexes had been created on Neon by hand.

## 3. Fixes applied

- **Rate limiting (P1)**
  - `main.ts` sets `trust proxy` from the new `TRUST_PROXY` setting. The default `loopback, linklocal, uniquelocal` trusts only private and loopback proxies.
  - The guard now uses `req.ip` only; a client-sent `X-Forwarded-For` is ignored unless a trusted proxy set it. It reads the configured limits.
  - Auth requests are limited per **IP + account** (`RATE_LIMIT_AUTH_MAX`) and also per IP across accounts (new `RATE_LIMIT_AUTH_IP_MAX`, default 100), which still stops credential stuffing.
  - Brute force against a single account is still stopped after 5 tries.
- **Teacher scope (P2, P4)**
  - New `auth/teacher-assignment-scope.ts`, which requires an active `teacherAssignment` for the section, and the subject where one applies.
  - Applied to:
    - daily and period attendance (read and write);
    - attendance corrections;
    - academic history;
    - mark submission detail;
    - mark correction requests.
  - For period attendance, the `employeeId` is taken from the session.
- **Roster and marks (P3):** Teacher, Department Head and Head of Grade were removed from `registrar/students`. Teacher was removed from the operations-portal `students` and `examinations/marks*` endpoints. Teachers keep their own `teacher/*` endpoints.
- **Applicant ownership (P5, P6)**
  - Tracking by number now also needs the applicant's email, unless the caller is the owner or staff. A wrong email returns the same 404 as an unknown number, so the number cannot be probed.
  - RESUBMIT requires ownership: by account, or by matching email.
  - Files can be attached only if the caller uploaded them, or if they are fresh (under 24 h), unattached anonymous uploads. Bank-slip evidence goes through the same check.
  - The public status page gains an email field. A `?code=` link only pre-fills the number and no longer fetches status automatically.
- **Finance (P7, P8)**
  - New `finance/payment-ownership.ts`. Self-service actors can only see or act on payments where they are the payer, the student, a verified parent with `financialAccess`, or the applicant. Any other payment returns 404.
  - Payment initiation forces `payerUserId` to the session user and checks the target.
  - The guard requires `financialAccess` for parent access to `/finance`.
  - Receipt verification recomputes the seal. Without a matching `vfy` prefix it returns only "valid" and withholds the name and amount.
- **Student card (P9):** Verification needs a 16-character prefix.
- **Requests, cases, announcements (P10, P11)**
  - Requests are visible only to the handler queue, the assignee and the submitter. Internal notes are visible only to handlers and the assignee, and non-handlers can no longer write internal notes.
  - Disciplinary cases: staff, the student themselves, or a verified parent with academic access.
  - Announcements: only Published ones are shown to non-managers, and non-Public ones need a session.
- **Pastoral list (P12):** Confidential notes are returned only to the teacher who wrote them. The attendance queries became one `groupBy`, and only the needed person fields are selected.
- **Database (P13):** Added `migration_lock.toml`. The new migration `20261206000024_full_system_performance_indexes` holds 34 `CREATE INDEX IF NOT EXISTS` statements. It is additive and idempotent, so it is safe to apply on Neon even where the indexes already exist.

## 4. Files changed this session

All changes are uncommitted. Earlier uncommitted work in the same files was kept.

**API source**
- `apps/api/src/auth/teacher-assignment-scope.ts` *(new)*
- `apps/api/src/finance/payment-ownership.ts` *(new)*
- `apps/api/src/attendance/attendance.controller.ts`
- `apps/api/src/portals/enrollment-workflow.controller.ts`
- `apps/api/src/portals/enrollment-workflow.service.ts`
- `apps/api/src/portals/academic-records.service.ts`
- `apps/api/src/portals/operations-portal.controller.ts`
- `apps/api/src/examinations/examinations.controller.ts`
- `apps/api/src/finance/finance.controller.ts`
- `apps/api/src/finance/receipt.service.ts`
- `apps/api/src/student-services/digital-student-card.service.ts`
- `apps/api/src/communications/communications.controller.ts`
- `apps/api/src/governance/governance.controller.ts`
- `apps/api/src/auth/guards/smis-authz.guard.ts`
- `apps/api/src/common/guards/rate-limiter.guard.ts`
- `apps/api/src/common/guards/rate-limiter.service.ts`
- `apps/api/src/config/env.config.ts`
- `apps/api/src/main.ts`
- `apps/api/src/academic-ops/teacher-ops.service.ts`

**Database**
- `apps/api/prisma/migrations/migration_lock.toml` *(new)*
- `apps/api/prisma/migrations/20261206000024_full_system_performance_indexes/` *(new)*

**Web**
- `apps/web/src/app/(public)/admissions/status/page.tsx`
- `apps/web/src/lib/server/applicant-email-header.ts` *(new)*
- `apps/web/src/app/api/v1/admissions/applications/route.ts`
- `apps/web/src/app/api/v1/admissions/applications/[id]/status/route.ts`
- The web receipt-verify route and page, to forward and read `vfy`

**Config:** `.env.example` documents `RATE_LIMIT_AUTH_IP_MAX` and `TRUST_PROXY`.

**Tests updated**
- `test/attendance/attendance.controller.spec.ts`
- `test/student-services/digital-student-card.service.spec.ts`
- `test/finance/receipt.service.spec.ts`
- `test/auth/smis-authz.guard.spec.ts`
- `test/e2e/actor-activation-lifecycle.spec.ts` and `test/e2e/hr-recruitment-and-onboarding.e2e.spec.ts` (stale `SessionService` constructor)

**Tests added (7 files)**
- `test/portals/registrar-roster-authorization.spec.ts`
- `test/portals/applicant-tracking-ownership.spec.ts`
- `test/examinations/teacher-marks-scope.spec.ts`
- `test/finance/payment-ownership.spec.ts`
- `test/communications/request-and-case-visibility.spec.ts`
- `test/common/rate-limiter-school-nat.spec.ts`
- `test/academic-ops/teacher-students-pastoral.spec.ts`

The Stage 1 frozen files (`prisma.service.ts`, `(authenticated)/layout.tsx`, `dashboard/page.tsx` and their specs) were **not** modified.

## 5. Database and migration changes

- **No destructive changes.** No columns were dropped, no data was modified, and no production database was touched.
- All 26 migrations apply cleanly to an empty database (`mafed_e2e`, via `prisma migrate deploy`).
- `prisma migrate diff` (schema compared with the migrated DB) reports only 20 DB-level `gen_random_uuid()` id defaults that are not in the Prisma schema. They are harmless and were left alone.
- Migration 24 was applied to the local `mafed_perf` database.
- **Neon still needs a check (read-only), done by you.** List the indexes on Neon and compare them with the 34 names in migration 24:
  ```sql
  SELECT indexname FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname;
  ```
  Applying migration 24 on Neon is safe either way (`IF NOT EXISTS`). It is **not** applied there; deployment is yours to approve.

## 6. Tests run and results (all actually executed)

| Suite | Result |
|-------|--------|
| API unit/integration (vitest, full) | **861 passed, 17 skipped**, 0 failed (164 files). Baseline before this session: 812 passed, 17 skipped. |
| Web (vitest) | 347 passed |
| Shared | 22 passed |
| Worker | 14 passed |
| TypeScript `--noEmit` (API, web, worker, shared) | clean (API and web re-checked after the final change) |
| DB integration on `mafed_e2e` | 17 passed |
| E2E specs on `mafed_e2e` (actor activation lifecycle, HR recruitment/onboarding) | 2 passed |
| Migration replay on an empty DB | 26 of 26 applied |
| Web production build (`next build`) | succeeded |
| API production build (`tsc`) | succeeded |
| HTTP verification of 15 staff, student and parent actors (ACT-01 to ACT-16 except ACT-13 Applicant; API on 4102, local DB, with CSRF) | All 15 log in, and `/auth/me` returns the correct actor code. No unexpected status changes compared with the earlier session's run. |
| Real browser (built-in browser, `next start` on 3100 against API 4102) | 5 actors; see §8 |
| Load benchmark at 10/20/30/40/60 users | see §8 |

## 7. Tests skipped or not executed

- **17 API tests are skipped by the suite itself** (one file is environment-gated). These are not new skips.
- **Real-browser coverage:** only 5 of the 15 actors (Registrar, Teacher, Student, Parent, Director). The other 10 were verified over HTTP only.
- **End-to-end student workflows** (new applicant to enrolled, returning re-registration, transfer-in) were **not** run end to end in a browser. Their API paths are covered by unit and integration tests and by the E2E specs above.
- **Nothing was measured against Neon.** All benchmarks used local Postgres with near-zero network latency. Absolute times on Neon will be higher; the 20 ms RTT run from the earlier session is shown in §8 for scale.
- **ESLint** was not re-run on the final changes.

## 8. Performance before and after

**Same-IP login test (30 users behind one address; this is the school NAT / Next.js proxy case)**

| Metric | Before | After |
|--------|--------|-------|
| Successful logins | 10 of 30 | **30 of 30** |
| HTTP 429 responses | 231 | **0** |
| Login-to-dashboard p50 | 48,354 ms | **240 ms** |
| Login-to-dashboard p95 | 56,699 ms | **516 ms** |
| Steady throughput | 1.6 req/s | 9.1 req/s |

**Realistic mixed-role load after the fixes** (students, teachers, parents and staff; local DB). Every request returned 200 at every level.

| Users | Login p95 | Login-to-dashboard p95 | Page p95 | Requests/s |
|-------|-----------|------------------------|----------|------------|
| 10 | 338 ms | 433 ms | 207 ms | 3.5 |
| 20 | 284 ms | 383 ms | 246 ms | 5.9 |
| 30 | 280 ms | 454 ms | 222 ms | 9.0 |
| 40 | 325 ms | 407 ms | 217 ms | 11.7 |
| 60 | 249 ms | 471 ms | 210 ms | 18.0 |

- The slowest endpoint is `/registrar/guardians`, at p95 480–680 ms. It is a candidate for pagination.
- Login time is dominated by the Argon2id hashing policy, which is CPU-bound. This was deliberately not weakened. A libuv threadpool of 8 tested slower than 4 and was reverted.
- For scale, the earlier session ran 100 users with 20 ms simulated RTT and `pgbouncer=false`: login p95 was 1,750 ms with 0 pool timeouts (P2024).

**Real browser** (built-in browser, timed from clicking Login until the dashboard heading showed and loading had settled)

| Actor | Landing page | Heading visible | Settled | API calls | Failed requests |
|-------|--------------|-----------------|---------|-----------|-----------------|
| Registrar | /registrar | – | 1,048 ms (last API response) | 4 | 0 |
| Teacher | /teacher | 311 ms | 792 ms | 10 | 0 |
| Student | /student | 354 ms | 354 ms | 1 | 0 |
| Parent | /parent | 358 ms | 537 ms | 3 | 0 |
| Director | /director | 295 ms | 565 ms | 8 | 0 |

The only console errors were the expected 401 responses from the anonymous session check on the login page, before signing in.

## 9. Results for the 15 actors

| Actor | Login | Dashboard and own endpoints | Change this session |
|-------|-------|-----------------------------|---------------------|
| ACT-01 Super Admin | ✅ | ✅ | none |
| ACT-02 Admin | ✅ | ✅ | none |
| ACT-03 Director | ✅ | ✅ (browser ✅) | none |
| ACT-04 Registrar | ✅ | ✅ (browser ✅) | none |
| ACT-05 Admissions | ✅ | ✅ | none |
| ACT-06 HR | ✅ | ✅ | none |
| ACT-07 Finance | ✅ | ✅ | none |
| ACT-08 Teacher | ✅ | ✅ (browser ✅) | limited to assigned sections and subjects; lost the registrar roster and portal marks endpoints |
| ACT-09 Department Head | ✅ | ✅ | same scope rules as Teacher for attendance, marks and history; lost the registrar roster |
| ACT-10 Head of Grade | ✅ | ✅ | lost the registrar roster |
| ACT-11 Student | ✅ | ✅ (browser ✅) | own payments, cases and receipts only |
| ACT-12 Parent | ✅ | ✅ (browser ✅) | finance needs a `financialAccess` link; linked children only |
| ACT-13 Applicant | not in the HTTP login run | covered by unit tests only | tracking and resubmit need ownership or email |
| ACT-14 IT Support | ✅ | ✅ | none |
| ACT-15 Board | ✅ | ✅ | none |
| ACT-16 Auditor | ✅ | ✅ | none |

The test accounts (`perf.*`) exist only in the local test database. They are not in the source and not on Neon.

**Super Admin:** confirming that exactly one real Super Admin exists in **production** needs a read-only check on Neon, which I did not connect to. Bootstrap is env-driven (`BOOTSTRAP_ADMIN_*`, see `docs/SECURE_ACCOUNT_BOOTSTRAP.md`), and no credentials were added to code.

## 10. Remaining risks (not fixed this session)

1. **Lost-and-found claims:** any signed-in user can claim any item. This needs a business rule (proof or approval).
2. **Teacher assignments** are readable by any signed-in user. Low sensitivity, but should be limited to staff.
3. **Not reviewed:** `getGuardianPortalPayload`, leadership-ops scoping, and the HR service internals.
4. **The Admin and Board UIs** still keep some state only in localStorage (from the earlier audit), so it is not saved to the database.
5. **Receipt links from the student and parent portals** do not carry `vfy`, so the verify page shows "details withheld". Adding `vfy` to the portal links is a small follow-up.
6. `/registrar/guardians` is the slowest list endpoint. Add pagination before data grows.
7. **Rate-limit buckets live in process memory.** With several API instances, each keeps its own counts. This is acceptable now, but should move to Redis if the API is scaled out.
8. **`TRUST_PROXY` default:** it assumes the proxy is on a private or loopback address. If production fronts the API with a public-IP load balancer, set `TRUST_PROXY` to that hop count or address range. Otherwise every request counts as one IP again.
9. Performance was measured locally. Re-measure on staging against Neon.

## 11. Blocked items: your approval needed

| Item | Why blocked | What is needed |
|------|-------------|----------------|
| Production `DATABASE_URL`: `pgbouncer=true` → `pgbouncer=false` | Production config change | Your approval, and a deploy |
| Apply migration 24 to Neon | Production database change (additive and idempotent) | Your approval, plus the `pg_indexes` comparison in §5 |
| Set `TRUST_PROXY` and `RATE_LIMIT_AUTH_IP_MAX` in production env | Production config | Confirm your proxy topology |
| Verify the single production Super Admin | Needs read access to Neon | Run the check yourself, or authorise it |
| Commit / push | Your explicit permission | — |

## 12. Ready for final acceptance testing?

**Ready for acceptance testing on staging, with conditions.**

All automated suites pass, all actors log in and reach their dashboards, and the rate-limit defect that blocked classroom-scale logins is fixed. The high-severity authorization gaps found are closed and covered by tests.

Before production acceptance:
1. Approve and apply the §11 config and migration items.
2. Run the three student workflows (new, returning, transfer) end to end on staging.
3. Repeat the 30/60-user benchmark against Neon.
4. Decide on remaining risks 1–3.
