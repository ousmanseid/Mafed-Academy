CREATE TABLE IF NOT EXISTS "application_subject_mark" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "application_id" UUID NOT NULL REFERENCES "application"("id") ON DELETE CASCADE,
  "subject_name" VARCHAR(120) NOT NULL,
  "marks" DECIMAL(6,2) NOT NULL,
  "max_marks" DECIMAL(6,2),
  "rank" INTEGER,
  "semester" VARCHAR(20) NOT NULL DEFAULT 'Semester 1',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "application_subject_mark_application_subject_semester_key"
    UNIQUE ("application_id", "subject_name", "semester")
);

CREATE TABLE IF NOT EXISTS "application_status_history" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "application_id" UUID NOT NULL REFERENCES "application"("id") ON DELETE CASCADE,
  "from_status" VARCHAR(40),
  "to_status" VARCHAR(40) NOT NULL,
  "actor_user_id" UUID,
  "reason" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "application_status_history_application_id_created_at_idx"
  ON "application_status_history"("application_id", "created_at");

CREATE TABLE IF NOT EXISTS "student_academic_record" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "student_id" UUID NOT NULL REFERENCES "student"("id") ON DELETE RESTRICT,
  "academic_year" VARCHAR(30) NOT NULL,
  "grade" VARCHAR(30) NOT NULL,
  "semester" VARCHAR(20) NOT NULL,
  "subjects_json" JSONB NOT NULL,
  "total_marks" DECIMAL(8,2),
  "average_marks" DECIMAL(6,2),
  "semester_rank" VARCHAR(30),
  "annual_average" DECIMAL(6,2),
  "overall_rank" VARCHAR(30),
  "verified" BOOLEAN NOT NULL DEFAULT FALSE,
  "verified_by" UUID,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "student_academic_record_student_year_grade_semester_key"
    UNIQUE ("student_id", "academic_year", "grade", "semester")
);

CREATE INDEX IF NOT EXISTS "student_academic_record_student_id_academic_year_grade_idx"
  ON "student_academic_record"("student_id", "academic_year", "grade");

CREATE TABLE IF NOT EXISTS "registration_audit" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "student_id" UUID NOT NULL REFERENCES "student"("id") ON DELETE RESTRICT,
  "registered_by_id" UUID NOT NULL,
  "method" VARCHAR(30) NOT NULL,
  "application_id" UUID,
  "details_json" JSONB,
  "registered_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "registration_audit_student_id_registered_at_idx"
  ON "registration_audit"("student_id", "registered_at");
