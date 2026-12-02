-- Additive schema extensions for complete Student Admissions, Registration, Academic Structure,
-- Academic Records (strictly numerical), Course Registrations, Withdrawals, Finance Verification, and Documents.
-- Safe and idempotent across already-initialized PostgreSQL instances.

-- 1. Student withdrawal columns & history table
ALTER TABLE "student"
  ADD COLUMN IF NOT EXISTS "withdrawal_date" DATE,
  ADD COLUMN IF NOT EXISTS "withdrawal_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "withdrawn_by_user_id" UUID;

CREATE TABLE IF NOT EXISTS "student_withdrawal" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "student_id" UUID NOT NULL,
  "academic_year_id" UUID,
  "enrollment_id" UUID,
  "withdrawal_date" DATE NOT NULL,
  "reason" TEXT NOT NULL,
  "recorded_by_user_id" UUID NOT NULL,
  "reactivated_at" TIMESTAMPTZ,
  "reactivated_by_user_id" UUID,
  "reactivation_notes" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "student_withdrawal_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "student_withdrawal_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "student_withdrawal_student_id_withdrawal_date_idx"
  ON "student_withdrawal" ("student_id", "withdrawal_date");

-- 2. Student Academic Records extended metadata (historical & MAFED cohort numerical results)
ALTER TABLE "student_academic_record"
  ADD COLUMN IF NOT EXISTS "academic_year_id" UUID,
  ADD COLUMN IF NOT EXISTS "grade_id" UUID,
  ADD COLUMN IF NOT EXISTS "section_id" UUID,
  ADD COLUMN IF NOT EXISTS "section_name" VARCHAR(60),
  ADD COLUMN IF NOT EXISTS "school_name" VARCHAR(200),
  ADD COLUMN IF NOT EXISTS "source_type" VARCHAR(30) NOT NULL DEFAULT 'MAFED',
  ADD COLUMN IF NOT EXISTS "max_total_marks" DECIMAL(8, 2),
  ADD COLUMN IF NOT EXISTS "annual_total_marks" DECIMAL(8, 2),
  ADD COLUMN IF NOT EXISTS "annual_max_total_marks" DECIMAL(8, 2),
  ADD COLUMN IF NOT EXISTS "promotion_status" VARCHAR(60);

-- 3. Student Course Registrations (per semester subjects assigned to student enrollment)
CREATE TABLE IF NOT EXISTS "course_registration" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "student_id" UUID NOT NULL,
  "student_enrollment_id" UUID NOT NULL,
  "academic_year_id" UUID NOT NULL,
  "grade_id" UUID NOT NULL,
  "section_id" UUID,
  "subject_id" UUID NOT NULL,
  "semester" VARCHAR(20) NOT NULL DEFAULT 'Semester 1',
  "max_marks" DECIMAL(6, 2) NOT NULL DEFAULT 100,
  "status" VARCHAR(30) NOT NULL DEFAULT 'Registered',
  "registered_by_user_id" UUID,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "course_registration_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "course_registration_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "course_registration_student_enrollment_id_fkey" FOREIGN KEY ("student_enrollment_id") REFERENCES "student_enrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "course_registration_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "section"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "course_registration_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "course_registration_enrollment_subject_semester_key" UNIQUE ("student_enrollment_id", "subject_id", "semester")
);

CREATE INDEX IF NOT EXISTS "course_registration_student_id_academic_year_id_idx"
  ON "course_registration" ("student_id", "academic_year_id");

-- 4. Application extensions (separate Finance remarks & linked applicant account)
ALTER TABLE "application"
  ADD COLUMN IF NOT EXISTS "finance_notes" TEXT,
  ADD COLUMN IF NOT EXISTS "applicant_user_id" UUID;

-- 5. Academic structure configurable fields (grades, sections, subjects, semester curricula)
ALTER TABLE "grade"
  ADD COLUMN IF NOT EXISTS "is_active" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "section"
  ADD COLUMN IF NOT EXISTS "is_active" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "subject"
  ADD COLUMN IF NOT EXISTS "description" TEXT,
  ADD COLUMN IF NOT EXISTS "prerequisite_subject_id" UUID;

ALTER TABLE "curriculum"
  ADD COLUMN IF NOT EXISTS "section_id" UUID,
  ADD COLUMN IF NOT EXISTS "semester" VARCHAR(30) NOT NULL DEFAULT 'Both',
  ADD COLUMN IF NOT EXISTS "max_marks" DECIMAL(6, 2) NOT NULL DEFAULT 100;

-- Replace old curriculum uniqueness to allow Semester 1 vs Semester 2 subject offerings
ALTER TABLE "curriculum"
  DROP CONSTRAINT IF EXISTS "curriculum_academic_year_id_grade_id_stream_id_subject_id_key";
DROP INDEX IF EXISTS "curriculum_academic_year_id_grade_id_stream_id_subject_id_key";

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'curriculum_academic_year_id_grade_id_stream_id_subject_id_semester_key'
  ) THEN
    ALTER TABLE "curriculum"
      ADD CONSTRAINT "curriculum_academic_year_id_grade_id_stream_id_subject_id_semester_key"
      UNIQUE ("academic_year_id", "grade_id", "stream_id", "subject_id", "semester");
  END IF;
END $$;

-- 6. Payment verification timestamps, notes & rejection reason
ALTER TABLE "payment"
  ADD COLUMN IF NOT EXISTS "verified_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "notes" TEXT,
  ADD COLUMN IF NOT EXISTS "rejected_reason" TEXT;
