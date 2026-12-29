-- Transfer requests from families, and the document-processing fee of the official transfer transcript.
-- Additive: no row is changed or removed. The document type check and the one-open-request index are replaced by
-- wider ones that accept every row the old ones accepted.
SET LOCAL lock_timeout = '10s';

CREATE TABLE "student_transfer_request" (
  "id" UUID NOT NULL,
  "request_number" VARCHAR(30) NOT NULL,
  "student_id" UUID NOT NULL,
  "enrollment_id" UUID NOT NULL,
  "requested_by_user_id" UUID NOT NULL,
  "requester_role" VARCHAR(20) NOT NULL,
  "destination_school" VARCHAR(200) NOT NULL,
  "reason" TEXT NOT NULL,
  "transcript_requested" BOOLEAN NOT NULL DEFAULT true,
  "status" VARCHAR(20) NOT NULL DEFAULT 'REQUESTED',
  "effective_date" DATE,
  "reviewed_by_user_id" UUID,
  "reviewed_at" TIMESTAMPTZ,
  "paid_at" TIMESTAMPTZ,
  "approved_by_user_id" UUID,
  "approved_at" TIMESTAMPTZ,
  "closed_by_user_id" UUID,
  "closed_at" TIMESTAMPTZ,
  "decision_note" TEXT,
  "status_case_id" UUID,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "student_transfer_request_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "student_transfer_request_role_check" CHECK ("requester_role" IN ('Student', 'Guardian', 'Registrar')),
  CONSTRAINT "student_transfer_request_status_check" CHECK ("status" IN ('REQUESTED', 'UNDER_REVIEW', 'PAYMENT_PENDING', 'PAYMENT_VERIFIED', 'APPROVED', 'COMPLETED', 'REJECTED', 'CANCELLED')),
  CONSTRAINT "student_transfer_request_closed_check" CHECK (("status" IN ('COMPLETED', 'REJECTED', 'CANCELLED')) = ("closed_at" IS NOT NULL)),
  CONSTRAINT "student_transfer_request_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "student_transfer_request_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "student_enrollment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "student_transfer_request_status_case_id_fkey" FOREIGN KEY ("status_case_id") REFERENCES "student_status_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE SEQUENCE "student_transfer_request_number_seq";
CREATE UNIQUE INDEX "student_transfer_request_request_number_key" ON "student_transfer_request"("request_number");
CREATE UNIQUE INDEX "student_transfer_request_status_case_id_key" ON "student_transfer_request"("status_case_id");
-- One open request per student, whoever sends it and however often.
CREATE UNIQUE INDEX "student_transfer_request_one_open_uq" ON "student_transfer_request"("student_id")
  WHERE "status" NOT IN ('COMPLETED', 'REJECTED', 'CANCELLED');
CREATE INDEX "student_transfer_request_status_created_at_idx" ON "student_transfer_request"("status", "created_at" DESC);
CREATE INDEX "student_transfer_request_student_id_created_at_idx" ON "student_transfer_request"("student_id", "created_at" DESC);
CREATE INDEX "student_transfer_request_enrollment_id_idx" ON "student_transfer_request"("enrollment_id");

-- The transfer transcript of a request, and its fee. One live invoice per request.
ALTER TABLE "document_request" ADD COLUMN "transfer_request_id" UUID;
ALTER TABLE "document_request" ADD CONSTRAINT "document_request_transfer_request_id_fkey"
  FOREIGN KEY ("transfer_request_id") REFERENCES "student_transfer_request"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "document_request_transfer_request_id_idx" ON "document_request"("transfer_request_id");
ALTER TABLE "invoice" ADD COLUMN "transfer_request_id" UUID;
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_transfer_request_id_fkey"
  FOREIGN KEY ("transfer_request_id") REFERENCES "student_transfer_request"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "invoice_transfer_request_id_idx" ON "invoice"("transfer_request_id");
CREATE UNIQUE INDEX "invoice_one_live_per_transfer_request_uq" ON "invoice"("transfer_request_id")
  WHERE "transfer_request_id" IS NOT NULL AND "status" <> 'Cancelled';

ALTER TABLE "official_document" DROP CONSTRAINT "official_document_doc_type_check";
ALTER TABLE "official_document" ADD CONSTRAINT "official_document_doc_type_check"
  CHECK ("doc_type" IN ('Transcript', 'GraduationCertificate', 'TransferTranscript'));
DROP INDEX "document_request_open_academic_uq";
CREATE UNIQUE INDEX "document_request_open_academic_uq" ON "document_request" ("student_id", "doc_type")
  WHERE status IN ('Submitted', 'Processing', 'Verified')
    AND doc_type IN ('Transcript', 'GraduationCertificate', 'EnrollmentCertificate', 'Recommendation', 'TransferTranscript');
