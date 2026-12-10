-- Admission / registration corrections (Parts 12–19). Additive and safe on existing data:
--   1. High school only: Grades 9–12 are the only enrollment grades. Existing grade rows outside 9–12 are kept
--      (their sections, enrollments and records are history) but deactivated, and the database now refuses an
--      active non-high-school grade and any NEW enrollment / application into one.
--   2. Previous-school reference list (school_reference), maintained by Registrar / Super Admin; never seeded.
--      Applications reference the picked school, or flag a typed "not listed" school for Registrar review.
--   3. Guardian ID document: the guardian's uploaded ID picture/scan replaces the typed ID number.

-- 1. High-school enrollment grades --------------------------------------------------------------------
UPDATE "grade" SET "is_active" = false WHERE "grade_number" NOT BETWEEN 9 AND 12 AND "is_active" = true;

UPDATE "section" s SET "is_active" = false
  FROM "grade" g
 WHERE s."grade_id" = g."id" AND g."grade_number" NOT BETWEEN 9 AND 12 AND s."is_active" = true;

DO $$ BEGIN
  ALTER TABLE "grade" ADD CONSTRAINT "grade_active_high_school_chk"
    CHECK ("is_active" = false OR "grade_number" BETWEEN 9 AND 12);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE OR REPLACE FUNCTION "fn_enforce_high_school_grade"() RETURNS trigger AS $$
DECLARE
  target_grade_id UUID;
  target_number INT;
BEGIN
  IF TG_TABLE_NAME = 'application' THEN
    target_grade_id := NEW."target_grade_id";
    IF TG_OP = 'UPDATE' AND NEW."target_grade_id" IS NOT DISTINCT FROM OLD."target_grade_id" THEN
      RETURN NEW;
    END IF;
  ELSE
    target_grade_id := NEW."grade_id";
    IF TG_OP = 'UPDATE' AND NEW."grade_id" IS NOT DISTINCT FROM OLD."grade_id" THEN
      RETURN NEW;
    END IF;
  END IF;
  SELECT "grade_number" INTO target_number FROM "grade" WHERE "id" = target_grade_id;
  IF target_number IS NOT NULL AND target_number NOT BETWEEN 9 AND 12 THEN
    RAISE EXCEPTION 'Mafed Academy enrolls Grades 9, 10, 11 and 12 only (grade %).', target_number
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_student_enrollment_high_school_grade" ON "student_enrollment";
CREATE TRIGGER "trg_student_enrollment_high_school_grade"
  BEFORE INSERT OR UPDATE OF "grade_id" ON "student_enrollment"
  FOR EACH ROW EXECUTE FUNCTION "fn_enforce_high_school_grade"();

DROP TRIGGER IF EXISTS "trg_application_high_school_grade" ON "application";
CREATE TRIGGER "trg_application_high_school_grade"
  BEFORE INSERT OR UPDATE OF "target_grade_id" ON "application"
  FOR EACH ROW EXECUTE FUNCTION "fn_enforce_high_school_grade"();

-- 2. Previous-school reference list --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "school_reference" (
    "id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "name_key" VARCHAR(200) NOT NULL,
    "level" VARCHAR(20) NOT NULL,
    "subcity" VARCHAR(80),
    "city" VARCHAR(80),
    "ownership" VARCHAR(40),
    "source" VARCHAR(200),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_user_id" UUID,
    "updated_by_user_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "school_reference_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
  ALTER TABLE "school_reference" ADD CONSTRAINT "school_reference_level_chk"
    CHECK ("level" IN ('PRIMARY', 'SECONDARY'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "uq_school_reference_level_name" ON "school_reference"("level", "name_key");
CREATE INDEX IF NOT EXISTS "school_reference_level_is_active_name_idx" ON "school_reference"("level", "is_active", "name");

ALTER TABLE "application" ADD COLUMN IF NOT EXISTS "previous_school_reference_id" UUID;
ALTER TABLE "application" ADD COLUMN IF NOT EXISTS "previous_school_unlisted" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS "application_previous_school_unlisted_created_at_idx"
  ON "application"("previous_school_unlisted", "created_at");

DO $$ BEGIN
  ALTER TABLE "application" ADD CONSTRAINT "application_previous_school_reference_id_fkey"
    FOREIGN KEY ("previous_school_reference_id") REFERENCES "school_reference"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3. Guardian ID document -----------------------------------------------------------------------------
ALTER TABLE "guardian" ADD COLUMN IF NOT EXISTS "id_document_file_id" UUID;
