-- Messaging between authorized users (Stage 4). Additive only: new columns with defaults, two new tables
-- and indexes. No existing row is changed or removed.

ALTER TABLE "conversation"
  ADD COLUMN "kind" VARCHAR(20) NOT NULL DEFAULT 'Direct',
  ADD COLUMN "thread_key" VARCHAR(200),
  ADD COLUMN "last_message_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE UNIQUE INDEX "conversation_thread_key_key" ON "conversation"("thread_key");

CREATE TABLE "conversation_participant" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "joined_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_read_at" TIMESTAMPTZ,
    "left_at" TIMESTAMPTZ,
    CONSTRAINT "conversation_participant_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "conversation_participant_conversation_id_user_id_key" ON "conversation_participant"("conversation_id", "user_id");
CREATE INDEX "conversation_participant_user_id_left_at_idx" ON "conversation_participant"("user_id", "left_at");
ALTER TABLE "conversation_participant" ADD CONSTRAINT "conversation_participant_conversation_id_fkey"
  FOREIGN KEY ("conversation_id") REFERENCES "conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "message_conversation_id_created_at_idx" ON "message"("conversation_id", "created_at");

CREATE TABLE "message_attachment" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "document_file_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "message_attachment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "message_attachment_document_file_id_key" ON "message_attachment"("document_file_id");
CREATE INDEX "message_attachment_message_id_idx" ON "message_attachment"("message_id");
ALTER TABLE "message_attachment" ADD CONSTRAINT "message_attachment_message_id_fkey"
  FOREIGN KEY ("message_id") REFERENCES "message"("id") ON DELETE CASCADE ON UPDATE CASCADE;
