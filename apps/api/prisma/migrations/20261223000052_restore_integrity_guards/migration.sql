-- Restores the IC-01 to IC-14 integrity guards of migrations 20261118000002 to 20261118000010.
-- Some databases record those migrations as applied but do not have the guards, so `migrate deploy` never adds
-- them back. Safe to run where they already exist: everything is replaced by the same definition.
--
-- Triggers check only rows written from now on. The three CHECK constraints also check existing rows: if one is
-- broken the whole migration stops and changes nothing (run scripts/integrity-guards-precheck.sql first).
--
-- One difference from the originals: the allocation guard (IC-08/IC-09) lets a negative row through. It is a refund
-- or correction that lowers the total, and must stay possible on a payment that was allocated too much before.

-- Do not hold up the running app: give up instead of queueing behind a long transaction.
SET LOCAL lock_timeout = '10s';

-- IC-01 Permanent student codes; students are never deleted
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

-- IC-04 Guardian access needs a verified link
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

-- IC-05 No approval of your own marks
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

-- IC-06 Published results never change
CREATE OR REPLACE FUNCTION trg_ic_06_published_result_immutable()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'IC-06: Published academic results are immutable. Use formal CorrectionRequest workflow (WF-16) for version N+1.'
      USING ERRCODE = 'P0001';
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'IC-06: Published academic results can never be deleted.'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ic_06_immutable_results ON published_result;
CREATE TRIGGER trg_ic_06_immutable_results
BEFORE UPDATE OR DELETE ON published_result
FOR EACH ROW
EXECUTE FUNCTION trg_ic_06_published_result_immutable();

-- IC-10 Seat capacity
-- IC-10: Active seat reservations + enrolled seats cannot exceed approved capacity
CREATE OR REPLACE FUNCTION trg_ic_10_seat_capacity_check()
RETURNS TRIGGER AS $$
DECLARE
  v_approved_seats INT;
  v_enrolled_seats INT;
  v_active_reservations INT;
BEGIN
  IF NEW.status = 'Active' THEN
    -- Pessimistic row-lock on seat_capacity to prevent race conditions (T-23)
    SELECT approved_seats, enrolled_seats
    INTO v_approved_seats, v_enrolled_seats
    FROM seat_capacity
    WHERE id = NEW.seat_capacity_id
    FOR UPDATE;

    SELECT COUNT(*)
    INTO v_active_reservations
    FROM seat_reservation
    WHERE seat_capacity_id = NEW.seat_capacity_id
      AND status = 'Active'
      AND id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::UUID);

    IF (v_active_reservations + v_enrolled_seats + 1) > v_approved_seats THEN
      RAISE EXCEPTION 'IC-10: Seat capacity ceiling exceeded for this campaign/grade/stream (approved: %, current: %).'
        , v_approved_seats, (v_active_reservations + v_enrolled_seats)
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ic_10_seat_lock ON seat_reservation;
CREATE TRIGGER trg_ic_10_seat_lock
BEFORE INSERT OR UPDATE ON seat_reservation
FOR EACH ROW
EXECUTE FUNCTION trg_ic_10_seat_capacity_check();

-- IC-08/IC-09 Allocations stay within the payment and the fee
CREATE OR REPLACE FUNCTION trg_ic_08_09_allocation_limits()
RETURNS TRIGGER AS $$
DECLARE
  v_payment_amount NUMERIC(12,2);
  v_allocated_payment_total NUMERIC(12,2);
  v_obligation_due NUMERIC(12,2);
  v_allocated_obligation_total NUMERIC(12,2);
BEGIN
  -- IC-08: Check Payment Total Ceiling
  SELECT amount INTO v_payment_amount
  FROM payment
  WHERE id = NEW.payment_id
  FOR UPDATE;

  SELECT COALESCE(SUM(amount), 0) INTO v_allocated_payment_total
  FROM payment_allocation
  WHERE payment_id = NEW.payment_id
    AND id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::UUID);

  IF NEW.amount > 0 AND (v_allocated_payment_total + NEW.amount) > v_payment_amount THEN
    RAISE EXCEPTION 'IC-08: Allocation amount exceeds available verified payment balance (payment total: %, allocated: %, requested: %).'
      , v_payment_amount, v_allocated_payment_total, NEW.amount
      USING ERRCODE = 'P0001';
  END IF;

  -- IC-09: Check Monthly Obligation Due Ceiling
  SELECT amount_due INTO v_obligation_due
  FROM monthly_obligation
  WHERE id = NEW.obligation_id
  FOR UPDATE;

  SELECT COALESCE(SUM(amount), 0) INTO v_allocated_obligation_total
  FROM payment_allocation
  WHERE obligation_id = NEW.obligation_id
    AND id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::UUID);

  IF NEW.amount > 0 AND (v_allocated_obligation_total + NEW.amount) > v_obligation_due THEN
    RAISE EXCEPTION 'IC-09: Allocation amount exceeds monthly obligation due balance (amount due: %, already allocated: %, requested: %).'
      , v_obligation_due, v_allocated_obligation_total, NEW.amount
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ic_08_09_alloc_check ON payment_allocation;
CREATE TRIGGER trg_ic_08_09_alloc_check
BEFORE INSERT OR UPDATE ON payment_allocation
FOR EACH ROW
EXECUTE FUNCTION trg_ic_08_09_allocation_limits();

-- IC-11/IC-12 Appointment dates and fee period numbers
-- IC-11: Leadership appointments must have end_date >= start_date
ALTER TABLE appointment
  DROP CONSTRAINT IF EXISTS chk_ic_11_appointment_dates;

ALTER TABLE appointment
  ADD CONSTRAINT chk_ic_11_appointment_dates
  CHECK (end_date >= start_date);

-- IC-12: Monthly obligation period_no must be strictly positive
ALTER TABLE monthly_obligation
  DROP CONSTRAINT IF EXISTS chk_ic_12_positive_period;

ALTER TABLE monthly_obligation
  ADD CONSTRAINT chk_ic_12_positive_period
  CHECK (period_no > 0);

-- IC-13 Receipts only for verified payments
CREATE OR REPLACE FUNCTION trg_ic_13_receipt_verified_gate()
RETURNS TRIGGER AS $$
DECLARE
  v_payment_status VARCHAR(30);
BEGIN
  SELECT status INTO v_payment_status
  FROM payment
  WHERE id = NEW.payment_id;

  IF v_payment_status IS NULL OR v_payment_status NOT IN ('Verified', 'Allocated', 'Receipted') THEN
    RAISE EXCEPTION 'IC-13: Official receipts can only be issued for Verified or Allocated payments (current status: %).'
      , COALESCE(v_payment_status, 'NULL')
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ic_13_receipt_check ON receipt;
CREATE TRIGGER trg_ic_13_receipt_check
BEFORE INSERT ON receipt
FOR EACH ROW
EXECUTE FUNCTION trg_ic_13_receipt_verified_gate();

-- IC-14 Attendance is never deleted; the audit log is append-only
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
