-- ==============================================================================
-- Migration: IC-08 and IC-09 Payment and Monthly Obligation Allocation Caps
-- Requirement: BR-007, IC-08, IC-09, T-23, TC-049, TC-078
-- ==============================================================================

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

  IF (v_allocated_payment_total + NEW.amount) > v_payment_amount THEN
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

  IF (v_allocated_obligation_total + NEW.amount) > v_obligation_due THEN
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
