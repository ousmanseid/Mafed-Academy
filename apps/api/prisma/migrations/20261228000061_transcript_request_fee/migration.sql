-- The document fee of an official transcript that a student or guardian asks for.
-- Additive: no row is changed or removed. Requests made before this have no invoice and stay free.
SET LOCAL lock_timeout = '10s';

ALTER TABLE "document_request" ADD COLUMN "fee_paid_at" TIMESTAMPTZ;
ALTER TABLE "invoice" ADD COLUMN "document_request_id" UUID;
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_document_request_id_fkey"
  FOREIGN KEY ("document_request_id") REFERENCES "document_request"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "invoice_document_request_id_idx" ON "invoice"("document_request_id");
-- One live invoice per request.
CREATE UNIQUE INDEX "invoice_one_live_per_document_request_uq" ON "invoice"("document_request_id")
  WHERE "document_request_id" IS NOT NULL AND "status" <> 'Cancelled';
