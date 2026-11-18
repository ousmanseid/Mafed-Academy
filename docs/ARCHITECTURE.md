# System Architecture, Modular Boundaries (`PKG-1`..`PKG-6`) & `/api/v1` Specification

> **Source Authority:** MAFED Academy System Documentation — Chapter 4 (System Architecture), Chapter 7 (Security Pipeline), Chapter 11 (Keleme Architecture)  
> **Approval Boundary (`D-35`..`D-42`, `BR-034`):** The technology stack below (`Next.js App Router`, `NestJS`, `PostgreSQL 16 + Prisma`, `Redis + BullMQ`, `pnpm` monorepo) represents the **Proposed Engineering Implementation Baseline** awaiting formal MAFED Academy confirmation (`D-35`..`D-42`). Domain invariants (`P-1`..`P-10`, `BR-001`..`BR-034`, `IC-01`..`IC-14`) remain technology-independent confirmed requirements.

---

## 1. Proposed Modular Monolith Container Topology (`D-35`..`D-42`)

```mermaid
flowchart TB
    subgraph Clients["Untrusted & External Callers"]
        BRW["Web & Mobile Browsers (ACT-01..ACT-15)"]
        GW["Payment Webhooks (Telebirr / CBE Birr / Banks INT-04..06)"]
    end

    subgraph Edge["TLS & Reverse Proxy Boundary (SC-01)"]
        RPX["Nginx / Caddy TLS 1.3 + HSTS"]
    end

    subgraph Monorepo["MAFED SMIS Modular Monolith Workspace"]
        WEB["apps/web — Next.js App Router UI (Stitch Design System, D-36)"]
        API["apps/api — NestJS Domain Monolith (/api/v1, MOD-01..MOD-16, D-42)"]
        WRK["apps/worker — BullMQ Outbox, Malware Scan & Backup Worker (D-41)"]
        SHD["packages/shared — Zod Schemas, Enums, State Maps, ERR-01..15, ETB/Date Utils"]
    end

    subgraph DataTier["Isolated Persistence & Security Tier"]
        PG[("PostgreSQL 16 + IC-01..14 Triggers (smis_app / smis_readonly_ai, D-39)")]
        RDS[("Redis Queue & Rate-Limit Store (D-41)")]
        FS[("Private File Store + ClamAV Scanner INT-09 (SC-22..24, D-40)")]
        BKP[("Encrypted Backup Vault + SHA-256 Checksums (SC-32)")]
    end

    BRW --> RPX
    GW --> RPX
    RPX --> WEB
    RPX --> API
    WEB --> API
    WEB -. "imports types/schemas" .-> SHD
    API -. "imports types/schemas" .-> SHD
    WRK -. "imports types/schemas" .-> SHD
    API --> PG
    API --> RDS
    API --> FS
    WRK --> PG
    WRK --> RDS
    WRK --> FS
    WRK --> BKP
```

---

## 2. Package & Module Dependency Rules (`PKG-1` to `PKG-6`)

| Rule ID | Boundary Rule | Enforcement Mechanism |
| :--- | :--- | :--- |
| `PKG-1` | **Pure `packages/shared` Contract Layer:** `packages/shared` may contain only runtime-agnostic TypeScript types, Zod schemas, workflow state transition tables (`PR-01`), `ERR-01`..`ERR-15` codes, `ETB` formatters, and Gregorian/Ethiopic date helpers — zero `next`, `@nestjs/*`, or `@prisma/client` imports. | ESLint `no-restricted-imports` + package `dependencies` audit. |
| `PKG-2` | **Zero Database Access from `apps/web`:** The Next.js frontend communicates exclusively with `apps/api` (`/api/v1`) over HTTP and never imports Prisma or connects directly to PostgreSQL/Redis. | Workspace dependency graph isolation. |
| `PKG-3` | **Single-Module Table Ownership:** Each of the 109 database tables belongs to exactly one owning domain module (`MOD-01`..`MOD-16` in [`docs/MODULES_INVENTORY.md`](MODULES_INVENTORY.md)). Cross-module writes must invoke the owning module's exported service inside a shared transaction context or emit an `outbox_event`. | NestJS module encapsulation + code review / lint rules. |
| `PKG-4` | **Mandatory AuthZ & Scope Facade (`MOD-01`):** Every controller route in `apps/api` must declare explicit `@RequirePermissions(...)` (or `@Public()` for `FR-003` / `@WebhookSignature()` for `INT-04`..`06`); unannotated routes fail closed (`SC-05`, `TC-096`). | Global NestJS `SmisAuthzGuard` + startup route reflection test. |
| `PKG-5` | **Read-Only Sandboxing for `MOD-14` (`Keleme`):** `MOD-14` injects only `smis_readonly_ai` query readers and caller-scoped read facades (`SC-25`..`SC-28`), and is forbidden from importing write services from `MOD-01`..`MOD-13` (`TC-062`). | Separate Prisma read client + dependency lint rule. |
| `PKG-6` | **Atomic Unit-of-Work for Audit & Outbox:** Any service method mutating official records must execute domain write + `audit_log` insert (`SC-21`) + `outbox_event` insert (`DBR-04`) within one `prisma.$transaction` callback. | Shared `TransactionalUnitOfWork` helper. |

