-- Registrar course management and previous-history rules. Additive only: one new table, two nullable/defaulted
-- columns and a backfill derived from existing curriculum rows. No existing row is deleted or changed in meaning.

-- 1) The grades a subject is taught in.
CREATE TABLE IF NOT EXISTS "subject_grade" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "subject_id" UUID NOT NULL,
  "grade_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "subject_grade_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "subject_grade_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subject"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "subject_grade_grade_id_fkey" FOREIGN KEY ("grade_id") REFERENCES "grade"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "subject_grade_subject_id_grade_id_key" ON "subject_grade" ("subject_id", "grade_id");
CREATE INDEX IF NOT EXISTS "subject_grade_grade_id_idx" ON "subject_grade" ("grade_id");

-- Existing subjects keep every grade they are already offered in (any year, active or not).
INSERT INTO "subject_grade" ("subject_id", "grade_id")
SELECT DISTINCT c."subject_id", c."grade_id" FROM "curriculum" c
ON CONFLICT ("subject_id", "grade_id") DO NOTHING;

-- 2) Registrar's course arrangement order per grade (drag and drop).
ALTER TABLE "curriculum" ADD COLUMN IF NOT EXISTS "display_order" INTEGER NOT NULL DEFAULT 0;
WITH ordered AS (
  SELECT c."id",
         ROW_NUMBER() OVER (
           PARTITION BY c."academic_year_id", c."grade_id", c."stream_id", c."section_id"
           ORDER BY s."name", c."id"
         ) AS rn
    FROM "curriculum" c
    JOIN "subject" s ON s."id" = c."subject_id"
)
UPDATE "curriculum" c SET "display_order" = ordered.rn FROM ordered WHERE ordered."id" = c."id" AND c."display_order" = 0;

-- 3) Semester in which the student joined (1 or 2); NULL = derived from the enrollment date.
ALTER TABLE "student_enrollment" ADD COLUMN IF NOT EXISTS "admission_semester" SMALLINT;
DO $$ BEGIN
  ALTER TABLE "student_enrollment" ADD CONSTRAINT "student_enrollment_admission_semester_check"
    CHECK ("admission_semester" IS NULL OR "admission_semester" IN (1, 2));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
