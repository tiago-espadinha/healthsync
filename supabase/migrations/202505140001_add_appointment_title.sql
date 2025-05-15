-- Apply once to an existing HealthSync database, after the earlier migrations and before
-- deploying the app that writes these columns. schema.sql ends with the same statement.

ALTER TABLE appointments
  ADD COLUMN title TEXT,
  ADD COLUMN notes TEXT;
