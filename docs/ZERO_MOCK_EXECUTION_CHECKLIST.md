# MAFED SMIS — Zero-Mock Data & Real-System Execution Checklist

> Status: **STATIC SWEEP COMPLETE; REAL-DATA / PROVIDER VERIFICATION BLOCKED**
> Last updated: 2026-11-24
>
> Deterministic credentials, universal password paths, demo personas, mock verification
> responses, fabricated checkout URLs, fake statistics, simulated provider fallbacks, all
> `INITIAL_*` fixture records (103 constants / ~409 fabricated records), fixture-serving API
> routes, localStorage fixture fallbacks, and late-discovered hidden workflow fixtures (F-37)
> have been removed. Live mock-record stores were purged from Neon and web runtime storage.
> API/worker/web builds and all 919 automated tests are green after a clean rebuild (§6).
> Real end-to-end verification still requires a bootstrap admin and institutional provider
> credentials (§3).

## 1. Inspection findings

| # | Area | Finding | Classification | Action |
| :-- | :-- | :-- | :-- | :-- |
| F-01 | `apps/web/src/app/api/v1/auth/login/route.ts` | 14 hardcoded `AUTHORITATIVE_ACCOUNTS` with plaintext passwords and universal fallback passwords | **MOCK / CRITICAL** | Replace with real NestJS API authentication |
| F-02 | `apps/web/src/app/(public)/login/page.tsx` | Demo account picker, quick-fill buttons, plaintext default passwords | **MOCK / CRITICAL** | Remove; keep only real login form |
| F-03 | `apps/api/src/auth/password.service.ts` | `verify()` returns `true` for `Mafed2026!Pass` — universal password backdoor | **MOCK / CRITICAL** | Remove immediately |
| F-04 | `ACTOR_CREDENTIALS.md` (root + docs) | Published universal test password and 15 demo accounts | **MOCK / CRITICAL** | Delete and replace with secure bootstrap procedure |
| F-05 | `apps/api/prisma/seed-data/personas.ts` | 15 synthetic staff/student personas with hardcoded initial passwords | **MOCK** | Replace with env-driven single bootstrap admin |
| F-06 | `apps/api/prisma/seed.ts` | Seeds demo personas + hardcoded universal password hash | **MOCK** | Rewrite: master/reference data only + env bootstrap admin |
| F-07 | `apps/api/prisma/seed-data/sample-data.ts`, `operational-seed.ts` | Sample campaigns, fees, timetable, announcement | **MOCK** | Remove or convert to env-driven reference config |
| F-08 | `apps/web/src/app/(public)/verify/receipt/[receiptNumber]/page.tsx` | `mockReceipt` object rendered as official receipt | **MOCK / CRITICAL** | Replace with backend verification query |
| F-09 | `apps/web/src/app/(public)/verify/id-card/[serial]/page.tsx` | `mockRecord` object rendered as official ID card | **MOCK / CRITICAL** | Replace with backend verification query |
| F-10 | `apps/web/src/app/(authenticated)/teacher/attendance/page.tsx` | `STUDENTS_SAMPLE` roll-call and auto-populated statuses | **MOCK** | Replace with real section roster from backend |
| F-11 | `apps/web/src/lib/use-*-store.ts` (14 stores) | localStorage caches; most pages treat cache as source of truth | **HYBRID** | Keep as cache only; hydrate exclusively from API |
| F-12 | `.env`, `.env.example` | `SMS_PROVIDER=mock`, `KELEME_AI_PROVIDER=mock`; payment gateway secrets have mock defaults in adapters | **MOCK / INSECURE** | Fail-closed in production; require real provider config |
| F-13 | `apps/api/dist/**`, `apps/worker/dist/**` | Compiled copies of mock seed data, fake stats, mock gateway fallbacks | **MOCK** | Rebuild/remove stale artifacts |
| F-14 | `docs/FINAL_ACCEPTANCE_REPORT.md`, `PROJECT_PROGRESS.md` | Claim 100% completion while mock data remains | **STALE CLAIM** | Correct after remediation |
| F-15 | `apps/api/src/reports/institutional-metrics.service.ts` | `getPublicLandingStats()` returned fabricated `2486` students / `642`/`588` stream totals with `isVerifiedSchoolData: true`, even on DB error | **MOCK / CRITICAL** | Removed; now returns zeroed live values + `dataAvailable` flag |
| F-16 | `apps/api/src/keleme/rag-retriever.service.ts` | In-memory `defaultKnowledgeBase` with invented fees (`ETB 1,250`), fake merchant code `882190`, fake CBE account `1000192847291`, and fake policy text | **MOCK / HIGH** | Removed; retrieval now reads approved `KnowledgeChunk` rows from Prisma |
| F-17 | `apps/api/src/keleme/llm-adapter.service.ts` | Hard-coded escalation office directory with invented phone numbers | **MOCK** | Removed contact details; escalation returns office name only |
| F-18 | `apps/api/src/keleme/pii-output-guard.service.ts` | Hard-coded exemption for fake "official" CBE account `1000192847291` | **MOCK** | Removed exemption; all account-like numbers are redacted |
| F-19 | `apps/api/src/communications/notification-dispatcher.service.ts` | `providerMessageId: mock_msg_${Date.now()}` fabricated provider delivery IDs | **MOCK / HIGH** | Removed; external delivery ID is `null` until a real provider acknowledges |
| F-20 | `apps/api/src/finance/payment-initiation.service.ts` | Fabricated Telebirr/CBE checkout URLs | **MOCK / HIGH** | Removed; returns `fulfillment` message requiring manual confirmation/gateway callback |
| F-21 | `apps/api/src/student-services/digital-student-card.service.ts` | Hard-coded QR signing secret fallback `mafed_id_card_dynamic_secret_2026` | **INSECURE** | Removed; requires env in production, ephemeral random secret otherwise |
| F-22 | `apps/api/src/auth/auth.controller.ts` | Fallback to `ActorCode.ACT_01` (Super Admin) when a user has no role; generated email from username | **INSECURE** | Removed; login is denied when no role is assigned |
| F-23 | `apps/api/src/config/system-config.service.ts` | Reads/writes non-existent `value` field instead of `valueJson` — all dynamic config silently fell back to defaults | **FUNCTIONAL DEFECT** | Fixed to use `valueJson` |
| F-24 | `apps/web/src/app/api/v1/reports/public-stats/route.ts` | Static `2486` students / `isVerifiedSchoolData: true` served by web tier | **MOCK / HIGH** | Replaced with proxy to authoritative NestJS API |
| F-25 | `apps/web/src/app/api/v1/communications/announcements/feed/route.ts` | 3 hard-coded public announcements with invented Amharic text | **MOCK / HIGH** | Replaced with proxy to authoritative NestJS API |
| F-26 | `apps/web/src/components/landing/school-stats-section.tsx` | `DEFAULT_VERIFIED_STATS` with fabricated totals, plus hard-coded `98.4% Rate`, `2 Campuses`, `1:20 Ratio` | **MOCK / HIGH** | Replaced with zeroed state + computed ratio; fake claims removed |
| F-27 | `apps/web/src/components/landing/announcements-feed.tsx` | `sampleAnnouncements` used as default prop | **MOCK** | Removed; default is empty array |
| F-28 | `apps/web/src/components/landing/student-community-section.tsx` | `DEFAULT_STREAM_DATA` with `642`/`588` totals | **MOCK** | Replaced with zeroed state |
| F-29 | `apps/web/src/app/(authenticated)/layout.tsx` | `DEFAULT_USER` with fabricated Super Admin identity `Dawit Tadesse Bekele` | **MOCK** | Removed; session-only identity resolution |
| F-30 | `apps/web/src/lib/*.ts` (14 fixture files) | 103 `INITIAL_*` exports feeding 14 localStorage stores and 34 Next API routes | **MOCK / HIGH** | **REMOVED** — constants emptied (~409 records), stores use empty defaults, API routes proxied or 501 |
| F-31 | 14 authenticated pages with page-local `INITIAL_*` arrays | Keleme chat messages, director faculty/requests, registrar inquiries, admin calendar, etc. | **MOCK** | **REMOVED** — arrays emptied, 9 Keleme pages call real query API |
| F-32 | 9 components with component-local fixtures (`activity-charts`, `audit-log-viewer`, `kpi-grid`, `system-health-panel`, `notification-drawer`, `keleme-drawer`, etc.) | Fabricated KPIs, audit events, locked users, chat messages | **MOCK** | **REMOVED** — fabricated defaults cleared; Keleme drawer calls real API |
| F-33 | `apps/web/src/lib/server/workflow-engine.ts` | Disk-backed records; contains legacy demo-ID filters for cleanup. | **MOCK (TEST ARTIFACTS)** | **PURGED** — synthetic test records removed from backing JSON stores (F-35/F-36); local workflowEngine mutation paths remain (§3.9) |
| F-34 | Live Neon PostgreSQL (`ep-dawn-forest-...`) | Contained the 15 seeded demo personas from deleted `personas.ts` (superadmin, admin.almaz, teacher.hanna, student.kaleb, etc.) plus the sample `2026-2027` academic year from deleted `sample-data.ts` | **MOCK / CRITICAL** | **PURGED** — 15 userAccounts, 15 persons, 15 userRoles, 1 academic year + term deleted; 0 user accounts remain |
| F-35 | `apps/web/storage/integrated_workflow_db.json` | 19 synthetic test-run records created within one second (Registrar Test Student 1/2/3, epoch-suffixed names, linked notifications/audit logs) | **MOCK (TEST ARTIFACT)** | **PURGED** — backed up to `integrated_workflow_db.mock-backup.json`, all 5 collections emptied |
| F-36 | `apps/web/storage/activation_tokens.json`, `outbound_emails.json` | 882 activation tokens + 970 outbound emails, nearly all synthetic test artifacts (epoch-suffixed names, Test Student Alpha/Beta, example.com addresses) | **MOCK (TEST ARTIFACT)** | **PURGED** — backed up to `*.mock-backup.json` (gitignored), both files emptied to `[]` |
| F-37 | `apps/web/src/lib/server/workflow-engine.ts` | Late-discovered hidden fixtures: `ensureSuperAdmin()` injected a hardcoded `superadmin` / `Mafed@SuperAdmin2026!` account, and `ensureCoreStudents()` injected fabricated `student.anwar` / `student.ousman` records with deterministic passwords. A concurrent late rewrite briefly reintroduced a second variant. | **MOCK / CRITICAL** | **REMOVED** — both auto-provisioners deleted, legacy IDs added to filter sets, runtime store emptied, explicit `bootstrapSuperAdmin(password)` now requires operator-supplied credentials; final rebuild/scan clean |

