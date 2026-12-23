-- Manual rollback of the structural parts of migration.sql. Deleted data (seat rows, ACT-16 role assignments,
-- entrance scores) is restorable only from a pg_dump taken before applying migration.sql.
DROP TABLE IF EXISTS "assessment_entry_window";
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
INSERT INTO "role" (id, code, name) VALUES (gen_random_uuid(), 'ACT-16', 'Auditor & Inspector') ON CONFLICT (code) DO NOTHING;
