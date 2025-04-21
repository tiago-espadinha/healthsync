import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { createClient } from '@supabase/supabase-js';

// The real client against a fake network: what is sent is checked, not what a database does with it.
const row = {
  id: 'r1', user_id: 'synthetic-user', type: 'blood_pressure', value: 121, unit: 'mmHg', secondary_value: 81,
  recorded_at: '2026-01-01T12:00:00+00:00', created_at: '2026-01-01T12:00:00+00:00', updated_at: '2026-01-02T09:00:00+00:00',
};
let requests;
let respond;
const supabase = createClient('https://healthsync.test', 'synthetic-key', {
  auth: { persistSession: false, autoRefreshToken: false },
  global: {
    fetch: async (url, { method, body, headers }) => {
      const request = { url: new URL(url), method, headers: new Headers(headers), body: body && JSON.parse(body) };
      requests.push(request);
      return respond(request);
    },
  },
});
mock.module('../src/lib/supabase.ts', { exports: { supabase } });
const {
  createHealthRecord, fetchHealthRecords, updateAppointment, updateAppointmentStatus, updateHealthRecord, updateMedication,
  updateMedicationTaken,
} = await import('../src/services/supabaseService.ts');

const appointmentRow = {
  id: 'r1', user_id: 'synthetic-user', doctor_name: 'Synthetic clinician', type: 'dental', date: '2026-01-31', time: '09:30:00',
  status: 'confirmed', recurrence: 'none', created_at: '2026-01-01T12:00:00+00:00', updated_at: '2026-01-02T09:00:00+00:00',
};
const appointment = { doctorName: 'Synthetic clinician', type: 'dental', date: '2026-01-31', time: '09:30', recurrence: 'none' };
const gone = () => json({ code: 'PGRST116', message: 'no rows', details: null, hint: null }, 406);

const json = (value, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  requests = [];
  respond = () => json(row);
});

test('an update changes one row and returns what was saved', async () => {
  const saved = await updateHealthRecord('r1', { value: 121, secondaryValue: 81 });

  const [{ url, method, body }] = requests;
  assert.equal(requests.length, 1);
  assert.equal(method, 'PATCH');
  assert.equal(url.pathname, '/rest/v1/health_records');
  assert.equal(url.searchParams.get('id'), 'eq.r1');
  assert.deepEqual(body, { value: 121, secondary_value: 81 });
  assert.equal(saved.value, 121);
  assert.equal(saved.updatedAt, row.updated_at);
});

test('an update sends a new time only when one was chosen', async () => {
  await updateHealthRecord('r1', { value: 70, recordedAt: '2026-01-01T08:00:00.000Z' });
  assert.deepEqual(requests[0].body, { value: 70, secondary_value: null, recorded_at: '2026-01-01T08:00:00.000Z' });
});

test('an update of a row that is gone fails', async () => {
  respond = gone;
  await assert.rejects(updateHealthRecord('r1', { value: 70 }), (error) => error.code === 'PGRST116');
});

test('a new reading leaves the time to the database unless one was chosen', async () => {
  await createHealthRecord('synthetic-user', 'weight', 70, 'kg');
  await createHealthRecord('synthetic-user', 'weight', 70, 'kg', undefined, '2026-01-01T08:00:00.000Z');
  assert.deepEqual(requests[0].body, { user_id: 'synthetic-user', type: 'weight', value: 70, unit: 'kg', secondary_value: null });
  assert.equal(requests[1].body.recorded_at, '2026-01-01T08:00:00.000Z');
});

test('a new blood pressure sends both values for its owner', async () => {
  const saved = await createHealthRecord('synthetic-user', 'blood_pressure', 121, 'mmHg', 81);
  assert.deepEqual(requests[0].body, {
    user_id: 'synthetic-user', type: 'blood_pressure', value: 121, unit: 'mmHg', secondary_value: 81,
  });
  assert.equal(saved.secondaryValue, 81);
});

test('an appointment update changes one row, leaves its status alone and returns what was saved', async () => {
  respond = () => json(appointmentRow);
  const saved = await updateAppointment('r1', appointment);

  const [{ url, method, body }] = requests;
  assert.equal(requests.length, 1);
  assert.equal(method, 'PATCH');
  assert.equal(url.pathname, '/rest/v1/appointments');
  assert.equal(url.searchParams.get('id'), 'eq.r1');
  assert.deepEqual(body, {
    doctor_name: 'Synthetic clinician', type: 'dental', date: '2026-01-31', time: '09:30', recurrence: 'none',
  });
  assert.equal(saved.doctorName, 'Synthetic clinician');
  assert.equal(saved.status, 'confirmed');
  assert.equal(saved.updatedAt, appointmentRow.updated_at);
});

