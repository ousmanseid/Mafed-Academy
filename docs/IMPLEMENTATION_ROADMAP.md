# 11-Phase Engineering Roadmap & 312-Commit Atomic Delivery Plan

> **Governance Mandate:** Every commit across the MAFED Academy SMIS lifecycle must deliver a genuine, self-contained, verifiable unit of engineering (schema, domain service, security control, UI screen, test suite, or authoritative register). Empty, whitespace-only, or artificially split commits are strictly prohibited. Neither `Implementation Status` in [`docs/REQUIREMENTS_TRACEABILITY.md`](REQUIREMENTS_TRACEABILITY.md) nor `Status` in [`docs/TEST_RESULTS.md`](TEST_RESULTS.md) may advance until the corresponding code and automated tests pass.

---

## 1. End-to-End 11-Phase Delivery Architecture

```mermaid
flowchart LR
    P1["Phase 1: Source Analysis & Registers (23 commits)"] --> P2["Phase 2: Monorepo & Shared Contracts (22 commits)"]
    P2 --> P3["Phase 3: PostgreSQL, Prisma & IC-01..14 Triggers (33 commits)"]
    P3 --> P4["Phase 4: Auth, 5-Layer RBAC, Outbox & Audit (30 commits)"]
    P4 --> P5["Phase 5: Admissions, Student ID & Parent Links (28 commits)"]
    P5 --> P6["Phase 6: Academics, HR, Teaching & Marks Pub (38 commits)"]
    P6 --> P7["Phase 7: Finance (TBR), Governance, Comms & Reports (34 commits)"]
    P7 --> P8["Phase 8: Stitch Design System & Public Web (24 commits)"]
    P8 --> P9["Phase 9: 15 Authenticated Role Portals (36 commits)"]
    P9 --> P10["Phase 10: Keleme AI & BullMQ Worker (18 commits)"]
    P10 --> P11["Phase 11: TC-001..097, UAT-01..08 & Docker Ops (26 commits)"]
```

