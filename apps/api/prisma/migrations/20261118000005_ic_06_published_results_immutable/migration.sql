-- ==============================================================================
-- Migration: IC-06 Immutability of Published Results
-- Requirement: BR-019, BR-020, IC-06, TC-038, TC-051
-- ==============================================================================

CREATE OR REPLACE FUNCTION trg_ic_06_published_result_immutable()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'IC-06: Published academic results are immutable. Use formal CorrectionRequest workflow (WF-16) for version N+1.'
      USING ERRCODE = 'P0001';
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'IC-06: Published academic results can never be deleted.'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ic_06_immutable_results ON published_result;
CREATE TRIGGER trg_ic_06_immutable_results
BEFORE UPDATE OR DELETE ON published_result
FOR EACH ROW
EXECUTE FUNCTION trg_ic_06_published_result_immutable();
