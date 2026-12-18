-- Finance invoice lists are ordered by issued_at across every status; (status, issued_at) cannot serve that.
CREATE INDEX IF NOT EXISTS "invoice_issued_at_idx" ON "invoice"("issued_at");
