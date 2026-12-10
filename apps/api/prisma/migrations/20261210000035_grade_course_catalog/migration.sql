-- Grade course catalog (Registrar): the school's subjects per grade and stream, held in the database.
--   Grades 9 and 10 (no stream): 12 subjects.
--   Grades 11 and 12: Natural Science 7 subjects, Social Science 6 subjects.
-- Additive and repeatable: nothing is inserted twice, no student, enrollment, course registration or result is
-- touched. Curriculum rows of other subjects are deactivated (kept for history), never deleted.

-- 1. Per-grade activation of a subject (the Registrar activates / deactivates it for a grade and year).
ALTER TABLE "curriculum" ADD COLUMN IF NOT EXISTS "is_active" BOOLEAN NOT NULL DEFAULT true;

-- 2. Exact duplicate mappings of a grade without a stream (NULL stream escaped the unique constraint) are
--    configuration copies: keep the oldest of each, remove the copies, then forbid new ones.
DELETE FROM "curriculum" c
USING "curriculum" k
WHERE c."stream_id" IS NULL AND k."stream_id" IS NULL
  AND c."section_id" IS NULL AND k."section_id" IS NULL
  AND c."academic_year_id" = k."academic_year_id"
  AND c."grade_id" = k."grade_id"
  AND c."subject_id" = k."subject_id"
  AND c."semester" = k."semester"
  AND (c."created_at", c."id") > (k."created_at", k."id");

CREATE UNIQUE INDEX IF NOT EXISTS "curriculum_general_grade_subject_unique"
  ON "curriculum" ("academic_year_id", "grade_id", "subject_id", "semester")
  WHERE "stream_id" IS NULL AND "section_id" IS NULL;

-- 3. Departments and subjects of the catalog (existing codes are kept as they are).
INSERT INTO "department" ("id", "code", "name")
SELECT gen_random_uuid(), d.code, d.name
FROM (VALUES
  ('MATH', 'Mathematics Department'),
  ('NAT_SCI', 'Natural Sciences Department'),
  ('SOC_SCI', 'Social Sciences & Humanities'),
  ('LANG', 'Languages Department'),
  ('TECH', 'Information Technology & Vocational'),
  ('HPE', 'Health & Physical Education')
) AS d(code, name)
WHERE NOT EXISTS (SELECT 1 FROM "department" x WHERE x."code" = d.code);

INSERT INTO "subject" ("id", "department_id", "code", "name", "is_active")
SELECT gen_random_uuid(), dep."id", s.code, s.name, true
FROM (VALUES
  ('ENG', 'LANG', 'English'),
  ('MTL', 'LANG', 'Mother Tongue / National Language'),
  ('MATH', 'MATH', 'Mathematics'),
  ('PHYS', 'NAT_SCI', 'Physics'),
  ('CHEM', 'NAT_SCI', 'Chemistry'),
  ('BIO', 'NAT_SCI', 'Biology'),
  ('AGRI', 'NAT_SCI', 'Agriculture'),
  ('GEOG', 'SOC_SCI', 'Geography'),
  ('HIST', 'SOC_SCI', 'History'),
  ('ECON', 'SOC_SCI', 'Economics'),
  ('CITZ', 'SOC_SCI', 'Citizenship Education'),
  ('IT', 'TECH', 'Information Technology (IT)'),
  ('HPE', 'HPE', 'Health and Physical Education (HPE)')
) AS s(code, dept, name)
JOIN "department" dep ON dep."code" = s.dept
WHERE NOT EXISTS (SELECT 1 FROM "subject" x WHERE x."code" = s.code);

-- Catalog subjects are offered: reactivate any that were switched off.
UPDATE "subject" SET "is_active" = true
WHERE "code" IN ('ENG','MTL','MATH','PHYS','CHEM','BIO','AGRI','GEOG','HIST','ECON','CITZ','IT','HPE') AND "is_active" = false;

-- 4. Streams of grades 11 and 12.
INSERT INTO "stream" ("id", "code", "name")
SELECT gen_random_uuid(), s.code, s.name
FROM (VALUES ('NATURAL_SCIENCE', 'Natural Science'), ('SOCIAL_SCIENCE', 'Social Science')) AS s(code, name)
WHERE NOT EXISTS (SELECT 1 FROM "stream" x WHERE x."code" = s.code);

INSERT INTO "stream_grade" ("stream_id", "grade_id")
SELECT st."id", g."id"
FROM "stream" st
JOIN "grade" g ON g."grade_number" IN (11, 12) AND g."is_active" = true
WHERE st."code" IN ('NATURAL_SCIENCE', 'SOCIAL_SCIENCE')
  AND NOT EXISTS (SELECT 1 FROM "stream_grade" x WHERE x."stream_id" = st."id" AND x."grade_id" = g."id");

UPDATE "grade" SET "requires_stream" = true WHERE "grade_number" IN (11, 12) AND "requires_stream" = false;

