-- 2026-12-19: Additive performance indexes for messaging search, conversation ordering,
-- audit lookups, and EmailDelivery log filtering.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Trigram GIN indexes for leading-wildcard ILIKE search across people, logins, students, and employees.
CREATE INDEX IF NOT EXISTS "idx_person_first_name_trgm"
  ON "person" USING gin ("first_name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "idx_person_middle_name_trgm"
  ON "person" USING gin ("middle_name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "idx_person_last_name_trgm"
  ON "person" USING gin ("last_name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "idx_person_primary_email_trgm"
  ON "person" USING gin ("primary_email" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "idx_user_account_username_trgm"
  ON "user_account" USING gin ("username" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "idx_student_student_code_trgm"
  ON "student" USING gin ("student_code" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "idx_employee_employee_code_trgm"
  ON "employee" USING gin ("employee_code" gin_trgm_ops);

-- Messaging & conversation ordering / unread scans.
CREATE INDEX IF NOT EXISTS "conversation_last_message_at_idx"
  ON "conversation" ("last_message_at" DESC);
CREATE INDEX IF NOT EXISTS "message_conversation_id_sender_user_id_created_at_idx"
  ON "message" ("conversation_id", "sender_user_id", "created_at");

-- Audit trail & EmailDelivery log lookup acceleration.
CREATE INDEX IF NOT EXISTS "audit_log_target_entity_target_id_action_created_at_idx"
  ON "audit_log" ("target_entity", "target_id", "action", "created_at");
CREATE INDEX IF NOT EXISTS "idx_audit_log_email_delivery_status"
  ON "audit_log" ((("after_redacted"->>'deliveryStatus')), "created_at" DESC)
  WHERE "target_entity" = 'EmailDelivery';
