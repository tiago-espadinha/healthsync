import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapAppointment, mapHealthRecord, mapMedication } from '../src/services/databaseMappers.ts';
import type { Database } from '../src/lib/database.types';

type AppointmentRow = Database['public']['Tables']['appointments']['Row'];
const timestamp = '2026-01-01T12:00:00Z';
const appointment: AppointmentRow = {
  id: 'appointment-fixture', user_id: 'synthetic-user', doctor_name: 'Test clinician',
  type: 'general', date: '2026-01-02', time: '09:00', status: 'scheduled',
  recurrence: 'weekly', created_at: timestamp, updated_at: timestamp,
};

test('appointment recurrence survives the database-to-application boundary', () => {
  assert.equal(mapAppointment(appointment).recurrence, 'weekly');
  assert.equal(mapAppointment({ ...appointment, recurrence: 'monthly' }).recurrence, 'monthly');
  assert.equal(mapAppointment({ ...appointment, recurrence: 'none' }).recurrence, 'none');
});

test('legacy appointment rows display as non-recurring until migration', () => {
  const legacy: Partial<AppointmentRow> = { ...appointment };
  delete legacy.recurrence;
  assert.equal(mapAppointment(legacy as AppointmentRow).recurrence, 'none');
});

test('record mapping preserves secondary values and omits absent optional values', () => {
  const row: Database['public']['Tables']['health_records']['Row'] = {
    id: 'metric-fixture', user_id: 'synthetic-user', type: 'blood_pressure', value: 120,
    unit: 'mmHg', secondary_value: 80, recorded_at: timestamp, created_at: timestamp, updated_at: timestamp,
  };
  assert.equal(mapHealthRecord(row).secondaryValue, 80);
  assert.equal(mapHealthRecord({ ...row, secondary_value: null }).secondaryValue, undefined);
});

test('medication mapping preserves taken state and optional dosage', () => {
  const row: Database['public']['Tables']['medications']['Row'] = {
    id: 'medication-fixture', user_id: 'synthetic-user', name: 'Synthetic fixture',
    time: '09:00', dosage: null, taken_today: true, created_at: timestamp, updated_at: timestamp,
  };
  assert.equal(mapMedication(row).takenToday, true);
  assert.equal(mapMedication(row).dosage, undefined);
});
