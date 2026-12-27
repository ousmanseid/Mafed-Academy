-- Public newsletter subscriptions (double opt-in). Additive only.
CREATE TABLE "newsletter_subscription" (
    "id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'Pending',
    "confirm_token_hash" VARCHAR(64),
    "confirm_expires_at" TIMESTAMPTZ,
    "unsubscribe_token_hash" VARCHAR(64),
    "consent_at" TIMESTAMPTZ,
    "consent_version" VARCHAR(40),
    "last_email_at" TIMESTAMPTZ,
    "confirmed_at" TIMESTAMPTZ,
    "unsubscribed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "newsletter_subscription_pkey" PRIMARY KEY ("id"),
    -- With the unique index below this makes addresses unique whatever their letter case.
    CONSTRAINT "newsletter_subscription_email_lowercase_check" CHECK ("email" = lower("email")),
    CONSTRAINT "newsletter_subscription_status_check" CHECK ("status" IN ('Pending', 'Active', 'Unsubscribed'))
);

CREATE UNIQUE INDEX "newsletter_subscription_email_key" ON "newsletter_subscription"("email");
CREATE UNIQUE INDEX "newsletter_subscription_confirm_token_hash_key" ON "newsletter_subscription"("confirm_token_hash");
CREATE UNIQUE INDEX "newsletter_subscription_unsubscribe_token_hash_key" ON "newsletter_subscription"("unsubscribe_token_hash");
CREATE INDEX "newsletter_subscription_status_confirmed_at_idx" ON "newsletter_subscription"("status", "confirmed_at");

-- Earlier requests were kept as system_config rows named newsletter.sub.<hash>. Copy them (the old rows stay),
-- so confirmed readers stay subscribed and the unsubscribe links already sent keep working.
INSERT INTO "newsletter_subscription" (
    "id", "email", "status", "confirm_token_hash", "confirm_expires_at", "unsubscribe_token_hash",
    "consent_at", "consent_version", "confirmed_at", "unsubscribed_at", "created_at", "updated_at"
)
SELECT
    gen_random_uuid(),
    lower(btrim(c."value_json"->>'email')),
    CASE c."value_json"->>'status' WHEN 'Active' THEN 'Active' WHEN 'Unsubscribed' THEN 'Unsubscribed' ELSE 'Pending' END,
    CASE WHEN c."value_json"->>'status' IN ('Active', 'Unsubscribed') THEN NULL ELSE left(c."value_json"->>'confirmTokenHash', 64) END,
    CASE WHEN c."value_json"->>'status' IN ('Active', 'Unsubscribed') THEN NULL ELSE c."updated_at" + INTERVAL '48 hours' END,
    left(c."value_json"->>'unsubscribeTokenHash', 64),
    CASE WHEN c."value_json"->>'status' = 'Active' THEN c."updated_at" END,
    'imported-from-system-config',
    CASE WHEN c."value_json"->>'status' = 'Active' THEN c."updated_at" END,
    CASE WHEN c."value_json"->>'status' = 'Unsubscribed' THEN c."updated_at" END,
    c."updated_at",
    c."updated_at"
FROM "system_config" c
WHERE c."key" LIKE 'newsletter.sub.%'
  AND length(btrim(COALESCE(c."value_json"->>'email', ''))) BETWEEN 6 AND 254
ON CONFLICT DO NOTHING;