---

## 3. Transactional Outbox Events Catalogue (`EV-01` to `EV-14`)

Committed inside `outbox_event` alongside domain mutations and dispatched asynchronously by `apps/worker`:

| Event ID | Event Name | Producer Module | Consumer / Handler | Side Effects & Business Rules |
| :--- | :--- | :--- | :--- | :--- |
| `EV-01` | `application.submitted` | `MOD-02` (`UC-05`) | `MOD-02` Fraud Check + `MOD-13` | Runs advisory `INT-08` document checks (`BR-031`); sends receipt confirmation to applicant. |
| `EV-02` | `admission.decision_or_offer_changed` | `MOD-02` (`UC-08`, `UC-09`) | `MOD-13` | Notifies applicant of decision (`Accepted`, `WaitingList`, `Rejected` with reason) or dated `OfferIssued`. |
| `EV-03` | `student.officially_enrolled` | `MOD-03` (`UC-13`) | `MOD-01`, `MOD-13`, `MOD-16` | Mints `ACT-11` student `activation_token` (`BR-015`); provisions `digital_id_card` if enabled (`FR-023`). |
| `EV-04` | `parent_link.status_changed` | `MOD-05` (`UC-15`) | `MOD-01`, `MOD-13` | Refreshes parent session scope cache; sends verification/revocation notice to `ACT-12`. |
| `EV-05` | `marks.workflow_transitioned` | `MOD-09` (`UC-24`..`26`) | `MOD-13` | Alerts appointed `ACT-09` (`Dept Head`), `ACT-10` (`Head of Grade`), or `ACT-04` (`Registrar`) — never students/parents (`TC-036`). |
| `EV-06` | `results.published` | `MOD-09` (`UC-27`, `UC-28`) | `MOD-13` | Sends child-isolated result publication notices (`TC-053`) to `ACT-11` and verified `notification_access` `ACT-12`. |
| `EV-07` | `payment.verified` | `MOD-10` (`UC-07`, `UC-32`) | `MOD-02`, `MOD-10`, `MOD-13` | Clears `FeePending` admission gate if application fee (`BR-008`); triggers allocation & receipt notice. |
| `EV-08` | `payment.allocated_and_receipted` | `MOD-10` (`UC-32`, `UC-33`) | `MOD-13` | Delivers official `ETB` receipt summary (`IC-13`, `TC-045`) to payer/verified financial guardian. |
| `EV-09` | `fee_version.approved` | `MOD-10` (`UC-29`) | `MOD-13` | Notifies `ACT-07` (and verified financial recipients per `C-12` policy) of effective-dated schedule. |
| `EV-10` | `appointment.status_changed` | `MOD-07` (`UC-18`) | `MOD-01`, `MOD-13` | Invalidates cached appointment permissions immediately upon `Ended`/`Revoked` (`TC-007`, `TC-027`). |
| `EV-11` | `announcement_or_alert.published` | `MOD-13`, `MOD-08` | `MOD-13` Delivery Worker | Fans out `notification` + `INT-01`..`03` `notification_delivery` strictly to published audience (`TC-052`). |
| `EV-12` | `file.uploaded_pending_scan` | `MOD-02`, `MOD-08`, `MOD-13` | `MOD-16` Scanner Worker | Runs `INT-09` malware scan (`SC-23`) and `INT-08` rule checks, updating `scan_status` to `Clean` or `Quarantined` (`TC-073`). |
| `EV-13` | `security.session_revocation_required` | `MOD-01`, `MOD-12` | `MOD-01` Session Store | Immediately revokes active sessions on password reset (`TC-082`), suspension (`TC-057`), or `WF-10` restriction (`SC-09`). |
| `EV-14` | `security.anomaly_or_tamper_alert` | `MOD-15`, `MOD-16` | `MOD-16`, `MOD-13` | Alerts `ACT-01` Super Admin on lockout spikes, bulk exports, or `audit_log` tamper attempts (`SC-33`, `TC-088`). |

---

## 4. Standardised `/api/v1` Error Envelope (`ERR-01` to `ERR-15`)

All non-2xx responses from `/api/v1` conform to one deterministic JSON shape (never exposing SQL queries or stack traces `SC-13`, `T-05`):

