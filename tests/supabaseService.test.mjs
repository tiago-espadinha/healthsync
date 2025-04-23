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
const service = await import('../src/services/supabaseService.ts');
const {
  createHealthRecord, fetchHealthRecords, updateAppointment, updateAppointmentStatus, updateHealthRecord, updateMedication,
  updateMedicationTaken,
} = service;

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

const stamps = { created_at: '2026-01-01T12:00:00+00:00', updated_at: '2026-01-02T09:00:00+00:00' };
const owner = { id: 'r1', user_id: 'synthetic-user', ...stamps };
const contact = { name: 'Synthetic clinician', specialty: 'Dentist', phone: '555 0100' };
const visitRow = {
  ...owner, appointment_id: 'a1', day: '2026-01-31', said: null, medication_changes: null, follow_up_id: null, visit_questions: [],
};
const rows = {
  symptoms: { ...owner, name: 'Headache', severity: 'mild', notes: null, recorded_at: stamps.created_at },
  doctor_contacts: { ...owner, ...contact, email: null, address: null, notes: null },
  routines: { ...owner, metric: 'weight', repeat: 'daily', weekday: null, time: '08:00:00', scheduled_from: null },
  targets: { ...stamps, user_id: 'synthetic-user', metric: 'weight', min: 60, max: null, secondary_max: null },
  emergency_card: {
    ...stamps, user_id: 'synthetic-user', conditions: null, allergies: 'Nuts', blood_type: null, call_name: null, call_phone: null,
  },
  checkups: { ...owner, name: 'Dentist', every_months: 6, last_done: null, appointment_id: null },
  visits: visitRow,
  visit_questions: { id: 'r1', text: 'Synthetic question' },
};
const user_id = 'synthetic-user';
const time = '2026-01-01T08:00:00.000Z';
const symptom = { name: 'Headache', severity: 'mild' };
const routine = { metric: 'weight', repeat: 'daily', time: '08:00' };
const visit = { appointmentId: 'a1', day: '2026-01-31' };

// Each save: what it sends, to which rows, and that it answers with what was stored.
for (const [name, table, save, method, params, body] of [
  ['a new symptom leaves its time to the database', 'symptoms', (s) => s.createSymptom(user_id, symptom), 'POST', {},
    { user_id, ...symptom, notes: null }],
  ['a new symptom sends the time that was chosen', 'symptoms', (s) => s.createSymptom(user_id, { ...symptom, recordedAt: time }), 'POST', {},
    { user_id, ...symptom, notes: null, recorded_at: time }],
  ['an edited symptom keeps its time and clears its notes', 'symptoms', (s) => s.updateSymptom('r1', { ...symptom, notes: undefined }), 'PATCH',
    { id: 'eq.r1' }, { ...symptom, notes: null }],
  ['a new contact', 'doctor_contacts', (s) => s.createContact(user_id, { ...contact, notes: 'Back door' }), 'POST', {},
    { user_id, ...contact, email: null, address: null, notes: 'Back door' }],
  ['an edited contact clears what was emptied', 'doctor_contacts', (s) => s.updateContact('r1', contact), 'PATCH', { id: 'eq.r1' },
    { ...contact, email: null, address: null, notes: null }],
  ['a new routine keeps Monday', 'routines', (s) => s.createRoutine(user_id, { ...routine, repeat: 'weekly', weekday: 0 }), 'POST', {},
    { user_id, ...routine, repeat: 'weekly', weekday: 0 }],
  ['an edited routine clears its weekday, and sends its start only when that changed', 'routines', (s) => s.updateRoutine('r1', routine),
    'PATCH', { id: 'eq.r1' }, { ...routine, weekday: null }],
  ['a moved routine sends its new start', 'routines', (s) => s.updateRoutine('r1', { ...routine, scheduledFrom: '2026-01-05' }), 'PATCH',
    { id: 'eq.r1' }, { ...routine, weekday: null, scheduled_from: '2026-01-05' }],
  ['a target replaces every value of its metric', 'targets', (s) => s.saveTarget(user_id, 'weight', { min: 60 }), 'POST',
    { on_conflict: 'user_id,metric' }, { user_id, metric: 'weight', min: 60, max: null, secondary_max: null }],
  ['a card sends what was changed, and clears what was emptied', 'emergency_card',
    (s) => s.saveEmergencyCard(user_id, { allergies: 'Nuts', bloodType: undefined }), 'POST', { on_conflict: 'user_id' },
    { user_id, allergies: 'Nuts', blood_type: null }],
  ['a new checkup', 'checkups', (s) => s.createCheckup(user_id, { name: 'Dentist', everyMonths: 6 }), 'POST', {},
    { user_id, name: 'Dentist', every_months: 6, last_done: null }],
  ['a checkup that was done loses its booking and nothing else', 'checkups',
    (s) => s.updateCheckup('r1', { lastDone: '2026-01-31', appointmentId: undefined }), 'PATCH', { id: 'eq.r1' },
    { last_done: '2026-01-31', appointment_id: null }],
  ['an edited checkup leaves its booking alone', 'checkups',
    (s) => s.updateCheckup('r1', { name: 'Dentist', everyMonths: 6, lastDone: undefined }), 'PATCH', { id: 'eq.r1' },
    { name: 'Dentist', every_months: 6, last_done: null }],
  ['visit notes are created or changed by appointment and day, without what was not changed', 'visits',
    (s) => s.saveVisit(user_id, visit, { said: 'All good', followUpId: undefined }), 'POST', { on_conflict: 'appointment_id,day' },
    { user_id, appointment_id: 'a1', day: '2026-01-31', said: 'All good', follow_up_id: null }],
  ['visit notes that move to another day keep their row', 'visits', (s) => s.saveVisit(user_id, visit, {}, 'r1'), 'PATCH', { id: 'eq.r1' },
    { day: '2026-01-31' }],
  ['a new question', 'visit_questions', (s) => s.createVisitQuestion(user_id, 'v1', 'Synthetic question'), 'POST', {},
    { user_id, visit_id: 'v1', text: 'Synthetic question' }],
]) {
  test(`${name}, and fails when nothing was saved`, async () => {
    respond = () => json(rows[table]);
    const saved = await save(service);

    const [{ url, method: sentMethod, body: sentBody, headers }] = requests;
    assert.equal(requests.length, 1);
    assert.equal(url.pathname, `/rest/v1/${table}`);
    assert.equal(sentMethod, method);
    for (const key of ['id', 'on_conflict']) assert.equal(url.searchParams.get(key), params[key] ?? null);
    assert.equal(/resolution=merge-duplicates/.test(headers.get('prefer')), 'on_conflict' in params);
    assert.deepEqual(sentBody, body);
    assert.equal(saved.id, { targets: 'weight', emergency_card: 'card' }[table] ?? 'r1');

    respond = gone;
    await assert.rejects(save(service), (error) => error.code === 'PGRST116');
  });
}

