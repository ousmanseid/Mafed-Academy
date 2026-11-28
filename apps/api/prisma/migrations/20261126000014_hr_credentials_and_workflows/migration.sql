-- Additive Stage 1 HR extensions: EmployeeCredential + optional LeaveRequest/Vacancy columns
-- Safe and idempotent across already-initialized PostgreSQL instances

ALTER TABLE "leave_request"
  ADD COLUMN IF NOT EXISTS "substitute_employee_id" UUID,
  ADD COLUMN IF NOT EXISTS "decision_reason" TEXT;

ALTER TABLE "vacancy"
  ADD COLUMN IF NOT EXISTS "vacancy_code" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "qualification_required" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'vacancy_vacancy_code_key'
  ) THEN
    ALTER TABLE "vacancy" ADD CONSTRAINT "vacancy_vacancy_code_key" UNIQUE ("vacancy_code");
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "employee_credential" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "employee_id" UUID NOT NULL,
  "qualification_name" VARCHAR(180) NOT NULL,
  "institution_name" VARCHAR(180) NOT NULL,
  "graduation_year" INTEGER NOT NULL,
  "moe_equivalence_certified" BOOLEAN NOT NULL DEFAULT false,
  "document_file_id" UUID,
  "status" VARCHAR(30) NOT NULL DEFAULT 'PendingVerification',
  "verified_by_user_id" UUID,
  "verified_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "employee_credential_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "employee_credential_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employee" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "employee_credential_employee_id_status_idx"
  ON "employee_credential" ("employee_id", "status");