| Phase | Phase Title | Target Modules | Planned Commit Range | Count | Exit Gate |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **Phase 1** | Repository & Source Analysis Baseline | All (`Docs`) | `C001`–`C023` | **23** | All 23 authoritative registers & Stitch specs committed; `0` premature `Implemented`/`Passed` claims. |
| **Phase 2** | Monorepo Foundation & `packages/shared` Contracts | `packages/shared` | `C024`–`C045` | **22** | `pnpm build`, `pnpm typecheck`, `pnpm lint` (`PKG-1`..`PKG-6` rules) + shared unit tests (`ETB`, Ethiopic calendar, state maps) green. |
| **Phase 3** | PostgreSQL 16 Schema, Migrations, `IC-01`..`14` Triggers & DB Roles | `prisma/` (`14 groups`) | `C046`–`C078` | **33** | Clean migration deploy + native SQL triggers (`IC-01`..`IC-14`) + `smis_app` / `smis_readonly_ai` role tests (`TC-018`, `TC-029`, `TC-037`, `TC-038`, `TC-077`, `TC-086`) green. |
| **Phase 4** | NestJS Security Core, 5-Layer AuthZ, Files, Outbox & Audit | `MOD-01`, `MOD-16` core | `C079`–`C108` | **30** | Auth (`Argon2id`, cookies, CSRF, lockout), uniform `404` (`SC-08`), idempotency, ClamAV file guard, and transactional `audit_log` passing integration tests. |
| **Phase 5** | Admissions, Student Identity Lifecycle & Parent Linking | `MOD-02`, `MOD-03`, `MOD-05` | `C109`–`C136` | **28** | `WF-01`..`WF-04`, `WF-08`, `WF-18`, seat locks (`IC-10`), `Student ID` (`IC-01`), and verified child category links (`IC-04`) verified via `/api/v1` tests. |
| **Phase 6** | Academic Structure, Recruitment, Appointments, Teaching & Marks | `MOD-06`..`09`, `MOD-11` | `C137`–`C174` | **38** | Timetable conflict validator, dated appointments, attendance corrections, versioned submissions, sequential mark approvals (`IC-05`), and immutable publication (`IC-06`) green. |
| **Phase 7** | Finance (`TBR`), Governance, Comms, Reports & Student Services | `MOD-10`, `MOD-12`, `MOD-13`, `MOD-15`, `MOD-16` | `C175`–`C208` | **34** | Director fee versions, HMAC callbacks (`SC-14`..`18`), row-locked allocations (`IC-08`..`09`), governance restriction gate, announcements/requests, and scoped timestamped reports green. |
| **Phase 8** | Stitch UI Design System & Public / Applicant Portal (`ACT-13`) | `apps/web` (`Public`) | `C209`–`C232` | **24** | Extracted Stitch emerald/gold tokens, 6 standard states, WCAG `UP-7` badges, SSR public landing, and idempotent admission application wizard green. |
| **Phase 9** | Authenticated Next.js Role Portals (`ACT-01`..`12`, `ACT-14`, `ACT-15`) | `apps/web` (`MOD-04`, `MOD-05`, Consoles) | `C233`–`C268` | **36** | All 15 human role workspaces, `Boundary of authority` sidebar cards, parent verified child switcher, mark approval queues, and Super Admin console live. |
| **Phase 10** | Keleme Grounded Read-Only AI (`MOD-14`) & BullMQ Worker | `MOD-14`, `apps/worker` | `C269`–`C286` | **18** | Permission-gated RAG (`SC-25`..`28`), `ERR-13` office escalation, outbox dispatcher (`EV-01`..`14`), malware worker, and encrypted backup/restore jobs green. |
| **Phase 11** | Full 97-Test Verification, UAT-01..08, Docker/TLS Ops & Handover | All (`QA & DevOps`) | `C287`–`C312` | **26** | All `TC-001`..`TC-097` & `UAT-01`..`UAT-08` executed and recorded in `TEST_RESULTS.md`; Docker Compose + TLS + `RC-01`..`07` reconciliation scripts verified. |
| **Total** | **Complete MAFED Academy SMIS Baseline** | **`MOD-01`..`MOD-16`** | **`C001`–`C312`** | **312** | **100% traceable, verified, school-configurable release candidate.** |

---

## 2. Detailed Atomic Commit Breakdown by Phase (`C001`–`C312`)

### Phase 1 — Repository & Source Analysis (`C001`–`C023`, 23 Commits)
- `C001`: `.gitignore`, `.editorconfig`, `.gitattributes`, and Stitch reference assets (`docs/design-references/*`).
- `C002`–`C015`: `README.md`, `ACTORS_INVENTORY.md`, `MODULES_INVENTORY.md`, `FUNCTIONAL_REQUIREMENTS.md`, `NON_FUNCTIONAL_REQUIREMENTS.md`, `BUSINESS_RULES.md`, `USE_CASES.md`, `WORKFLOWS.md`, `DATABASE_DESIGN.md`, `SECURITY_AND_THREATS.md`, `INTEGRATIONS.md`, `REPORTS_REGISTER.md`, `OPEN_DECISIONS.md`, `CONFLICTS_REGISTER.md`.
- `C016`–`C023`: `UI_UX_STITCH_SPEC.md`, `ARCHITECTURE.md`, `TESTING_INVENTORY.md`, `REQUIREMENTS_TRACEABILITY.md`, `TEST_RESULTS.md`, `IMPLEMENTATION_ROADMAP.md`, `scripts/update-commit-ledger.mjs`, `GITHUB_COMMIT_LEDGER.md` & `PROJECT_PROGRESS.md`.

