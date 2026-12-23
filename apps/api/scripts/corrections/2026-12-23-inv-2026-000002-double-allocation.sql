-- One-time correction of INV-2026-000002.
-- On 2026-12-08 its single Chapa payment of 50,000 ETB was allocated twice, 3 seconds apart, so the allocation
-- ledger shows 100,000 ETB. The fee balances, invoice status and receipt RCT-2026-000005 are right.
--
-- Adds one reversing row of -5,000 ETB for each of the 10 months, a payment event and an audit entry. Changes or
-- deletes no existing row. Refuses to run (and changes nothing) unless the data is exactly as described, so it
-- cannot be applied twice. Needs migration 20261223000052, whose allocation guard lets reversals through.
DO $$
DECLARE
  v_invoice UUID;
  v_payment UUID;
  v_status TEXT;
  v_months INT;
  v_ok INT;
  v_ledger NUMERIC;
  v_rows INT;
  v_reason CONSTANT TEXT := 'Chapa payment of INV-2026-000002 was allocated twice on 2026-12-08; the second allocation (50,000 ETB) is reversed. Balances, invoice status and receipt were already correct.';
BEGIN
  SELECT i.id INTO v_invoice FROM invoice i WHERE i.invoice_number = 'INV-2026-000002' AND i.status = 'Paid' AND i.total_amount_etb = 50000;
  IF v_invoice IS NULL THEN RAISE EXCEPTION 'CORRECTION REFUSED: INV-2026-000002 is not a Paid invoice of 50,000 ETB.'; END IF;

  SELECT p.id INTO STRICT v_payment FROM payment p WHERE p.invoice_id = v_invoice AND p.status IN ('Verified', 'Allocated', 'Receipted');
  -- Same lock order as the app: payment, then invoice.
  SELECT p.status INTO v_status FROM payment p WHERE p.id = v_payment AND p.provider = 'chapa' AND p.amount = 50000 FOR UPDATE;
  IF v_status IS NULL THEN RAISE EXCEPTION 'CORRECTION REFUSED: the payment is not the 50,000 ETB Chapa payment.'; END IF;
  PERFORM 1 FROM invoice WHERE id = v_invoice FOR UPDATE;
  IF EXISTS (SELECT 1 FROM refund WHERE payment_id = v_payment) THEN
    RAISE EXCEPTION 'CORRECTION REFUSED: the payment has a refund; work out the correction again.';
  END IF;

  -- Every month: 5,000 due, 5,000 paid, and exactly two rows of 5,000, both from this payment.
  SELECT COUNT(*), COUNT(*) FILTER (WHERE mo.amount_due = 5000 AND mo.amount_allocated = 5000 AND mo.status = 'Paid'
                                      AND l.n = 2 AND l.lowest = 5000 AND l.highest = 5000 AND l.others = 0)
    INTO v_months, v_ok
    FROM monthly_obligation mo
    LEFT JOIN LATERAL (SELECT COUNT(*) n, MIN(pa.amount) lowest, MAX(pa.amount) highest, COUNT(*) FILTER (WHERE pa.payment_id <> v_payment) others
                         FROM payment_allocation pa WHERE pa.obligation_id = mo.id) l ON TRUE
   WHERE mo.invoice_id = v_invoice;
  SELECT SUM(amount) INTO v_ledger FROM payment_allocation WHERE payment_id = v_payment;
  IF v_months <> 10 OR v_ok <> 10 OR v_ledger <> 100000 THEN
    RAISE EXCEPTION 'CORRECTION REFUSED: expected 10 months recorded twice (100,000 ETB); found % months, % of them doubled, % ETB.', v_months, v_ok, v_ledger;
  END IF;

  INSERT INTO payment_allocation (id, payment_id, obligation_id, amount)
  SELECT gen_random_uuid(), v_payment, mo.id, -5000 FROM monthly_obligation mo WHERE mo.invoice_id = v_invoice;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  SELECT SUM(amount) INTO v_ledger FROM payment_allocation WHERE payment_id = v_payment;
  IF v_rows <> 10 OR v_ledger <> 50000 THEN RAISE EXCEPTION 'CORRECTION REFUSED: % rows, ledger % ETB after the reversal.', v_rows, v_ledger; END IF;

  INSERT INTO payment_event (id, payment_id, from_status, to_status, metadata_json)
  VALUES (gen_random_uuid(), v_payment, v_status, v_status,
          jsonb_build_object('step', 'double_allocation_reversal', 'reversedEtb', 50000, 'reason', v_reason));
  INSERT INTO audit_log (id, actor_role, event_category, action, target_entity, target_id, reason, before_redacted, after_redacted)
  VALUES (gen_random_uuid(), 'SYSTEM', 'Payment', 'PAYMENT_ALLOCATION_CORRECTED', 'Payment', v_payment::text, v_reason,
          jsonb_build_object('allocatedEtb', 100000), jsonb_build_object('allocatedEtb', 50000, 'invoiceNumber', 'INV-2026-000002', 'reversedRows', v_rows));
END $$;
