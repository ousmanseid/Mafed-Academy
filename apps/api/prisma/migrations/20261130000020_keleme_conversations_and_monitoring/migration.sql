-- Migration: Keleme persistent user conversations, response feedback, retention rules, and provider/error telemetry

ALTER TABLE "ai_interaction_log"
  ADD COLUMN IF NOT EXISTS "actor_code" VARCHAR(30),
  ADD COLUMN IF NOT EXISTS "conversation_id" UUID,
  ADD COLUMN IF NOT EXISTS "provider_name" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "model_name" VARCHAR(80),
  ADD COLUMN IF NOT EXISTS "latency_ms" INTEGER,
  ADD COLUMN IF NOT EXISTS "error_code" VARCHAR(60),
  ADD COLUMN IF NOT EXISTS "error_detail" TEXT;

CREATE INDEX IF NOT EXISTS "ai_interaction_log_outcome_created_at_idx"
  ON "ai_interaction_log"("outcome", "created_at");

CREATE TABLE IF NOT EXISTS "keleme_conversation" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "owner_user_id" UUID NOT NULL,
  "actor_code" VARCHAR(30) NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "status" VARCHAR(30) NOT NULL DEFAULT 'Active',
  "retention_days" INTEGER NOT NULL DEFAULT 90,
  "expires_at" TIMESTAMPTZ NOT NULL,
  "last_message_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "keleme_conversation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "keleme_conversation_owner_user_id_fkey"
    FOREIGN KEY ("owner_user_id")
    REFERENCES "user_account"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "keleme_conversation_owner_user_id_last_message_at_idx"
  ON "keleme_conversation"("owner_user_id", "last_message_at");

CREATE INDEX IF NOT EXISTS "keleme_conversation_expires_at_idx"
  ON "keleme_conversation"("expires_at");

CREATE TABLE IF NOT EXISTS "keleme_message" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "conversation_id" UUID NOT NULL,
  "sender" VARCHAR(20) NOT NULL,
  "content_sanitized" TEXT NOT NULL,
  "cited_sources_json" JSONB,
  "is_escalated" BOOLEAN NOT NULL DEFAULT false,
  "escalation_office" VARCHAR(120),
  "provider_mode" VARCHAR(40),
  "confidence_score" DECIMAL(5, 4),
  "classification" VARCHAR(40),
  "pii_redacted" BOOLEAN NOT NULL DEFAULT false,
  "feedback_rating" VARCHAR(20),
  "feedback_comment_sanitized" TEXT,
  "feedback_submitted_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "keleme_message_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "keleme_message_conversation_id_fkey"
    FOREIGN KEY ("conversation_id")
    REFERENCES "keleme_conversation"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "keleme_message_conversation_id_created_at_idx"
  ON "keleme_message"("conversation_id", "created_at");

CREATE INDEX IF NOT EXISTS "keleme_message_feedback_rating_idx"
  ON "keleme_message"("feedback_rating");
