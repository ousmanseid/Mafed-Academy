-- Official transcripts and graduation certificates, and the approval of transfers, withdrawals and graduations.
-- Additive: no existing row is changed or removed. Two rules on document_request (its status check and its
-- one-open-request index) are replaced by wider ones that accept every row the old ones accepted.
SET LOCAL lock_timeout = '10s';

-- A transcript or certificate request is verified by the Registrar before management approves it.
ALTER TABLE "document_request"
  ADD COLUMN "verified_by_user_id" UUID,
  ADD COLUMN "verified_at" TIMESTAMPTZ,
  ADD COLUMN "verified_content_hash" CHAR(64);
ALTER TABLE "document_request" DROP CONSTRAINT "document_request_status_check";
ALTER TABLE "document_request" ADD CONSTRAINT "document_request_status_check"
  CHECK (status IN ('Submitted', 'Processing', 'Verified', 'Issued', 'Rejected'));
DROP INDEX "document_request_open_academic_uq";
CREATE UNIQUE INDEX "document_request_open_academic_uq" ON "document_request" ("student_id", "doc_type")
  WHERE status IN ('Submitted', 'Processing', 'Verified')
    AND doc_type IN ('Transcript', 'GraduationCertificate', 'EnrollmentCertificate', 'Recommendation');

-- One transfer, withdrawal or graduation: verified by the Registrar, decided by the Director.
CREATE TABLE "student_status_case" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "kind" VARCHAR(20) NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'PendingApproval',
  "student_id" UUID NOT NULL,
  "enrollment_id" UUID,
  "annual_decision_id" UUID,
  "reason" TEXT NOT NULL,
  "destination_school" VARCHAR(200),
  "effective_date" DATE NOT NULL,
  "clearance_json" JSONB,
  "previous_status" VARCHAR(30) NOT NULL,
  "verified_by_user_id" UUID NOT NULL,
  "verified_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "decided_by_user_id" UUID,
  "decided_at" TIMESTAMPTZ,
  "decision_note" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "student_status_case_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "student_status_case_kind_check" CHECK ("kind" IN ('Transfer', 'Withdrawal', 'Graduation')),
  CONSTRAINT "student_status_case_status_check" CHECK ("status" IN ('PendingApproval', 'Approved', 'Rejected', 'Cancelled')),
  CONSTRAINT "student_status_case_decided_check" CHECK (("status" = 'PendingApproval') = ("decided_at" IS NULL)),
  CONSTRAINT "student_status_case_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "student_status_case_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "student_enrollment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "student_status_case_annual_decision_id_fkey" FOREIGN KEY ("annual_decision_id") REFERENCES "annual_academic_decision"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "student_status_case_one_open_uq" ON "student_status_case"("student_id") WHERE "status" = 'PendingApproval';
CREATE INDEX "student_status_case_status_created_at_idx" ON "student_status_case"("status", "created_at" DESC);
CREATE INDEX "student_status_case_student_id_created_at_idx" ON "student_status_case"("student_id", "created_at" DESC);
CREATE INDEX "student_status_case_annual_decision_id_idx" ON "student_status_case"("annual_decision_id");
CREATE INDEX "student_status_case_enrollment_id_idx" ON "student_status_case"("enrollment_id");

-- Every issued document exactly as approved. A later correction of a mark never changes an issued document:
-- it is revoked and a new one is issued.
CREATE SEQUENCE "official_document_number_seq";
CREATE TABLE "official_document" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "document_number" VARCHAR(30) NOT NULL,
  "doc_type" VARCHAR(40) NOT NULL,
  "student_id" UUID NOT NULL,
  "document_request_id" UUID NOT NULL,
  "verification_code" VARCHAR(32) NOT NULL,
  "content_json" JSONB NOT NULL,
  "content_hash" CHAR(64) NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'Valid',
  "verified_by_user_id" UUID NOT NULL,
  "issued_by_user_id" UUID NOT NULL,
  "issued_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revoked_at" TIMESTAMPTZ,
  "revoked_by_user_id" UUID,
  "revoked_reason" TEXT,
  CONSTRAINT "official_document_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "official_document_doc_type_check" CHECK ("doc_type" IN ('Transcript', 'GraduationCertificate')),
  CONSTRAINT "official_document_status_check" CHECK ("status" IN ('Valid', 'Revoked')),
  CONSTRAINT "official_document_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "official_document_document_request_id_fkey" FOREIGN KEY ("document_request_id") REFERENCES "document_request"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "official_document_document_number_key" ON "official_document"("document_number");
CREATE UNIQUE INDEX "official_document_verification_code_key" ON "official_document"("verification_code");
CREATE UNIQUE INDEX "official_document_document_request_id_key" ON "official_document"("document_request_id");
CREATE INDEX "official_document_student_id_issued_at_idx" ON "official_document"("student_id", "issued_at" DESC);
-- One valid graduation certificate per student.
CREATE UNIQUE INDEX "official_document_one_certificate_uq" ON "official_document"("student_id")
  WHERE "doc_type" = 'GraduationCertificate' AND "status" = 'Valid';

CREATE FUNCTION protect_official_document() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'An issued document is never deleted; revoke it instead.';
  END IF;
  IF OLD.status = 'Revoked'
     OR (to_jsonb(NEW) - ARRAY['status', 'revoked_at', 'revoked_by_user_id', 'revoked_reason'])
        IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status', 'revoked_at', 'revoked_by_user_id', 'revoked_reason']) THEN
    RAISE EXCEPTION 'An issued document cannot be changed; revoke it and issue a new one.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_protect_official_document BEFORE UPDATE OR DELETE ON "official_document"
  FOR EACH ROW EXECUTE FUNCTION protect_official_document();
