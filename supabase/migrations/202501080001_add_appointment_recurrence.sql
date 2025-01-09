-- Apply once to an existing HealthSync database; schema.sql includes this for fresh setups.
ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS recurrence TEXT NOT NULL DEFAULT 'none'
  CHECK (recurrence IN ('none', 'weekly', 'biweekly', 'monthly', 'yearly'));
