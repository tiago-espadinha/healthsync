import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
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
  createHealthRecord, fetchHealthRecords, updateAppointment, updateAppointmentStatus, updateHealthRecord,
} = service;

const appointmentRow = {
  id: 'r1', user_id: 'synthetic-user', doctor_name: 'Synthetic clinician', type: 'dental', date: '2026-01-31', time: '09:30:00',
  status: 'confirmed', recurrence: 'none', title: null, notes: null, created_at: '2026-01-01T12:00:00+00:00', updated_at: '2026-01-02T09:00:00+00:00',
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

test('an update writes a note, clears it, or leaves it alone', async () => {
  await updateHealthRecord('r1', { value: 70, notes: 'After breakfast' });
  await updateHealthRecord('r1', { value: 70, notes: undefined });
  await updateHealthRecord('r1', { value: 70 });
  assert.equal(requests[0].body.notes, 'After breakfast');
  assert.equal(requests[1].body.notes, null);
  assert.ok(!('notes' in requests[2].body));
});

test('a new reading sends its note', async () => {
  await createHealthRecord('synthetic-user', 'weight', 70, 'kg', undefined, undefined, 'After breakfast');
  assert.equal(requests[0].body.notes, 'After breakfast');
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

test('an appointment update sends a new title, and clears an emptied note', async () => {
  respond = () => json({ ...appointmentRow, title: 'Eye test' });
  const saved = await updateAppointment('r1', { ...appointment, title: 'Eye test', notes: undefined });
  assert.deepEqual([requests[0].body.title, requests[0].body.notes], ['Eye test', null]);
  assert.deepEqual([saved.title, saved.notes], ['Eye test', undefined]);
});

test('an appointment update clears the changed dates only when told to', async () => {
  respond = () => json(appointmentRow);
  await updateAppointment('r1', { ...appointment, exceptions: {} });
  assert.deepEqual(requests[0].body.exceptions, {});
});

test('a change of one date calls the function for that date', async () => {
  const exceptions = { '2026-02-07': { cancelled: true } };
  respond = () => json({ ...appointmentRow, exceptions });
  const saved = await service.changeAppointmentDate('r1', '2026-02-07', { cancelled: true });
  assert.equal(requests[0].url.pathname, '/rest/v1/rpc/change_appointment_date');
  assert.deepEqual(requests[0].body, { appointment: 'r1', day: '2026-02-07', change: { cancelled: true } });
  assert.deepEqual(saved.exceptions, exceptions);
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
  pill_count: 29, full_count: 30, created_at: '2026-01-01T12:00:00+00:00', updated_at: '2026-01-02T09:00:00+00:00',
};
const medication = { name: 'Synthetic', time: '08:00', dosage: undefined };
const missing = () => json({ code: 'P0002', message: 'query returned no rows', details: null, hint: null }, 500);

// Each change of a medication: the function it calls, and what it sends.
for (const [name, save, path, body] of [
  ['an edit clears an empty dosage and leaves the counts alone', (s) => s.updateMedication('r1', medication), 'edit_medication',
    { medication: 'r1', changes: { name: 'Synthetic', time: '08:00', dosage: null } }],
  ['an edit can stop the counting', (s) => s.updateMedication('r1', { ...medication, pillCount: undefined, fullCount: undefined }),
    'edit_medication', { medication: 'r1', changes: { name: 'Synthetic', time: '08:00', dosage: null, pill_count: null, full_count: null } }],
  ['a refill sends only the counts, and the day of an old tick', (s) => s.updateMedication('r1', { pillCount: 0, fullCount: 0 }, '2026-01-02'),
    'edit_medication', { medication: 'r1', changes: { pill_count: 0, full_count: 0 }, old_day: '2026-01-02' }],
  ['a tick names its day', (s) => s.updateMedicationTaken('r1', '2026-01-03', true), 'set_dose_taken',
    { medication: 'r1', dose_day: '2026-01-03', taken: true }],
  ['an untick keeps the day of an old tick', (s) => s.updateMedicationTaken('r1', '2026-01-03', false, '2026-01-02'), 'set_dose_taken',
    { medication: 'r1', dose_day: '2026-01-03', taken: false, old_day: '2026-01-02' }],
]) {
  test(`${name}, and fails for a medication that is gone`, async () => {
    respond = () => json(medicationRow);
    const saved = await save(service);

    assert.equal(requests.length, 1);
    assert.equal(requests[0].method, 'POST');
    assert.equal(requests[0].url.pathname, `/rest/v1/rpc/${path}`);
    assert.deepEqual(requests[0].body, body);
    assert.equal(saved.pillCount, 29);
    assert.equal(saved.updatedAt, medicationRow.updated_at);

    respond = missing;
    await assert.rejects(save(service), (error) => error.code === 'P0002');
  });
}

test('a new medication is full with the count it starts with', async () => {
  respond = () => json(medicationRow);
  await service.createMedication('synthetic-user', 'Synthetic', '08:00', undefined, 30);
  await service.createMedication('synthetic-user', 'Synthetic', '08:00');
  assert.deepEqual(requests.map(({ body }) => [body.pill_count, body.full_count]), [[30, 30], [null, null]]);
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
  health_records: row,
  appointments: appointmentRow,
  medications: medicationRow,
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
const appointmentSent = { doctor_name: 'Synthetic clinician', type: 'dental', date: '2026-01-31', time: '09:30' };

// Each save: what it sends, to which rows, and that it answers with what was stored.
for (const [name, table, save, method, params, body] of [
  ['a new reading', 'health_records', (s) => s.createHealthRecord(user_id, 'weight', 70, 'kg'), 'POST', {},
    { user_id, type: 'weight', value: 70, unit: 'kg', secondary_value: null }],
  ['a new medication', 'medications', (s) => s.createMedication(user_id, 'Synthetic', '08:00', '5 mg', 30), 'POST', {},
    { user_id, name: 'Synthetic', time: '08:00', dosage: '5 mg', pill_count: 30, full_count: 30 }],
  ['a new appointment does not repeat unless asked', 'appointments',
    (s) => s.createAppointment(user_id, 'Synthetic clinician', 'dental', '2026-01-31', '09:30'), 'POST', {},
    { user_id, ...appointmentSent, recurrence: 'none', title: null, notes: null }],
  ['a new repeating appointment', 'appointments',
    (s) => s.createAppointment(user_id, 'Synthetic clinician', 'dental', '2026-01-31', '09:30', 'monthly'), 'POST', {},
    { user_id, ...appointmentSent, recurrence: 'monthly', title: null, notes: null }],
  ['a new appointment with a title and a note', 'appointments',
    (s) => s.createAppointment(user_id, 'Synthetic clinician', 'dental', '2026-01-31', '09:30', 'none', { title: 'Eye test', notes: 'Bring glasses' }),
    'POST', {}, { user_id, ...appointmentSent, recurrence: 'none', title: 'Eye test', notes: 'Bring glasses' }],
  ['a new symptom leaves its time to the database', 'symptoms', (s) => s.createSymptom(user_id, symptom), 'POST', {},
    { user_id, ...symptom, notes: null }],
  ['a new symptom sends the time that was chosen', 'symptoms', (s) => s.createSymptom(user_id, { ...symptom, recordedAt: time }), 'POST', {},
    { user_id, ...symptom, notes: null, recorded_at: time }],
  ['an edited symptom keeps its time and clears its notes', 'symptoms', (s) => s.updateSymptom('r1', { ...symptom, notes: undefined }), 'PATCH',
    { id: 'eq.r1' }, { ...symptom, notes: null }],
  ['a new contact', 'doctor_contacts', (s) => s.createContact(user_id, { ...contact, notes: 'Back door' }), 'POST', {},
    { user_id, ...contact, email: null, address: null, notes: 'Back door' }],
  ['an edited contact clears what was emptied', 'doctor_contacts',
    (s) => s.updateContact('r1', { email: undefined, notes: undefined }), 'PATCH', { id: 'eq.r1' }, { email: null, notes: null }],
  ['an edited contact sends what was changed and nothing else', 'doctor_contacts',
    (s) => s.updateContact('r1', { phone: '555 0199' }), 'PATCH', { id: 'eq.r1' }, { phone: '555 0199' }],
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
  ['a reading', 'health_records', (s) => s.deleteHealthRecord('r1'), { id: 'eq.r1' }],
  ['an appointment', 'appointments', (s) => s.deleteAppointment('r1'), { id: 'eq.r1' }],
  ['a medication', 'medications', (s) => s.deleteMedication('r1'), { id: 'eq.r1' }],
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

for (const [table, load, stored] of [
  ['symptoms', (s) => s.fetchSymptoms(), rows.symptoms],
  ['visits', (s) => s.fetchVisits(), visitRow],
]) {
  test(`a failed page of ${table} fails the load instead of shortening the list`, async () => {
    respond = answers(() => page([stored], 2), () => json({ message: 'synthetic failure' }, 500));
    await assert.rejects(load(service), { message: 'synthetic failure' });
    assert.equal(requests.length, 2);
  });
}

test('medications load with every day they were taken, or fail', async () => {
  const day = (id, medication_id, date, pill) => ({ id, medication_id, day: `2026-01-0${date}`, pill });
  const days = [() => page([day('a', 'm1', 2, true), day('b', 'm2', 2, false)], 3), () => page([day('c', 'm1', 3, false)], 1)];
  const stored = ['m1', 'm2', 'm3'].map((id) => ({ ...medicationRow, id }));
  respond = ({ url }) => (url.pathname.endsWith('/dose_days') ? days.shift()() : page(stored, 3));

  assert.deepEqual((await service.fetchMedications()).map(({ id, takenDays }) => [id, takenDays]), [
    ['m1', [{ day: '2026-01-02', pill: true }, { day: '2026-01-03', pill: false }]],
    ['m2', [{ day: '2026-01-02', pill: false }]],
    ['m3', []],
  ]);

  for (const failing of ['/dose_days', '/medications']) {
    respond = ({ url }) => {
      if (url.pathname.endsWith(failing)) return json({ message: 'synthetic failure' }, 400);
      return url.pathname.endsWith('/dose_days') ? page([], 0) : page(stored, 3);
    };
    await assert.rejects(service.fetchMedications());
  }
});

// Each long list: its stored rows, in the order of their ids. The app shows them as b, c, a.
for (const [table, load, stored] of [
  ['appointments', (s) => s.fetchAppointments(),
    ['2026-03-01', '2026-01-05', '2026-02-01'].map((date, at) => ({ ...appointmentRow, id: 'abc'[at], date }))],
  ['medications', (s) => s.fetchMedications(),
    ['21:00:00', '08:00:00', '13:00:00'].map((time, at) => ({ ...medicationRow, id: 'abc'[at], time }))],
]) {
  const listed = (first, second) => {
    const pages = [first, second];
    return ({ url }) => (url.pathname.endsWith('/dose_days') ? page([], 0) : (pages.shift()?.() ?? json({}, 400)));
  };

  test(`${table} beyond the row cap of one response are all loaded, in the order shown`, async () => {
    respond = listed(() => page(stored.slice(0, 2), 3), () => page(stored.slice(2), 1));
    assert.deepEqual(ids(await load(service)), ['b', 'c', 'a']);
    const asked = requests.filter(({ url }) => url.pathname.endsWith(`/${table}`));
    assert.deepEqual(asked.map(({ url }) => url.searchParams.get('id')), [null, 'gt.b']);
    for (const { url, headers } of asked) {
      assert.equal(url.searchParams.get('order'), 'id.asc');
      assert.match(headers.get('prefer'), /count=exact/);
    }
  });

  test(`a failed page of ${table} fails the load instead of shortening the list`, async () => {
    respond = listed(() => page(stored.slice(0, 2), 3), () => json({ message: 'synthetic failure' }, 500));
    await assert.rejects(load(service), { message: 'synthetic failure' });
  });
}

const schema = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
const TABLES = [...schema.matchAll(/^CREATE TABLE (\w+)/gm)].map(([, name]) => name).sort();

/** Answers one row for each request, of two that each table holds. */
function twoRowsInPagesOfOne({ url }) {
  const second = url.searchParams.has('id');
  const short = ['targets', 'emergency_card'].includes(url.pathname.split('/').at(-1));
  return page([{ id: second ? 'b' : 'a' }], short || second ? 1 : 2);
}

test('an export holds every table of the schema, page by page, for the one account', async () => {
  respond = twoRowsInPagesOfOne;
  const rows = await service.exportRows('synthetic-user');

  assert.deepEqual(Object.keys(rows).sort(), TABLES);
  for (const [table, list] of Object.entries(rows)) {
    assert.equal(list.length, ['targets', 'emergency_card'].includes(table) ? 1 : 2, table);
  }
  assert.ok(requests.every(({ url, method }) => method === 'GET' && url.searchParams.get('user_id') === 'eq.synthetic-user'));
});

for (const table of ['visit_questions', 'emergency_card']) {
  test(`an export fails as a whole when ${table} cannot be read`, async () => {
    respond = (request) =>
      request.url.pathname.endsWith(table) ? json({ message: 'refused' }, 500) : twoRowsInPagesOfOne(request);
    await assert.rejects(service.exportRows('synthetic-user'));
  });
}

test('deleting the account names nobody, and reports a failure', async () => {
  respond = () => new Response(null, { status: 204 });
  await service.deleteAccount();
  assert.equal(requests[0].url.pathname, '/rest/v1/rpc/delete_account');
  assert.deepEqual(requests[0].body, {});

  respond = () => json({ message: 'refused' }, 500);
  await assert.rejects(service.deleteAccount());
});
