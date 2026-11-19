# MAFED Academy SMIS — Release Notes v1.0.0 (Production General Availability)

> **Product:** MAFED Academy School Management Information System (SMIS)  
> **Version:** `v1.0.0` (Production GA)  
> **Release Date:** November 19, 2026  
> **Target Audience:** School Leadership, Faculty, Students, Parents & External Auditors  
> **Institutional Headquarters:** Bole Campus, Addis Ababa, Ethiopia  
> **Repository:** `https://github.com/ousmanseid/Mafed-Academy.git`

---

## 1. Release Overview

MAFED Academy SMIS v1.0.0 is the official institutional software platform for MAFED Academy, fully digitizing institutional operations, admissions, academic structures, teaching, assessment, billing, human resources, governance, and grounded AI assistance.

The release strictly implements:
- **16 Official Modules:** `MOD-01` (Core Domain & Auth) through `MOD-16` (External Inspection & Audit).
- **16 Institutional Actors:** Dedicated Next.js 14 consoles for all human actors (`ACT-01` Super Admin to `ACT-16` Inspector).
- **Stitch Design System Compliance:** High-fidelity implementation of `#0C3B2E` deep institutional green, `#D99B26` gold accents, typography, and standard interactive states.
- **Dual Calendar & Currency:** Native dual support for Ethiopian Calendar (2017 E.C.) / Gregorian Calendar and Ethiopian Birr (`ETB`) billing.
- **FinTech Integrations:** Direct CBE Birr and Telebirr callback reconciliations with HMAC-SHA256 signature verification.
- **Grounded Read-Only AI (Keleme AI):** Zero-write RAG assistant with passive prompt injection neutralization, Bole Campus desk escalation (`ERR-13`), and PII output redaction (`SC-28`).
- **Cryptographic Security & Disaster Recovery:** Argon2id credential hashing (`SC-12`), AES-256-GCM encrypted PostgreSQL 16 backups with SHA-256 integrity verification (`SC-32`), and automated non-production restore rehearsals (`UC-46`).

---

## 2. Module Summary (`MOD-01`..`MOD-16`)

1. **`MOD-01` (Identity & Monolith Foundation):** NestJS modular core, Argon2id passwords, HttpOnly cookies, double-submit CSRF, and 5-layer authorization.
2. **`MOD-02` (Audit & Transactional Outbox):** Append-only forensic audit trail (`IC-14`), reason-gated export, and reliable event outbox (`EV-01`..`EV-14`).
3. **`MOD-03` (Admissions & Enrollment):** 5-step applicant wizard, document screening, entrance assessment, 7-day seat locking (`IC-10`), and permanent `Student ID` generation (`IC-01`).
4. **`MOD-04` (Student Information & Lifecycle):** Academic status transitions (`Active`, `Suspended`, `Withdrawn`), stream tracking, and historical record preservation (`BR-012`).
5. **`MOD-05` (Parent & Guardian Portal):** Verified child switcher (`IC-04`), multi-child isolation, and separate academic vs financial category access gates.
6. **`MOD-06` (Human Resources & Staff):** Employee onboarding, contracts, emergency contacts, and bounded leadership appointments (`IC-11`).
7. **`MOD-07` (Academic Structure & Scheduling):** Dual academic calendar, periods, rooms, and timetable clash validator (`IC-05`).
8. **`MOD-08` (Teaching & Attendance):** Daily and period attendance logging, absence alerts, immutable records (`IC-14`), and approved corrections.
9. **`MOD-09` (Examinations & Marks Publication):** Component score validation, Teacher mark entry, sequential Department Head & Grade Head moderation, and frozen results (`IC-06`).
10. **`MOD-10` (Billing, Payments & Receipts):** Director-approved fee versions, monthly obligations (`IC-12`), Telebirr & CBE Birr callbacks, and dual sign-off receipts (`IC-13`).
11. **`MOD-11` (Governance & Disciplinary):** Disciplinary incident investigations, pastoral determinations, and governance decision gates (`FR-021`).
12. **`MOD-12` (Institutional Communications):** Multi-channel announcements, targeted broadcasts, and Ethio Telecom SMS routing.
13. **`MOD-13` (Reports & Analytics):** Executive KPI dashboards, attendance trends, board packs, and timestamped exports.
14. **`MOD-14` (Grounded Read-Only AI — Keleme):** Scoped institutional RAG, prompt injection protection, office escalation, and PII filtering.
15. **`MOD-15` (System Administration & Health):** Super Admin console, backup scheduler, active lockout management, and Redis queue monitoring.
16. **`MOD-16` (External Inspection & Audit):** Read-only compliance portal, tamper detection, and export review.

---

## 3. Verification & Acceptance Sign-Off

- **Acceptance Tests:** All 97 verification test cases (`TC-001` through `TC-097`) and 8 UAT acceptance scenarios (`UAT-01` through `UAT-08`) pass with 100% success rate.
- **Automated Tests:** 594+ automated unit, integration, and E2E tests passing monorepo-wide.
- **Deployability:** Multi-stage production Docker Compose stack (`api`, `web`, `worker`, `postgres`, `redis`, `clamav`, `caddy`) fully configured and verified.
