-- Apply once to an existing HealthSync database, after the earlier migrations and before
-- deploying the app that writes this column. schema.sql ends with the same statement.

ALTER TABLE health_records ADD COLUMN notes TEXT;
