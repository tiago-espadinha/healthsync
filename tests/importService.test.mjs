import assert from 'node:assert/strict';
import { before, beforeEach, mock, test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { asUser, database, file } from './local-database.mjs';

// The real client and the real tables and policies, with a stand-in for the Supabase API in between.
const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const SERVER_APPOINTMENT = '00000000-0000-4000-8000-000000000001';

let db;
let user;
/** Whether the client still has its session; without one it asks as nobody. */
let signedIn;
let requests;
/** Decides whether the request with that number is refused, or answered with an error after it was carried out. */
let trouble;

const json = (value, status = 200, headers = {}) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json', ...headers } });

/** Turns a request into SQL. Knows only what the import sends. */
async function run(tx, { method, url, body, prefer }) {
  const table = url.pathname.split('/').at(-1);
  const params = url.searchParams;
  if (method === 'GET') {
    const values = [];
    const filters = [...params].flatMap(([column, filter]) => {
      const [, operator, operand] = /^(eq|gt|in)\.(.*)$/.exec(filter) ?? [];
      if (!operator) return [];
      values.push(operator === 'in' ? operand.slice(1, -1).split(',').map((id) => id.replaceAll('"', '')) : operand);
      return [`${column} ${{ eq: '=', gt: '>', in: '= ANY' }[operator]} ($${values.length})`];
    });
    const questions = table === 'visits'
      ? `, (SELECT COALESCE(json_agg(q ORDER BY q.created_at), '[]') FROM visit_questions q WHERE q.visit_id = visits.id) AS visit_questions`
      : '';
    return tx.query(
      `SELECT to_jsonb(found) AS row FROM (SELECT *${questions} FROM ${table} ${filters.length ? `WHERE ${filters.join(' AND ')}` : ''}) found`,
      values,
    );
  }

  if (method === 'DELETE') {
    const ids = params.get('medication_id').slice(4, -1).split(',');
    return tx.query(`DELETE FROM ${table} WHERE medication_id = ANY ($1) RETURNING to_jsonb(${table}) AS row`, [ids]);
  }

  const rows = [body].flat();
  const columns = params.get('columns')?.replaceAll('"', '').split(',') ?? Object.keys(rows[0]);
  if (method === 'PATCH') {
    return tx.query(
      `UPDATE ${table} SET ${columns.map((column) => `${column} = sent.${column}`).join(', ')}
         FROM jsonb_populate_record(NULL::${table}, $1) sent WHERE ${table}.id = $2 RETURNING to_jsonb(${table}) AS row`,
      [body, params.get('id').slice(3)],
    );
  }
  const update = columns.map((column) => `${column} = EXCLUDED.${column}`).join(', ');
  return tx.query(
    `INSERT INTO ${table} (${columns}) SELECT ${columns} FROM jsonb_populate_recordset(NULL::${table}, $1)
       ON CONFLICT (${params.get('on_conflict') ?? 'id'}) DO ${prefer.includes('ignore-duplicates') ? 'NOTHING' : `UPDATE SET ${update}`}
       RETURNING to_jsonb(${table}) AS row`,
    [JSON.stringify(rows)],
  );
}

const supabase = createClient('https://healthsync.test', 'synthetic-key', {
  auth: { persistSession: false, autoRefreshToken: false },
  global: {
    fetch: async (address, { method, body, headers }) => {
      const sent = new Headers(headers);
      const request = { method, url: new URL(address), body: body && JSON.parse(body), prefer: sent.get('prefer') ?? '' };
      requests.push(request);
      const wrong = trouble(requests.length, request);
      // A status that the client does not try again by itself.
      if (wrong === 'refused') return json({ message: 'refused' }, 400);
      try {
        const { rows } = await asUser(db, user, (tx) => run(tx, request));
        if (wrong === 'lost') return json({ message: 'lost' }, 400);
        const found = rows.map(({ row }) => ({ ...row, visit_questions: row.visit_questions ?? [] }));
        const single = sent.get('accept')?.includes('vnd.pgrst.object');
        return json(single ? found[0] : found, 200, { 'content-range': `*/${found.length}` });
      } catch (error) {
        return json({ code: error.code, message: error.message }, 400);
      }
    },
  },
});
supabase.auth.getSession = async () =>
  signedIn
    ? { data: { session: { access_token: 'synthetic-token', user: { id: user } } }, error: null }
    : { data: { session: null }, error: new Error('The session could not be renewed.') };
mock.module('../src/lib/supabase.ts', { exports: { supabase } });
const { importDeviceRows } = await import('../src/services/importService.ts');

const made = '2025-01-02T08:00:00.000Z';
const stamp = { createdAt: made, updatedAt: '2025-01-03T08:00:00.000Z' };
const later = { createdAt: made, updatedAt: '2025-02-01T08:00:00.000Z' };
const none = () => ({
  healthRecords: [], appointments: [], medications: [], symptoms: [], doctorContacts: [],
  visits: [], routines: [], targets: [], emergencyCard: [], checkups: [],
});
/** One or more entries of every kind, linked to each other. */
const everything = () => ({
  healthRecords: [
    { id: 'r1', type: 'blood_pressure', value: 121, secondaryValue: 81, unit: 'mmHg', notes: 'After breakfast', recordedAt: '2025-01-01T07:00:00.000Z', ...stamp },
    { id: 'r2', type: 'steps', value: 4000, unit: 'steps', recordedAt: '2025-01-01T07:00:00.000Z', ...stamp },
  ],
  appointments: [
    { id: 'a1', doctorName: 'Dr. Synthetic', type: 'dental', date: '2025-01-31', time: '09:30', status: 'cancelled', recurrence: 'monthly', title: 'Cleaning', notes: 'Bring the last X-ray', exceptions: { '2025-02-28': { cancelled: true } }, ...stamp },
    // As the first version saved it.
    { id: 'a2', doctorName: 'Dr. Synthetic', type: 'general', date: '2025-02-28', time: '10:00', status: 'scheduled', ...stamp },
  ],
  medications: [
    { id: 'm1', name: 'Iron', time: '08:00', dosage: '5 mg', pillCount: 28, fullCount: 30, takenDays: [{ day: '2025-01-02', pill: true }, { day: '2025-01-03', pill: false }], ...stamp },
    { id: 'm2', name: 'Magnesium', time: '21:00', ...stamp },
  ],
  symptoms: [{ id: 's1', name: 'Cough', severity: 'mild', notes: 'At night', recordedAt: '2025-01-01T07:00:00.000Z', ...stamp }],
  doctorContacts: [{ id: 'd1', name: 'Dr. Synthetic', specialty: 'General', phone: '000', email: 'doctor@example.test', ...stamp }],
  visits: [
    { id: 'v1', appointmentId: 'a1', day: '2025-01-31', said: 'Rest', followUpId: 'a2', questions: [{ id: 'q1', text: 'First?' }, { id: 'q2', text: 'Second?' }], ...stamp },
  ],
  routines: [{ id: 'o1', metric: 'sleep', repeat: 'weekly', weekday: 0, time: '08:00', scheduledFrom: '2025-01-02', ...stamp }],
  targets: [{ id: 'weight', min: 70, max: 75, ...stamp }],
  emergencyCard: [{ id: 'card', allergies: 'Penicillin', bloodType: 'O+', ...stamp }],
  checkups: [{ id: 'c1', name: 'Dentist', everyMonths: 6, lastDone: '2024-08-01', appointmentId: 'a1', ...stamp }],
});
const ENTRIES = 13;

const COUNTS = {
  health_records: 2, appointments: 2, medications: 2, dose_days: 2, symptoms: 1, doctor_contacts: 1, visits: 1,
  visit_questions: 2, routines: 1, targets: 1, emergency_card: 1, checkups: 1,
};
const all = async (table, owner = A) =>
  (await db.query(`SELECT to_jsonb(t) AS row FROM ${table} t WHERE user_id = $1 ORDER BY created_at`, [owner])).rows.map(({ row }) => row);
const counts = async (owner = A) =>
  Object.fromEntries(await Promise.all(Object.keys(COUNTS).map(async (table) => [table, (await all(table, owner)).length])));
const add = (table, row, owner = A) =>
  asUser(db, owner, (tx) => tx.query(
    `INSERT INTO ${table} (user_id, ${Object.keys(row)}) VALUES ($1, ${Object.keys(row).map((_, index) => `$${index + 2}`)})`,
    [owner, ...Object.values(row)],
  ));
const serverAppointment = { id: SERVER_APPOINTMENT, doctor_name: 'Dr. Server', type: 'general', date: '2025-01-10', time: '09:00' };
const time = (text) => new Date(text).toISOString();

before(async () => {
  db = await database(await file('schema.sql'));
});

beforeEach(async () => {
  await db.exec('TRUNCATE auth.users CASCADE');
  await db.query('INSERT INTO auth.users VALUES ($1), ($2)', [A, B]);
  user = A;
  signedIn = true;
  requests = [];
  trouble = () => undefined;
});

test('every kind of entry arrives with its values, dates and links', async () => {
  assert.equal(await importDeviceRows(A, 'guest', everything()), ENTRIES);
  assert.deepEqual(await counts(), COUNTS);

  const [reading] = await all('health_records');
  assert.deepEqual([reading.value, reading.secondary_value, time(reading.recorded_at)], [121, 81, '2025-01-01T07:00:00.000Z']);
  assert.deepEqual([time(reading.created_at), time(reading.updated_at)], [stamp.createdAt, stamp.updatedAt]);
  assert.deepEqual((await all('health_records')).map(({ notes }) => notes).sort(), ['After breakfast', null]);

  const appointments = await all('appointments');
  const dentist = appointments.find((row) => row.type === 'dental');
  const followUp = appointments.find((row) => row.type === 'general');
  assert.deepEqual([dentist.status, dentist.recurrence, followUp.recurrence], ['cancelled', 'monthly', 'none']);
  assert.deepEqual([dentist.title, dentist.notes, followUp.title, followUp.notes], ['Cleaning', 'Bring the last X-ray', null, null]);
  assert.deepEqual([dentist.exceptions, followUp.exceptions], [{ '2025-02-28': { cancelled: true } }, {}]);

  const iron = (await all('medications')).find((row) => row.name === 'Iron');
  assert.deepEqual([iron.dosage, iron.pill_count, iron.full_count, iron.taken_today, time(iron.created_at)], ['5 mg', 28, 30, false, made]);
  const doses = (await all('dose_days')).map((row) => [row.medication_id, row.day, row.pill]).sort((a, b) => a[1].localeCompare(b[1]));
  assert.deepEqual(doses, [[iron.id, '2025-01-02', true], [iron.id, '2025-01-03', false]]);

  const [visit] = await all('visits');
  assert.deepEqual([visit.appointment_id, visit.follow_up_id, visit.day, visit.said], [dentist.id, followUp.id, '2025-01-31', 'Rest']);
  assert.deepEqual((await all('visit_questions')).map((row) => [row.visit_id, row.text]), [[visit.id, 'First?'], [visit.id, 'Second?']]);
  const [checkup] = await all('checkups');
  assert.deepEqual([checkup.appointment_id, checkup.every_months, checkup.last_done], [dentist.id, 6, '2024-08-01']);

  const [symptom] = await all('symptoms');
  assert.deepEqual([symptom.name, symptom.severity, symptom.notes], ['Cough', 'mild', 'At night']);
  const [contact] = await all('doctor_contacts');
  assert.deepEqual([contact.phone, contact.email, contact.address], ['000', 'doctor@example.test', null]);
  const [routine] = await all('routines');
  assert.deepEqual([routine.repeat, routine.weekday, routine.scheduled_from], ['weekly', 0, '2025-01-02']);
  const [target] = await all('targets');
  assert.deepEqual([target.metric, target.min, target.max, target.secondary_max], ['weight', 70, 75, null]);
  const [card] = await all('emergency_card');
  assert.deepEqual([card.allergies, card.blood_type, card.conditions], ['Penicillin', 'O+', null]);
});

test('importing twice changes nothing', async () => {
  await importDeviceRows(A, 'guest', everything());
  const first = await Promise.all(Object.keys(COUNTS).map((table) => all(table)));
  assert.equal(await importDeviceRows(A, 'guest', everything()), ENTRIES);
  assert.deepEqual(await Promise.all(Object.keys(COUNTS).map((table) => all(table))), first);
});

for (const kind of ['refused', 'lost']) {
  test(`whichever request is ${kind}, the import fails and the next attempt completes it`, async () => {
    await importDeviceRows(A, 'guest', everything());
    const total = requests.length;
    for (let failing = 1; failing <= total; failing++) {
      await db.exec('TRUNCATE auth.users CASCADE');
      await db.query('INSERT INTO auth.users VALUES ($1)', [A]);
      requests = [];
      trouble = (number) => (number === failing ? kind : undefined);
      await assert.rejects(importDeviceRows(A, 'guest', everything()), undefined, `request ${failing}`);
      assert.equal(requests.length, failing);
      trouble = () => undefined;
      await importDeviceRows(A, 'guest', everything());
      assert.deepEqual(await counts(), COUNTS, `after request ${failing}`);
    }
  });
}

test('a long history is sent in parts, and a failing part fails the import', async () => {
  const [reading] = everything().healthRecords;
  const rows = { ...none(), healthRecords: Array.from({ length: 1201 }, (_, index) => ({ ...reading, id: `r${index}` })) };
  trouble = (number) => (number === 3 ? 'refused' : undefined);
  await assert.rejects(importDeviceRows(A, 'guest', rows));
  assert.deepEqual(requests.map(({ body }) => body.length), [500, 500, 201]);
  trouble = () => undefined;
  await importDeviceRows(A, 'guest', rows);
  assert.equal((await all('health_records')).length, 1201);
});

test('after a failed attempt, the newer change wins, on the device or in the account', async () => {
  const rows = everything();
  await importDeviceRows(A, 'guest', rows);
  await asUser(db, A, (tx) => tx.query(`UPDATE symptoms SET name = 'Fever'`));

  rows.healthRecords[0] = { ...rows.healthRecords[0], value: 130, notes: undefined, ...later };
  rows.symptoms[0] = { ...rows.symptoms[0], name: 'Headache', ...later };
  rows.appointments[0] = { ...rows.appointments[0], title: undefined, notes: undefined, ...later };
  await importDeviceRows(A, 'guest', rows);
  assert.deepEqual((await all('health_records')).map(({ value }) => value).sort(), [130, 4000]);
  // A note cleared on the device is cleared in the account too.
  assert.deepEqual((await all('health_records')).map(({ notes }) => notes), [null, null]);
  assert.deepEqual((await all('symptoms')).map(({ name }) => name), ['Fever']);
  assert.deepEqual((await all('appointments')).map(({ title, notes }) => [title, notes]), [[null, null], [null, null]]);
});

test('the target, card and notes of the account stay, and only their empty fields are filled in', async () => {
  await add('appointments', serverAppointment);
  await add('visits', { appointment_id: SERVER_APPOINTMENT, day: '2025-01-10', said: 'From the account' });
  await add('targets', { metric: 'weight', max: 60 });
  await add('emergency_card', { allergies: 'Latex', conditions: '' });
  const visit = {
    id: 'v1', appointmentId: SERVER_APPOINTMENT, day: '2025-01-10', said: 'From the device', medicationChanges: 'Less iron',
    questions: [{ id: 'q1', text: 'Still here?' }], ...stamp,
  };
  await importDeviceRows(A, 'account', {
    ...none(),
    visits: [visit],
    targets: [{ id: 'weight', min: 70, max: 75, ...stamp }, { id: 'sleep', min: 7, ...stamp }],
    emergencyCard: [{ id: 'card', allergies: 'Penicillin', conditions: 'Asthma', ...stamp }],
  });

  const visits = await all('visits');
  assert.deepEqual(visits.map((row) => [row.said, row.medication_changes]), [['From the account', 'Less iron']]);
  assert.deepEqual((await all('visit_questions')).map((row) => [row.visit_id, row.text]), [[visits[0].id, 'Still here?']]);
  assert.deepEqual((await all('targets')).map((row) => [row.metric, row.min, row.max]).sort(), [['sleep', 7, null], ['weight', null, 60]]);
  assert.deepEqual((await all('emergency_card')).map((row) => [row.allergies, row.conditions]), [['Latex', 'Asthma']]);
});

test('notes imported earlier can have moved to another day in the account', async () => {
  await importDeviceRows(A, 'guest', everything());
  await asUser(db, A, (tx) => tx.query(`UPDATE visits SET day = '2025-02-07'`));
  await importDeviceRows(A, 'guest', everything());
  assert.deepEqual((await all('visits')).map(({ day }) => day), ['2025-02-07']);
});

test('notes of an appointment that moved in the account join the notes shown there', async () => {
  const visit = (id, appointmentId) => ({
    id, appointmentId, day: '2025-01-10', said: 'From the device', medicationChanges: 'Less iron', questions: [{ id: `q-${id}`, text: 'Why?' }], ...stamp,
  });
  const weekly = '00000000-0000-4000-8000-000000000003';
  await add('appointments', serverAppointment);
  await add('appointments', { ...serverAppointment, id: weekly, recurrence: 'weekly' });
  await add('visits', { appointment_id: SERVER_APPOINTMENT, day: '2025-01-17', said: 'From the account' });
  await add('visits', { appointment_id: weekly, day: '2025-01-17', said: 'From the account' });
  await importDeviceRows(A, 'account', { ...none(), visits: [visit('single', SERVER_APPOINTMENT), visit('series', weekly)] });

  const notes = (await all('visits')).map((row) => [row.appointment_id, row.day, row.said, row.medication_changes]).sort();
  assert.deepEqual(notes, [
    [SERVER_APPOINTMENT, '2025-01-17', 'From the account', 'Less iron'],
    [weekly, '2025-01-10', 'From the device', 'Less iron'],
    [weekly, '2025-01-17', 'From the account', null],
  ]);
});

test('a dose unticked on the device after a failed attempt is not taken in the account', async () => {
  const rows = everything();
  await importDeviceRows(A, 'guest', rows);
  rows.medications[0] = { ...rows.medications[0], pillCount: 29, takenDays: [{ day: '2025-01-03', pill: true }], ...later };
  await importDeviceRows(A, 'guest', rows);
  assert.deepEqual((await all('dose_days')).map(({ day, pill }) => [day, pill]), [['2025-01-03', true]]);
  assert.equal((await all('medications')).find(({ name }) => name === 'Iron').pill_count, 29);
});

test('a lost session is not mistaken for appointments that are gone', async () => {
  await add('appointments', serverAppointment);
  signedIn = false;
  const visits = [{ id: 'v1', appointmentId: SERVER_APPOINTMENT, day: '2025-01-10', questions: [], ...stamp }];
  await assert.rejects(importDeviceRows(A, 'account', { ...none(), visits }));
});

test('links to appointments that are gone, or never were ids, do not stop the import', async () => {
  await add('appointments', serverAppointment);
  const visit = (id, appointmentId, followUpId) => ({ id, appointmentId, followUpId, day: '2025-01-10', questions: [{ id: `q-${id}`, text: 'Why?' }], ...stamp });
  const checkup = (id, appointmentId) => ({ id, name: id, everyMonths: 6, appointmentId, ...stamp });
  const gone = '00000000-0000-4000-8000-000000000002';
  const moved = await importDeviceRows(A, 'account', {
    ...none(),
    visits: [visit('kept', SERVER_APPOINTMENT, gone), visit('orphan', gone), visit('old', 'not-an-id')],
    checkups: [checkup('booked', SERVER_APPOINTMENT), checkup('unbooked', gone), checkup('odd', 'not-an-id')],
  });

  assert.equal(moved, 4);
  assert.deepEqual((await all('visits')).map((row) => [row.appointment_id, row.follow_up_id]), [[SERVER_APPOINTMENT, null]]);
  assert.equal((await all('visit_questions')).length, 1);
  const links = Object.fromEntries((await all('checkups')).map((row) => [row.name, row.appointment_id]));
  assert.deepEqual(links, { booked: SERVER_APPOINTMENT, unbooked: null, odd: null });
});

test('an entry the database refuses fails the import', async () => {
  const rows = everything();
  rows.routines[0].weekday = undefined;
  await assert.rejects(importDeviceRows(A, 'guest', rows), { code: '23514' });
});

test('entries of two owners on the device with the same id are both kept', async () => {
  const { symptoms } = everything();
  await importDeviceRows(A, 'account', { ...none(), symptoms });
  await importDeviceRows(A, 'guest', { ...none(), symptoms });
  assert.equal((await all('symptoms')).length, 2);
});

test('an attempt with one account does not keep the entries from another', async () => {
  await importDeviceRows(A, 'guest', everything());
  user = B;
  await importDeviceRows(B, 'guest', everything());
  assert.deepEqual(await counts(B), COUNTS);
  assert.deepEqual(await counts(A), COUNTS);
});

test('entries cannot be imported into an account that is not signed in', async () => {
  user = B;
  await assert.rejects(importDeviceRows(A, 'guest', everything()), { code: '42501' });
  assert.equal((await all('health_records')).length, 0);
});
