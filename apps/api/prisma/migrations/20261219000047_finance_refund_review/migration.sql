-- Refund review trail: the Director's comment and decision time, and the pay-out step (Approved -> Processed).
-- Additive and nullable: existing refunds keep working; nothing is rewritten.
ALTER TABLE "refund" ADD COLUMN IF NOT EXISTS "review_comment" TEXT;
ALTER TABLE "refund" ADD COLUMN IF NOT EXISTS "reviewed_at" TIMESTAMPTZ;
ALTER TABLE "refund" ADD COLUMN IF NOT EXISTS "processed_by_user_id" UUID;
ALTER TABLE "refund" ADD COLUMN IF NOT EXISTS "processed_at" TIMESTAMPTZ;

-- Newest-first refund list (no status filter) and the adjustments register (newest first, all invoices).
CREATE INDEX IF NOT EXISTS "refund_created_at_idx" ON "refund" ("created_at");
CREATE INDEX IF NOT EXISTS "adjustment_created_at_idx" ON "adjustment" ("created_at");
