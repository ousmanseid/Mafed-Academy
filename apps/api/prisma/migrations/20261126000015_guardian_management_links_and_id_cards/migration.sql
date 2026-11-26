-- Additive, idempotent migration for Student Self/Guardian registration mode,
-- Guardian management & legal document verification metadata, and Digital Student ID card lifecycle tracking.

-- 1. Student account management mode ('Self' | 'Guardian')
ALTER TABLE "student"
  ADD COLUMN IF NOT EXISTS "account_management_mode" VARCHAR(20) NOT NULL DEFAULT 'Self';

-- 2. Guardian extended profile columns
ALTER TABLE "guardian"
  ADD COLUMN IF NOT EXISTS "national_id" VARCHAR(80),
  ADD COLUMN IF NOT EXISTS "address" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "default_relationship" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "notes" TEXT,
  ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- 3. ParentStudentLink extended verification, primary designation, document, and lifecycle fields
ALTER TABLE "parent_student_link"
  ALTER COLUMN "verification_status" TYPE VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "is_primary" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "is_active" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "effective_date" DATE,
  ADD COLUMN IF NOT EXISTS "legal_document_file_id" UUID,
  ADD COLUMN IF NOT EXISTS "remarks" TEXT,
  ADD COLUMN IF NOT EXISTS "rejection_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "deactivated_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "deactivated_by_user_id" UUID,
  ADD COLUMN IF NOT EXISTS "deactivation_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS "parent_student_link_guardian_id_is_active_idx"
  ON "parent_student_link" ("guardian_id", "is_active");

-- 4. DigitalIdCard reissue, revocation, and validity audit fields
ALTER TABLE "digital_id_card"
  ADD COLUMN IF NOT EXISTS "reissued_from_id" UUID,
  ADD COLUMN IF NOT EXISTS "issued_by_user_id" UUID,
  ADD COLUMN IF NOT EXISTS "revoked_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "revoked_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "valid_until" DATE,
  ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW();