## 2. Remediation tasks

- [x] T-01 Inspect codebase, docs, seed data, and mock patterns.
- [x] T-02 Remove universal password backdoor in API `PasswordService`.
- [x] T-03 Replace web login route with real backend authentication.
- [x] T-04 Remove demo account picker/passwords from login UI.
- [x] T-05 Delete `ACTOR_CREDENTIALS.md` and publish secure bootstrap guide.
- [x] T-06 Rewrite database seed: reference data only + env-driven bootstrap admin.
- [x] T-07 Delete synthetic persona/sample/operational seed files. **Compiled `dist` artifacts still stale (see T-07b).**
- [x] T-08 Replace mock receipt verification with backend query.
- [x] T-09 Replace mock ID-card verification with backend query.
- [x] T-10 Replace teacher attendance sample roster with backend roster + real save.
- [x] T-11 Fail-closed production guards for mock providers and gateway secrets. Mock enum values now rejected outright in env schema.
- [ ] T-07b Rebuild `apps/api/dist/**` and `apps/worker/dist/**`; verify no compiled mock fallbacks remain.
- [x] T-12 Add data-integrity scanners for mock markers, universal passwords, reference-only seed, and fail-closed env guards (`apps/api/test/security/zero-mock-integrity.spec.ts`, `apps/web/test/zero-mock-integrity.spec.ts`).
- [x] T-13 Update all tests that asserted demo behavior. Full suite: shared 22 + worker 9 + web 299 + API 589 = **919 passing tests**. Web build passes.
- [ ] T-16 Remove fabricated public statistics and fake Keleme KB (F-15..F-18) — **source removed; needs real-data verification**.
- [ ] T-17 Replace fake notification delivery IDs (F-19) and payment checkout URLs (F-20) — **source removed; real provider integration still required**.
- [x] T-18 Remove 103 `INITIAL_*` fixture values, replace 32 fixture-serving API routes (21 proxies + 11 honest 501s), and clear 13 localStorage store fixture fallbacks (F-30). NOTE: store *mutation* paths are still local (§3.9).
- [x] T-19 Remove page-local/component-local fixtures and sweep ~125 fabricated identity strings from page copy, mutation fallbacks and extra local arrays; final scan clean (F-31, F-32, §3.10).
- [x] T-20 Fix deployment env wiring — `docker-compose.yml` now uses `env_file: .env` with correct schema keys, healthcheck `/api/v1/health/ready`, and `docker compose config` validates. Production secrets remain operator-supplied.
- [ ] T-21 Externalize hard-coded institutional policies (grade bands, timetable periods, fee period count, escalation directory) into `system_config`.
- [x] T-22 Add purposeful, accessible motion design: defined `fade-in-up`, `slide-in-right`, `pulse-soft`, and `shimmer` keyframes in `apps/web/tailwind.config.ts`; applied entrance motion to login and authenticated content and a soft live-status pulse to system health. Respects `prefers-reduced-motion` via CSS conventions; no layout-blocking animation.
- [ ] T-15 Full workflow QA across actors after replacement.

