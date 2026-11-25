# MAFED Academy School Management Information System (SMIS)

> **ZERO-MOCK AUDIT UPDATE (2026-11-23):** Critical mock/demo artifacts have been removed from
> product/runtime source: universal password backdoor, name-derived demo credentials, demo
> account pickers, synthetic seed personas, mock receipt/ID verification, fabricated checkout
> URLs and public statistics, simulated provider fallbacks, and fixture-serving test assertions.
> The full monorepo suite is green (**919 tests**: shared 22, worker 9, web 299, API 589) and the
> web build passes. **The API build remains blocked by ~204 pre-existing TypeScript errors** from
> Prisma schema/code drift, and live workflow verification requires PostgreSQL plus real
> institutional payment/SMS/credentials. See `docs/ZERO_MOCK_EXECUTION_CHECKLIST.md` for the
> authoritative status; older stage/phase claims below are historical and not a current sign-off.

> **Institution:** MAFED Academy — Addis Ababa, Ethiopia  
> **Academic Scope:** Secondary Education (Grades 9–12; General Secondary in Grades 9–10; Natural Science & Social Science Streams in Grades 11–12)  
> **Official Currency:** Ethiopian Birr (`ETB`, `BR-027`)  
> **Current Engineering Phase:** Phase 1 — Repository & Source Analysis Baseline (`Not started` implementation status across runtime modules)

---

## 1. Executive Overview

The **MAFED Academy School Management Information System (SMIS)** is an institutional governance, academic, admissions, financial, human-resource, communication, and grounded AI assistant platform designed for **MAFED Academy** in Addis Ababa, Ethiopia.

Rather than treating school operations as CRUD forms, SMIS enforces strict institutional invariants derived from the 281-page MAFED Academy System Documentation:
- **Separation of Identity, Role, Appointment, and Enrollment (`P-1`..`P-5`):** A `person` is distinct from a `user_account`; permanent `student_code` (`BR-002`) is distinct from academic-year `student_enrollment` (`BR-004`); leadership appointments (`ACT-09` Department Head, `ACT-10` Head of Grade) are time-bounded, scoped `appointment` records attached to a single teacher account (`BR-021`, `BR-022`).
- **Evidence-Gated Finance & Admissions (`P-6`..`P-7`, `BR-007`, `BR-008`):** Payment attempts never reduce balances until verified (`BR-007`), and admission readiness requires verified documents and verified application fees where applicable (`BR-008`). Finance rules remain configurable (`BR-034`) because the payment domain is flagged To Be Reviewed (`C-06`).
- **Sequential Multi-Tier Academic Governance (`P-8`, `BR-018`..`BR-020`):** Teacher-submitted marks pass Department Head subject approval (`approver != submitter`, `IC-05`), Head of Grade package approval, and Registrar publication into immutable `published_result` snapshots (`IC-06`).
- **Non-Destructive Auditability (`P-10`, `BR-024`, `BR-029`, `IC-14`):** Official academic, attendance, financial, and audit records are never silently overwritten or deleted; corrections use versioned records, reversals, or adjustment entries.
- **Grounded, Read-Only AI Assistance (`ACT-16`, `BR-031`, `BR-032`):** The **Keleme AI Chatbot** retrieves only approved institutional knowledge chunks and authorised read-only domain data after server-side permission checks, never performing writes or policy invention.

---

## 2. Confirmed Source Requirements vs. Proposed Implementation Baseline

> [!IMPORTANT]
> **Governance & Approval Boundary:** In accordance with `BR-034` and open decisions `TBD-01`..`TBD-20` and `D-21`..`D-67`, technology choices, hosting providers, and pending institutional policies are **proposed engineering baselines** awaiting formal MAFED Academy sign-off. Pending policy parameters must be stored in `system_config` or effective-dated configuration tables rather than hard-coded.