### Phase 2 — Monorepo Foundation & `packages/shared` (`C024`–`C045`, 22 Commits)
- `C024`–`C029`: Root `package.json`, `pnpm-workspace.yaml`, strict `tsconfig.base.json`, ESLint boundary rules (`PKG-1`..`PKG-6`), Prettier, Vitest workspace, and `.env.example` (`SC-30`).
- `C030`–`C037`: `packages/shared` actor/module enums (`ACT-01`..`16`, `MOD-01`..`16`), `ERR-01`..`ERR-15` envelope builders, `EV-01`..`EV-14` event schemas, and deterministic state-transition tables (`PR-01`) for all 7 workflow aggregates.
- `C038`–`C045`: `ETB` `NUMERIC(12,2)` formatter/calculator (`BR-027`), `Africa/Addis_Ababa` Gregorian/Ethiopic calendar converter (`D-49`, `TC-093`), shared Zod DTO contracts across `MOD-01`..`MOD-16`, and shared unit test suite.

### Phase 3 — PostgreSQL 16 Schema, Triggers (`IC-01`..`14`) & DB Roles (`C046`–`C078`, 33 Commits)
- `C046`–`C059`: 14 modular Prisma schema commits (1 per entity group: Identity, Staff/Appointments, Students/Guardians, Admission, Academic Structure, Teaching, Assessment, Finance, Comms, Governance, Recruitment, Student Services, Keleme AI, Audit/Ops — all 109 entities).
- `C060`–`C068`: Custom SQL migration triggers enforcing `IC-01` (retired `student_code`), `IC-02`..`IC-04` (enrollment & verified link flags), `IC-05` (no mark self-approval), `IC-06` (immutable `published_result`), `IC-07`..`IC-10` (allocation & seat caps), `IC-11`..`IC-13` (appointment dates, periods, single receipt), and `IC-14` (append-only `attendance_record` & `audit_log`).
- `C069`–`C078`: Composite scope indexes (`DBR-08`), PostgreSQL role provisioning (`smis_migrator`, `smis_app`, `smis_readonly_ai`, `smis_backup` `Table 5.21`), deterministic synthetic Ethiopian seed (`D-62`), `RC-01`..`RC-07` reconciliation validator CLI, and DB trigger integration tests.

### Phase 4 — Core Backend Security, 5-Layer AuthZ, Files & Audit (`C079`–`C108`, 30 Commits)
- `C079`–`C088`: `apps/api` NestJS bootstrap, validated config loader (`SC-30`), global `ERR-01`..`ERR-15` exception filter, Zod validation pipe (`SC-20`), Argon2id auth service (`SC-12`), one-time `activation_token` flow (`UC-01`, `UC-02`, `SR-09`), `HttpOnly`/`Secure`/`SameSite` session store (`SC-11`, `SC-09`), TOTP MFA (`INT-13`), rate-limiter/lockout (`SC-02`), and CSRF middleware (`SC-10`).
- `C089`–`C098`: 5-layer `SmisAuthzGuard` (`SC-04`..`SC-08`, uniform `404`, `BR-030` technical boundary, live `appointment` expiry check), `IdempotencyInterceptor` (`PR-03`), `TransactionalUnitOfWork` writing atomic `audit_log` (`SC-21`) + `outbox_event` (`DBR-04`), and `system_config` service (`BR-034`).
- `C099`–`C108`: Private `StorageAdapter` (`SC-24`), MIME/magic-byte validator (`SC-22`), `ClamAV`/EICAR malware scanner adapter (`INT-09`, `SC-23`), authorised file download controller, and `MOD-01` security integration tests.

### Phase 5 — Admissions, Student Lifecycle & Parent Linking (`C109`–`C136`, 28 Commits)
- `C109`–`C120`: `MOD-02` campaign & `seat_capacity` service (`C-23`), application draft & idempotent submit (`UC-05`, `BR-001`), advisory document fraud rules (`INT-08`, `BR-031`), officer `document_verification` (`UC-06`, `BR-008`), transfer verification (`WF-02`, `BR-010`), admission decision (`UC-08`), and row-locked `seat_reservation` + `offer` lifecycle (`UC-09`, `IC-10`).
- `C121`–`C130`: `MOD-03` Registrar official enrollment confirmation (`UC-13`, `BR-002`, `BR-005`, `TBD-05`), returning-student registration (`WF-03`, `BR-003`), Grade 10->11 internal stream placement (`WF-04`, `BR-011`), and student lifecycle transitions (`WF-18`, `BR-012`).
- `C131`–`C136`: `MOD-05` guardian profile, `Pending` -> `Verified` / `Revoked` `parent_student_link` workflow (`WF-08`, `BR-013`, `BR-014`, `IC-04`), child-context guard, and Phase 5 API test suite.

