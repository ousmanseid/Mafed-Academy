-- Centralized tariff management (additive, safe on existing data).
-- 1. Payment deadline per tariff fee (shown to payers; due date of the invoice period that carries the fee).
ALTER TABLE "fee_item" ADD COLUMN IF NOT EXISTS "due_date" DATE;

-- 2. Finance can deactivate a published tariff. Issued invoices keep their amounts; no new invoice uses it.
ALTER TABLE "fee_version" ADD COLUMN IF NOT EXISTS "deactivated_at" TIMESTAMPTZ;
ALTER TABLE "fee_version" ADD COLUMN IF NOT EXISTS "deactivated_by_user_id" UUID;
ALTER TABLE "fee_version" ADD COLUMN IF NOT EXISTS "deactivation_reason" VARCHAR(500);
