-- Chapa hosted checkout: link each gateway payment attempt to the invoice it pays,
-- record the method Chapa reports (telebirr, cbebirr, ...) and the hosted checkout URL
-- so a retry within the checkout window reuses the same transaction instead of charging twice.
ALTER TABLE "payment" ADD COLUMN "invoice_id" UUID;
ALTER TABLE "payment" ADD COLUMN "payment_method" VARCHAR(40);
ALTER TABLE "payment" ADD COLUMN "checkout_url" TEXT;

ALTER TABLE "payment"
  ADD CONSTRAINT "payment_invoice_id_fkey"
  FOREIGN KEY ("invoice_id") REFERENCES "invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "idx_payment_invoice_status" ON "payment"("invoice_id", "status");

-- Webhook deduplication / forensic lookup by provider event.
CREATE INDEX "idx_provider_callback_event" ON "provider_callback"("provider", "provider_event_id");
