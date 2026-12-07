# Performance targets, measurement definitions and monitoring

Stage 3 (2026-12-06). Every number below was measured; none is a projection. Measurements were
taken **locally** (no staging environment exists): API + PostgreSQL 16 in Docker behind a TCP proxy
adding a **20 ms round trip** to every database packet (to mimic a remote managed database),
`connection_limit=20`, real rate limits, production web build, synthetic data (1,200 and 3,600
students). Re-baseline on staging before treating these as production promises: staging's network
latency to its database will differ, and production users add their own internet latency on top.

## 1. Measurement definitions

| Metric | Definition | Where it is measured |
|---|---|---|
| Login | `POST /auth/login` round trip until the session cookie is returned | load harness; API histogram `route="/api/v1/auth/login"` |
| Login → dashboard complete (API) | Login start until the actor's dashboard calls (`/auth/me`, notifications, first page's endpoints) have all returned | `load-test.mjs` (`loginToDashboard`) |
| Login → dashboard complete (browser) | Click on "Sign in" until the dashboard heading is rendered, no spinner/skeleton is visible and no API response arrived for 700 ms (reported at the last API response) | browser run, section 4 of the Stage 3 report |
| Navigation between modules | One page's API calls (all in parallel, like the UI) until the last returns; browser: click until settled as above | `navigation`, `repeatedNavigation` (pages visited before) |
| API response time | Every API request during the steady phase, P50/P95/P99 | harness `api`; live: `smis_http_request_duration_ms{route,method}` |
| DB-backed action | Admission submission, payment initiation, executive report, board-pack generation (`writes.*`) | harness; live per route |
| DB operation | One Prisma call (model + operation), P95 | `smis_db_operation_duration_ms`; `Server-Timing: db;dur;desc="N queries"` per response |
| Concurrent users | Virtual users each logged in and navigating with 5-15 s think time (50 % students, 20 % parents, 15 % teachers, 15 % staff) | `--mode=load` |
| Real-user page performance | TTFB, FCP, LCP, CLS, INP reported by browsers (one sample per page load, attributed to the page that loaded) | `POST /observability/web-vitals` → `smis_web_vitals{metric,page}` |

Percentiles use nearest rank. "P95 of 1,200 ms" means 95 % of requests finished in 1.2 s or less.

## 2. Targets

Targets are the highest P95 measured at the reference setup up to 150 concurrent users, plus headroom.
They are enforced as budgets in `scripts/perf/budgets.json` (FAIL above, WARN from 80 %).

| Area | Measured P50 / P95 / P99 (60 users, 1,200 students) | Target P95 (budget) |
|---|---|---|
| Login | 418 / 554 / 690 ms | ≤ 1,200 ms |
| Login → dashboard complete (API) | 619 / 1,138 / 1,234 ms | ≤ 2,000 ms (P99 ≤ 2,500 ms) |
| Login → dashboard complete (browser, single user, 3,600 students) | 856-3,647 ms by actor (median 1,464 ms) | ≤ 2,500 ms for every actor except IT Support (see report) |
| Navigation between modules | 102 / 439 / 593 ms | ≤ 1,200 ms |
| Repeated navigation | 153 / 631 / 681 ms | ≤ 1,200 ms |
| API (all requests incl. writes) | 135 / 605 / 1,551 ms | P95 ≤ 1,800 ms, P99 ≤ 2,500 ms |
| API errors | 0 % | ≤ 0.5 % |
| Successful logins under load | 100 % | 100 % (rate limiting must not block real users) |
| Admission application submission | 1,516 / 1,684 ms | ≤ 2,500 ms |
| Parent payment initiation | 331 / 415 ms | ≤ 1,000 ms |
| Executive overview report | 117 / 139 ms (150 users: 287 ms) | ≤ 600 ms |
| Board-pack generation | 610 / 949 ms (150 users) | ≤ 1,500 ms |
| Any other endpoint | see report (slowest: `teacher/students` 683-970 ms) | ≤ 1,000 ms default; measured overrides for 3 endpoints |
| DB operations per request | per endpoint, measured maximum | measured max + 2 (N+1 growth fails at once) |
| Concurrent users (realistic think time) | 150 users: 34 req/s, P95 673 ms, 0 errors | ≥ 150 without breaching the budgets above |
| Real-user LCP | 476 ms (login page, local) | P95 ≤ 4,000 ms (alert `web_lcp_p95_poor`) |

Search, filtering and pagination: the endpoints behind them (`registrar/students?…`,
`teacher/students`, `parents/portal`, finance lists) are covered by the per-endpoint budgets; the
registrar student list is capped at 500 rows server-side. Two list endpoints are not paginated and
grow linearly with the school (see "Known limits").

## 3. Production monitoring (built into the API, no new dependencies)