for (const [name, table, remove, params] of [
  ['a symptom', 'symptoms', (s) => s.deleteSymptom('r1'), { id: 'eq.r1' }],
  ['a contact', 'doctor_contacts', (s) => s.deleteContact('r1'), { id: 'eq.r1' }],
  ['a routine', 'routines', (s) => s.deleteRoutine('r1'), { id: 'eq.r1' }],
  ['a target', 'targets', (s) => s.deleteTarget(user_id, 'weight'), { user_id: 'eq.synthetic-user', metric: 'eq.weight' }],
  ['a checkup', 'checkups', (s) => s.deleteCheckup('r1'), { id: 'eq.r1' }],
  ['a question', 'visit_questions', (s) => s.deleteVisitQuestion('r1'), { id: 'eq.r1' }],
]) {
  test(`deleting ${name} deletes only that, and reports a failure`, async () => {
    respond = () => new Response(null, { status: 204 });
    await remove(service);
    assert.equal(requests[0].method, 'DELETE');
    assert.equal(requests[0].url.pathname, `/rest/v1/${table}`);
    assert.deepEqual(Object.fromEntries(requests[0].url.searchParams), params);

    respond = () => json({ message: 'synthetic failure' }, 400);
    await assert.rejects(remove(service));
  });
}

for (const [table, load] of [
  ['doctor_contacts', (s) => s.fetchContacts()],
  ['routines', (s) => s.fetchRoutines()],
  ['targets', (s) => s.fetchTargets()],
  ['emergency_card', (s) => s.fetchEmergencyCard()],
  ['checkups', (s) => s.fetchCheckups()],
]) {
  test(`${table} loads its rows, or fails`, async () => {
    respond = () => json([rows[table]]);
    assert.equal((await load(service)).length, 1);
    assert.equal(requests[0].url.pathname, `/rest/v1/${table}`);

    respond = () => json({ message: 'synthetic failure' }, 400);
    await assert.rejects(load(service));
  });
}

test('symptoms and visits beyond the row cap of one response are all loaded', async () => {
  const day = (id, date) => ({ ...rows.symptoms, id, recorded_at: `2026-01-0${date}T12:00:00+00:00` });
  respond = answers(() => page([day('a', 1), day('b', 3)], 3), () => page([day('c', 2)], 1));
  assert.deepEqual(ids(await service.fetchSymptoms()), ['b', 'c', 'a']);

  const questions = [{ id: 'q2', text: 'First?' }, { id: 'q1', text: 'Second?' }];
  respond = answers(() => page([{ ...visitRow, id: 'a', visit_questions: questions }], 2), () => page([{ ...visitRow, id: 'b' }], 1));
  const visits = await service.fetchVisits();
  assert.deepEqual(ids(visits), ['a', 'b']);
  assert.deepEqual(visits[0].questions, questions);
  assert.deepEqual(requests.map(({ url }) => url.searchParams.get('id')), [null, 'gt.b', null, 'gt.a']);
  assert.equal(requests[2].url.searchParams.get('visit_questions.order'), 'created_at.asc');
});
