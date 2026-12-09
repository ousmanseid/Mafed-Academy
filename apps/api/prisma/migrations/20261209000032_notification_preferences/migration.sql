-- Per-user notification preferences for every actor (Part 4). One row per (user, category) holds the
-- user's in-app and email opt-outs; a missing row means every channel is on, so existing users keep
-- receiving everything they receive today. Security notifications (activation, password reset,
-- credentials, security alerts) are mandatory and never stored here.
-- Additive only: a new table, its unique key and a cascading FK to user_account.
CREATE TABLE IF NOT EXISTS "notification_preference" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "category" VARCHAR(40) NOT NULL,
    "in_app" BOOLEAN NOT NULL DEFAULT true,
    "email" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_preference_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "notification_preference_user_id_category_key"
    ON "notification_preference"("user_id", "category");

DO $$ BEGIN
  ALTER TABLE "notification_preference" ADD CONSTRAINT "notification_preference_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "user_account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Carry over the only stored guardian preference. guardian.preferred_channel = 'PORTAL' means the
-- guardian asked to be reached through the portal rather than by email/SMS, so their optional
-- categories start with email off and in-app on. EMAIL and SMS keep the defaults (everything on).
-- The guardian.preferred_channel column itself is kept: registrars still record it as the
-- guardian's preferred contact channel.
INSERT INTO "notification_preference" ("id", "user_id", "category", "in_app", "email", "created_at", "updated_at")
SELECT gen_random_uuid(), ua."id", c."category", true, false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
  FROM "guardian" g
  JOIN "user_account" ua ON ua."person_id" = g."person_id"
 CROSS JOIN (VALUES ('Academic'), ('Attendance'), ('Finance'), ('Announcement')) AS c("category")
 WHERE UPPER(g."preferred_channel") = 'PORTAL'
ON CONFLICT ("user_id", "category") DO NOTHING;
