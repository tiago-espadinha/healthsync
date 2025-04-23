-- Apply once to an existing HealthSync database, after the earlier migrations.
-- schema.sql ends with the same statements for fresh setups; a test compares the two.

ALTER TABLE medications
  ADD COLUMN pill_count INTEGER CHECK (pill_count >= 0),
  -- The count when it was last refilled, or first given.
  ADD COLUMN full_count INTEGER CHECK (full_count >= 0),
  ADD CONSTRAINT medications_owner UNIQUE (id, user_id);

-- The doses taken. `medications.taken_today` is only read for ticks from before this table.
CREATE TABLE dose_days (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  medication_id UUID NOT NULL,
  -- The day the dose was due where the person was.
  day DATE NOT NULL,
  -- Whether it was taken off the pill count.
  pill BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (medication_id, day),
  FOREIGN KEY (medication_id, user_id) REFERENCES medications (id, user_id) ON DELETE CASCADE
);

CREATE INDEX idx_dose_days_user_id ON dose_days(user_id);

ALTER TABLE dose_days ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can manage own rows" ON dose_days FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE TRIGGER update_dose_days_updated_at BEFORE UPDATE ON dose_days
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
GRANT SELECT, INSERT, UPDATE, DELETE ON dose_days TO authenticated;

-- Both functions run with the rights of the caller, so row level security applies inside them.
-- They fail for a medication that is gone or not the caller's. `old_day` is the day that a tick
-- still held in `taken_today` was for, which only the device can tell.

-- Ticks or unticks one dose, together with the pill it takes or gives back.
CREATE FUNCTION set_dose_taken(medication UUID, dose_day DATE, taken BOOLEAN, old_day DATE DEFAULT NULL)
RETURNS medications LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  found_row public.medications;
  took_pill BOOLEAN;
  change INTEGER := 0;
BEGIN
  -- The lock makes two devices that tick the same dose take one pill, not two.
  SELECT * INTO STRICT found_row FROM public.medications WHERE id = medication FOR UPDATE;
  IF found_row.taken_today AND old_day IS NOT NULL THEN
    INSERT INTO public.dose_days (user_id, medication_id, day)
      VALUES (found_row.user_id, medication, old_day) ON CONFLICT DO NOTHING;
  END IF;

  IF taken THEN
    took_pill := COALESCE(found_row.pill_count > 0, FALSE);
    INSERT INTO public.dose_days (user_id, medication_id, day, pill)
      VALUES (found_row.user_id, medication, dose_day, took_pill) ON CONFLICT DO NOTHING;
    IF FOUND AND took_pill THEN change := -1; END IF;
  ELSE
    DELETE FROM public.dose_days WHERE medication_id = medication AND day = dose_day RETURNING pill INTO took_pill;
    IF took_pill THEN change := 1; END IF;
  END IF;

  UPDATE public.medications SET taken_today = FALSE, pill_count = pill_count + change
    WHERE id = medication RETURNING * INTO found_row;
  RETURN found_row;
END;
$$;

-- Changes the columns named in `changes`. A new count already includes the earlier ticks,
-- so undoing one of those must not add a pill.
CREATE FUNCTION edit_medication(medication UUID, changes JSONB, old_day DATE DEFAULT NULL)
RETURNS medications LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  found_row public.medications;
BEGIN
  SELECT * INTO STRICT found_row FROM public.medications WHERE id = medication FOR UPDATE;
  IF found_row.taken_today AND old_day IS NOT NULL THEN
    INSERT INTO public.dose_days (user_id, medication_id, day)
      VALUES (found_row.user_id, medication, old_day) ON CONFLICT DO NOTHING;
  END IF;
  IF changes ? 'pill_count' THEN
    UPDATE public.dose_days SET pill = FALSE WHERE medication_id = medication AND pill;
  END IF;

  found_row := jsonb_populate_record(found_row, changes);
  UPDATE public.medications SET
      name = found_row.name,
      time = found_row.time,
      dosage = found_row.dosage,
      pill_count = found_row.pill_count,
      full_count = found_row.full_count,
      taken_today = FALSE
    WHERE id = medication RETURNING * INTO found_row;
  RETURN found_row;
END;
$$;

REVOKE EXECUTE ON FUNCTION set_dose_taken, edit_medication FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION set_dose_taken, edit_medication TO authenticated;
