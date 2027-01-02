-- The Director lets a student leave, graduate or come back although school fees are open. The fees stay owed.
-- Additive: no row is changed or removed.
SET LOCAL lock_timeout = '10s';

CREATE TABLE "fee_clearance_exception" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "student_id" UUID NOT NULL,
  "purpose" VARCHAR(20) NOT NULL,
  "amount_etb" DECIMAL(12,2) NOT NULL,
  "reason" TEXT NOT NULL,
  "approved_by_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "ended_at" TIMESTAMPTZ,
  CONSTRAINT "fee_clearance_exception_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fee_clearance_exception_purpose_check" CHECK ("purpose" IN ('Leaving', 'Returning')),
  CONSTRAINT "fee_clearance_exception_amount_check" CHECK ("amount_etb" > 0),
  CONSTRAINT "fee_clearance_exception_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "fee_clearance_exception_approved_by_user_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "user_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "fee_clearance_exception_student_id_created_at_idx" ON "fee_clearance_exception"("student_id", "created_at" DESC);
CREATE INDEX "fee_clearance_exception_approved_by_user_id_idx" ON "fee_clearance_exception"("approved_by_user_id");
