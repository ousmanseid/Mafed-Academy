-- Stage 2: Teacher Lesson Plans, Pastoral Notes, House Records, and Academic Probation Cases
-- Safe additive migration only; preserves all existing tables and constraints.

CREATE TABLE IF NOT EXISTS "lesson_plan" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "teacher_assignment_id" UUID NOT NULL,
  "term_id" UUID NOT NULL,
  "week_number" INTEGER NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "objectives" TEXT NOT NULL,
  "materials_summary" TEXT,
  "document_file_id" UUID,
  "status" VARCHAR(30) NOT NULL DEFAULT 'Draft',
  "reviewed_by_user_id" UUID,
  "review_comment" TEXT,
  "reviewed_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "lesson_plan_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "lesson_plan_teacher_assignment_id_fkey"
    FOREIGN KEY ("teacher_assignment_id") REFERENCES "teacher_assignment"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "lesson_plan_teacher_assignment_id_status_idx"
  ON "lesson_plan"("teacher_assignment_id", "status");

CREATE TABLE IF NOT EXISTS "teacher_pastoral_note" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "student_enrollment_id" UUID NOT NULL,
  "teacher_employee_id" UUID NOT NULL,
  "note_type" VARCHAR(30) NOT NULL DEFAULT 'Pastoral',
  "summary" TEXT NOT NULL,
  "is_confidential" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "teacher_pastoral_note_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "teacher_pastoral_note_student_enrollment_id_created_at_idx"
  ON "teacher_pastoral_note"("student_enrollment_id", "created_at");

CREATE INDEX IF NOT EXISTS "teacher_pastoral_note_teacher_employee_id_created_at_idx"
  ON "teacher_pastoral_note"("teacher_employee_id", "created_at");

CREATE TABLE IF NOT EXISTS "house_record" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "grade_id" UUID NOT NULL,
  "section_id" UUID,
  "student_id" UUID,
  "house_name" VARCHAR(80) NOT NULL,
  "category" VARCHAR(40) NOT NULL DEFAULT 'Conduct',
  "points" INTEGER NOT NULL DEFAULT 0,
  "prefect_title" VARCHAR(80),
  "reason" TEXT NOT NULL,
  "awarded_by_user_id" UUID NOT NULL,
  "awarded_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "house_record_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "house_record_grade_id_house_name_idx"
  ON "house_record"("grade_id", "house_name");

CREATE TABLE IF NOT EXISTS "academic_probation_case" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "student_enrollment_id" UUID NOT NULL,
  "grade_id" UUID NOT NULL,
  "academic_year_id" UUID NOT NULL,
  "trigger_reason" TEXT NOT NULL,
  "average_score" DECIMAL(6, 2),
  "absence_percent" DECIMAL(5, 2),
  "status" VARCHAR(30) NOT NULL DEFAULT 'Active',
  "intervention_plan" TEXT NOT NULL,
  "assigned_by_user_id" UUID NOT NULL,
  "reviewed_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "academic_probation_case_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "academic_probation_case_grade_id_status_idx"
  ON "academic_probation_case"("grade_id", "status");

CREATE INDEX IF NOT EXISTS "academic_probation_case_student_enrollment_id_idx"
  ON "academic_probation_case"("student_enrollment_id");
