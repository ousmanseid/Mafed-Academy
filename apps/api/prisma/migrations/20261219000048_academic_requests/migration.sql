-- Academic document requests (Registrar "Academic Requests"): purpose note, decision workflow fields,
-- and a guard against duplicate open requests of the same document type for the same student.

ALTER TABLE "document_request"
  ADD COLUMN IF NOT EXISTS "purpose" TEXT,
  ADD COLUMN IF NOT EXISTS "decision_note" TEXT,
  ADD COLUMN IF NOT EXISTS "handled_by_user_id" UUID,
  ADD COLUMN IF NOT EXISTS "processing_started_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "decided_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Existing rows: last change is their creation (or issue) time.
UPDATE "document_request" SET "updated_at" = COALESCE("issued_at", "created_at");

-- One open (Submitted / Processing) request per student and academic document type. Older duplicates,
-- if any, are left untouched except that only the newest open one keeps the slot.
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY student_id, doc_type ORDER BY created_at DESC, id) AS rn
    FROM "document_request"
   WHERE status IN ('Submitted', 'Processing')
     AND doc_type IN ('Transcript', 'EnrollmentCertificate', 'Recommendation')
)
UPDATE "document_request" dr
   SET status = 'Rejected',
       decision_note = 'Closed automatically: a newer request for the same document is open.',
       decided_at = CURRENT_TIMESTAMP,
       updated_at = CURRENT_TIMESTAMP
  FROM ranked
 WHERE dr.id = ranked.id AND ranked.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS "document_request_open_academic_uq"
  ON "document_request" ("student_id", "doc_type")
  WHERE status IN ('Submitted', 'Processing')
    AND doc_type IN ('Transcript', 'EnrollmentCertificate', 'Recommendation');

-- "My requests" for requesters who are neither the student nor a linked guardian.
CREATE INDEX IF NOT EXISTS "document_request_requested_by_user_id_created_at_idx"
  ON "document_request" ("requested_by_user_id", "created_at");

ALTER TABLE "document_request"
  ADD CONSTRAINT "document_request_status_check"
  CHECK (status IN ('Submitted', 'Processing', 'Issued', 'Rejected'));
