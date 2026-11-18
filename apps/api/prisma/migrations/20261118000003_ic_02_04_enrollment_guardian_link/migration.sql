-- ==============================================================================
-- Migration: IC-02, IC-03, IC-04 Enrollment and Guardian Link Integrity
-- Requirement: BR-004, BR-013, BR-014, IC-02, IC-03, IC-04, TC-018, TC-021, TC-023
-- ==============================================================================

-- IC-04: Category access permissions require Verified status
ALTER TABLE parent_student_link
  DROP CONSTRAINT IF EXISTS chk_ic_04_verified_access_flags;

ALTER TABLE parent_student_link
  ADD CONSTRAINT chk_ic_04_verified_access_flags
  CHECK (
    verification_status = 'Verified'
    OR (academic_access = FALSE AND financial_access = FALSE AND notification_access = FALSE)
  );

CREATE OR REPLACE FUNCTION trg_ic_04_guardian_link_verification()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.verification_status <> 'Verified' THEN
    IF NEW.academic_access = TRUE OR NEW.financial_access = TRUE OR NEW.notification_access = TRUE THEN
      RAISE EXCEPTION 'IC-04: Guardian access flags (academic, financial, notification) require Verified status.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ic_04_link_check ON parent_student_link;
CREATE TRIGGER trg_ic_04_link_check
BEFORE INSERT OR UPDATE ON parent_student_link
FOR EACH ROW
EXECUTE FUNCTION trg_ic_04_guardian_link_verification();
