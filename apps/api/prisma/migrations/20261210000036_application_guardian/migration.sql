-- The guardian named on an admission application gets their own account (invitation) when the application is
-- submitted, before a student record exists. The application keeps the guardian it invited, so the Registrar
-- links the same guardian to the new student at registration (no duplicate guardian, no lost relationship).
ALTER TABLE "application" ADD COLUMN IF NOT EXISTS "guardian_id" UUID;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'application_guardian_id_fkey') THEN
    ALTER TABLE "application"
      ADD CONSTRAINT "application_guardian_id_fkey" FOREIGN KEY ("guardian_id") REFERENCES "guardian"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "application_guardian_id_idx" ON "application" ("guardian_id");