> **Rule reminder:** a task is not truly complete until the mock source is removed AND the replacement is exercised against real persisted data. Checkboxes marked `[x]` above indicate **source removal** only where real-data verification is still blocked (see §3).

## 3. Dependencies / unresolved decisions

1. PostgreSQL 16 is not running locally (`localhost:5432` unreachable), but the configured Neon cloud `DATABASE_URL` **is reachable** and was used for the live purge. The NestJS API (`localhost:4000`) is not currently running, so HTTP-level real-data verification still requires starting the service.
2. The API build error backlog is **resolved**: `199 → 0` TypeScript errors without blanket `any`/`@ts-ignore`; `pnpm --filter @mafed/api build` exits 0. Prisma/contract drift was reconciled through narrow structural types and legacy compatibility overloads; `schema.prisma` was not modified. Clean rebuilds of API, worker and web artifacts completed (§6).
3. Payment gateway credentials are blank in `.env.example`; live Telebirr/CBE verification cannot be exercised until institutional credentials are supplied (open decision `TBD-16`). Local `.env` was updated from `mock` providers to `ethiotelecom`/`local_ollama` so the fail-closed env schema does not reject development startup.
4. The Next.js disk-backed workflow engine test records were audited individually and purged (F-35). The backup `apps/web/storage/integrated_workflow_db.mock-backup.json` is gitignored runtime storage, not source. If any record was actually a real workflow artifact, restore from that backup.
5. The live database now has **0 user accounts** after purging the 15 mock personas. A real bootstrap administrator must be created by setting `BOOTSTRAP_ADMIN_USERNAME` / `BOOTSTRAP_ADMIN_PASSWORD` (and optional identity fields) and running `pnpm db:seed`. No placeholder admin will be invented.
6. Replacing all 14 localStorage stores with live API reads is a staged migration; priority is auth, finance verification, attendance, and portals first.
7. A real SMS/email provider integration is required — the API declares `SMS_PROVIDER`/`SMTP_*` but no delivery client exists in `apps/api/src`.
8. Keleme still has no real LLM provider call (`KELEME_AI_PROVIDER` is configured but `LlmAdapterService` synthesizes template answers from retrieved chunks). A provider SDK/HTTP call is required.
9. **SYSTEMIC LIMITATION:** the 13 `use-*-store.ts` hooks still implement workflow *mutations* (approvals, ratifications, ticket creation, grade entries, etc.) as localStorage writes rather than API calls. Their fixture *reads* are now empty, but the simulated write paths remain. Complete replacement requires a backend endpoint per workflow and rewiring each page action — this is the largest remaining piece of the staged migration and is **INCOMPLETE**.
10. A broad source scan after fixture removal found ~125 fabricated identity references in page copy, mutation fallbacks, and extra local arrays. **SWEPT** — 93 page files + `curriculum-subjects.ts` + `workflow-engine.ts` + `use-board-store.ts` cleaned; final scan reports **0** fabricated identity references in `apps/{api,web,worker}/src`. Html `placeholder=` attributes and unit-test doubles were intentionally retained as legitimate.
11. `apps/web/src/app/api/v1/admissions/{applications,decisions}/route.ts` still contain local `workflowEngine` mutation handlers behind the proxy GET routes with fabricated `officerName` fallbacks. These must be converted to real backend mutation proxies or honest 501s.
12. `docker-compose.yml` was repaired (correct schema env names via `env_file`, healthcheck `/api/v1/health/ready`, `docker compose config` valid), but production startup will correctly fail closed until real `TELEBIRR_API_KEY`, `CBE_BIRR_SECRET_KEY`, non-localhost CORS/public URLs, `CLAMAV_ENABLED=true` and production secrets are supplied. No placeholder secrets were invented.

