# MAFED Academy SMIS — Disaster Recovery & Business Continuity Runbook

> **Document Code:** `RUNBOOK-DR-01`  
> **Classification:** Confidential — Institutional Operations  
> **Applies to:** MAFED Academy Bole Campus (HQ) & Branch Facilities  
> **Authoritative Security Controls:** `SC-32` (Encrypted Backups), `SC-21` (Audit Trail), `UC-46` (Non-Prod Rehearsals)  
> **Revision:** 1.0 (2026/2027 Academic Year)

---

## 1. Executive Objectives: RTO & RPO

| Metric | Target SLA | Strategy & Implementation |
| :--- | :--- | :--- |
| **Recovery Point Objective (RPO)** | **≤ 1 Hour** | PostgreSQL 16 WAL (Write-Ahead Logging) continuous replication to secondary object storage + hourly snapshots. |
| **Recovery Time Objective (RTO)** | **≤ 4 Hours** | Automated containerized restore pipeline orchestrated via `docker-compose.yml` and pre-built image registries. |
| **Cryptographic Standard** | **AES-256-GCM** | All backup archives encrypted at rest with unforgeable 12-byte IV, 16-byte authentication tag, and SHA-256 digest. |
| **Rehearsal Cadence** | **Monthly (`UC-46`)** | Automated headless restore rehearsal in an isolated non-production sandbox environment. |

---

## 2. Backup Architecture & Encryption Protocol (`SC-32`)

### 2.1 Encryption Envelope
Every database snapshot is exported via `pg_dump` in binary format and piped directly into an in-flight AES-256-GCM cipher stream before writing to disk:

```
[PostgreSQL 16 Dump] 
       │
       ▼
[AES-256-GCM Cipher Stream] ◄─── 32-Byte Master Key (Derived via HSM / KMS)
       │                      ◄─── 12-Byte Cryptographic IV
       ▼
[Encrypted Archive (.enc)]
       │
       ├─► SHA-256 Checksum Computation
       └─► Immutable Metadata Registration (table: backup_record)
```

### 2.2 Backup Verification Command Line
To manually trigger and verify an encrypted backup using the Background Worker:

```bash
# Execute backup generator job
pnpm --filter @mafed/worker start --job=BACKUP_GENERATOR

# Verify SHA-256 checksum against backup_record database entry
sha256sum /app/backups/mafed_smis_backup_pg16_*.enc
```

---

## 3. Disaster Recovery Restore Procedure (`UC-46`)

In the event of database corruption, ransomware, or host failure, execute the following step-by-step restoration:

### Step 1: Isolate the Target Environment
Prevent accidental live traffic routing during restoration:
```bash
docker compose stop caddy web api worker
```

### Step 2: Validate Archive Checksum & Decrypt
Verify that the encrypted backup has not suffered bit rot or intentional tampering:
```bash
# 1. Compare stored SHA-256 against on-disk payload
node -e "
  const { createHash } = require('crypto');
  const fs = require('fs');
  const data = fs.readFileSync('mafed_smis_backup_pg16_latest.enc');
  const digest = createHash('sha256').update(data).digest('hex');
  console.log('Archive SHA-256:', digest);
"

# 2. Decrypt with AES-256-GCM
node scripts/decrypt-backup.mjs \
  --input=mafed_smis_backup_pg16_latest.enc \
  --output=/tmp/restored_database.sql \
  --key-env=BACKUP_ENCRYPTION_KEY
```

### Step 3: Recreate PostgreSQL 16 Target
```bash
docker compose up -d postgres
docker compose exec postgres dropdb -U smis_admin --if-exists mafed_smis_prod
docker compose exec postgres createdb -U smis_admin mafed_smis_prod
```

### Step 4: Stream SQL Restore & Reapply Triggers
```bash
docker compose exec -T postgres psql -U smis_admin -d mafed_smis_prod < /tmp/restored_database.sql
```

### Step 5: Post-Restore Verification Checklist
1. **User Accounts:** Verify all 16 actor categories can authenticate (`ACT-01`..`ACT-16`).
2. **Student Enrollments:** Verify `student_enrollment` matches active student registry.
3. **Audit Trail Immutability (`IC-14`):** Confirm `audit_log` records are intact and append-only triggers are active.
4. **Marks Freeze (`IC-06`):** Verify `published_result` cannot be updated without a formal petition.
5. **Fee Invariants (`IC-12`, `IC-13`):** Validate tuition allocations and ETB receipts.

---

## 4. Emergency Offline Operations & Grace Mode

During campus-wide power or internet connectivity outages in Bole:
1. **Offline Attendance (`MOD-07`):** Class teachers record attendance on standardized paper rosters signed by the Section Teacher. Upon network restoration, records are backfilled via `/api/v1/attendance/batch` with mandatory `OFFLINE_SYNC` audit flags.
2. **Cashier Temporary Receipts (`MOD-10`):** Pre-printed, sequentially serialized paper receipts are issued with physical cash deposits. When the network resumes, the Cashier and Accountant execute dual-signoff reconciliation matching bank deposit slips.