### Phase 6 — Academic Structure, HR, Teaching & Result Publication (`C137`–`C174`, 38 Commits)
- `C137`–`C146`: `MOD-06` academic years, terms, Grades 9–12, Streams 11–12 (`stream_grade` `TC-024`), sections, departments, subjects, classrooms, and conflict-checked `timetable` publisher (`UC-20`, `TC-028`).
- `C147`–`C156`: `MOD-07` & `MOD-11` teacher recruitment pipeline (`WF-05`), Director `hiring_decision` gate (`UC-40`, `BR-021`), single-account `employee` onboarding, contracts & leave (`UC-39`, `TC-055`, `TC-056`), dated `appointment` service (`WF-13`, `BR-022`, `IC-11`), and `teacher_assignment` scope (`UC-19`).
- `C157`–`C165`: `MOD-08` 6-status attendance recorder (`UC-21`), `absence_explanation` & append-only `attendance_correction` (`WF-09`, `IC-14`), scoped `teaching_material`, versioned `assignment_submission` (`WF-12`, `TC-032`), and teacher `feedback`.
- `C166`–`C174`: `MOD-09` exams & `assessment_component` bounds (`TC-034`), draft/submitted `mark_submission` (`UC-24`), `Department Head` & `Head of Grade` sequential approvals enforcing `IC-05` (`UC-25`, `UC-26`), Registrar official publication (`UC-27`, `409 APPROVALS_INCOMPLETE`, `IC-06`), and `WF-16` versioned post-publication corrections (`UC-28`, `TC-038`).

### Phase 7 — Finance (`TBR`), Governance, Comms, Reports & Student Services (`C175`–`C208`, 34 Commits)
- `C175`–`C188`: `MOD-10` effective-dated `fee_version` proposal & Director approval (`WF-14`, `BR-023`, `TC-040`), prospective `invoice` & configurable 10-period `monthly_obligation` generator (`IC-12`, `TC-041`, `TC-042`), `Pending` payment initiator (`BR-007`, `TC-043`), Telebirr/CBE Birr/Bank adapters + raw-body HMAC/replay/quarantine webhook controller (`SC-14`..`18`, `TC-044`, `TC-047`, `TC-048`, `TC-084`), row-locked multi-period `payment_allocation` (`IC-08`, `IC-09`, `TC-045`, `TC-049`), `receipt` issuer (`IC-13`), and dual-control `refund`/`adjustment` (`BR-024`, `BR-025`, `TC-046`).
- `C189`–`C198`: `MOD-12` Director executive approval facade, Super Admin IAM/suspension (`TC-057`), IT Support ticket & password-safe recovery link resend (`UC-42`, `SR-09`), School Board pack scope (`TC-059`), and `WF-10` governance-gated `account_restriction` & appeal restoration (`UC-48`, `TC-058`).
- `C199`–`C208`: `MOD-13` announcements (`WF-15`, `TC-052`), sanitised `request`/complaint engine (`WF-17`, `TC-054`, `TC-072`), child-isolated notifications (`TC-053`), `MOD-15` role-scoped dashboards & timestamped CSV/PDF exports (`REP-*`, `TC-068`, `TC-069`, `TC-088`), and `MOD-16` feature-flagged student services (`FR-023`, `TC-064`, `TC-065`).

