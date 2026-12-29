# MAFED Academy SMIS — System Administration & Operations Runbook

> **Document Code:** `RUNBOOK-OPS-01`  
> **Classification:** Official Operations Guide  
> **Applies to:** System Administrators (`ACT-02`), IT Support (`ACT-14`), Super Admin (`ACT-01`)  
> **Institution:** MAFED Academy — Bole Campus, Addis Ababa, Ethiopia  
> **Revision:** 1.0 (2026/2027 Academic Year)

---

## 1. System Architecture & Component Topology

MAFED Academy SMIS operates as a containerized monolith stack:
- **Reverse Proxy / Ingress:** Caddy 2 (`caddy:2-alpine`) terminating TLS 1.3 on ports 80/443.
- **Web Application Portal:** Next.js 14 (`apps/web`) running 15 institutional role workspaces on port 3000.
- **Core Domain API:** NestJS Monolith (`apps/api`) enforcing 5-layer authorization, DB constraints, and business logic on port 4000.
- **Background Worker Engine:** BullMQ & Node.js worker (`apps/worker`) handling outbox polling, notification dispatching, sweeper cron jobs, and encrypted backups.
- **Primary Data Store:** PostgreSQL 16 (`postgres:16-alpine`) with 14 native database triggers (`IC-01`..`IC-14`).
- **Distributed Cache & Queue Broker:** Redis 7 (`redis:7-alpine`) running in append-only persistence mode.
- **Malware Scanner:** ClamAV Antivirus Daemon (`clamav/clamav:latest`) inspecting file uploads via stream scanning.

---

## 2. Production Deployment & Zero-Downtime Rollouts

> **Replaced on 2026-12-29 by [DEPLOYMENT.md](DEPLOYMENT.md).** The commands in this section describe the older setup and must not be used on the server.

### 2.1 First-Time Server Provisioning
```bash
# 1. Clone repository
git clone https://github.com/ousmanseid/Mafed-Academy.git /opt/mafed-smis
cd /opt/mafed-smis

# 2. Configure production secrets
cp .env.production.example .env
nano .env # Set strong cryptographic keys (minimum 64 characters)

# 3. Pull images and launch stack
docker compose up -d --build

# 4. Apply database migrations & seed initial Super Admin
docker compose exec api pnpm prisma migrate deploy
docker compose exec api pnpm db:seed
```

### 2.2 Application Upgrades & Patches
```bash
# Pull latest verified commits from origin/main
git pull origin main

# Rebuild and restart services with zero-downtime rolling restart
docker compose build web api worker
docker compose up -d --no-deps web api worker
```

---

## 3. Worker Monitoring & Dead-Letter Queue (DLQ) Management

The background worker continuously drains the outbox queue (`EV-01`..`EV-14`) and executes scheduled sweepers.

### 3.1 Inspecting Worker Health
```bash
# Stream worker logs
docker compose logs -f --tail=100 worker

# Check Redis connection & memory
docker compose exec redis redis-cli info memory
```

### 3.2 Dead-Letter Queue (DLQ) Investigation
When an outbox event or payment callback fails 3 times, it is routed to the DLQ:
```bash
# Inspect failed jobs
docker compose exec worker node -e "
  const { QueueService } = require('./dist/queue/queue.service.js');
  const qs = new QueueService();
  console.log('Dead Letter Jobs:', qs.getDeadLetterJobs());
"
```

---

## 4. User Lifecycle, Roles & Authority Management

### 4.1 Unlocking Accounts (`SC-02`)
Accounts automatically lock after 5 consecutive failed sign-in attempts:
```bash
# Unlock user account via Super Admin CLI
docker compose exec api node -e "
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();
  prisma.userAccount.update({
    where: { email: 'staff.member@mafed.edu.et' },
    data: { status: 'ACTIVE', failedAttempts: 0, lockedUntil: null }
  }).then(() => console.log('Account successfully unlocked'));
"
```

### 4.2 Leadership Appointment Rotation (`IC-11`)
When a Department Head or Grade Head appointment ends:
1. The `appointment-expiry-sweeper` automatically reverts their role to `ACT-08` (Teacher).
2. HR Officer (`ACT-06`) can issue a new appointment in the HR Console (`/hr`).
3. Single `Employee ID` is preserved across all historic appointments.

---

## 5. Security Incident Response Playbook (`SC-35`)

In case of suspected intrusion, credential compromise, or data tampering:

```
[Phase 1: Triage] ────► [Phase 2: Containment] ────► [Phase 3: Notification] ────► [Phase 4: Closure]
```

1. **Phase 1: Triage:** Identify scope, affected user IDs, IP addresses, and database tables from `/admin/super/audit` or `audit_log`.
2. **Phase 2: Containment:**
   - Revoke active user sessions: `DELETE FROM session WHERE user_id = 'compromised_user_id';`
   - Invalidate API keys and rotate `JWT_SECRET` / `COOKIE_SECRET`.
   - Apply immediate account restriction referencing emergency incident code.
3. **Phase 3: Notification:**
   - Dispatch alerts to School Board (`ACT-15`), School Director (`ACT-03`), and IT Support (`ACT-14`).
   - If PII exposure is suspected, notify affected parents/staff in accordance with Ethiopian data privacy guidelines.
4. **Phase 4: Closure & Post-Mortem:**
   - Commit forensic audit package to archive storage.
   - Document root-cause analysis and preventative code/infrastructure hardening.
