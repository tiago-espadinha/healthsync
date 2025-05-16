import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { before, beforeEach, describe, test } from 'node:test';
import { asUser, database, file } from './local-database.mjs';

// The SQL files on a real Postgres.
const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const migrationNames = (await readdir(new URL('../supabase/migrations', import.meta.url))).sort();
/** Without the comment that says how to apply it. */
const statements = async (name) => (await file(`migrations/${name}`)).replace(/^(--.*\n)+\n?/, '').trim();

/** One row of each table, of user A; the later ones refer to the earlier ones. */
const ROWS = {
  health_records: { id: id(1), type: 'weight', value: 70, unit: 'kg' },
  appointments: { id: id(2), doctor_name: 'Synthetic', type: 'general', date: '2026-01-02', time: '09:00' },
  medications: { id: id(3), name: 'Synthetic', time: '08:00' },
  symptoms: { id: id(4), name: 'Headache', severity: 'mild' },
  doctor_contacts: { id: id(5), name: 'Synthetic', specialty: 'General', phone: '000' },
  routines: { id: id(6), metric: 'weight', repeat: 'daily', time: '08:00' },
  targets: { metric: 'weight', max: 80 },
  emergency_card: { allergies: 'Synthetic' },
  checkups: { id: id(7), name: 'Dentist', every_months: 6, appointment_id: id(2) },
  visits: { id: id(8), appointment_id: id(2), day: '2026-01-02', follow_up_id: id(2) },
  visit_questions: { id: id(9), visit_id: id(8), text: 'Synthetic?' },
  dose_days: { id: id(10), medication_id: id(3), day: '2026-01-02' },
};
const TABLES = Object.keys(ROWS);
/** What an upsert into a table conflicts on, where that is not the id. */
const KEYS = { visits: 'appointment_id, day', dose_days: 'medication_id, day', targets: 'user_id, metric', emergency_card: 'user_id' };