### Phase 8 — Stitch Design System & Public / Applicant Web (`C209`–`C232`, 24 Commits)
- `C209`–`C218`: `apps/web` Next.js App Router setup, Stitch CSS tokens (`#0C3B2E`, `#0F4C3A`, `#165B46`, `#D99B26`, `#FDF5E6`, `#F7F8F6`), `Playfair Display` / `Inter` / `JetBrains Mono` typography, `UP-7` accessible status pills, `ETB` & Gregorian/Ethiopic display components, confirmation reason modal (`UP-5`), and all 6 standard state views (`Loading`, `Empty`, `Error`, `Uniform 404`, `Read-Only`, `Pending`).
- `C219`–`C232`: Public landing page matching `stitch-public-landing-page.jpg` (`MAFED Academy` identity `C-15`), Grade 9–12 / stream academic pages, published announcements/campaigns (`FR-003`), public vacancies, auth screens (`Login`, `Activate`, `Recover`, `MFA`), and multi-step Applicant self-service portal (`UC-05`, `UC-09`).

### Phase 9 — 15 Authenticated Human Role Portals (`C233`–`C268`, 36 Commits)
- `C233`–`C240`: Shared authenticated Stitch console shell (`#0C3B2E` sidebar, pinned `Boundary of authority` card `UP-2`, cream privilege banner, `⌘K` search, notifications drawer) + **`ACT-01` Super Admin Console** matching `stitch-super-admin-console.jpg` (KPIs, 14d sign-in chart, account donut, backup health, security events, audit export).
- `C241`–`C254`: Leadership & administrative consoles for `ACT-03` (`School Director`), `ACT-02` (`Admin`), `ACT-04` (`Registrar`), `ACT-05` (`Admission Officer`), `ACT-06` (`HR Officer`), `ACT-07` (`Accountant`), `ACT-14` (`IT Support`), and `ACT-15` (`School Board`).
- `C255`–`C268`: Academic & family portals for `ACT-08` (`Teacher`), dynamic appointed tabs for `ACT-09` (`Department Head`) and `ACT-10` (`Head of Grade`), `ACT-11` (`Student` portal `MOD-04`), and `ACT-12` (`Parent` portal `MOD-05` with top Verified Child Switcher & category-flag tab gating).

### Phase 10 — Keleme Grounded AI (`MOD-14`) & Background Worker (`C269`–`C286`, 18 Commits)
- `C269`–`C278`: `MOD-14` approved knowledge document workflow (`INT-12`), chunker, query classifier, pre-retrieval caller RBAC check (`SC-25`), `smis_readonly_ai` read-only context builder (`SC-26`, `SC-27`), LLM adapter (`INT-11`), PII output leak guard (`SC-28`), `ERR-13` office escalation, per-user AI rate limiter (`SC-34`), and embedded `Keleme` UI drawer (`UP-11`).
- `C279`–`C286`: `apps/worker` BullMQ outbox poller (`EV-01`..`EV-14`), email/SMS delivery workers (`INT-01`, `INT-02`), scheduled offer-expiry & appointment-expiry sweepers, encrypted backup generator (`SC-32`, SHA-256 `backup_record`), and automated non-production restore rehearsal runner (`UC-46`).

### Phase 11 — Comprehensive Verification (`TC-001`..`097`), UAT & DevOps (`C287`–`C312`, 26 Commits)
- `C287`–`C300`: Complete executable automated suites covering every single test case `TC-001` through `TC-097` (Auth/RBAC `TC-001`..`008`, Admissions/Lifecycle/Links `TC-009`..`023`, Academics/Teaching/Marks `TC-024`..`039`, Finance/Callbacks/Concurrency `TC-040`..`049`, Portals/Comms/HR/Governance/Keleme/Ops `TC-050`..`069`, Adversarial Security/Load/WCAG/Localisation/Regression `TC-070`..`097`) + `UAT-01`..`UAT-08` end-to-end verification specs.
- `C301`–`C312`: Production multi-stage `Dockerfile`s, `docker-compose.yml` (`web`, `api`, `worker`, `postgres`, `redis`, `clamav`, `caddy` TLS/HSTS `TC-095`), CI workflow with `pnpm audit` (`TC-087`) & secret scan (`TC-080`), operational & incident response runbooks (`SC-35`), final updates to `REQUIREMENTS_TRACEABILITY.md`, `TEST_RESULTS.md`, `GITHUB_COMMIT_LEDGER.md`, and `PROJECT_PROGRESS.md`.
