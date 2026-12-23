-- Additive migration for official Annual Academic Decision (Pass/Fail/Promotion/Repeating)
-- and Supplementary Examination tracking. Safe and additive only; preserves all existing records.

CREATE TABLE IF NOT EXISTS "annual_academic_decision" (
  "id"                        UUID          NOT NULL DEFAULT gen_random_uuid(),
  "student_enrollment_id"     UUID          NOT NULL,
  "student_id"                UUID          NOT NULL,
  "academic_year_id"          UUID          NOT NULL,
  "grade_id"                  UUID          NOT NULL,
  "section_id"                UUID,
  "status"                    VARCHAR(40)   NOT NULL DEFAULT 'Pending',
  "decision_outcome"          VARCHAR(20)   NOT NULL DEFAULT 'Pending',
  "progression_status"        VARCHAR(30)   NOT NULL DEFAULT 'None',
  "math_subject_id"           UUID,
  "math_annual_average"       DECIMAL(6,2),
  "math_passed"               BOOLEAN,
  "english_subject_id"        UUID,
  "english_annual_average"    DECIMAL(6,2),
  "english_passed"            BOOLEAN,
  "overall_annual_average"    DECIMAL(6,2),
  "overall_passed"            BOOLEAN,
  "passing_threshold_used"    DECIMAL(5,2)  NOT NULL DEFAULT 50,
  "supplementary_applied"     BOOLEAN       NOT NULL DEFAULT false,
  "failed_subject_ids_json"   JSONB,
  "calculation_details_json"  JSONB,
  "publication_versions_json" JSONB,
  "blocking_reasons_json"     JSONB,
  "evaluated_at"              TIMESTAMPTZ,
  "evaluated_by_user_id"      UUID,
  "progression_enrollment_id" UUID,
  "target_academic_year_id"   UUID,
  "target_grade_id"           UUID,
  "target_section_id"         UUID,
  "progressed_by_user_id"     UUID,
  "progressed_at"             TIMESTAMPTZ,
  "progression_notes"         TEXT,
  "created_at"                TIMESTAMPTZ   NOT NULL DEFAULT now(),
  "updated_at"                TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT "annual_academic_decision_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "annual_academic_decision_student_enrollment_id_key" UNIQUE ("student_enrollment_id"),
  CONSTRAINT "annual_academic_decision_progression_enrollment_id_key" UNIQUE ("progression_enrollment_id"),
  CONSTRAINT "annual_academic_decision_student_enrollment_fkey"
    FOREIGN KEY ("student_enrollment_id") REFERENCES "student_enrollment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "annual_academic_decision_progression_enrollment_fkey"
    FOREIGN KEY ("progression_enrollment_id") REFERENCES "student_enrollment"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "annual_academic_decision_student_fkey"
    FOREIGN KEY ("student_id") REFERENCES "student"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "annual_academic_decision_academic_year_fkey"
    FOREIGN KEY ("academic_year_id") REFERENCES "academic_year"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "annual_academic_decision_grade_fkey"
    FOREIGN KEY ("grade_id") REFERENCES "grade"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "annual_academic_decision_status_check"
    CHECK ("status" IN ('Pending', 'Passed', 'Failed', 'SupplementaryEligible', 'SupplementaryPending', 'Promoted', 'Repeating', 'Graduated')),
  CONSTRAINT "annual_academic_decision_outcome_check"
    CHECK ("decision_outcome" IN ('Pending', 'Pass', 'Fail'))
);

CREATE INDEX IF NOT EXISTS "annual_academic_decision_year_grade_status_idx"
  ON "annual_academic_decision" ("academic_year_id", "grade_id", "status");
CREATE INDEX IF NOT EXISTS "annual_academic_decision_student_year_idx"
  ON "annual_academic_decision" ("student_id", "academic_year_id");
CREATE INDEX IF NOT EXISTS "annual_academic_decision_progression_year_idx"
  ON "annual_academic_decision" ("progression_status", "academic_year_id");

CREATE TABLE IF NOT EXISTS "supplementary_exam_record" (
  "id"                          UUID          NOT NULL DEFAULT gen_random_uuid(),
  "annual_decision_id"          UUID          NOT NULL,
  "student_enrollment_id"       UUID          NOT NULL,
  "student_id"                  UUID          NOT NULL,
  "academic_year_id"            UUID          NOT NULL,
  "grade_id"                    UUID          NOT NULL,
  "subject_id"                  UUID          NOT NULL,
  "attempt_no"                  INT           NOT NULL DEFAULT 1,
  "status"                      VARCHAR(30)   NOT NULL DEFAULT 'Authorized',
  "original_annual_average"     DECIMAL(6,2)  NOT NULL,
  "supplementary_score"         DECIMAL(6,2),
  "max_marks"                   DECIMAL(6,2)  NOT NULL DEFAULT 100,
  "passing_mark_required"       DECIMAL(6,2),
  "policy_config_snapshot_json" JSONB,
  "exam_date"                   DATE,
  "remarks"                     TEXT,
  "authorized_by_user_id"       UUID          NOT NULL,
  "authorized_at"               TIMESTAMPTZ   NOT NULL DEFAULT now(),
  "graded_by_user_id"           UUID,
  "graded_at"                   TIMESTAMPTZ,
  "recalculated_at"             TIMESTAMPTZ,
  "created_at"                  TIMESTAMPTZ   NOT NULL DEFAULT now(),
  "updated_at"                  TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT "supplementary_exam_record_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "supp_exam_enrollment_subject_attempt_key"
    UNIQUE ("student_enrollment_id", "subject_id", "attempt_no"),
  CONSTRAINT "supplementary_exam_decision_fkey"
    FOREIGN KEY ("annual_decision_id") REFERENCES "annual_academic_decision"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "supplementary_exam_enrollment_fkey"
    FOREIGN KEY ("student_enrollment_id") REFERENCES "student_enrollment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "supplementary_exam_student_fkey"
    FOREIGN KEY ("student_id") REFERENCES "student"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "supplementary_exam_year_fkey"
    FOREIGN KEY ("academic_year_id") REFERENCES "academic_year"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "supplementary_exam_grade_fkey"
    FOREIGN KEY ("grade_id") REFERENCES "grade"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "supplementary_exam_subject_fkey"
    FOREIGN KEY ("subject_id") REFERENCES "subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "supplementary_exam_status_check"
    CHECK ("status" IN ('Authorized', 'Scheduled', 'Completed', 'Passed', 'Failed', 'Cancelled'))
);

CREATE INDEX IF NOT EXISTS "supplementary_exam_decision_status_idx"
  ON "supplementary_exam_record" ("annual_decision_id", "status");
CREATE INDEX IF NOT EXISTS "supplementary_exam_year_grade_status_idx"
  ON "supplementary_exam_record" ("academic_year_id", "grade_id", "status");