test('a new status changes only the status of one row', async () => {
  respond = () => json({ id: 'r1' });
  await updateAppointmentStatus('r1', 'cancelled');
  assert.equal(requests[0].method, 'PATCH');
  assert.equal(requests[0].url.searchParams.get('id'), 'eq.r1');
  assert.deepEqual(requests[0].body, { status: 'cancelled' });
});

test('an appointment that is gone cannot be edited, cancelled or restored', async () => {
  respond = gone;
  await assert.rejects(updateAppointment('r1', appointment), (error) => error.code === 'PGRST116');
  await assert.rejects(updateAppointmentStatus('r1', 'cancelled'), (error) => error.code === 'PGRST116');
});

const medicationRow = {
  id: 'r1', user_id: 'synthetic-user', name: 'Synthetic', time: '08:00:00', dosage: null, taken_today: false,
  created_at: '2026-01-01T12:00:00+00:00', updated_at: '2026-01-02T09:00:00+00:00',
};
const medication = { name: 'Synthetic', time: '08:00', dosage: undefined, takenToday: false };

test('a medication update changes one row, clears an empty dosage and sends only stored columns', async () => {
  respond = () => json(medicationRow);
  const saved = await updateMedication('r1', { ...medication, pillCount: 30, takenDays: [] });

  const [{ url, method, body }] = requests;
  assert.equal(requests.length, 1);
  assert.equal(method, 'PATCH');
  assert.equal(url.pathname, '/rest/v1/medications');
  assert.equal(url.searchParams.get('id'), 'eq.r1');
  assert.deepEqual(body, { name: 'Synthetic', time: '08:00', dosage: null, taken_today: false });
  assert.equal(saved.updatedAt, medicationRow.updated_at);
});

test('a tick changes only whether one medication was taken', async () => {
  respond = () => json({ id: 'r1' });
  await updateMedicationTaken('r1', true);
  assert.equal(requests[0].url.searchParams.get('id'), 'eq.r1');
  assert.deepEqual(requests[0].body, { taken_today: true });
});

test('a medication that is gone cannot be edited or ticked', async () => {
  respond = gone;
  await assert.rejects(updateMedication('r1', medication), (error) => error.code === 'PGRST116');
  await assert.rejects(updateMedicationTaken('r1', true), (error) => error.code === 'PGRST116');
});

const reading = (id, day) => ({ ...row, id, recorded_at: `2026-01-0${day}T12:00:00+00:00` });
const page = (rows, total) =>
  new Response(JSON.stringify(rows), {
    status: 200,
    headers: { 'content-type': 'application/json', 'content-range': `${rows.length ? `0-${rows.length - 1}` : '*'}/${total}` },
  });
/** Answers in order; a request too many fails instead of looping. */
const answers = (...pages) => () => pages.shift()?.() ?? json({ message: 'unexpected request' }, 400);
const ids = (records) => records.map(({ id }) => id);

test('readings beyond the row cap of one response are all loaded, newest first', async () => {
  const stored = [reading('a', 2), reading('b', 5), reading('c', 1), reading('d', 4), reading('e', 3)];
  respond = ({ url }) => {
    const after = url.searchParams.get('id')?.replace('gt.', '') ?? '';
    const rest = stored.filter(({ id }) => id > after);
    return page(rest.slice(0, 2), rest.length);
  };
  assert.deepEqual(ids(await fetchHealthRecords()), ['b', 'd', 'e', 'a', 'c']);
  assert.deepEqual(requests.map(({ url }) => url.searchParams.get('id')), [null, 'gt.b', 'gt.d']);
  for (const { url, headers } of requests) {
    assert.equal(url.pathname, '/rest/v1/health_records');
    assert.equal(url.searchParams.get('order'), 'id.asc');
    assert.match(headers.get('prefer'), /count=exact/);
  }
});

test('a history that fits one response takes one request, also when it is empty', async () => {
  respond = answers(() => page([reading('a', 1), reading('b', 2)], 2));
  assert.deepEqual(ids(await fetchHealthRecords()), ['b', 'a']);
  assert.equal(requests.length, 1);
  respond = answers(() => page([], 0));
  assert.deepEqual(await fetchHealthRecords(), []);
  assert.equal(requests.length, 2);
});

test('readings deleted while loading do not fail the load', async () => {
  respond = answers(() => page([reading('a', 1)], 3), () => page([reading('c', 2)], 1));
  assert.deepEqual(ids(await fetchHealthRecords()), ['c', 'a']);
});

for (const [name, second] of [
  ['a failed page', () => json({ message: 'synthetic failure' }, 500)],
  ['an unknown total', () => page([reading('b', 2)], '*')],
  ['a missing total', () => json([reading('b', 2)])],
  ['an empty page with readings left', () => page([], 1)],
  ['a session lost between pages', () => page([], 0)],
]) {
  test(`${name} fails the load instead of shortening the history`, async () => {
    respond = answers(() => page([reading('a', 1)], 2), second);
    await assert.rejects(fetchHealthRecords());
    assert.equal(requests.length, 2);
  });
}
