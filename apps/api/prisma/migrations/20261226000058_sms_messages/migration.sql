-- SMS has its own list of messages, separate from email, and its own choice in the notification preferences.
-- Additive: one new table and one new optional column. No existing row is changed or removed.
SET LOCAL lock_timeout = '10s';

-- NULL means the user never chose: the guardian's preferred channel decides.
ALTER TABLE "notification_preference" ADD COLUMN "sms" BOOLEAN;

CREATE TABLE "sms_message" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "dedupe_key" VARCHAR(200) NOT NULL,
  "source_event_id" UUID,
  "category" VARCHAR(40) NOT NULL,
  "template" VARCHAR(60) NOT NULL,
  "recipient_user_id" UUID,
  "phone" VARCHAR(20) NOT NULL,
  "body" TEXT NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'Pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "next_attempt_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ NOT NULL,
  "claimed_at" TIMESTAMPTZ,
  "provider_message_id" VARCHAR(120),
  "last_error" VARCHAR(300),
  "accepted_at" TIMESTAMPTZ,
  "delivered_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sms_message_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sms_message_status_check" CHECK ("status" IN ('Pending', 'Sending', 'Accepted', 'Delivered', 'Failed', 'Unknown', 'Expired')),
  CONSTRAINT "sms_message_phone_check" CHECK ("phone" ~ '^\+251[79][0-9]{8}$'),
  CONSTRAINT "sms_message_recipient_user_id_fkey" FOREIGN KEY ("recipient_user_id") REFERENCES "user_account"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
-- The same message to the same number can never be stored twice.
CREATE UNIQUE INDEX "sms_message_dedupe_key_key" ON "sms_message"("dedupe_key");
CREATE INDEX "sms_message_status_next_attempt_at_idx" ON "sms_message"("status", "next_attempt_at");
CREATE INDEX "sms_message_created_at_idx" ON "sms_message"("created_at" DESC);
CREATE INDEX "sms_message_recipient_user_id_idx" ON "sms_message"("recipient_user_id");
