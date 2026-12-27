-- One academic result register per grade and academic year.
--
-- Until now "the Grade 9 results of 2026-2027" existed only as a calculation over separate tables. This adds the
-- register itself and ties every enrollment, examination and annual decision to it with a composite foreign key on
-- the (academic_year_id, grade_id) columns those tables already have. No column is copied, no row is changed or
-- removed: published marks reach their register through result_publication -> examination.
--
-- Previous-school records (student_academic_record) are deliberately not linked: they are not marks earned here.
SET LOCAL lock_timeout = '10s';

CREATE TABLE "academic_result_register" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "academic_year_id" UUID NOT NULL,
  "grade_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "academic_result_register_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "academic_result_register_academic_year_id_fkey" FOREIGN KEY ("academic_year_id") REFERENCES "academic_year"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "academic_result_register_grade_id_fkey" FOREIGN KEY ("grade_id") REFERENCES "grade"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "academic_result_register_academic_year_id_grade_id_key" ON "academic_result_register"("academic_year_id", "grade_id");
CREATE INDEX "academic_result_register_created_at_idx" ON "academic_result_register"("created_at");

-- Existing registers, dated from the first thing recorded in them.
INSERT INTO "academic_result_register" ("academic_year_id", "grade_id", "created_at")
SELECT x.academic_year_id, x.grade_id, MIN(x.at)
FROM (
  SELECT academic_year_id, grade_id, enrolled_at AS at FROM "student_enrollment"
  UNION ALL SELECT academic_year_id, grade_id, created_at FROM "examination"
  UNION ALL SELECT academic_year_id, grade_id, created_at FROM "annual_academic_decision"
) x
GROUP BY x.academic_year_id, x.grade_id;

-- The first enrollment, examination or decision of a grade and year opens its register.
CREATE FUNCTION open_academic_result_register() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO academic_result_register (academic_year_id, grade_id)
  VALUES (NEW.academic_year_id, NEW.grade_id)
  ON CONFLICT (academic_year_id, grade_id) DO NOTHING;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_open_register_enrollment BEFORE INSERT OR UPDATE OF academic_year_id, grade_id ON "student_enrollment"
  FOR EACH ROW EXECUTE FUNCTION open_academic_result_register();
CREATE TRIGGER trg_open_register_examination BEFORE INSERT OR UPDATE OF academic_year_id, grade_id ON "examination"
  FOR EACH ROW EXECUTE FUNCTION open_academic_result_register();
CREATE TRIGGER trg_open_register_decision BEFORE INSERT OR UPDATE OF academic_year_id, grade_id ON "annual_academic_decision"
  FOR EACH ROW EXECUTE FUNCTION open_academic_result_register();

ALTER TABLE "student_enrollment" ADD CONSTRAINT "student_enrollment_academic_year_id_grade_id_fkey"
  FOREIGN KEY ("academic_year_id", "grade_id") REFERENCES "academic_result_register"("academic_year_id", "grade_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "examination" ADD CONSTRAINT "examination_academic_year_id_grade_id_fkey"
  FOREIGN KEY ("academic_year_id", "grade_id") REFERENCES "academic_result_register"("academic_year_id", "grade_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "annual_academic_decision" ADD CONSTRAINT "annual_academic_decision_academic_year_id_grade_id_fkey"
  FOREIGN KEY ("academic_year_id", "grade_id") REFERENCES "academic_result_register"("academic_year_id", "grade_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Passing rule: English below the pass mark is now a fail, like Mathematics. Decisions already calculated as a
-- pass with English below the mark are corrected, unless the Registrar has already acted on them.
UPDATE "annual_academic_decision"
SET "decision_outcome" = 'Fail', "status" = 'Failed', "progression_status" = 'EligibleForRepeating', "updated_at" = CURRENT_TIMESTAMP
WHERE "english_passed" = FALSE AND "decision_outcome" = 'Pass' AND "status" = 'Passed' AND "progression_enrollment_id" IS NULL;
