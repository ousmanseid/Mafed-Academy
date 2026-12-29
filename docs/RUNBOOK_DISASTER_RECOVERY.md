# MAFED Academy SMIS — Disaster Recovery & Business Continuity Runbook

> **For the server, follow [DEPLOYMENT.md, section 11](DEPLOYMENT.md#11-backups).** This page describes the older setup.

> **Document Code:** `RUNBOOK-DR-01`  
> **Classification:** Confidential — Institutional Operations  
> **Applies to:** MAFED Academy Bole Campus (HQ) & Branch Facilities  
> **Authoritative Security Controls:** `SC-32` (Encrypted Backups), `SC-21` (Audit Trail), `UC-46` (Non-Prod Rehearsals)  
> **Revision:** 1.0 (2026/2027 Academic Year)

---

## 1. What is in place, and what is not

| Subject | Today |
| :--- | :--- |
| **Snapshots** | Made when a Super Admin presses **Trigger Encrypted Snapshot**. There is no schedule. Everything entered after the last snapshot is lost if only the snapshot is left. |
| **Contents** | Every table, row, sequence, type, constraint, index, view, function and trigger of the `public` schema, at one moment in time. |
| **Not included** | Uploaded files (`LOCAL_STORAGE_ROOT`), database users and their permissions, and the `.env` settings. Back these up separately. |
| **Encryption** | AES-256-GCM. The key is derived (HKDF-SHA256) from `BACKUP_ENCRYPTION_KEY`; only a short key identifier is stored with a snapshot. |
| **Where files are** | `BACKUP_STORAGE_PATH` on the API server only. Copy them to another place yourself, for example every night. |
| **Restore over the live database** | Not possible from the application, on purpose. Section 3 describes how an operator recovers. |

Goals such as a recovery point of one hour or a recovery time of four hours need scheduled snapshots or the database
provider's own point-in-time recovery. They are not met by the application alone.

---

## 2. Snapshots (`SC-32`)

### 2.1 Settings on the API server

| Setting | Meaning |
| :--- | :--- |
| `BACKUP_ENCRYPTION_KEY` | At least 32 random characters: `openssl rand -base64 48`. **Keep a copy outside the server.** Without it no snapshot can be opened by anyone. |
| `BACKUP_ENCRYPTION_PREVIOUS_KEYS` | Earlier keys, comma-separated. They open old snapshots and are never used for new ones. |
| `BACKUP_STORAGE_PATH` | Folder of the encrypted files. |
| `BACKUP_RECOVERY_DATABASE_URL` | A separate, empty PostgreSQL database for restore tests. |

**Changing the key:** move the present value to `BACKUP_ENCRYPTION_PREVIOUS_KEYS`, set a new `BACKUP_ENCRYPTION_KEY`,
restart the API, make a snapshot. Remove an old key only when no snapshot made with it is needed any more.

### 2.2 Making and checking a snapshot

Super Admin > Database Backups & Disaster Recovery:

1. **Trigger Encrypted Snapshot** starts the work on the server and the list shows its progress. A snapshot is reported
   as completed only after the written file has been read back and decrypted.
2. **Check file** compares the file's fingerprint, decrypts it completely and checks its structure.
3. **Test restore** restores the snapshot into `BACKUP_RECOVERY_DATABASE_URL`, compares structure, sequences and the
   contents of every table with the snapshot, and empties that database again. Do this at least once a month.

The application refuses a recovery database that is the live one, and one that holds anything it did not put there.

---

## 3. Recovery by an operator (`UC-46`)

Restore into a **new, empty** database and then point the application at it. The damaged database stays as it is until
the recovery has been accepted.

### Step 1: Stop the application
```bash
docker compose stop caddy web api worker
```

### Step 2: Check the snapshot file
Run on a machine with the built API (`pnpm --filter @mafed/api build`), in `apps/api`. Put the key in a file that only
you can read, so that it does not appear in the command history.
```bash
export BACKUP_ENCRYPTION_KEY_FILE=/secure/backup.key
node dist/iam/backup/restore-cli.js /path/to/snapshot.mafedbak
```
It prints how many rows and tables the file holds. Any damage, change or wrong key stops it here.

### Step 3: Create an empty database
```bash
docker compose up -d postgres
docker compose exec postgres createdb -U smis_admin mafed_smis_recovered
```
With a hosted database (Neon), create a new database or branch without tables there and use its **direct** address,
not the pooled one.

### Step 4: Restore and compare
The database user must be allowed to create extensions and tables.
```bash
export BACKUP_RESTORE_TARGET_URL='postgresql://smis_admin:...@host:5432/mafed_smis_recovered'
node dist/iam/backup/restore-cli.js /path/to/snapshot.mafedbak --restore
```
The restore is one transaction: it either ends with "Restored and compared" or leaves the database empty. A database
that already has tables is refused.

### Step 5: Switch over
1. Give the application's database users (for example the read-only assistant user) their permissions again.
2. Set `DATABASE_URL`, `DIRECT_URL` and `MIGRATION_DATABASE_URL` to the new database.
3. Run `npx prisma migrate status`, and `npx prisma migrate deploy` if the snapshot is older than the application.
4. Put back the uploaded files from their own copy.
5. Start the application: `docker compose up -d`.

### Step 6: Check before opening to users
1. Sign in as Super Admin; compare the number of students, invoices and receipts with the last known figures.
2. Open one student record, one published result and one receipt.
3. Super Admin > Security: every check says "Works" (this includes the protection of the audit trail).
4. Find out what was entered after the snapshot was made and enter it again.
5. Make a new snapshot.

---

## 4. Emergency Offline Operations & Grace Mode

During campus-wide power or internet connectivity outages in Bole:
1. **Offline Attendance (`MOD-07`):** Class teachers record attendance on standardized paper rosters signed by the Section Teacher. Upon network restoration, records are backfilled via `/api/v1/attendance/batch` with mandatory `OFFLINE_SYNC` audit flags.
2. **Cashier Temporary Receipts (`MOD-10`):** Pre-printed, sequentially serialized paper receipts are issued with physical cash deposits. When the network resumes, the Cashier and Accountant execute dual-signoff reconciliation matching bank deposit slips.
