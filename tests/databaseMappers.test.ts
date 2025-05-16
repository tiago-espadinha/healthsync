import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  mapAppointment,
  mapCheckup,
  mapContact,
  mapEmergencyCard,
  mapDoseDay, mapHealthRecord,
  mapMedication,
  mapRoutine,
  mapSymptom,
  mapTarget,
  mapVisit,
} from '../src/services/databaseMappers.ts';
import type { Database } from '../src/lib/database.types';

type AppointmentRow = Database['public']['Tables']['appointments']['Row'];
const timestamp = '2026-01-01T12:00:00Z';
const appointment: AppointmentRow = {
  id: 'appointment-fixture', user_id: 'synthetic-user', doctor_name: 'Test clinician',
  type: 'general', date: '2026-01-02', time: '09:00', status: 'scheduled',
  recurrence: 'weekly', title: 'Eye test', notes: 'Bring glasses', exceptions: {}, created_at: timestamp, updated_at: timestamp,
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

test('an appointment keeps its title and note, and a cleared one replaces the old value', () => {
  assert.deepEqual([mapAppointment(appointment).title, mapAppointment(appointment).notes], ['Eye test', 'Bring glasses']);
  const cleared = mapAppointment({ ...appointment, title: null, notes: null });
  assert.ok('title' in cleared && 'notes' in cleared);
  assert.deepEqual([cleared.title, cleared.notes], [undefined, undefined]);
});

test('record mapping preserves secondary values and omits absent optional values', () => {
  const row: Database['public']['Tables']['health_records']['Row'] = {
    id: 'metric-fixture', user_id: 'synthetic-user', type: 'blood_pressure', value: 120,
    unit: 'mmHg', secondary_value: 80, notes: 'After breakfast', recorded_at: timestamp, created_at: timestamp, updated_at: timestamp,
  };
  assert.equal(mapHealthRecord(row).secondaryValue, 80);
  assert.equal(mapHealthRecord({ ...row, secondary_value: null }).secondaryValue, undefined);
  assert.equal(mapHealthRecord(row).notes, 'After breakfast');
  // The key stays, so that a cleared note replaces the old one in the list.
  const cleared = mapHealthRecord({ ...row, notes: null });
  assert.ok('notes' in cleared);
  assert.equal(cleared.notes, undefined);
});

test('medication mapping keeps an old tick, an empty count and optional columns apart', () => {
  const row: Database['public']['Tables']['medications']['Row'] = {
    id: 'medication-fixture', user_id: 'synthetic-user', name: 'Synthetic fixture',
    time: '09:00', dosage: null, taken_today: true, pill_count: 0, full_count: 30, created_at: timestamp, updated_at: timestamp,
  };
  assert.equal(mapMedication(row).takenToday, true);
  assert.equal(mapMedication(row).dosage, undefined);
  assert.equal(mapMedication(row).pillCount, 0);
  assert.equal(mapMedication(row).fullCount, 30);

  const uncounted = mapMedication({ ...row, taken_today: false, pill_count: null, full_count: null });
  assert.equal(uncounted.takenToday, undefined);
  assert.equal(uncounted.pillCount, undefined);
  assert.equal(uncounted.fullCount, undefined);
  assert.equal('takenDays' in uncounted, false);
});

test('a dose day keeps only its day and whether it took a pill', () => {
  const row: Database['public']['Tables']['dose_days']['Row'] = {
    id: 'day-1', user_id: 'synthetic-user', medication_id: 'm1', day: '2026-01-31', pill: false,
    created_at: timestamp, updated_at: timestamp,
  };
  assert.deepEqual(mapDoseDay(row), { day: '2026-01-31', pill: false });
});

const stamps = { created_at: timestamp, updated_at: '2026-01-02T12:00:00Z' };
const mapped = { createdAt: timestamp, updatedAt: '2026-01-02T12:00:00Z' };
const owned = { id: 'row-1', user_id: 'synthetic-user', ...stamps };

/** Compares strictly, but takes a key without a value for a missing one; `null` is never either. */
function assertMapped(actual: object, expected: object) {
  assert.deepEqual(Object.fromEntries(Object.entries(actual).filter(([, value]) => value !== undefined)), expected);
}

test('a symptom keeps its time and notes', () => {
  const row = { ...owned, name: 'Headache', severity: 'severe' as const, notes: 'After lunch', recorded_at: timestamp };
  const symptom = { id: 'row-1', name: 'Headache', severity: 'severe', recordedAt: timestamp, ...mapped };
  assertMapped(mapSymptom(row), { ...symptom, notes: 'After lunch' });
  assertMapped(mapSymptom({ ...row, notes: null }), symptom);
});

test('a contact maps with and without its optional details', () => {
  const required = { name: 'Test clinician', specialty: 'Dentist', phone: '555 0100' };
  const optional = { email: 'clinic@example.test', address: '1 Test Street', notes: 'Back door' };
  assertMapped(mapContact({ ...owned, ...required, ...optional }), { id: 'row-1', ...required, ...optional, ...mapped });
  assertMapped(mapContact({ ...owned, ...required, email: null, address: null, notes: null }), { id: 'row-1', ...required, ...mapped });
});

test('a routine keeps Monday and drops the seconds of its time', () => {
  const row = { ...owned, metric: 'weight' as const, repeat: 'weekly' as const, weekday: 0, time: '08:30:00', scheduled_from: '2026-01-05' };
  const routine = { id: 'row-1', metric: 'weight', repeat: 'weekly', time: '08:30', ...mapped };
  assertMapped(mapRoutine(row), { ...routine, weekday: 0, scheduledFrom: '2026-01-05' });
  assertMapped(mapRoutine({ ...row, repeat: 'daily', weekday: null, scheduled_from: null }), { ...routine, repeat: 'daily' });
});

test('a target is named after its metric and keeps a zero', () => {
  const row = { user_id: 'synthetic-user', metric: 'blood_pressure' as const, min: 0, max: 120, secondary_max: 80, ...stamps };
  assertMapped(mapTarget(row), { id: 'blood_pressure', min: 0, max: 120, secondaryMax: 80, ...mapped });
  assertMapped(mapTarget({ ...row, min: null, max: null, secondary_max: null }), { id: 'blood_pressure', ...mapped });
});

test('the emergency card maps with and without its details', () => {
  const empty = { user_id: 'synthetic-user', conditions: null, allergies: null, blood_type: null, call_name: null, call_phone: null, ...stamps };
  assertMapped(mapEmergencyCard(empty), { id: 'card', ...mapped });
  assertMapped(
    mapEmergencyCard({ ...empty, conditions: 'Asthma', allergies: 'Nuts', blood_type: 'A+', call_name: 'Test person', call_phone: '555 0100' }),
    { id: 'card', conditions: 'Asthma', allergies: 'Nuts', bloodType: 'A+', callName: 'Test person', callPhone: '555 0100', ...mapped },
  );
});

test('a checkup maps with and without its last date and booking', () => {
  const row = { ...owned, name: 'Dentist', every_months: 6, last_done: '2026-01-01', appointment_id: 'a1' };
  const checkup = { id: 'row-1', name: 'Dentist', everyMonths: 6, ...mapped };
  assertMapped(mapCheckup(row), { ...checkup, lastDone: '2026-01-01', appointmentId: 'a1' });
  assertMapped(mapCheckup({ ...row, last_done: null, appointment_id: null }), checkup);
});

test('a visit keeps the order of its questions', () => {
  const questions = [{ id: 'q2', text: 'First?' }, { id: 'q1', text: 'Second?' }];
  const row = {
    ...owned, appointment_id: 'a1', day: '2026-01-02', said: 'All good', medication_changes: 'None', follow_up_id: 'a2',
    visit_questions: questions,
  };
  const visit = { id: 'row-1', appointmentId: 'a1', day: '2026-01-02', ...mapped };
  assertMapped(mapVisit(row), { ...visit, questions, said: 'All good', medicationChanges: 'None', followUpId: 'a2' });
  assertMapped(mapVisit({ ...row, said: null, medication_changes: null, follow_up_id: null, visit_questions: [] }), { ...visit, questions: [] });
});
