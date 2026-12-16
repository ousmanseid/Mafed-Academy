-- Head of Grade timetables: one authoritative timetable per (academic year, term, grade).
-- Additive only: nullable columns and one index. Existing (school-wide) timetables keep grade_id NULL.
ALTER TABLE "timetable" ADD COLUMN IF NOT EXISTS "grade_id" UUID;
ALTER TABLE "timetable" ADD COLUMN IF NOT EXISTS "created_by_user_id" UUID;
ALTER TABLE "timetable" ADD COLUMN IF NOT EXISTS "published_by_user_id" UUID;
ALTER TABLE "timetable" ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS "timetable_academic_year_id_term_id_grade_id_status_idx"
  ON "timetable" ("academic_year_id", "term_id", "grade_id", "status");

-- Cross-timetable clash checks look up a teacher's / room's slots by day.
CREATE INDEX IF NOT EXISTS "timetable_slot_classroom_id_day_of_week_idx"
  ON "timetable_slot" ("classroom_id", "day_of_week");
