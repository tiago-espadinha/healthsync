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
    fetch: async (url, { method, body }) => {
      requests.push({ url: new URL(url), method, body: JSON.parse(body) });
      return respond();
    },
  },
});
mock.module('../src/lib/supabase.ts', { exports: { supabase } });
const { createHealthRecord, updateHealthRecord } = await import('../src/services/supabaseService.ts');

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
  respond = () => json({ code: 'PGRST116', message: 'no rows', details: null, hint: null }, 406);
  await assert.rejects(updateHealthRecord('r1', { value: 70 }), (error) => error.code === 'PGRST116');
});

test('a new reading leaves the time to the database unless one was chosen', async () => {
  await createHealthRecord('synthetic-user', 'weight', 70, 'kg');
  await createHealthRecord('synthetic-user', 'weight', 70, 'kg', undefined, '2026-01-01T08:00:00.000Z');
  assert.equal('recorded_at' in requests[0].body, false);
  assert.equal(requests[1].body.recorded_at, '2026-01-01T08:00:00.000Z');
});
