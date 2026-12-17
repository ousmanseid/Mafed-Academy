-- Preliminary results: a student may question a mark the teacher has saved before it becomes official.
-- Additive only: one new table. No existing row is changed.
CREATE TABLE IF NOT EXISTS "result_complaint" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "student_enrollment_id" UUID NOT NULL,
  "examination_id" UUID NOT NULL,
  "subject_id" UUID NOT NULL,
  "section_id" UUID,
  "assessment_component_id" UUID,
  "submitted_by_user_id" UUID NOT NULL,
  "description" TEXT NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'Open',
  "score_at_submission" DECIMAL(6,2),
  "corrected_score" DECIMAL(6,2),
  "response" TEXT,
  "reviewed_by_user_id" UUID,
  "reviewed_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "result_complaint_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "result_complaint_enrollment_fkey" FOREIGN KEY ("student_enrollment_id") REFERENCES "student_enrollment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "result_complaint_examination_fkey" FOREIGN KEY ("examination_id") REFERENCES "examination"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "result_complaint_subject_fkey" FOREIGN KEY ("subject_id") REFERENCES "subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "result_complaint_component_fkey" FOREIGN KEY ("assessment_component_id") REFERENCES "assessment_component"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "result_complaint_status_check" CHECK ("status" IN ('Open', 'Corrected', 'Rejected', 'Withdrawn'))
);
CREATE INDEX IF NOT EXISTS "result_complaint_enrollment_idx" ON "result_complaint" ("student_enrollment_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "result_complaint_sheet_idx" ON "result_complaint" ("examination_id", "section_id", "subject_id", "status");
-- One open complaint per student and mark (or per course when no component is named).
CREATE UNIQUE INDEX IF NOT EXISTS "result_complaint_one_open_key"
  ON "result_complaint" ("student_enrollment_id", "examination_id", "subject_id", COALESCE("assessment_component_id", '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE "status" = 'Open';
