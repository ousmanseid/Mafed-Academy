-- Login identifier lookups (auth.controller findLoginAccount): exact match on user_account.email
-- and person.primary_email no longer require sequential scans. Additive and idempotent.
CREATE INDEX IF NOT EXISTS "user_account_email_idx" ON "user_account"("email");
CREATE INDEX IF NOT EXISTS "person_primary_email_idx" ON "person"("primary_email");
