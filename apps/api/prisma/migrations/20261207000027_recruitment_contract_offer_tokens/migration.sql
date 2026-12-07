-- Secure employment-contract review link, contract versioning and accepted-terms snapshot.
-- Additive and nullable/defaulted only: no existing rows are modified or removed.
ALTER TABLE "recruitment_application"
  ADD COLUMN IF NOT EXISTS "offer_token_hash" CHAR(64),
  ADD COLUMN IF NOT EXISTS "offer_token_used_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "offer_version" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "offer_terms_json" JSONB,
  ADD COLUMN IF NOT EXISTS "offer_accepted_version" INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS "recruitment_application_offer_token_hash_key"
  ON "recruitment_application"("offer_token_hash");
