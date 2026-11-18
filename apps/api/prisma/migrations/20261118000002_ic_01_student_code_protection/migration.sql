-- ==============================================================================
-- Migration: IC-01 Student Code Protection & Monotonic Sequence
-- Requirement: BR-002, TC-020, TC-086
-- ==============================================================================

CREATE SEQUENCE IF NOT EXISTS student_code_seq START WITH 1001 INCREMENT BY 1;

CREATE OR REPLACE FUNCTION trg_ic_01_student_code_protection()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.student_code IS DISTINCT FROM NEW.student_code THEN
      RAISE EXCEPTION 'IC-01: Permanent student_code cannot be mutated once assigned.'
        USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'IC-01 / SC-29: Student records cannot be deleted; lifecycle transitions must be used.'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ic_01_student_protect ON student;
CREATE TRIGGER trg_ic_01_student_protect
BEFORE UPDATE OR DELETE ON student
FOR EACH ROW
EXECUTE FUNCTION trg_ic_01_student_code_protection();