| Layer / Concern | Proposed Implementation Baseline | Approval / Decision Reference | Status |
| :--- | :--- | :--- | :--- |
| **Architecture Pattern** | Modular Monolith (`apps/web`, `apps/api`, `apps/worker`, `packages/shared`) | `D-35` | Pending school approval |
| **Frontend Web Portal** | Next.js (App Router, TypeScript, Tailwind CSS, Stitch Design Tokens) | `D-36`, `D-50` | Pending school approval |
| **Backend Domain API** | NestJS (`/api/v1` REST contract, RBAC + Scope Guards, Domain Services) | `D-42` | Pending school approval |
| **Relational Database** | PostgreSQL 16 + Prisma ORM + SQL Integrity Triggers (`IC-01`..`IC-14`) | `D-39` | Pending school approval |
| **Async Worker & Queue** | Redis + BullMQ + Transactional Outbox (`EV-01`..`EV-14`) | `D-41` | Pending school approval |
| **Session & Auth Security** | Argon2id password hashing (`SC-12`), `HttpOnly`/`Secure`/`SameSite` cookies (`SC-11`) | `D-38`, `D-53` | Pending school approval |
| **File Storage & Scanning** | Private object/disk storage + ClamAV malware scan (`SC-22`..`SC-24`) | `D-40` | Pending school approval |
| **Visual Design System** | MAFED Stitch Emerald (`#0C3B2E`) & Ethiopian Gold (`#D99B26`) UI System | `D-50` | Reference supplied (`docs/design-references/`) |

---

## 3. Official 16-Module Scope (`MOD-01` to `MOD-16`)

| Module ID | Module Name | Primary Requirements | Priority / Delivery Phase |
| :--- | :--- | :--- | :--- |
| `MOD-01` | Identity, authentication and access control | `FR-001`, `FR-002` | **Must** — Core Foundation |
| `MOD-02` | Admission and enrollment | `FR-003`..`FR-005`, `REQ-ADM-01`..`10` | **Must** — Core Release |
| `MOD-03` | Student identity and lifecycle | `FR-006` | **Must** — Core Release |
| `MOD-04` | Student portal | `FR-017` | **Must** — Core Release |
| `MOD-05` | Parent / guardian portal and linking | `FR-007`, `FR-017` | **Must** — Core Release |
| `MOD-06` | Academic structure and calendar | `FR-008`, `FR-010` | **Must** — Core Release |
| `MOD-07` | Teacher recruitment, assignment and leadership appointments | `FR-009`, `FR-010` | **Must** — Core Release |
| `MOD-08` | Teaching operations: attendance, assignments, materials | `FR-011`, `FR-012` | **Must** — Core Release |
| `MOD-09` | Examinations, marks, approvals and publication | `FR-013`, `FR-014` | **Must** — Core Release |
| `MOD-10` | Finance and accounting | `FR-015`, `FR-016` | **Must** — Configurable (`C-06` TBR) |
| `MOD-11` | Human resources and employee management | `FR-019` | **Must** — Core Release |
| `MOD-12` | Governance, administration and technical support | `FR-020` (Must), `FR-021` (Should) | **Must / Should** (`TBD-15`) |
| `MOD-13` | Communication, announcements and requests | `FR-018` | **Must** — Core Release |
| `MOD-14` | Keleme AI assistant | `FR-022` | **Should / Phased** (Feature-flagged `TBD-18`) |
| `MOD-15` | Reporting and dashboards | `FR-025` | **Must** — Core Release |
| `MOD-16` | Audit, backup, monitoring and operations; student services | `FR-024` (Must), `FR-023` (Should) | **Must / Phased** (`TBD-19`) |

---

## 4. Official 16-Actor Model (`ACT-01` to `ACT-16`)

