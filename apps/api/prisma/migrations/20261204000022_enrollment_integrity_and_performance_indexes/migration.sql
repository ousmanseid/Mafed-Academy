-- ==============================================================================
-- Migration: Enrollment integrity + query-path indexes
--
-- 1. Additive indexes for hot read paths (teacher rosters / section capacity,
--    student dashboard finance & ID card lookups, mark-entry submission lookup).
-- 2. Idempotent, insert-only backfill of curriculum course registrations for
--    ACTIVE enrollments that have no course registrations at all (students
--    registered before registration was wired to course enrollment). Nothing is
--    updated or deleted; historical / completed enrollments are not touched.
-- ==============================================================================

-- 1. Indexes ---------------------------------------------------------------------

-- Teacher rosters, section headcounts and capacity checks filter by section + status.
CREATE INDEX IF NOT EXISTS "student_enrollment_section_id_status_idx"
  ON "student_enrollment" ("section_id", "status");

-- Student/parent dashboard: invoices and ID cards are fetched by enrollment.
CREATE INDEX IF NOT EXISTS "invoice_student_enrollment_id_idx"
  ON "invoice" ("student_enrollment_id");

CREATE INDEX IF NOT EXISTS "digital_id_card_student_enrollment_id_idx"
  ON "digital_id_card" ("student_enrollment_id");

-- Student/parent dashboard: latest payments per student.
CREATE INDEX IF NOT EXISTS "payment_student_id_created_at_idx"
  ON "payment" ("student_id", "created_at");

-- Mark entry / gradebook: submission lookup per exam + section + subject.
CREATE INDEX IF NOT EXISTS "mark_submission_examination_id_section_id_subject_id_idx"
  ON "mark_submission" ("examination_id", "section_id", "subject_id");

-- 2. Backfill missing course registrations for active enrollments ----------------
-- id / created_at / updated_at are supplied explicitly: databases created with `prisma db push`
-- have no column defaults for client-generated ids (@default(uuid())) or @updatedAt columns.

INSERT INTO "course_registration" (
  "id",
  "student_id",
  "student_enrollment_id",
  "academic_year_id",
  "grade_id",
  "section_id",
  "subject_id",
  "semester",
  "max_marks",
  "status",
  "registered_by_user_id",
  "created_at",
  "updated_at"
)
SELECT DISTINCT ON (e."id", c."subject_id", sem."semester")
  gen_random_uuid(),
  e."student_id",
  e."id",
  e."academic_year_id",
  e."grade_id",
  e."section_id",
  c."subject_id",
  sem."semester",
  c."max_marks",
  'Registered',
  NULL,
  now(),
  now()
FROM "student_enrollment" e
JOIN "grade" g ON g."id" = e."grade_id"
JOIN "curriculum" c
  ON c."academic_year_id" = e."academic_year_id"
 AND c."grade_id" = e."grade_id"
 AND (
       (NOT g."requires_stream" AND c."stream_id" IS NULL)
    OR (g."requires_stream" AND (c."stream_id" IS NULL OR c."stream_id" = e."stream_id"))
     )
 AND (c."section_id" IS NULL OR c."section_id" = e."section_id")
JOIN "subject" s ON s."id" = c."subject_id" AND s."is_active" = TRUE
CROSS JOIN (VALUES ('Semester 1'), ('Semester 2')) AS sem("semester")
WHERE e."status" IN ('Active', 'Repeating')
  AND (
        LOWER(COALESCE(c."semester", 'Both')) IN ('both', 'all', 'annual', '')
     OR c."semester" = sem."semester"
      )
  AND NOT EXISTS (
        SELECT 1 FROM "course_registration" cr WHERE cr."student_enrollment_id" = e."id"
      )
ORDER BY e."id", c."subject_id", sem."semester", c."max_marks" DESC
ON CONFLICT ("student_enrollment_id", "subject_id", "semester") DO NOTHING;
