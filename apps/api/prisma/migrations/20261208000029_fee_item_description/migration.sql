-- Fee items get an optional label (e.g. "Science lab", "Grade 9 registration") so several fees of the
-- same category can be told apart on tariffs, invoices and receipts. Additive and nullable: existing rows
-- are unchanged.
ALTER TABLE "fee_item" ADD COLUMN IF NOT EXISTS "description" VARCHAR(120);