| Actor ID | Official Actor Name | Classification | Key Authority & Separation-of-Duties Boundary |
| :--- | :--- | :--- | :--- |
| `ACT-01` | **Super Admin** | Privileged system account | Technical settings, roles, backups, audit oversight; **no** academic/finance/HR edit rights (`BR-030`). |
| `ACT-02` | **Admin** | Scoped staff account | Academic structure, timetable, announcements within scope; cannot approve admissions or publish results. |
| `ACT-03` | **School Director** | School leadership account | Policy, fee versions (`BR-023`), calendar, leadership appointments (`BR-021`), hiring approval. |
| `ACT-04` | **Registrar** | Official records officer | Permanent Student IDs (`BR-002`), official enrollment, guardian verification, result publication (`BR-019`). |
| `ACT-05` | **Admission Officer** | Admissions staff account | Applicant queue, document/eligibility review, recommendation; cannot issue Student IDs. |
| `ACT-06` | **HR Officer** | HR staff account | Vacancies, recruitment admin, employee records, leave; hiring approval rests with Director (`BR-021`). |
| `ACT-07` | **Accountant** | Finance staff account | Fee proposals, invoices, payment verification (`BR-007`), allocation, receipts, authorised refunds (`BR-025`). |
| `ACT-08` | **Teacher** | Academic employee account | Assigned classes (`BR-017`), attendance, materials, assignments, marks entry/submission; no self-approval (`BR-018`). |
| `ACT-09` | **Department Head** | Time-bounded appointment | Subject mark approval & department teacher assignment (`BR-021`, `BR-022`); no self-approval (`IC-05`). |
| `ACT-10` | **Head of Grade** | Time-bounded appointment | Grade-wide coordination & grade result package approval (`BR-021`, `BR-022`); no self-approval. |
| `ACT-11` | **Student** | Student portal account | Own academic, attendance, assignment, published result & fee views; cannot edit marks/identity (`BR-016`). |
| `ACT-12` | **Parent / Guardian** | Parent portal account | Verified linked children only, gated by category flags (`academic`, `financial`, `notification`, `BR-014`). |
| `ACT-13` | **Public Visitor / Applicant** | Public / applicant account | Public announcements, admission application, upload, status tracking, offer response (`BR-033`). |
| `ACT-14` | **IT Support Officer** | Technical support account | Support tickets, recovery link resend, incident logs; never views/sets passwords (`SR-09`, `BR-030`). |
| `ACT-15` | **School Board / Management Committee** | Governance role | Designated governance review packs and recorded account restriction decisions (`TBD-15`). |
| `ACT-16` | **Keleme AI Chatbot** | Grounded AI service | Read-only grounded Q&A and navigation within caller's permissions; zero write/approval authority (`BR-032`). |

---

## 5. Repository Structure

```text
Mafed-Academy/
├── docs/                                   # Authoritative Phase 1 Engineering & Requirements Registers
│   ├── design-references/                  # Supplied Stitch UI Visual References
│   │   ├── stitch-public-landing-page.jpg  # Public portal & admissions visual baseline
│   │   └── stitch-super-admin-console.jpg  # Internal role console & authority boundary baseline
│   ├── ACTORS_INVENTORY.md                 # ACT-01..ACT-16, Table A3.2, identity model & RBAC matrix
│   ├── MODULES_INVENTORY.md                # MOD-01..MOD-16 boundaries, entities & phase classification
│   ├── FUNCTIONAL_REQUIREMENTS.md          # FR-001..FR-025, REQ-ADM-01..10 & AC-FR-* acceptance criteria
│   ├── NON_FUNCTIONAL_REQUIREMENTS.md      # NFR-*, SR-01..10, DR-01..06, DBR-01..11, CON-A..F, G-01..08
│   ├── BUSINESS_RULES.md                   # P-1..P-10, BR-001..BR-034 enforcement layers & PR-01..PR-06
│   ├── USE_CASES.md                        # Complete UC-01..UC-48 scenario specifications
│   ├── WORKFLOWS.md                        # WF-01..WF-18 lifecycles & Mermaid state machines
│   ├── DATABASE_DESIGN.md                  # 14-group 85+ entity data dictionary & IC-01..IC-14 constraints
│   ├── SECURITY_AND_THREATS.md             # SEC-1..8, 5-layer AuthZ, T-01..T-23 & SC-01..SC-35 controls
│   ├── INTEGRATIONS.md                     # INT-01..INT-13 adapter contracts, fallbacks & approval status
│   ├── REPORTS_REGISTER.md                 # FR-025 role-scoped dashboards, KPIs & audited exports
│   ├── OPEN_DECISIONS.md                   # Consolidated TBD-01..TBD-20 & D-21..D-67 open school decisions
│   ├── CONFLICTS_REGISTER.md               # Consolidated C-01..C-26 source conflicts & interim handling
│   ├── UI_UX_STITCH_SPEC.md                # Stitch colour/typography tokens, UP-1..11 & 16 portal trees
│   ├── ARCHITECTURE.md                     # Modular monolith, PKG-1..6, EV-01..14, ERR-01..15 & /api/v1
│   ├── TESTING_INVENTORY.md                # 7-level QA strategy, UAT-01..08 & TC-001..097 coverage map
│   ├── REQUIREMENTS_TRACEABILITY.md        # Master requirement-to-module-to-test traceability matrix
│   ├── TEST_RESULTS.md                     # Executable ledger for TC-001..TC-097 & UAT-01..UAT-08
│   ├── IMPLEMENTATION_ROADMAP.md           # 11-phase implementation sequence & 301+ atomic commit plan
│   ├── GITHUB_COMMIT_LEDGER.md             # Automated commit-by-commit audit ledger
│   └── PROJECT_PROGRESS.md                 # Phase completion log & readiness gate tracker
├── scripts/
│   └── update-commit-ledger.mjs            # Zero-dependency Git commit ledger generator
├── .editorconfig                           # Cross-platform UTF-8 / LF formatting rules
├── .gitattributes                          # Deterministic line-ending and binary asset attributes
├── .gitignore                              # Secret, runtime upload, backup & build artifact exclusions
└── README.md                               # Executive overview & master documentation index
```

