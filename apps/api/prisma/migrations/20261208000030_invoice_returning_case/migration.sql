-- A returning student's re-enrollment fees are invoiced before the new academic-year enrollment exists
-- (Finance clearance comes before Registrar confirmation, WF-03). The invoice is tied to the returning
-- case until the Registrar confirms; it is then also linked to the new enrollment. Additive and nullable:
-- existing invoices are unchanged. RESTRICT: financial history is never deleted with a case.
ALTER TABLE "invoice" ADD COLUMN IF NOT EXISTS "returning_case_id" UUID;
CREATE INDEX IF NOT EXISTS "invoice_returning_case_id_idx" ON "invoice"("returning_case_id");
DO $$ BEGIN
  ALTER TABLE "invoice" ADD CONSTRAINT "invoice_returning_case_id_fkey"
    FOREIGN KEY ("returning_case_id") REFERENCES "returning_reenrollment_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
