-- Database snapshots: progress, honest failure reasons, key identifier (never the key), and the results of
-- integrity checks and restore rehearsals. Additive only: existing backup_record rows are kept as they are.
ALTER TABLE "backup_record"
  ADD COLUMN IF NOT EXISTS "started_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "completed_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "heartbeat_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "failure_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "key_id" VARCHAR(32),
  ADD COLUMN IF NOT EXISTS "format_version" INTEGER,
  ADD COLUMN IF NOT EXISTS "table_count" INTEGER,
  ADD COLUMN IF NOT EXISTS "row_count" BIGINT,
  ADD COLUMN IF NOT EXISTS "integrity_verified_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "check_kind" VARCHAR(20),
  ADD COLUMN IF NOT EXISTS "check_status" VARCHAR(20),
  ADD COLUMN IF NOT EXISTS "check_started_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "check_finished_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "check_message" TEXT,
  ADD COLUMN IF NOT EXISTS "details_json" JSONB;

CREATE INDEX IF NOT EXISTS "backup_record_created_at_idx" ON "backup_record" ("created_at" DESC);

-- Only one snapshot can be in progress, whichever API instance started it.
CREATE UNIQUE INDEX IF NOT EXISTS "backup_record_one_running_uidx" ON "backup_record" ((1)) WHERE "status" = 'Running';