*(Runtime workspace directories `apps/web`, `apps/api`, `apps/worker`, `packages/shared`, `prisma/`, and `docker/` are scheduled for initialization beginning in Phase 2 per [`docs/IMPLEMENTATION_ROADMAP.md`](docs/IMPLEMENTATION_ROADMAP.md).)*

---

## 6. Master Documentation Index

### Domain, Requirements & Governance Registers
1. [**Actors & RBAC Authority Matrix**](docs/ACTORS_INVENTORY.md) — `ACT-01`..`ACT-16`, external participants (`Table A3.2`), Role vs. Appointment model, and 16-actor RBAC matrix.
2. [**Modules & Subsystem Boundaries**](docs/MODULES_INVENTORY.md) — `MOD-01`..`MOD-16` ownership of requirements, entities, workflows, and delivery phases.
3. [**Functional Requirements Specification**](docs/FUNCTIONAL_REQUIREMENTS.md) — `FR-001`..`FR-025`, `REQ-ADM-01`..`REQ-ADM-10`, and `AC-FR-*` acceptance criteria.
4. [**Non-Functional, Security & Data Requirements**](docs/NON_FUNCTIONAL_REQUIREMENTS.md) — 18 `NFR-*`, `SR-01`..`SR-10`, `DR-01`..`DR-06`, `DBR-01`..`DBR-11`, `CON-A`..`CON-F`, and gaps `G-01`..`G-08`.
5. [**Core Principles & Business Rules**](docs/BUSINESS_RULES.md) — `P-1`..`P-10`, `BR-001`..`BR-034`, and `PR-01`..`PR-06` mapped across `Domain`, `DB`, `Workflow`, `AuthZ`, `Audit`, and `Config` layers.
6. [**Use Case Specifications**](docs/USE_CASES.md) — Detailed scenarios and postconditions for all 48 use cases (`UC-01`..`UC-48`).
7. [**Institutional Workflows & State Machines**](docs/WORKFLOWS.md) — `WF-01`..`WF-18` end-to-end flows and formal Mermaid state transition diagrams.
8. [**Open Decisions Register**](docs/OPEN_DECISIONS.md) — All 67 pending school policy/technical decisions (`TBD-01`..`TBD-20`, `D-21`..`D-67`) and configurable design strategies.
9. [**Source Conflicts & Ambiguities Register**](docs/CONFLICTS_REGISTER.md) — Resolution baselines for all 26 source inconsistencies (`C-01`..`C-26`).

### Technical Architecture, Data, Security & UI Specifications
10. [**Relational Database Design**](docs/DATABASE_DESIGN.md) — 14-domain, 96-entity catalog, ER diagrams, `IC-01`..`IC-14` constraints, DB roles, and `RC-01`..`RC-07` migration controls.
11. [**Security Architecture & Threat Model**](docs/SECURITY_AND_THREATS.md) — `SEC-1`..`SEC-8`, 5-layer authorization pipeline, `T-01`..`T-23` threats, and `SC-01`..`SC-35` controls.
12. [**External Integrations Specification**](docs/INTEGRATIONS.md) — `INT-01`..`INT-13` interfaces, callback verification, fallbacks, and feature gates.
13. [**Reporting & Analytics Register**](docs/REPORTS_REGISTER.md) — `FR-025` role KPIs, scoped exports, audit trails, and server timestamps.
14. [**UI/UX & Stitch Visual Design Specification**](docs/UI_UX_STITCH_SPEC.md) — Extracted Stitch tokens, `UP-1`..`UP-11` usability principles, and 16-role navigation trees.
15. [**System Architecture & `/api/v1` Specification**](docs/ARCHITECTURE.md) — Modular monolith boundaries (`PKG-1`..`PKG-6`), `EV-01`..`EV-14` outbox events, `ERR-01`..`ERR-15` errors, and REST endpoints.