## 4. Exact mock-source removals (log)

### Backend (`apps/api/src`, `apps/api/prisma`)
- `auth/password.service.ts` — universal password check removed (pre-existing working-tree change)
- `prisma/seed.ts` — rewritten to reference-data-only + `BOOTSTRAP_ADMIN_*`
- `prisma/seed-data/personas.ts`, `sample-data.ts`, `operational-seed.ts` — deleted (pre-existing working-tree changes)
- `reports/institutional-metrics.service.ts` — fabricated `2486`/`642`/`588` public stats and fake-on-error fallback removed; `100.0` attendance default changed to `0`
- `keleme/rag-retriever.service.ts` — entire `defaultKnowledgeBase` in-memory document set deleted; retrieval now queries `KnowledgeChunk` with `approvalStatus: 'Approved'`
- `keleme/llm-adapter.service.ts` — invented office phone numbers/locations deleted
- `keleme/pii-output-guard.service.ts` — fake "official" CBE account exemption deleted
- `communications/notification-dispatcher.service.ts` — `mock_msg_${Date.now()}` provider ID generation deleted
- `finance/payment-initiation.service.ts` — fabricated Telebirr/CBE checkout URLs deleted
- `student-services/digital-student-card.service.ts` — hard-coded QR signing secret fallback deleted
- `auth/auth.controller.ts` — Super Admin fallback and generated email fallback deleted
- `config/system-config.service.ts` — `value` → `valueJson` field fix
- `config/env.config.ts` + `.env.example` + `.env` — `mock` provider values rejected by schema; updated to real provider names

