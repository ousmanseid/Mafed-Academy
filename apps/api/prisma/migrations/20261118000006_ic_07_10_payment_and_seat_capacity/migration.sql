-- ==============================================================================
-- Migration: IC-07 Unique Payment Provider Ref & IC-10 Seat Capacity Ceiling
-- Requirement: BR-007, BR-009, IC-07, IC-10, T-23, TC-044
-- ==============================================================================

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
