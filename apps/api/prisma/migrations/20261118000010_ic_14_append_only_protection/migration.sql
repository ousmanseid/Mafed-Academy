-- ==============================================================================
-- Migration: IC-14 Append-Only Protection for Attendance and Audit Logs
-- Requirement: BR-029, SC-21, IC-14, TC-029, TC-066, TC-077, TC-086
-- ==============================================================================

-- 1. Attendance Record: Non-deletion trigger
CREATE OR REPLACE FUNCTION trg_ic_14_attendance_non_deletion()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'IC-14: Official attendance records cannot be deleted. Use attendance_correction (WF-09) to record corrections.'
    USING ERRCODE = 'P0001';
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ic_14_attendance_nodelete ON attendance_record;
CREATE TRIGGER trg_ic_14_attendance_nodelete
BEFORE DELETE ON attendance_record
FOR EACH ROW
EXECUTE FUNCTION trg_ic_14_attendance_non_deletion();

-- 2. Audit Log: Append-only tamper-evident trigger (blocks both UPDATE and DELETE)
CREATE OR REPLACE FUNCTION trg_ic_14_audit_log_append_only()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'IC-14 / SC-21: Audit log records are strictly append-only and cannot be modified.'
      USING ERRCODE = 'P0001';
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'IC-14 / SC-21: Audit log records cannot be deleted under any circumstance.'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ic_14_audit_immutable ON audit_log;
CREATE TRIGGER trg_ic_14_audit_immutable
BEFORE UPDATE OR DELETE ON audit_log
FOR EACH ROW
EXECUTE FUNCTION trg_ic_14_audit_log_append_only();