```json
{
  "error": {
    "code": "ERR-05",
    "subCode": "APPROVALS_INCOMPLETE",
    "message": "Grade result package cannot be published before Head of Grade approval.",
    "details": [],
    "requestId": "req_01JCY8M7Z9Q2W4",
    "timestamp": "2026-11-18T08:00:00.000Z"
  }
}
```

| Error Code | HTTP Status | Canonical Meaning | Example Trigger / Linked Test |
| :--- | :---: | :--- | :--- |
| `ERR-01` | `400` | Schema, type, range, or domain input validation failure (`SC-20`). | Score > max (`TC-034`), negative/oversized payload (`TC-085`). |
| `ERR-02` | `401` | Unauthenticated session, invalid credentials (`SC-03`), expired token, or invalid webhook HMAC (`SC-14`). | `TC-001`, `TC-002`, `TC-047`. |
| `ERR-03` | `403` | Access denied by default (`SC-05`), suspended/restricted account, CSRF failure (`SC-10`), or `BR-030` admin boundary. | `TC-004`, `TC-008`, `TC-023`, `TC-070`, `TC-096`. |
| `ERR-04` | `404` | Uniform Not Found — identical for nonexistent IDs and out-of-scope records (`SC-08`). | `TC-005`, `TC-033`, `TC-059`, `TC-076`. |
| `ERR-05` | `409` | Illegal workflow state transition (`PR-01`, `BR-028`) or missing prerequisite gate (`APPROVALS_INCOMPLETE`). | `TC-011`, `TC-016`, `TC-039`, `TC-040`, `TC-054`, `TC-058`. |
| `ERR-06` | `403` / `409` | Separation-of-duties violation (`SC-06`, `IC-05` self-approval, unapproved hiring `BR-021`). | `TC-025`, `TC-037`. |
| `ERR-07` | `409` | Uniqueness or idempotency conflict (`IC-01`..`03`, `IC-07`, `IC-12`, `IC-13`, timetable conflict). | `TC-018`, `TC-028`, `TC-044`. |
| `ERR-08` | `409` | Capacity or financial allocation ceiling exceeded (`IC-08`..`10`, `T-23`). | `TC-049`, `TC-078`. |
| `ERR-09` | `422` | Immutable / append-only record modification or deletion attempt (`IC-06`, `IC-14`, `SC-29`). | `TC-029`, `TC-038`, `TC-077`, `TC-086`. |
| `ERR-10` | `400` / `422` | File upload validation failure or malware quarantine block (`SC-22`, `SC-23`). | `TC-073`. |
| `ERR-11` | `400` / `401` | Webhook timestamp replay window violation (`SC-15`). | `TC-048`. |
| `ERR-12` | `403` | Feature or phased service currently disabled in `system_config` (`TBD-18`, `TBD-19`). | Disabled student service or Keleme toggle. |
| `ERR-13` | `200` / `422` | Keleme AI unconfirmed policy / out-of-corpus escalation naming responsible school office (`SC-26`). | `TC-061`, `TC-083`. |
| `ERR-14` | `429` | Rate limit or per-user export/AI quota exceeded (`SC-02`, `SC-34`, includes `Retry-After`). | `TC-075`, `TC-089`. |
| `ERR-15` | `500` / `503` | Sanitized unexpected server or upstream adapter failure (zero internal detail leaked). | Safe fallback handler. |

---

## 5. `/api/v1` Endpoint Catalogue Summary

