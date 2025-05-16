-- Apply once to an existing HealthSync database, after the earlier migrations and before
-- deploying the app that writes this column. schema.sql ends with the same statements.

ALTER TABLE appointments
  ADD COLUMN exceptions JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(exceptions) = 'object');

-- Changes one date of a series, so that a device that is behind cannot undo a change to another
-- date. `day` is the day the series gives that date; without a `change` it follows the series again.
CREATE FUNCTION change_appointment_date(appointment UUID, day DATE, change JSONB DEFAULT NULL)
RETURNS appointments LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  found_row public.appointments;
  key TEXT := to_char(day, 'YYYY-MM-DD');
BEGIN
  UPDATE public.appointments
    SET exceptions = CASE WHEN change IS NULL THEN exceptions - key ELSE jsonb_set(exceptions, ARRAY[key], change) END
    WHERE id = appointment RETURNING * INTO STRICT found_row;
  RETURN found_row;
END;
$$;

REVOKE EXECUTE ON FUNCTION change_appointment_date FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION change_appointment_date TO authenticated;
