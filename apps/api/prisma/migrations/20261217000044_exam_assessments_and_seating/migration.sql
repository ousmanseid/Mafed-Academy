-- Examination set-up: which assessments an examination uses, and final-examination hall/seat allocation.
-- Additive only. Every existing examination keeps the established Test + Assignment + Final Examination set.

-- 1) The assessment components an examination requires (comma-separated: test, assignment, final).
ALTER TABLE "examination" ADD COLUMN IF NOT EXISTS "assessment_components" VARCHAR(40) NOT NULL DEFAULT 'test,assignment,final';

-- 2) Final-examination hall and seat of each candidate (only when the Registrar assigns them).
CREATE TABLE IF NOT EXISTS "exam_seat_allocation" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "examination_id" UUID NOT NULL,
  "student_enrollment_id" UUID NOT NULL,
  "classroom_id" UUID,
  "hall_name" VARCHAR(80) NOT NULL,
  "seat_no" VARCHAR(20) NOT NULL,
  "assigned_by_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "exam_seat_allocation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "exam_seat_allocation_examination_fkey" FOREIGN KEY ("examination_id") REFERENCES "examination"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "exam_seat_allocation_enrollment_fkey" FOREIGN KEY ("student_enrollment_id") REFERENCES "student_enrollment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "exam_seat_allocation_classroom_fkey" FOREIGN KEY ("classroom_id") REFERENCES "classroom"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "exam_seat_allocation_candidate_key" ON "exam_seat_allocation" ("examination_id", "student_enrollment_id");
CREATE UNIQUE INDEX IF NOT EXISTS "exam_seat_allocation_seat_key" ON "exam_seat_allocation" ("examination_id", "hall_name", "seat_no");
CREATE INDEX IF NOT EXISTS "exam_seat_allocation_enrollment_idx" ON "exam_seat_allocation" ("student_enrollment_id");