### Verification, Traceability & Delivery Governance
16. [**Testing Strategy & Coverage Inventory**](docs/TESTING_INVENTORY.md) — 7-level QA strategy, `UAT-01`..`UAT-08`, and `TC-001`..`TC-097` requirement coverage.
17. [**Master Requirements Traceability Matrix**](docs/REQUIREMENTS_TRACEABILITY.md) — End-to-end mapping of `FR-*`, `REQ-ADM-*`, `BR-*`, `NFR-*`, `SC-*`, and `IC-*` to modules and tests.
18. [**Executable Test Results Ledger**](docs/TEST_RESULTS.md) — Baseline execution status (`Not started`) for all 97 test cases and 8 UAT scenarios.
19. [**11-Phase Implementation Roadmap**](docs/IMPLEMENTATION_ROADMAP.md) — Sequenced delivery plan across 11 phases and 301+ atomic Git commits.
20. [**GitHub Commit Ledger**](docs/GITHUB_COMMIT_LEDGER.md) & [**Project Progress Report**](docs/PROJECT_PROGRESS.md) — Automated repository audit trail and phase gate verification.

---

## 7. 11-Phase Engineering Roadmap Summary

| Phase | Name | Focus | Status |
| :--- | :--- | :--- | :--- |
| **Phase 1** | Repository & Source Analysis | Authoritative requirements, architecture, DB, security, UI, QA & traceability baseline (23 commits) | **In Progress** |
| **Phase 2** | Monorepo, Tooling & Shared Contracts | pnpm workspace, TypeScript strict config, `packages/shared` enums/DTOs/errors (`ERR-01`..`ERR-15`) | Not started |
| **Phase 3** | PostgreSQL Schema, Migrations & DB Triggers | Prisma schema across 14 entity groups + SQL triggers for `IC-01`..`IC-14` & least-privilege DB roles | Not started |
| **Phase 4** | Core Backend Security, RBAC & Audit Engine | `MOD-01`, `MOD-16` core: Argon2id auth, 5-layer AuthZ guard, idempotency, append-only `audit_log`, outbox | Not started |
| **Phase 5** | Admissions, Student Lifecycle & Parent Linking | `MOD-02`, `MOD-03`, `MOD-05`: `WF-01`..`WF-04`, `WF-08`, `WF-18`, seat capacity & Student ID issuance | Not started |
| **Phase 6** | Academic Structure, Staff, Teaching & Marks | `MOD-06`..`MOD-09`, `MOD-11`: recruitment, appointments, timetable, attendance, assignments, marks & publication | Not started |
| **Phase 7** | Finance, Governance, Comms, Reports & Services | `MOD-10`, `MOD-12`, `MOD-13`, `MOD-15`, `MOD-16`: fee versions, verified payments, governance, requests, reports | Not started |
| **Phase 8** | Stitch Design System & Public/Applicant Web | Shared UI component library, Stitch emerald/gold theme, `ACT-13` public portal & online application wizard | Not started |
| **Phase 9** | Authenticated Role Portals (`ACT-01`..`ACT-15`) | Dedicated Next.js portals, child switcher (`ACT-12`), approval queues, authority boundary banners | Not started |
| **Phase 10** | Keleme AI Grounded Assistant & Background Worker | `MOD-14` (`ACT-16`) permission-gated RAG pipeline, output leak guard, BullMQ worker & backup jobs | Not started |
| **Phase 11** | Comprehensive Verification (`TC-001`..`TC-097`) & DevOps | Full 97-test execution, UAT-01..08 harness, Docker Compose deployment, security audit & release handover | Not started |
