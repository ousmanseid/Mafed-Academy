ALTER TABLE "recruitment_application"
  ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "recruitment_application" ra
SET "updated_at" = COALESCE(
  (
    SELECT MAX(rsh."created_at")
    FROM "recruitment_status_history" rsh
    WHERE rsh."recruitment_application_id" = ra."id"
  ),
  ra."submitted_at"
);

CREATE TABLE IF NOT EXISTS "recruitment_email_log" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "recruitment_application_id" UUID NOT NULL,
  "recipient_email" VARCHAR(180) NOT NULL,
  "recipient_type" VARCHAR(20) NOT NULL DEFAULT 'Applicant',
  "sender_email" VARCHAR(180),
  "reply_to_email" VARCHAR(180),
  "subject" VARCHAR(255) NOT NULL,
  "body_preview" TEXT,
  "template_type" VARCHAR(60) NOT NULL,
  "stage_at_dispatch" VARCHAR(40),
  "delivery_status" VARCHAR(40) NOT NULL,
  "provider_message_id" VARCHAR(255),
  "error_message" TEXT,
  "triggered_by_user_id" UUID,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "recruitment_email_log_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "recruitment_email_log_recruitment_application_id_fkey"
    FOREIGN KEY ("recruitment_application_id")
    REFERENCES "recruitment_application"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "recruitment_email_log_recruitment_application_id_created_at_idx"
  ON "recruitment_email_log"("recruitment_application_id", "created_at");