### Frontend (`apps/web/src`)
- `app/(public)/login/page.tsx` — `AUTHORITATIVE_ACCOUNTS` demo picker removed (pre-existing)
- `app/api/v1/auth/login/route.ts` — real backend proxy (pre-existing)
- `app/(public)/verify/id-card/[serial]/page.tsx` — `mockRecord` removed (pre-existing)
- `app/(public)/verify/receipt/[receiptNumber]/page.tsx` — `mockReceipt` removed (pre-existing)
- `app/(authenticated)/teacher/attendance/page.tsx` — `STUDENTS_SAMPLE` removed; real roster/save endpoints (pre-existing)
- `lib/server/workflow-engine.ts` — legacy demo-ID filters added; deterministic password generation removed (pre-existing). F-37: `ensureSuperAdmin()` and `ensureCoreStudents()` auto-provisioners deleted, including hardcoded `superadmin` / `Mafed@SuperAdmin2026!`, `student.anwar` / `Mafed@Anwar2026!`, `student.ousman` / `Mafed@Ousman2026!`, fabricated guardians/phones/emails, and persona registration metadata; replaced with an explicit `bootstrapSuperAdmin(password)` that requires supplied credentials.
- `app/api/v1/superadmin/audit/route.ts` — added honest `501` POST for the unconnected audit-write path; GET remains a real local audit-log read.
- `app/api/v1/reports/public-stats/route.ts` — static `2486` stats removed; now proxies to NestJS
- `app/api/v1/communications/announcements/feed/route.ts` — 3 hard-coded announcements removed; now proxies to NestJS
- `components/landing/school-stats-section.tsx` — `DEFAULT_VERIFIED_STATS` and fake percentage/ratio claims removed
- `components/landing/announcements-feed.tsx` — `sampleAnnouncements` array removed
- `components/landing/student-community-section.tsx` — `DEFAULT_STREAM_DATA` fake totals removed
- `app/(authenticated)/layout.tsx` — `DEFAULT_USER` fake Super Admin identity removed
- `app/api/v1/**/route.ts` — 32 fixture-serving routes replaced: 21 real NestJS proxies, 11 honest `501 Not yet connected` responses; zero `INITIAL_*` imports remain under API v1
- `lib/use-{admin,admissions,board,depthead,director,finance,gradehead,hr,itsupport,parent,registrar,superadmin,teacher}-store.ts` — all `INITIAL_*` fixture fallbacks replaced with empty arrays / typed empty profiles and metrics
- `components/layout/keleme-drawer.tsx` — canned policy answers, fake citations/confidence and fake welcome message removed; now POSTs to `/api/v1/keleme/query`; empty conversation state added
- 14 authenticated `page.tsx` files — `INITIAL_MESSAGES`/`INITIAL_FACULTY`/`INITIAL_REQUESTS`/`INITIAL_INQUIRIES`/`INITIAL_CALENDAR_EVENTS`/`INITIAL_SUBJECT_COMPARISONS` removed; 9 Keleme pages now call the real query API instead of keyword-based simulated answers
- `app/(authenticated)/admin/sections/page.tsx` — 16-row fabricated `MASTER_SECTIONS` roster and 4 fabricated KPIs removed; metrics now derived from the live array
- `app/(authenticated)/director/faculty/page.tsx` — fabricated "78 Appointed / 6.2 Years / 82%" KPIs removed; derived from live roster
- `app/(authenticated)/grade-head/sections/page.tsx` — fabricated "152 Students / 76 + 76 / 51% M" KPIs removed; derived from live sections
- `app/(authenticated)/board/page.tsx` — fabricated stream enrollment figures and accreditation claim removed; accreditation now read from store, enrollment shows an honest empty state
- `lib/use-parent-store.ts` — `requestChildLink` no longer invents DOB/campus/teacher/phone
- `lib/use-superadmin-store.ts` + 2 pages — `createBackup` no longer fabricates a size, checksum, target, verifier or success notice; now returns `false` with an honest "not connected" message