let db;
const insert = (run, table, row, onConflict = '') => {
  const columns = Object.keys(row);
  return run.query(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(', ')}) ${onConflict}`,
    Object.values(row),
  );
};
const as = (user, run) => asUser(db, user, run);
/** The columns and rules of the tables, and the functions, whatever order they were made in. */
const shape = async (database) => {
  const { rows } = await database.query(`
    SELECT concat_ws(' ', table_name, column_name, data_type, is_nullable, column_default) AS line
      FROM information_schema.columns WHERE table_schema = 'public'
    UNION ALL SELECT concat_ws(' ', conrelid::regclass, conname, pg_get_constraintdef(oid))
      FROM pg_constraint WHERE connamespace = 'public'::regnamespace
    UNION ALL SELECT concat_ws(' ', tablename, policyname, roles, cmd, qual, with_check) FROM pg_policies
    UNION ALL SELECT indexdef FROM pg_indexes WHERE schemaname = 'public'
    UNION ALL SELECT concat_ws(' ', pg_get_functiondef(oid), proacl) FROM pg_proc
      WHERE pronamespace = 'public'::regnamespace AND prolang IN (SELECT oid FROM pg_language WHERE lanname IN ('plpgsql', 'sql'))
    ORDER BY line`);
  return rows.map(({ line }) => line);
};
const all = async (table) => (await db.query(`SELECT * FROM ${table}`)).rows;

before(async () => {
  db = await database(await file('schema.sql'));
});

beforeEach(async () => {
  // Takes every row with it, faster than TRUNCATE.
  await db.exec('DELETE FROM auth.users');
  await db.query('INSERT INTO auth.users VALUES ($1), ($2)', [A, B]);
  await as(A, async (tx) => {
    for (const [table, row] of Object.entries(ROWS)) await insert(tx, table, { user_id: A, ...row });
  });
});

test('every table is covered here and has row level security', async () => {
  const { rows } = await db.query(
    `SELECT relname, relrowsecurity FROM pg_class WHERE relkind IN ('r', 'p', 'v', 'm') AND relnamespace = 'public'::regnamespace`,
  );
  assert.deepEqual(rows.map(({ relname }) => relname).sort(), [...TABLES].sort());
  assert.deepEqual(rows.filter((row) => !row.relrowsecurity), []);
});

test('an existing database that takes the migrations ends up like a new one', async () => {
  let schema = await file('schema.sql');
  const later = migrationNames.slice(1);
  for (const name of later) {
    const sql = await statements(name);
    assert.ok(schema.includes(sql), `schema.sql lacks the statements of ${name}`);
    schema = schema.replace(sql, () => '');
  }
  const existing = await database(schema);
  await existing.query('INSERT INTO auth.users VALUES ($1)', [A]);
  await insert(existing, 'appointments', { user_id: A, ...ROWS.appointments });
  await insert(existing, 'health_records', { user_id: A, ...ROWS.health_records });
  for (const name of migrationNames) await existing.exec(await file(`migrations/${name}`));

  const kept = (await existing.query('SELECT * FROM appointments')).rows;
  assert.deepEqual(kept.map(({ title, notes, exceptions }) => [title, notes, exceptions]), [[null, null, {}]]);
  assert.equal((await existing.query('SELECT notes FROM health_records')).rows[0].notes, null);
  assert.deepEqual(await shape(existing), await shape(db));
  await existing.close();
});

test('deleting an appointment deletes its notes and unlinks what was booked with it', async () => {
  await as(A, async (tx) => {
    await insert(tx, 'appointments', { user_id: A, ...ROWS.appointments, id: id(20) });
    await insert(tx, 'visits', { user_id: A, id: id(21), appointment_id: id(20), day: '2026-01-02', follow_up_id: id(2) });
    await tx.query('DELETE FROM appointments WHERE id = $1', [id(2)]);
  });
  const visits = await all('visits');
  assert.deepEqual(visits.map((row) => [row.id, row.follow_up_id]), [[id(21), null]]);
  assert.deepEqual(await all('visit_questions'), []);
  assert.deepEqual((await all('checkups')).map((row) => [row.id, row.appointment_id]), [[id(7), null]]);
});

test('deleting an account leaves none of its rows', async () => {
  await db.query('DELETE FROM auth.users WHERE id = $1', [A]);
  for (const table of TABLES) assert.deepEqual(await all(table), [], table);
});

test('a change moves updated_at in every table', async () => {
  for (const table of TABLES) {
    await db.exec(`ALTER TABLE ${table} DISABLE TRIGGER USER; UPDATE ${table} SET updated_at = '2000-01-01'; ALTER TABLE ${table} ENABLE TRIGGER USER`);
    await as(A, (tx) => tx.query(`UPDATE ${table} SET created_at = created_at`));
    assert.ok((await all(table))[0].updated_at > new Date('2020-01-01'), table);
  }
});

test('a weekly routine needs its day', async () => {
  const weekly = { user_id: A, metric: 'sleep', repeat: 'weekly', time: '08:00' };
  await assert.rejects(as(A, (tx) => insert(tx, 'routines', weekly)), /check constraint/);
  await as(A, (tx) => insert(tx, 'routines', { ...weekly, weekday: 0 }));
});

const changeDate = (user, day, change = null) =>
  as(user, (tx) => tx.query('SELECT * FROM change_appointment_date($1, $2, $3)', [id(2), day, change]));

test('a change of one date leaves the other dates as they are', async () => {
  await changeDate(A, '2026-01-09', { cancelled: true });
  const moved = { date: '2026-01-17', time: '10:00' };
  assert.deepEqual((await changeDate(A, '2026-01-16', moved)).rows[0].exceptions, {
    '2026-01-09': { cancelled: true },
    '2026-01-16': moved,
  });
  assert.deepEqual((await changeDate(A, '2026-01-09')).rows[0].exceptions, { '2026-01-16': moved });
  await assert.rejects(db.query(`UPDATE appointments SET exceptions = '[]'`), /check constraint/);
});

test('nobody else can change one date of an appointment, signed in or not', async () => {
  await assert.rejects(changeDate(B, '2026-01-09', { cancelled: true }), /no rows/);
  await assert.rejects(changeDate(null, '2026-01-09', { cancelled: true }), /permission denied for function/);
  assert.deepEqual((await all('appointments'))[0].exceptions, {});
});

/** Counts the pills of A's medication, without a dose taken yet. */
async function countPills(count, takenToday = false) {
  await db.exec('DELETE FROM dose_days');
  await db.query('UPDATE medications SET pill_count = $1, full_count = $1, taken_today = $2', [count, takenToday]);
}
const tick = (user, day, taken, oldDay = null) =>
  as(user, (tx) => tx.query('SELECT * FROM set_dose_taken($1, $2, $3, $4)', [id(3), day, taken, oldDay]));
const edit = (user, changes, oldDay = null) =>
  as(user, (tx) => tx.query('SELECT * FROM edit_medication($1, $2, $3)', [id(3), changes, oldDay]));
const doses = async () =>
  (await db.query('SELECT day::text, pill FROM dose_days ORDER BY day')).rows.map(({ day, pill }) => [day, pill]);

test('a tick takes one pill however often it is sent, and undoing it gives that pill back', async () => {
  await countPills(2);
  assert.equal((await tick(A, '2026-01-02', true)).rows[0].pill_count, 1);
  assert.equal((await tick(A, '2026-01-02', true)).rows[0].pill_count, 1);
  assert.deepEqual(await doses(), [['2026-01-02', true]]);

  assert.equal((await tick(A, '2026-01-02', false)).rows[0].pill_count, 2);
  assert.equal((await tick(A, '2026-01-02', false)).rows[0].pill_count, 2);
  assert.deepEqual(await doses(), []);
});

test('a dose taken without a pill left, or without a count, gives none back', async () => {
  for (const count of [0, null]) {
    await countPills(count);
    assert.equal((await tick(A, '2026-01-02', true)).rows[0].pill_count, count);
    assert.deepEqual(await doses(), [['2026-01-02', false]]);
    assert.equal((await tick(A, '2026-01-02', false)).rows[0].pill_count, count);
  }
});

test('a tick from before the days were recorded keeps its day through the next change', async () => {
  for (const change of [() => tick(A, '2026-01-02', true, '2026-01-01'), () => edit(A, { name: 'New' }, '2026-01-01')]) {
    await countPills(5, true);
    const { rows: [saved] } = await change();
    assert.equal(saved.taken_today, false);
    assert.deepEqual((await doses())[0], ['2026-01-01', false]);
  }
  // A device that has not heard of the change must not bring the day back.
  await tick(A, '2026-01-01', false);
  await edit(A, { name: 'Newer' }, '2026-01-01');
  assert.deepEqual(await doses(), []);
});

test('an edit changes only the columns it names, and never whose medication it is', async () => {
  await countPills(5);
  await edit(A, { dosage: '5 mg' });
  const { rows: [saved] } = await edit(A, { name: 'New', time: '09:30', user_id: B, id: id(99) });
  assert.deepEqual(
    [saved.id, saved.user_id, saved.name, saved.time, saved.dosage, saved.pill_count, saved.full_count],
    [id(3), A, 'New', '09:30:00', '5 mg', 5, 5],
  );
  assert.equal((await edit(A, { dosage: null })).rows[0].dosage, null);
});

test('a new count settles the earlier ticks, and other edits do not', async () => {
  await countPills(5);
  await tick(A, '2026-01-02', true);
  await edit(A, { name: 'New' });
  assert.deepEqual(await doses(), [['2026-01-02', true]]);

  await edit(A, { pill_count: 30, full_count: 30 });
  assert.equal((await tick(A, '2026-01-02', false)).rows[0].pill_count, 30);
  await assert.rejects(edit(A, { pill_count: -1 }), /check constraint/);
});

// A Supabase project can give its API roles every right on new tables and functions by default. Where it
// does, only the policies refuse; where it does not, the schema has to grant what the app needs.
// The second project replaces the database of this file, so it stays last.
for (const [project, defaults] of [
  ['without default grants', ''],
  [
    'with default grants',
    `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
     ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated;`,
  ],
]) {
  describe(`in a project ${project}`, () => {
    const refused = (user) => (user || defaults ? /row-level security/ : /permission denied/);
    before(async () => {
      if (!defaults) return;
      await db.close();
      db = await database(defaults, await file('schema.sql'));
    });

    for (const table of TABLES) {
      test(`${table}: only the owner reads, changes and deletes a row`, async () => {
        const stored = await all(table);
        assert.equal(stored.length, 1);
        assert.equal((await as(A, (tx) => tx.query(`SELECT * FROM ${table}`))).rows.length, 1);

        assert.deepEqual((await as(B, (tx) => tx.query(`SELECT * FROM ${table}`))).rows, []);
        assert.equal((await as(B, (tx) => tx.query(`UPDATE ${table} SET created_at = NOW()`))).affectedRows, 0);
        assert.equal((await as(B, (tx) => tx.query(`DELETE FROM ${table}`))).affectedRows, 0);
        assert.deepEqual(await all(table), stored);

        assert.equal((await as(A, (tx) => tx.query(`DELETE FROM ${table}`))).affectedRows, 1);
      });

      test(`${table}: signed out, no row can be read, changed or deleted`, async () => {
        const stored = await all(table);
        for (const sql of [`SELECT * FROM ${table}`, `UPDATE ${table} SET created_at = NOW()`, `DELETE FROM ${table}`]) {
          const attempt = as(null, (tx) => tx.query(sql));
          if (defaults) {
            const { rows, affectedRows } = await attempt;
            assert.deepEqual([rows, affectedRows], [[], 0], sql);
          } else {
            await assert.rejects(attempt, /permission denied/, sql);
          }
        }
        assert.deepEqual(await all(table), stored);
      });

      test(`${table}: a row cannot be added for, or given to, someone else`, async () => {
        const row = { user_id: A, ...ROWS[table], ...('id' in ROWS[table] && { id: id(99) }) };
        await db.query(`DELETE FROM ${table}`);
        for (const user of [B, null]) await assert.rejects(as(user, (tx) => insert(tx, table, row)), refused(user));
      });

      test(`${table}: an upsert cannot take over a row`, async () => {
        const key = KEYS[table] ?? 'id';
        // Where the owner is part of the key, only a row sent as the owner's conflicts, and that is refused as an insert.
        const row = { ...ROWS[table], user_id: key.startsWith('user_id') ? A : B, ...(key !== 'id' && 'id' in ROWS[table] && { id: id(99) }) };
        const upsert = `ON CONFLICT (${key}) DO UPDATE SET user_id = EXCLUDED.user_id`;
        for (const user of [B, null]) await assert.rejects(as(user, (tx) => insert(tx, table, row, upsert)), refused(user));
      });

      test(`${table}: the owner of a row cannot change`, async () => {
        // Without the rows that refer to it, so that only the policy can refuse.
        const referring = { appointments: ['visits', 'checkups'], visits: ['visit_questions'], medications: ['dose_days'] }[table] ?? [];
        for (const other of referring) await db.query(`DELETE FROM ${other}`);
        await assert.rejects(as(A, (tx) => tx.query(`UPDATE ${table} SET user_id = $1`, [B])), /row-level security/);
      });
    }

    for (const [table, row] of [
      ['checkups', { name: 'Dentist', every_months: 6, appointment_id: id(2) }],
      ['visits', { appointment_id: id(2), day: '2026-02-02' }],
      ['visit_questions', { visit_id: id(8), text: 'Synthetic?' }],
      ['dose_days', { medication_id: id(3), day: '2026-02-02' }],
    ]) {
      test(`${table}: a row cannot refer to what someone else owns`, async () => {
        await assert.rejects(as(B, (tx) => insert(tx, table, { user_id: B, ...row })), /foreign key/);
      });
    }

    test('a follow-up cannot be an appointment of someone else', async () => {
      const own = { ...ROWS.appointments, id: id(20) };
      await as(B, (tx) => insert(tx, 'appointments', { user_id: B, ...own }));
      await assert.rejects(
        as(B, (tx) => insert(tx, 'visits', { user_id: B, appointment_id: own.id, day: '2026-01-02', follow_up_id: id(2) })),
        /foreign key/,
      );
    });

    test('nobody else can tick or edit a medication, signed in or not', async () => {
      await countPills(5);
      for (const change of [(user) => tick(user, '2026-01-02', true), (user) => edit(user, { name: 'Taken over' })]) {
        await assert.rejects(change(B), /no rows/);
        await assert.rejects(change(null), /permission denied for function/);
      }
    });

    test('deleting an account removes the caller and all of their rows, and nobody else', async () => {
      const remove = (user) => as(user, (tx) => tx.query('SELECT delete_account()'));
      const users = async () => (await all('auth.users')).map(({ id }) => id).sort();

      await assert.rejects(remove(null), /permission denied for function/);
      await remove(B);
      assert.deepEqual(await users(), [A]);
      for (const table of TABLES) assert.equal((await all(table)).length, 1, table);

      await db.query('INSERT INTO auth.users VALUES ($1)', [B]);
      await as(B, (tx) => insert(tx, 'symptoms', { user_id: B, name: 'Cough', severity: 'mild' }));
      await remove(A);
      assert.deepEqual(await users(), [B]);
      for (const table of TABLES) assert.equal((await all(table)).length, table === 'symptoms' ? 1 : 0, table);
    });
  });
}