| Prefix | Module(s) | Representative Endpoints & Methods | Key Guards & Idempotency |
| :--- | :--- | :--- | :--- |
| `/api/v1/public/*` | `MOD-02`, `MOD-13` | `GET /announcements`, `GET /campaigns`, `GET /school-info`, `GET /vacancies` | `@Public()`, published-only filter (`TC-009`, `BR-033`) |
| `/api/v1/auth/*` | `MOD-01` | `POST /activate`, `POST /login`, `POST /logout`, `POST /recover`, `POST /reset-password`, `POST /mfa/verify`, `GET /me` | Rate limit (`SC-02`), uniform error (`SC-03`), `HttpOnly` cookie (`SC-11`), `EV-13` revoke |
| `/api/v1/admin/iam/*` | `MOD-01`, `MOD-12` | `GET/POST /users`, `POST /users/:id/suspend`, `GET/POST /roles`, `GET/PATCH /config` | `ACT-01` only, `BR-030` guard, mandatory `reason` (`TC-057`), `SC-21` audit |
| `/api/v1/admissions/*` | `MOD-02` | `POST /campaigns`, `POST /applications` (`Idempotency-Key`), `POST /applications/:id/documents`, `POST /documents/:id/verify`, `POST /applications/:id/decision`, `POST /applications/:id/offer`, `POST /offers/:id/respond`, `POST /transfers/:id/verify` | `PR-03` idempotency (`TC-014`), `BR-008` readiness gate, `IC-10` row lock |
| `/api/v1/students/*` | `MOD-03`, `MOD-04` | `POST /enrollments/confirm` (`UC-13`), `POST /enrollments/returning`, `POST /stream-preferences`, `POST /enrollments/:id/transition`, `GET /me/dashboard` | `ACT-04` official enrollment (`BR-002`, `IC-01`, `IC-02`); `ACT-11` self-scope |
| `/api/v1/parents/*` | `MOD-05` | `POST /links/request`, `POST /links/:id/verify`, `POST /links/:id/revoke`, `GET /children/:studentId/dashboard` | `BR-014`, `IC-03`, `IC-04` category flags (`TC-021`..`023`, `TC-050`) |
| `/api/v1/academics/*` | `MOD-06` | `CRUD /years`, `/terms`, `/grades`, `/streams`, `/sections`, `/subjects`, `/classrooms`, `POST /timetables/:id/publish` | `TC-024` stream-grade check, `TC-028` conflict validator |
| `/api/v1/staff/*` & `/hr/*` | `MOD-07`, `MOD-11` | `POST /vacancies`, `POST /candidates/:id/hiring-decision`, `POST /appointments`, `POST /appointments/:id/end`, `POST /teacher-assignments`, `GET/POST /employees`, `POST /leave-requests` | `ACT-03` approval on hiring & appointments (`BR-021`, `IC-11`, `TC-025`..`027`); `TC-055` contract privacy |
| `/api/v1/teaching/*` | `MOD-08` | `POST /attendance`, `POST /attendance/:id/explanations`, `POST /attendance/:id/corrections`, `POST /materials`, `POST /assignments`, `POST /assignments/:id/submissions`, `POST /submissions/:id/feedback` | `BR-017` scope (`TC-005`), `IC-14` no-delete (`TC-029`), versioned submissions (`TC-032`) |
| `/api/v1/exams/*` | `MOD-09` | `POST /examinations`, `PUT /marks/draft`, `POST /submissions`, `POST /submissions/:id/subject-approval`, `POST /submissions/:id/grade-approval`, `POST /publications`, `POST /correction-requests` | `IC-05` no self-approval (`TC-037`), `409 APPROVALS_INCOMPLETE` (`TC-039`), `IC-06` immutable results (`TC-038`) |
| `/api/v1/finance/*` | `MOD-10` | `POST /fee-versions`, `POST /fee-versions/:id/approve`, `POST /invoices/generate`, `POST /payments/initiate` (`Idempotency-Key`), `POST /webhooks/:provider`, `POST /payments/:id/verify`, `POST /payments/:id/allocate`, `POST /refunds`, `POST /adjustments` | `BR-023` (`TC-040`), `SC-14`..`18` callbacks (`TC-044`, `TC-047`, `TC-048`, `TC-084`), `IC-08`/`IC-09` locks (`TC-049`) |
| `/api/v1/governance/*` & `/support/*` | `MOD-12` | `POST /meetings`, `POST /decisions`, `POST /restrictions`, `POST /restrictions/:id/restore`, `POST /support-tickets`, `POST /support-tickets/:id/resend-recovery` | `TC-058` decision gate, `TC-059` pack scope, `SR-09` zero password access |
| `/api/v1/comms/*` | `MOD-13` | `POST /announcements`, `POST /announcements/:id/publish`, `POST /requests`, `PATCH /requests/:id/status`, `POST /requests/:id/comments`, `GET /notifications` | `TC-052` draft silence, `TC-054` workflow guard, `SC-19` XSS sanitisation (`TC-072`) |
| `/api/v1/keleme/*` | `MOD-14` | `POST /ask`, `POST /knowledge-documents`, `POST /knowledge-documents/:id/approve` | `SC-25`..`28` read-only sandbox, `SC-34` rate limit (`TC-060`..`063`, `TC-083`, `TC-089`, `TC-097`) |
| `/api/v1/reports/*` | `MOD-15` | `GET /dashboard`, `POST /exports/:reportCode` | `SC-07` scope (`TC-068`), server `generated_at` (`TC-069`), `SC-33` bulk alert (`TC-088`), `SC-34` quota |
| `/api/v1/ops/*` & `/services/*` | `MOD-16`, `MOD-02` | `GET /files/:id/download`, `GET /audit-logs`, `POST /backups/run`, `POST /backups/:id/verify-restore`, `GET /digital-id`, `POST /document-requests` | `SC-23`/`SC-24` file guard (`TC-074`), `IC-14` audit (`TC-066`, `TC-077`), `SC-32` encrypted backups (`TC-067`, `TC-079`) |