| Signal | Metric / log | Notes |
|---|---|---|
| Request latency, volume, errors | `smis_http_request_duration_ms{method,route}`, `smis_http_requests_total{method,route,code}` | route templates only (`/students/:id`), never concrete URLs or query strings; label cardinality capped |
| Per-request DB cost | `Server-Timing: app;dur, db;dur;desc="N queries"`, `smis_http_request_db_queries` | lets clients and the harness see DB time and fan-out per request |
| DB query duration and errors | `smis_db_operation_duration_ms{model,operation}`, `smis_db_operation_errors_total{code}` | arguments are never inspected or logged |
| Connection-pool saturation | `smis_db_in_flight`, `smis_db_in_flight_peak`, `smis_db_connection_limit`, `smis_db_pool_timeouts_total` (P2024) | in-flight above the limit = queued operations |
| Memory / CPU / event loop | `smis_process_cpu_percent`, `smis_process_resident_memory_mb`, `smis_process_heap_used_ratio`, `smis_event_loop_delay_p99_ms` | sampled every 15 s |
| Slow requests / queries / jobs | `slow_request`, `slow_db_operation` (API), `slow_background_job` (worker) JSON log lines | thresholds `SLOW_REQUEST_MS` (1,000), `SLOW_QUERY_MS` (500), `SLOW_JOB_MS` (30,000); only route, model, operation, timings |
| Failed logins, rate limiting | `smis_auth_login_total{outcome}`, `smis_rate_limited_total` | counts only; no usernames or IPs in metrics |
| Frontend loading | `smis_web_vitals{metric,page}` from real browsers | page path reduced to a template; no user data; `NEXT_PUBLIC_WEB_VITALS_SAMPLE_RATE` |

Access: `GET /api/v1/observability/summary` (JSON: slowest routes, slowest DB operations, pool,
auth, web vitals, process, alerts) and `GET /api/v1/observability/metrics` (Prometheus text) for
Super Admin and IT Support only. `GET /api/v1/metrics` for a Prometheus scraper exists only when
`METRICS_TOKEN` is set and requires `Authorization: Bearer <token>`; otherwise it returns 404.

### Alerts (sustained degradation)

The API evaluates these every 30 s over a 5-minute window. An alert fires after
`ALERT_SUSTAIN_EVALUATIONS` (10 = 5 minutes) consecutive breaches, except pool timeouts, which fire
at once; it resolves after 4 clean evaluations. Each alert logs a `PERF_ALERT` JSON line with value,
threshold and the operator action (and `PERF_ALERT_RESOLVED`), and is POSTed to `ALERT_WEBHOOK_URL`
if set. Gauges (pool depth, event-loop lag) use the median of the window, so one 15-second burst
cannot keep an alert breached for the whole window (this was a false alarm seen in testing).
The same rules for Prometheus are in `docs/monitoring/prometheus-alerts.yml`.

| Rule | Default threshold (env) | Severity |
|---|---|---|
| `api_latency_p95_high` | API P95 > 1,500 ms (`ALERT_API_P95_MS`), ≥ 30 requests | warning |
| `api_error_rate_high` | 5xx > 2 % (`ALERT_API_ERROR_RATE`) | critical |
| `db_pool_timeouts` | any P2024 pool timeout | critical, immediate |
| `db_pool_saturation` | median in-flight ≥ 90 % of `connection_limit` (`ALERT_POOL_SATURATION`) | warning |
| `db_latency_p95_high` | DB P95 > 300 ms (`ALERT_DB_P95_MS`) | warning |
| `event_loop_lag_high` | event-loop p99 > 200 ms (`ALERT_EVENT_LOOP_P99_MS`) | warning |
| `memory_heap_high` | heap > 85 % of limit (`ALERT_HEAP_USED_RATIO`) | warning |
| `auth_failed_logins_spike` | > 50 failed logins / 5 min | warning |
| `auth_rate_limited_spike` | > 100 rejected (429) / 5 min | warning |
| `web_lcp_p95_poor` | real-user LCP P95 > 4,000 ms (`ALERT_LCP_P95_MS`), ≥ 20 samples | warning |

Monitoring can be switched off with `PERF_MONITORING_ENABLED=false`; `SERVER_TIMING_ENABLED=false`
removes the header.

## 4. Known limits (measured)

* **Throughput ceiling ≈ 110-117 requests/s** per API instance at 20 ms DB round trip and
  `connection_limit=20` (≈ 480 users at the realistic request rate of 0.23 req/s per user). Beyond
  that, operations queue for a connection (up to 414 in flight on 20 connections) and latency rises
  (200 users at 10x pace: login→dashboard P95 13 s) while errors stay ≈ 0. The ceiling is
  `connection_limit ÷ (queries per request × DB round trip)`: fewer queries per request, a closer
  database or more connections raise it.
* **Data growth (1,200 → 3,600 students):** query counts per request did not change (no N+1), but
  unpaginated lists grew: `registrar/guardians` P95 680 → 1,172 ms and **9.3 MB** of JSON
  (1 MB gzipped), `superadmin/actors` 4 MB, `itsupport/passwords` 2 MB on every IT Support dashboard
  load.
* **Admission submissions are serialised** while the application number is assigned (≈ 1 s each at
  20 ms RTT): 20 simultaneous submissions all succeed; in a 40-way burst 3 waited too long and got a
  retryable 503.
