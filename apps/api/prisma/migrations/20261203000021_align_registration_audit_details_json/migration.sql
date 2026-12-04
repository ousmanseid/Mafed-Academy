-- Ensure registration_audit.detailsJson matches Prisma schema model RegistrationAudit.detailsJson
-- regardless of whether the database was initialized via `prisma migrate deploy` or `prisma db push`.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'registration_audit'
      AND column_name = 'details_json'
  ) AND NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'registration_audit'
      AND column_name = 'detailsJson'
  ) THEN
    ALTER TABLE "registration_audit" RENAME COLUMN "details_json" TO "detailsJson";
  END IF;
END $$;