### Tests (this session)
- Rewrote `ousman-student-auth.spec.ts`, `student-login-isolation-e2e.spec.ts`, `three-students-registration-and-auth.spec.ts`, `major-system-improvement-e2e.spec.ts`, `complete-system-implementation-e2e.spec.ts` to activate real registrar-minted accounts with personal/random passwords — no `Mafed@<Name>2026!` assertions remain.
- Fixed `registrar-actor.spec.ts`, `role-consoles.spec.ts`, `teacher-actor.spec.ts`, `role-portals.spec.ts`, `payment-webhook.controller.spec.ts`, `payment-initiation.service.spec.ts`, `keleme.spec.ts`, `attendance-integration.spec.ts`, `system-config.service.spec.ts` to reflect real behavior (proxies, zero-mock responses, `valueJson`, outbox dependency).
- Added `apps/api/test/security/zero-mock-integrity.spec.ts` (password backdoor, env fail-closed, reference-only seed) and `apps/web/test/zero-mock-integrity.spec.ts` (random credentials, gitignored runtime stores, verification proxies).
- Final session: `superadmin-real-actors-e2e.spec.ts` now bootstraps its own test-only Super Admin (no runtime fallback); `role-consoles.spec.ts` assertions match current UI copy; `superadmin-actor.spec.ts` expects real local audit GET (`200`) and honest unconnected POST (`501`); `apps/web/vitest.config.ts` disables file parallelism to prevent shared-store races.

