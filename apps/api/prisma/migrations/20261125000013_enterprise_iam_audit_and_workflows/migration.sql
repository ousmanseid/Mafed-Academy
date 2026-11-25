-- Additive enterprise IAM, persistent sessions, admission workflow, and returning case schema extensions
-- Safe and idempotent across already-initialized PostgreSQL instances

ALTER TABLE "user_account"
  ADD COLUMN IF NOT EXISTS "must_change_password" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "activated_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "last_login_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "is_protected" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "department" VARCHAR(100),
  ADD COLUMN IF NOT EXISTS "created_by_user_id" UUID;

ALTER TABLE "session"
  ADD COLUMN IF NOT EXISTS "last_activity_at" TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE "application"
  ALTER COLUMN "status" TYPE VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "student_name" VARCHAR(180),
  ADD COLUMN IF NOT EXISTS "applicant_email" VARCHAR(160),
  ADD COLUMN IF NOT EXISTS "applicant_phone" VARCHAR(50),
  ADD COLUMN IF NOT EXISTS "admission_cycle" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "grade_level" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "stream_name" VARCHAR(60),
  ADD COLUMN IF NOT EXISTS "personal_info_json" JSONB,
  ADD COLUMN IF NOT EXISTS "parent_contact_json" JSONB,
  ADD COLUMN IF NOT EXISTS "payment_info_json" JSONB,
  ADD COLUMN IF NOT EXISTS "previous_school" VARCHAR(200),
  ADD COLUMN IF NOT EXISTS "academic_average" DECIMAL(6, 2),
  ADD COLUMN IF NOT EXISTS "admission_notes" TEXT,
  ADD COLUMN IF NOT EXISTS "rejection_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "correction_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "finance_status" VARCHAR(40) DEFAULT 'Pending',
  ADD COLUMN IF NOT EXISTS "finance_verified_by" UUID,
  ADD COLUMN IF NOT EXISTS "finance_verified_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "registrar_status" VARCHAR(40) DEFAULT 'NotReady',
  ADD COLUMN IF NOT EXISTS "enrolled_student_id" UUID;

CREATE INDEX IF NOT EXISTS "application_applicant_email_admission_cycle_idx"
  ON "application" ("applicant_email", "admission_cycle");

CREATE TABLE IF NOT EXISTS "returning_reenrollment_case" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "case_code" VARCHAR(40) NOT NULL,
  "student_id" UUID NOT NULL,
  "academic_year_id" UUID NOT NULL,
  "current_grade" VARCHAR(40) NOT NULL,
  "target_grade" VARCHAR(40) NOT NULL,
  "promotion_status" VARCHAR(40) NOT NULL,
  "annual_average" DECIMAL(6, 2),
  "stream_requested" VARCHAR(60),
  "parent_approved" BOOLEAN NOT NULL DEFAULT false,
  "finance_cleared" BOOLEAN NOT NULL DEFAULT false,
  "finance_status" VARCHAR(40) NOT NULL DEFAULT 'Pending',
  "payment_reference" VARCHAR(120),
  "registrar_status" VARCHAR(40) NOT NULL DEFAULT 'PendingFinance',
  "status" VARCHAR(40) NOT NULL DEFAULT 'Draft',
  "notes" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "returning_reenrollment_case_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "returning_reenrollment_case_case_code_key" UNIQUE ("case_code"),
  CONSTRAINT "returning_reenrollment_case_student_id_academic_year_id_key" UNIQUE ("student_id", "academic_year_id"),
  CONSTRAINT "returning_reenrollment_case_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "returning_reenrollment_case_status_finance_status_idx"
  ON "returning_reenrollment_case" ("status", "finance_status");
