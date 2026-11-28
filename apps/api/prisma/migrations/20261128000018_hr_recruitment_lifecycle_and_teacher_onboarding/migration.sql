-- Specific Development Prompt 1: Complete HR Recruitment Lifecycle, Offer Flow, Status History, Existing Teacher Registration & Qualified Subject Assignments

ALTER TABLE "employee"
  ADD COLUMN IF NOT EXISTS "registration_source" VARCHAR(30) NOT NULL DEFAULT 'DirectHR',
  ADD COLUMN IF NOT EXISTS "teaching_major" VARCHAR(160),
  ADD COLUMN IF NOT EXISTS "qualified_subject_ids_json" JSONB;

ALTER TABLE "vacancy"
  ADD COLUMN IF NOT EXISTS "required_major" VARCHAR(160),
  ADD COLUMN IF NOT EXISTS "experience_required" VARCHAR(200),
  ADD COLUMN IF NOT EXISTS "required_documents_json" JSONB,
  ADD COLUMN IF NOT EXISTS "eligibility_requirements" TEXT,
  ADD COLUMN IF NOT EXISTS "opens_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "published_announcement_id" UUID,
  ADD COLUMN IF NOT EXISTS "published_at" TIMESTAMPTZ;

ALTER TABLE "recruitment_application"
  ALTER COLUMN "status" TYPE VARCHAR(40);

ALTER TABLE "recruitment_application"
  ADD COLUMN IF NOT EXISTS "application_code" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "experience_years" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "teaching_major" VARCHAR(160),
  ADD COLUMN IF NOT EXISTS "personal_summary" TEXT,
  ADD COLUMN IF NOT EXISTS "attachments_json" JSONB,
  ADD COLUMN IF NOT EXISTS "qualifications_verified" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "internal_notes" TEXT,
  ADD COLUMN IF NOT EXISTS "rejection_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "tracking_token_hash" CHAR(64),
  ADD COLUMN IF NOT EXISTS "offer_salary_etb" DECIMAL(12, 2),
  ADD COLUMN IF NOT EXISTS "offer_contract_type" VARCHAR(30),
  ADD COLUMN IF NOT EXISTS "offer_start_date" DATE,
  ADD COLUMN IF NOT EXISTS "offer_issued_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "offer_expires_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "offer_responded_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "offer_response_note" TEXT,
  ADD COLUMN IF NOT EXISTS "hired_employee_id" UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'recruitment_application_application_code_key'
  ) THEN
    ALTER TABLE "recruitment_application" ADD CONSTRAINT "recruitment_application_application_code_key" UNIQUE ("application_code");
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'recruitment_application_tracking_token_hash_key'
  ) THEN
    ALTER TABLE "recruitment_application" ADD CONSTRAINT "recruitment_application_tracking_token_hash_key" UNIQUE ("tracking_token_hash");
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "recruitment_status_history" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "recruitment_application_id" UUID NOT NULL,
  "from_status" VARCHAR(40),
  "to_status" VARCHAR(40) NOT NULL,
  "changed_by_user_id" UUID,
  "changed_by_actor_code" VARCHAR(30),
  "comment" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "recruitment_status_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "recruitment_status_history_app_fkey" FOREIGN KEY ("recruitment_application_id") REFERENCES "recruitment_application"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "recruitment_status_history_app_idx"
  ON "recruitment_status_history" ("recruitment_application_id", "created_at");

ALTER TABLE "interview"
  ADD COLUMN IF NOT EXISTS "location_or_link" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "interview_notes" TEXT,
  ADD COLUMN IF NOT EXISTS "outcome_summary" TEXT;
