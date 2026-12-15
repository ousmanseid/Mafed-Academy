-- One fee per identity in a tariff: category + grade (all grades when null); category Other is also told
-- apart by its name. Changing a fee's amount, name, deadline or billing revises that fee, never adds a second
-- charge. A trigger (not a unique index) so tariffs published before this rule keep their history untouched:
-- only rows inserted or changed from now on are checked.
CREATE OR REPLACE FUNCTION fee_item_identity_guard() RETURNS trigger AS $$
BEGIN
  -- Serialise changes to one tariff so two concurrent inserts cannot both pass the check.
  PERFORM 1 FROM fee_version WHERE id = NEW.fee_version_id FOR UPDATE;
  IF EXISTS (
    SELECT 1
      FROM fee_item f
     WHERE f.fee_version_id = NEW.fee_version_id
       AND f.id <> NEW.id
       AND lower(trim(f.category)) = lower(trim(NEW.category))
       AND f.grade_id IS NOT DISTINCT FROM NEW.grade_id
       AND (lower(trim(NEW.category)) <> 'other'
            OR lower(trim(coalesce(f.description, ''))) = lower(trim(coalesce(NEW.description, ''))))
  ) THEN
    RAISE EXCEPTION 'This tariff already has this fee (category %, same grade). Change that fee instead of adding another one.', NEW.category
      USING ERRCODE = '23505', CONSTRAINT = 'fee_item_one_per_identity';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS fee_item_identity_guard ON fee_item;
CREATE TRIGGER fee_item_identity_guard
  BEFORE INSERT OR UPDATE OF category, grade_id, description, fee_version_id ON fee_item
  FOR EACH ROW EXECUTE FUNCTION fee_item_identity_guard();
