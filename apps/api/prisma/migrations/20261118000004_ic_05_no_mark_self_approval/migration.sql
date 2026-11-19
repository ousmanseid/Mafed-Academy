-- ==============================================================================
-- Migration: IC-05 Separation of Duties — Mark Self-Approval Forbidden
-- Requirement: BR-018, SC-06, IC-05, TC-037
-- ==============================================================================

CREATE OR REPLACE FUNCTION trg_ic_05_no_self_approval()
RETURNS TRIGGER AS $$
DECLARE
  v_submitter_user_id UUID;
BEGIN
  SELECT submitted_by_user_id INTO v_submitter_user_id
  FROM mark_submission
  WHERE id = NEW.mark_submission_id;

  IF v_submitter_user_id IS NOT NULL AND v_submitter_user_id = NEW.approver_user_id THEN
    RAISE EXCEPTION 'IC-05: Separation of duties violation — approver_user_id cannot be the submitter of mark_submission.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ic_05_approval_check ON mark_approval;
CREATE TRIGGER trg_ic_05_approval_check
BEFORE INSERT OR UPDATE ON mark_approval
FOR EACH ROW
EXECUTE FUNCTION trg_ic_05_no_self_approval();
