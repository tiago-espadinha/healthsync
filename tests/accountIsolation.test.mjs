import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://healthsync.test' });
for (const name of ['window', 'document', 'HTMLElement', 'localStorage']) {
  Object.defineProperty(globalThis, name, { value: dom.window[name], configurable: true });
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let fetchers, creators, mutations;
const resources = [
  { hook: 'useHealthRecords', list: 'records', key: 'healthRecords', storage: 'health_records', fetch: 'fetchHealthRecords', create: 'createHealthRecord', add: 'addRecord', args: ['heart_rate', 72] },
  { hook: 'useAppointments', list: 'appointments', key: 'appointments', storage: 'appointments', fetch: 'fetchAppointments', create: 'createAppointment', add: 'addAppointment', args: ['Synthetic clinician', 'general', '2026-01-01', '12:00'] },
  { hook: 'useMedications', list: 'medications', key: 'medications', storage: 'medications', fetch: 'fetchMedications', create: 'createMedication', add: 'addMedication', args: ['Synthetic medication', '12:00'] },
];
const exports = Object.fromEntries(resources.flatMap(r => [[r.fetch, () => fetchers[r.key]()], [r.create, (...args) => creators[r.key](...args)]]));
for (const name of ['deleteHealthRecord', 'deleteAppointment', 'updateAppointmentStatus', 'deleteMedication', 'updateMedicationTaken', 'resetMedicationsDaily']) exports[name] = (...args) => mutations[name](...args);
mock.module('../src/services/supabaseService.ts', { exports });
const { act, createElement: h } = await import('react');
const { createRoot } = await import('react-dom/client');
const { AuthContext } = await import('../src/contexts/auth-context.ts');
const hooks = {};
for (const name of ['useHealthRecords', 'useAppointments', 'useMedications', 'useSymptoms', 'useDoctorContacts']) hooks[name] = (await import(`../src/hooks/${name}.ts`))[name];
let root, container, current, observed;
function Harness() {
  current = Object.fromEntries(Object.entries(hooks).map(([name, hook]) => [name, hook()]));
  observed.push(Object.fromEntries(resources.map(r => [r.key, current[r.hook][r.list].map(x => x.id)])));
  return null;
}
async function render(id = null, loading = false) {
  if (!root) { container = document.createElement('div'); document.body.append(container); root = createRoot(container); }
  await act(async () => root.render(h(AuthContext.Provider, { value: { user: id ? { id } : null, loading, isOnline: Boolean(id) } }, h(Harness))));
}
function deferred() { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; }
const item = id => ({ id, type: 'heart_rate', value: 72, unit: 'BPM', name: 'Synthetic', time: '12:00', date: '2026-01-01', status: 'scheduled', recordedAt: '2026-01-01T12:00:00Z' });
beforeEach(() => { localStorage.clear(); observed = []; fetchers = {}; creators = {}; mutations = Object.fromEntries(['deleteHealthRecord', 'deleteAppointment', 'updateAppointmentStatus', 'deleteMedication', 'updateMedicationTaken', 'resetMedicationsDaily'].map(name => [name, async () => {}])); for (const r of resources) { fetchers[r.key] = async () => []; creators[r.key] = async () => item('created-A'); } });
afterEach(async () => { if (root) await act(async () => root.unmount()); root = null; container?.remove(); });
after(() => { mock.reset(); dom.window.close(); });

for (const r of resources) {
  test(`${r.key}: account changes never render guest/prior-account rows`, async () => {
    localStorage.setItem(`healthsync_${r.storage}`, JSON.stringify([item('guest')]));
    await render(); assert.equal(current[r.hook][r.list][0].id, 'guest');
    fetchers[r.key] = async () => [item('A')]; observed = [];
    await render('A'); assert.ok(observed.every(x => !x[r.key].includes('guest')));
    const pending = deferred(); fetchers[r.key] = () => pending.promise; observed = [];
    await render('B'); assert.ok(observed.every(x => !x[r.key].includes('A')));
    await act(async () => pending.resolve([item('B')]));
    assert.deepEqual(current[r.hook][r.list].map(x => x.id), ['B']);
  });
  test(`${r.key}: logout restores guest data without persisting account rows`, async () => {
    const key = `healthsync_${r.storage}`; const guest = JSON.stringify([item('guest')]); localStorage.setItem(key, guest);
    fetchers[r.key] = async () => [item('A')]; await render('A');
    await render(); assert.deepEqual(current[r.hook][r.list].map(x => x.id), ['guest']); assert.equal(localStorage.getItem(key), guest);
  });
  test(`${r.key}: late fetch from A cannot replace B`, async () => {
    const a = deferred(); fetchers[r.key] = () => a.promise; await render('A');
    fetchers[r.key] = async () => [item('B')]; await render('B');
    await act(async () => a.resolve([item('A')]));
    assert.deepEqual(current[r.hook][r.list].map(x => x.id), ['B']);
  });
  test(`${r.key}: late creation cannot enter guest or a new login of the same account`, async () => {
    const pending = deferred(); creators[r.key] = () => pending.promise; await render('A');
    let save; await act(async () => { save = current[r.hook][r.add](...r.args).catch(error => error); });
    await render(); fetchers[r.key] = async () => [item('new-login')]; await render('A');
    await act(async () => { pending.resolve(item('old-save')); await save; });
    assert.deepEqual(current[r.hook][r.list].map(x => x.id), ['new-login']);
    assert.ok(!(localStorage.getItem(`healthsync_${r.storage}`) ?? '').includes('old-save'));
  });
}

test('loading auth does not expose guest data', async () => {
  for (const r of resources) localStorage.setItem(`healthsync_${r.storage}`, JSON.stringify([item('guest')]));
  await render(null, true);
  for (const r of resources) assert.deepEqual(current[r.hook][r.list], []);
});

for (const r of [{ hook: 'useSymptoms', list: 'symptoms', add: 'addSymptom', args: ['Synthetic symptom', 'mild'] }, { hook: 'useDoctorContacts', list: 'contacts', add: 'addContact', args: [{ name: 'Synthetic contact' }] }]) {
  test(`${r.list}: local data is isolated between guest and accounts and survives remount`, async () => {
    await render(); await act(async () => current[r.hook][r.add](...r.args)); const guestId = current[r.hook][r.list][0].id;
    await render('A'); assert.deepEqual(current[r.hook][r.list], []);
    await act(async () => current[r.hook][r.add](...r.args)); const aId = current[r.hook][r.list][0].id;
    await render('B'); assert.deepEqual(current[r.hook][r.list], []);
    await render('A'); assert.equal(current[r.hook][r.list][0].id, aId);
    await act(async () => root.unmount()); root = null; container.remove();
    await render('A'); assert.equal(current[r.hook][r.list][0].id, aId);
    await render(); assert.equal(current[r.hook][r.list][0].id, guestId);
  });
}

for (const r of [
  { hook: 'useHealthRecords', list: 'records', method: 'deleteRecord', api: 'deleteHealthRecord', args: ['shared-id'] },
  { hook: 'useAppointments', list: 'appointments', method: 'deleteAppointment', api: 'deleteAppointment', args: ['shared-id'] },
  { hook: 'useAppointments', list: 'appointments', method: 'updateStatus', api: 'updateAppointmentStatus', args: ['shared-id', 'completed'] },
  { hook: 'useMedications', list: 'medications', method: 'deleteMedication', api: 'deleteMedication', args: ['shared-id'] },
  { hook: 'useMedications', list: 'medications', method: 'toggleTaken', api: 'updateMedicationTaken', args: ['shared-id'] },
  { hook: 'useMedications', list: 'medications', method: 'resetDaily', api: 'resetMedicationsDaily', args: [] },
]) {
  test(`${r.method}: late mutation and retained callback cannot modify the next account`, async () => {
    for (const resource of resources) fetchers[resource.key] = async () => [{ ...item('shared-id'), takenToday: true }];
    let calls = 0; const pending = deferred(); mutations[r.api] = () => { calls++; return pending.promise; };
    await render('A'); const old = current[r.hook][r.method];
    let action; await act(async () => { action = old(...r.args); }); assert.equal(calls, 1);
    await render('B'); const expected = structuredClone(current[r.hook][r.list]);
    await act(async () => { pending.resolve(); await action; await old(...r.args); });
    assert.equal(calls, 1); assert.deepEqual(current[r.hook][r.list], expected);
  });
}

test('loading with a retained user neither fetches nor exposes account data', async () => {
  let calls = 0;
  for (const r of resources) fetchers[r.key] = async () => { calls++; return [item('A')]; };
  await render('A', true);
  assert.equal(calls, 0);
  for (const r of resources) assert.deepEqual(current[r.hook][r.list], []);
});