-- 5. The catalog of every academic year that is not closed (the Registrar applies it to later years).
DROP TABLE IF EXISTS "_catalog";
CREATE TEMP TABLE "_catalog" (grade_number INT, stream_code TEXT, subject_code TEXT, weekly_periods INT);
INSERT INTO "_catalog" VALUES
  (9, NULL, 'ENG', 5), (9, NULL, 'MTL', 3), (9, NULL, 'MATH', 5), (9, NULL, 'PHYS', 3), (9, NULL, 'CHEM', 3), (9, NULL, 'BIO', 3),
  (9, NULL, 'GEOG', 3), (9, NULL, 'HIST', 3), (9, NULL, 'ECON', 2), (9, NULL, 'CITZ', 2), (9, NULL, 'IT', 2), (9, NULL, 'HPE', 2),
  (10, NULL, 'ENG', 5), (10, NULL, 'MTL', 3), (10, NULL, 'MATH', 5), (10, NULL, 'PHYS', 3), (10, NULL, 'CHEM', 3), (10, NULL, 'BIO', 3),
  (10, NULL, 'GEOG', 3), (10, NULL, 'HIST', 3), (10, NULL, 'ECON', 2), (10, NULL, 'CITZ', 2), (10, NULL, 'IT', 2), (10, NULL, 'HPE', 2),
  (11, 'NATURAL_SCIENCE', 'ENG', 5), (11, 'NATURAL_SCIENCE', 'MATH', 5), (11, 'NATURAL_SCIENCE', 'PHYS', 4), (11, 'NATURAL_SCIENCE', 'CHEM', 4),
  (11, 'NATURAL_SCIENCE', 'BIO', 4), (11, 'NATURAL_SCIENCE', 'AGRI', 3), (11, 'NATURAL_SCIENCE', 'IT', 2),
  (11, 'SOCIAL_SCIENCE', 'ENG', 5), (11, 'SOCIAL_SCIENCE', 'MATH', 5), (11, 'SOCIAL_SCIENCE', 'GEOG', 4), (11, 'SOCIAL_SCIENCE', 'HIST', 4),
  (11, 'SOCIAL_SCIENCE', 'ECON', 4), (11, 'SOCIAL_SCIENCE', 'IT', 2),
  (12, 'NATURAL_SCIENCE', 'ENG', 5), (12, 'NATURAL_SCIENCE', 'MATH', 5), (12, 'NATURAL_SCIENCE', 'PHYS', 4), (12, 'NATURAL_SCIENCE', 'CHEM', 4),
  (12, 'NATURAL_SCIENCE', 'BIO', 4), (12, 'NATURAL_SCIENCE', 'AGRI', 3), (12, 'NATURAL_SCIENCE', 'IT', 2),
  (12, 'SOCIAL_SCIENCE', 'ENG', 5), (12, 'SOCIAL_SCIENCE', 'MATH', 5), (12, 'SOCIAL_SCIENCE', 'GEOG', 4), (12, 'SOCIAL_SCIENCE', 'HIST', 4),
  (12, 'SOCIAL_SCIENCE', 'ECON', 4), (12, 'SOCIAL_SCIENCE', 'IT', 2);

-- Catalog subjects not yet mapped for the year, grade and stream (any semester counts as mapped).
INSERT INTO "curriculum" ("id", "academic_year_id", "grade_id", "stream_id", "subject_id", "semester", "weekly_periods", "passing_mark", "max_marks", "is_active")
SELECT gen_random_uuid(), ay."id", g."id", st."id", sub."id", 'Both', c.weekly_periods, 50, 100, true
FROM "_catalog" c
JOIN "academic_year" ay ON ay."status" <> 'Closed'
JOIN "grade" g ON g."grade_number" = c.grade_number AND g."is_active" = true
JOIN "subject" sub ON sub."code" = c.subject_code
LEFT JOIN "stream" st ON st."code" = c.stream_code
WHERE (c.stream_code IS NULL OR st."id" IS NOT NULL)
  AND NOT EXISTS (
    SELECT 1 FROM "curriculum" x
    WHERE x."academic_year_id" = ay."id" AND x."grade_id" = g."id" AND x."subject_id" = sub."id"
      AND x."stream_id" IS NOT DISTINCT FROM st."id" AND x."section_id" IS NULL
  );

-- Catalog subjects already mapped are active.
UPDATE "curriculum" x SET "is_active" = true
FROM "_catalog" c
JOIN "academic_year" ay ON ay."status" <> 'Closed'
JOIN "grade" g ON g."grade_number" = c.grade_number
JOIN "subject" sub ON sub."code" = c.subject_code
LEFT JOIN "stream" st ON st."code" = c.stream_code
WHERE x."academic_year_id" = ay."id" AND x."grade_id" = g."id" AND x."subject_id" = sub."id"
  AND x."stream_id" IS NOT DISTINCT FROM st."id" AND x."is_active" = false;

-- Other subjects mapped to grades 9-12 of those years are deactivated (kept, never deleted).
UPDATE "curriculum" x SET "is_active" = false
FROM "academic_year" ay, "grade" g, "subject" sub
WHERE x."academic_year_id" = ay."id" AND ay."status" <> 'Closed'
  AND x."grade_id" = g."id" AND g."grade_number" BETWEEN 9 AND 12
  AND x."subject_id" = sub."id"
  AND x."is_active" = true
  AND NOT EXISTS (
    SELECT 1 FROM "_catalog" c LEFT JOIN "stream" st ON st."code" = c.stream_code
    WHERE c.grade_number = g."grade_number" AND c.subject_code = sub."code" AND st."id" IS NOT DISTINCT FROM x."stream_id"
  );

DROP TABLE IF EXISTS "_catalog";
