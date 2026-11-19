-- ==============================================================================
-- Migration: IC-11 Appointment Date Order & IC-12 Positive Monthly Obligations
-- Requirement: BR-021, BR-026, IC-11, IC-12, TC-007, TC-027, TC-041
-- ==============================================================================

-- IC-11: Leadership appointments must have end_date >= start_date
ALTER TABLE appointment
  DROP CONSTRAINT IF EXISTS chk_ic_11_appointment_dates;

ALTER TABLE appointment
  ADD CONSTRAINT chk_ic_11_appointment_dates
  CHECK (end_date >= start_date);

-- IC-12: Monthly obligation period_no must be strictly positive
ALTER TABLE monthly_obligation
  DROP CONSTRAINT IF EXISTS chk_ic_12_positive_period;

ALTER TABLE monthly_obligation
  ADD CONSTRAINT chk_ic_12_positive_period
  CHECK (period_no > 0);
