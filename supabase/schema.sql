-- HealthSync Database Schema
-- Run this in Supabase SQL Editor to set up your database

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Health Records table
CREATE TABLE health_records (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('weight', 'blood_pressure', 'sleep', 'heart_rate', 'steps')),
  value NUMERIC NOT NULL CHECK (value > 0),
  unit TEXT NOT NULL,
  secondary_value NUMERIC,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Appointments table
CREATE TABLE appointments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  doctor_name TEXT NOT NULL,
  recurrence TEXT NOT NULL DEFAULT 'none' CHECK (recurrence IN ('none', 'weekly', 'biweekly', 'monthly', 'yearly')),
  type TEXT NOT NULL CHECK (type IN ('general', 'cardiology', 'dermatology', 'dental')),
  date DATE NOT NULL,
  time TIME NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'confirmed', 'upcoming', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Medications table
CREATE TABLE medications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  time TIME NOT NULL,
  dosage TEXT,
  taken_today BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX idx_health_records_user_id ON health_records(user_id);
CREATE INDEX idx_health_records_type ON health_records(user_id, type);
CREATE INDEX idx_health_records_recorded_at ON health_records(user_id, recorded_at DESC);
CREATE INDEX idx_appointments_user_id ON appointments(user_id);
CREATE INDEX idx_appointments_date ON appointments(user_id, date);
CREATE INDEX idx_medications_user_id ON medications(user_id);

-- Row Level Security (RLS)
ALTER TABLE health_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE medications ENABLE ROW LEVEL SECURITY;

-- Policies: users can only access their own data
CREATE POLICY "Users can view own health records"
  ON health_records FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own health records"
  ON health_records FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own health records"
  ON health_records FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own health records"
  ON health_records FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can view own appointments"
  ON appointments FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own appointments"
  ON appointments FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own appointments"
  ON appointments FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own appointments"
  ON appointments FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can view own medications"
  ON medications FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own medications"
  ON medications FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own medications"
  ON medications FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own medications"
  ON medications FOR DELETE
  USING (auth.uid() = user_id);

-- Updated_at trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply triggers
CREATE TRIGGER update_health_records_updated_at
  BEFORE UPDATE ON health_records
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_appointments_updated_at
  BEFORE UPDATE ON appointments
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_medications_updated_at
  BEFORE UPDATE ON medications
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Lets other tables refer to an appointment only together with its owner. A foreign key
-- alone skips row level security, so it would accept another person's appointment.
ALTER TABLE appointments ADD CONSTRAINT appointments_owner UNIQUE (id, user_id);

CREATE TABLE symptoms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('mild', 'moderate', 'severe')),
  notes TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE doctor_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  specialty TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  address TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE routines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  metric TEXT NOT NULL CHECK (metric IN ('weight', 'blood_pressure', 'sleep', 'heart_rate')),
  repeat TEXT NOT NULL CHECK (repeat IN ('daily', 'weekdays', 'weekly')),
  -- 0 is Monday.
  weekday SMALLINT CHECK (weekday BETWEEN 0 AND 6),
  time TIME NOT NULL,
  scheduled_from DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (repeat <> 'weekly' OR weekday IS NOT NULL)
);

-- One target per metric.
CREATE TABLE targets (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  metric TEXT NOT NULL CHECK (metric IN ('weight', 'blood_pressure', 'sleep', 'heart_rate')),
  min NUMERIC,
  max NUMERIC,
  secondary_max NUMERIC,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, metric)
);

-- One card per person.
CREATE TABLE emergency_card (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  conditions TEXT,
  allergies TEXT,
  blood_type TEXT,
  call_name TEXT,
  call_phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE checkups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  every_months SMALLINT NOT NULL CHECK (every_months > 0),
  last_done DATE,
  appointment_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (appointment_id, user_id) REFERENCES appointments (id, user_id) ON DELETE SET NULL (appointment_id)
);

-- The notes for one date of an appointment.
CREATE TABLE visits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  appointment_id UUID NOT NULL,
  day DATE NOT NULL,
  said TEXT,
  medication_changes TEXT,
  follow_up_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (appointment_id, day),
  UNIQUE (id, user_id),
  FOREIGN KEY (appointment_id, user_id) REFERENCES appointments (id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (follow_up_id, user_id) REFERENCES appointments (id, user_id) ON DELETE SET NULL (follow_up_id)
);

-- Rows of their own, so that two devices adding a question at once keep both.
CREATE TABLE visit_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  visit_id UUID NOT NULL,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (visit_id, user_id) REFERENCES visits (id, user_id) ON DELETE CASCADE
);

CREATE INDEX idx_symptoms_user_id ON symptoms(user_id);
CREATE INDEX idx_doctor_contacts_user_id ON doctor_contacts(user_id);
CREATE INDEX idx_routines_user_id ON routines(user_id);
CREATE INDEX idx_checkups_user_id ON checkups(user_id);
CREATE INDEX idx_checkups_appointment_id ON checkups(appointment_id);
CREATE INDEX idx_visits_user_id ON visits(user_id);
CREATE INDEX idx_visits_follow_up_id ON visits(follow_up_id);
CREATE INDEX idx_visit_questions_user_id ON visit_questions(user_id);
CREATE INDEX idx_visit_questions_visit_id ON visit_questions(visit_id);

-- For every table: signed-in users reach their own rows and nothing else.
DO $$
DECLARE
  name TEXT;
BEGIN
  FOREACH name IN ARRAY ARRAY[
    'symptoms', 'doctor_contacts', 'routines', 'targets', 'emergency_card', 'checkups', 'visits', 'visit_questions'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format(
      'CREATE POLICY "Users can manage own rows" ON %I FOR ALL TO authenticated
         USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id)', name);
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE ON %I
         FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()', 'update_' || name || '_updated_at', name);
  END LOOP;
END;
$$;

-- Not every Supabase project grants these by itself. Row level security still applies.
GRANT SELECT, INSERT, UPDATE, DELETE ON
  health_records, appointments, medications,
  symptoms, doctor_contacts, routines, targets, emergency_card, checkups, visits, visit_questions
  TO authenticated;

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

-- Removes the caller's sign-in, and with it every row of theirs: each table refers to
-- auth.users with ON DELETE CASCADE. It runs with its owner's rights, because nobody may
-- delete from auth.users themselves, so it takes no argument that could name someone else.
CREATE FUNCTION delete_account()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM auth.users WHERE id = auth.uid();
$$;

REVOKE EXECUTE ON FUNCTION delete_account FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION delete_account TO authenticated;

ALTER TABLE health_records ADD COLUMN notes TEXT;

-- An appointment can say what it is and what to bring.
ALTER TABLE appointments
  ADD COLUMN title TEXT,
  ADD COLUMN notes TEXT;

-- The dates of a series that were moved or cancelled on their own.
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
