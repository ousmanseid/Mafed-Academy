-- Academic workflow integrity (2026-12-16). Additive only: no data is deleted.

-- 1) Grade 8 Ministry examination = ONE score out of 100 (not per-subject marks).
ALTER TABLE "student_academic_record" ADD COLUMN IF NOT EXISTS "ministry_score" DECIMAL(5,2);
ALTER TABLE "student_academic_record" ADD COLUMN IF NOT EXISTS "ministry_max_score" DECIMAL(5,2);

-- Older duplicate Ministry records (same student) are kept but marked superseded, newest first wins.
WITH ranked AS (
  SELECT id, row_number() OVER (PARTITION BY student_id ORDER BY updated_at DESC, created_at DESC, id) AS rn
  FROM "student_academic_record"
  WHERE source_type = 'MinistryExam'
)
UPDATE "student_academic_record" r
SET source_type = 'SupersededMinistryExam',
    semester = 'Superseded ' || substr(r.id::text, 1, 8)
FROM ranked
WHERE ranked.id = r.id AND ranked.rn > 1;

-- At most one Grade 8 Ministry examination record per student.
CREATE UNIQUE INDEX IF NOT EXISTS "student_academic_record_one_ministry_per_student"
  ON "student_academic_record" ("student_id")
  WHERE source_type = 'MinistryExam';

-- 2) One open version of a mark sheet per examination × section × subject (returned versions are history).
CREATE UNIQUE INDEX IF NOT EXISTS "mark_submission_one_open_version"
  ON "mark_submission" ("examination_id", "section_id", "subject_id")
  WHERE status <> 'ReturnedToTeacher';

-- 3) No duplicate assessment component (same name) for one subject of one examination.
CREATE UNIQUE INDEX IF NOT EXISTS "assessment_component_exam_subject_name_key"
  ON "assessment_component" ("examination_id", "subject_id", lower("name"));

-- Official curriculum naming: the mother-tongue course.
UPDATE "subject" SET "name" = 'Amharic (or regional mother tongue)'
WHERE "code" = 'MTL' AND "name" IN ('Amharic (Mother Tongue)', 'Mother Tongue / National Language', 'Amharic', 'Mother Tongue');

-- Grade 11-12 Social Science Agriculture is "offered in select schools": the offering exists in every open
-- year so the Registrar can switch it on, but starts inactive (no student is registered for it by default).
INSERT INTO "curriculum" ("id", "academic_year_id", "grade_id", "stream_id", "subject_id", "semester", "weekly_periods", "passing_mark", "max_marks", "is_active")
SELECT gen_random_uuid(), ay."id", g."id", st."id", sub."id", 'Both', 2, 50, 100, false
FROM "academic_year" ay
JOIN "grade" g ON g."grade_number" IN (11, 12) AND g."is_active" = true
JOIN "stream" st ON st."code" = 'SOCIAL_SCIENCE'
JOIN "subject" sub ON sub."code" = 'AGRI'
WHERE ay."status" <> 'Closed'
  AND NOT EXISTS (
    SELECT 1 FROM "curriculum" x
    WHERE x."academic_year_id" = ay."id" AND x."grade_id" = g."id" AND x."subject_id" = sub."id"
      AND x."stream_id" = st."id" AND x."section_id" IS NULL
  );
