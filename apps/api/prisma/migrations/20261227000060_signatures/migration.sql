-- Signatures of staff who approve records, and the sign-off of records that had no approval of their own.
-- Additive: two new tables; no existing table, column or row is changed.
SET LOCAL lock_timeout = '10s';

-- Each version of a person's signature is kept, so that a record shows the one that was in use when it was approved.
CREATE TABLE "user_signature" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "image_png" BYTEA NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "replaced_at" TIMESTAMPTZ,
  "removed_at" TIMESTAMPTZ,
  CONSTRAINT "user_signature_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "user_signature_size_check" CHECK (octet_length("image_png") BETWEEN 60 AND 200000),
  CONSTRAINT "user_signature_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "user_signature_user_id_created_at_idx" ON "user_signature"("user_id", "created_at");
CREATE UNIQUE INDEX "user_signature_one_current_key" ON "user_signature"("user_id") WHERE "replaced_at" IS NULL AND "removed_at" IS NULL;

CREATE TABLE "record_signature" (
  "id" UUID NOT NULL,
  "kind" VARCHAR(30) NOT NULL,
  "subject_id" UUID NOT NULL,
  "part" SMALLINT NOT NULL DEFAULT 0,
  "content_hash" CHAR(64),
  "signed_by_user_id" UUID NOT NULL,
  "signed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "record_signature_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "record_signature_kind_check" CHECK ("kind" IN ('Results', 'IdCard', 'OfficialDocument', 'FinanceReport')),
  CONSTRAINT "record_signature_part_check" CHECK (("kind" = 'Results' AND "part" IN (1, 2)) OR ("kind" <> 'Results' AND "part" = 0)),
  CONSTRAINT "record_signature_hash_check" CHECK (("kind" = 'FinanceReport') = ("content_hash" IS NOT NULL)),
  CONSTRAINT "record_signature_signed_by_user_id_fkey" FOREIGN KEY ("signed_by_user_id") REFERENCES "user_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "record_signature_kind_subject_id_part_signed_at_idx" ON "record_signature"("kind", "subject_id", "part", "signed_at" DESC);

-- What was signed, by whom and when is never edited or deleted.
CREATE FUNCTION "record_signature_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'record_signature is append-only';
END $$;
CREATE TRIGGER "trg_record_signature_append_only" BEFORE UPDATE OR DELETE ON "record_signature"
  FOR EACH ROW EXECUTE FUNCTION "record_signature_append_only"();