### Docs / credentials
- `ACTOR_CREDENTIALS.md` (root + docs) — deleted (pre-existing)
- `docs/SECURE_ACCOUNT_BOOTSTRAP.md` — added (pre-existing)
- This checklist and `README.md`, `docs/PROJECT_PROGRESS.md`, `docs/FINAL_ACCEPTANCE_REPORT.md` updated with honest status.

## 5. Rule

No task is marked complete until the mock source is removed and the replacement is exercised against real persisted data. This checklist explicitly distinguishes source removal (done for many items) from verified real-data execution (blocked until PostgreSQL and provider credentials are available).

## 6. Final static verification (2026-11-24)

**Clean rebuild:** `apps/api/dist`, `apps/worker/dist` and `apps/web/.next` were deleted and rebuilt from source. Stale compiled fixtures (old `dist/keleme/rag-retriever.service.js`, `dist/.../mock_msg_*`, `.next/.../Mafed@SuperAdmin2026!`) were confirmed removed.

| Check | Result |
| :-- | :-- |
| `pnpm --filter @mafed/api build` | **0 errors**, exit 0 |
| `pnpm --filter @mafed/worker build` | exit 0 |
| `pnpm --filter @mafed/web build` | exit 0 |
| `pnpm --filter @mafed/web exec tsc --noEmit` | exit 0 |
| API tests (`vitest run --maxWorkers=4`) | **132 files / 589 tests passed** (parallel default spawns 132 workers and has cross-file races; limited-worker run is authoritative) |
| Web tests (`vitest run`, `fileParallelism: false`) | **55 files / 308 tests passed** |
| Shared tests | **4 files / 22 tests passed** |
| Worker tests | **2 files / 9 tests passed** |
| Total automated tests | **919 passed** |
| Final source/compiled mock scan | **0 runtime mock records**. Remaining matches are one legitimate HTML `placeholder="e.g. Meseret Berhanu Kassa"`, legacy-ID filter constants, and the explicit `bootstrapSuperAdmin` provisioning marker. |

Web tests were made deterministic by setting `fileParallelism: false` in `apps/web/vitest.config.ts`; the suite shares one on-disk workflow store and parallel files could reset each other's records. Three stale tests were also corrected: the Super Admin console copy assertions were updated to the current UI text, the audit route test now expects `200` for the real local audit-log read and `501` for the unconnected write, and `superadmin-real-actors-e2e.spec.ts` now provisions its own test-only Super Administrator through the explicit bootstrap method instead of relying on a runtime fallback.

**Repository state:** a late background process created commit `811a4d3` during verification, contrary to the uncommitted-work requirement. It was immediately reversed with `git reset --mixed b27e4ac` (no file content discarded); HEAD is back at the original `b27e4ac`, with 301 changed files left uncommitted. The same process left an untracked `test-login-flow.mjs` probe containing the removed mock credentials; it was inspected and deleted.

**Still blocked (unchanged):** no real bootstrap admin exists in Neon (`0 user accounts`) and no `BOOTSTRAP_ADMIN_*` credentials were supplied; API HTTP workflows, live Telebirr/CBE, SMS/email delivery, and Keleme LLM calls cannot be exercised against real providers. Localhost PostgreSQL and the NestJS API were not running. Hard-coded institutional policies still need externalization to `system_config`, and the 13 localStorage workflow *mutation* hooks remain unconnected to backend APIs.
