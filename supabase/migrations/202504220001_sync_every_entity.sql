-- Apply once to an existing HealthSync database, after the earlier migrations.
-- schema.sql ends with the same statements for fresh setups; a test compares the two.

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
