# Performance toolkit (Stage 3)

Load, concurrency and regression tooling for the SMIS API. No extra dependencies (Node 20+ `fetch`).
**Never point it at production.** `lib.mjs#assertSafeTarget` refuses any host that is not local or
named like a test environment (`staging`, `dev`, `test`, `qa`, `sandbox`, `preview`, `perf`), and
write scenarios outside localhost additionally need `PERF_ALLOW_WRITES=1`.

| File | Purpose |
|---|---|
| `load-test.mjs` | Real HTTP sessions (login, CSRF, cookies) against the API. `--mode=actors`: every one of the 15 signed-in actors logs in, waits for its dashboard calls, then navigates all its pages for N rounds. `--mode=load`: N concurrent virtual users with a realistic role mix and 5-15 s think time, optional concurrent admissions, payments and reports. Writes `results/<label>.json`. |
| `check-budgets.mjs` | Compares a result with `budgets.json` (PASS / WARN at 80 % / FAIL) and optionally a baseline run (`--baseline`, fails on >25 % and >50 ms P95 growth or any increase in DB queries per request). Exit code 1 on FAIL. |
| `budgets.json` | Measured targets (see `_readme` inside and `docs/PERFORMANCE_TARGETS_AND_MONITORING.md`). |
| `actors.mjs` | The 15 actors (ACT-01..16 except the anonymous applicant ACT-13), their synthetic accounts and pages. |
| `dataset.sql` / `growth.sql` | Synthetic dataset for an isolated perf database (1,200 students), and growth steps (+N students with guardians, enrollments, marks, attendance, invoices, payments, audit rows). |
| `setup-local-db.sh` | Migrate + seed + dataset (+ optional growth) on a local/staging database only. |
| `latency-proxy.mjs` | TCP proxy that adds a fixed delay each way, to reproduce a remote database (e.g. `node latency-proxy.mjs 15530 15433 10` = 20 ms round trip). |

## Running

```bash
# 1. isolated database (local Docker or a staging DB) - never Neon production
PERF_DB_URL=postgresql://... bash scripts/perf/setup-local-db.sh        # optional: PERF_GROW_TO=3600
# 2. start the API against it (any port), then:
PERF_API_BASE=http://127.0.0.1:4102 PERF_PASSWORD=<perf account password> pnpm perf:actors
PERF_API_BASE=http://127.0.0.1:4102 PERF_PASSWORD=... PERF_USERS=60 PERF_WRITES=1 PERF_REPORTS=1 pnpm perf:load
pnpm perf:check scripts/perf/results/load-60.json [--baseline scripts/perf/results/<previous>.json] [--all]
```

Options (environment): `PERF_USERS`, `PERF_RAMP_SEC`, `PERF_STEADY_SEC`, `PERF_ROUNDS`, `PERF_WRITES=1`,
`PERF_REPORTS=1`, `PERF_SAMEIP=1` (everyone behind one NAT address), `PERF_THINK_SCALE` (0.1 = stress
test with 10x shorter think time), `PERF_LABEL`, `PERF_OUT_DIR`.

The password of the synthetic accounts is never stored in the repository: pass it in `PERF_PASSWORD`.

## Reading a result

Each endpoint row carries `p50/p95/p99`, `queriesP95/queriesMax` and `dbMsP95` taken from the API's
`Server-Timing` header (`app`, `db`, number of DB operations), so a slow endpoint shows immediately
whether time is spent in the database, in fan-out (many queries) or in the application. `timeline`
gives requests, errors and P95 per 5 s, which is how the DB-outage test is read.

## Regression gates (no CI pipeline exists yet)

* `pnpm --filter @mafed/api test` runs `test/performance/*` (query-pattern ratchet against
  `query-pattern-baseline.json`, projection guards, harness/budget logic) and
  `test/observability/*`.
* For a release candidate: run `perf:actors` and `perf:load` (60 users) against staging and
  `perf:check` with the previous release's result as `--baseline`. A FAIL lists the endpoint, the
  measured value and the budget.
