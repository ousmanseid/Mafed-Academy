-- ==============================================================================
-- Migration: IC-13 Single Receipt per Verified Payment Gate
-- Requirement: BR-007, IC-13, TC-045
-- ==============================================================================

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
