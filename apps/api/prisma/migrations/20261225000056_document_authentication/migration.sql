-- Automatic checks of application documents: one row per run, so every earlier result stays readable.
-- Additive only: no existing row or column is changed. The officer's own decision stays in document_verification.
CREATE TABLE "document_authentication" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "application_document_id" UUID NOT NULL,
  "document_file_id" UUID NOT NULL,
  "trigger" VARCHAR(20) NOT NULL,
  "requested_by_user_id" UUID,
  "status" VARCHAR(30) NOT NULL DEFAULT 'Processing',
  "method" VARCHAR(40) NOT NULL DEFAULT 'InternalChecks',
  "summary" TEXT,
  "checks_json" JSONB,
  "extracted_json" JSONB,
  "error" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "started_at" TIMESTAMPTZ,
  "finished_at" TIMESTAMPTZ,
  CONSTRAINT "document_authentication_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "document_authentication_status_check" CHECK ("status" IN ('Processing', 'Verified', 'VerificationFailed', 'NeedsManualReview')),
  CONSTRAINT "document_authentication_application_document_id_fkey" FOREIGN KEY ("application_document_id") REFERENCES "application_document"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "document_authentication_application_document_id_created_at_idx" ON "document_authentication"("application_document_id", "created_at" DESC);
-- A document is never checked twice at the same time, whichever server started it.
CREATE UNIQUE INDEX "document_authentication_one_running_uidx" ON "document_authentication"("application_document_id") WHERE "status" = 'Processing';
