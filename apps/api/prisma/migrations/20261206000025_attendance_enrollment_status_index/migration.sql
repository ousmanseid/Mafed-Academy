-- ==============================================================================
-- Migration: covering index for per-enrollment attendance counts
-- Strictly additive and idempotent. Lets the teacher student list and attendance
-- summaries count present/absent days per enrollment with an index-only scan
-- (measured locally: 281 ms -> 107 ms for half the school's enrollments).
-- ==============================================================================

CREATE INDEX IF NOT EXISTS "attendance_record_student_enrollment_id_status_idx"
  ON "attendance_record" ("student_enrollment_id", "status");
