import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, mock, test } from 'node:test';
import { JSDOM } from 'jsdom';

// DOM integration, not a browser/layout or live Supabase test.
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://healthsync.test' });
for (const name of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLSelectElement', 'Event', 'MouseEvent', 'Storage', 'localStorage']) {
  Object.defineProperty(globalThis, name, { value: dom.window[name], configurable: true });
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const timestamp = '2026-01-01T12:00:00.000Z';
const row = {
  id: 'synthetic-record', user_id: 'synthetic-user', type: 'heart_rate',
  value: 72, unit: 'BPM', secondary_value: null, recorded_at: timestamp,
  created_at: timestamp, updated_at: timestamp,
};
let createCalls;
let createResult;
let rows;
let auth;
const client = {
  from(table) {
    assert.equal(table, 'health_records');
    return {
      select() { return { order: async () => ({ data: rows, count: rows.length, error: null }) }; },
      insert(payload) {
        createCalls.push(payload);
        return { select: () => ({ single: () => createResult(payload) }) };
      },
      delete() { return { eq: async () => ({ error: null }) }; },
    };
  },
};
mock.module('../src/lib/supabase.ts', { exports: { supabase: client } });

const { act, createElement: h } = await import('react');
const { createRoot } = await import('react-dom/client');
const { AuthContext } = await import('../src/contexts/auth-context.ts');
const { useHealthRecords } = await import('../src/hooks/useHealthRecords.ts');
const { HealthMetricForm } = await import('../src/components/HealthMetricForm.tsx');
const { HealthRecordList } = await import('../src/components/HealthRecordList.tsx');
const { MetricsPage } = await import('../src/pages/MetricsPage.tsx');
let root;
let container;
let current;

function Records({ fullPage = false }) {
  current = useHealthRecords();
  if (fullPage) return h(MetricsPage, {
    records: current.records, onAddRecord: current.addRecord,
    onDeleteRecord: current.deleteRecord, getWeeklyData: current.getWeeklyData,
  });
  return h('div', null,
    h(HealthMetricForm, { onSubmit: current.addRecord }),
    h(HealthRecordList, { records: current.records, onDelete: current.deleteRecord }),
  );
}
async function mount(fullPage = false) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(AuthContext.Provider, { value: auth }, h(Records, { fullPage })));
  });
}
async function unmount() {
  if (root) await act(async () => root.unmount());
  root = undefined;
  container?.remove();
}
function input(name = 'value') { return container.querySelector(`[name="${name}"]`); }
async function fill(value, name = 'value') {
  const field = input(name);
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(field, value);
    field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}
async function select(type) {
  await act(async () => {
    const field = container.querySelector('select');
    field.value = type;
    field.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
}
function dispatchSubmit() {
  container.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
}
async function submit() { await act(async () => dispatchSubmit()); }
function alert() { return container.querySelector('[role="alert"]'); }
function status() { return container.querySelector('[role="status"]'); }
function button() { return container.querySelector('button[type="submit"]'); }
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function authenticated() { auth = { ...auth, user: { id: 'synthetic-user' }, isOnline: true }; }

beforeEach(() => {
  localStorage.clear();
  createCalls = [];
  rows = [];
  createResult = async (payload) => ({ data: { ...row, ...payload }, error: null });
  auth = { user: null, session: null, loading: false, isOnline: false };
});
afterEach(async () => { await unmount(); mock.restoreAll(); });
after(() => { mock.reset(); dom.window.close(); });

test('guest creation persists exactly once and survives remount', async () => {
  await mount();
  assert.match(container.textContent, /No records yet/);
  assert.equal(button().disabled, false);
  await fill('72');
  await submit();
  assert.equal(current.records.length, 1);
  const saved = JSON.parse(localStorage.getItem('healthsync_health_records'));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].value, 72);
  assert.equal(input().value, '');
  assert.equal(status().textContent, 'Record saved.');
  await unmount();
  await mount();
  assert.equal(current.records.length, 1);
  assert.equal(current.records[0].id, saved[0].id);
  assert.equal(container.querySelectorAll('.list-item').length, 1);
});

test('the actual Metrics page wires guest creation through the form and hook', async () => {
  await mount(true);
  assert.match(container.textContent, /No records yet/);
  await select('weight');
  await fill('65.5');
  await submit();
  assert.equal(container.querySelectorAll('.list-item').length, 1);
  assert.match(container.querySelector('.list-item').textContent, /65.5/);
  const savedId = current.records[0].id;
  await unmount();
  await mount(true);
  assert.equal(current.records.length, 1);
  assert.equal(current.records[0].id, savedId);
  assert.equal(container.querySelectorAll('.list-item').length, 1);
});

test('pending remote creation locks controls and ignores duplicate submit events', async () => {
  authenticated();
  const pending = deferred();
  createResult = () => pending.promise;
  await mount();
  await fill('72');
  await act(async () => { dispatchSubmit(); dispatchSubmit(); });
  assert.equal(createCalls.length, 1);
  assert.equal(current.records.length, 0);
  assert.equal(input().value, '72');
  assert.equal(container.querySelector('form').getAttribute('aria-busy'), 'true');
  assert.match(status().textContent, /Saving/);
  for (const control of container.querySelectorAll('input, select, button[type="submit"]')) assert.equal(control.disabled, true);
  await submit();
  assert.equal(createCalls.length, 1);
  await act(async () => pending.resolve({ data: row, error: null }));
  assert.equal(current.records.length, 1);
  assert.equal(current.records[0].id, row.id);
  assert.equal(input().value, '');
  assert.equal(status().textContent, 'Record saved.');
  assert.equal(button().disabled, false);
  assert.equal(container.querySelector('form').getAttribute('aria-busy'), 'false');
  assert.equal(localStorage.getItem('healthsync_health_records'), null);
});

test('remote API error preserves the form and retry adds only the returned record', async () => {
  authenticated();
  createResult = async () => ({ data: null, error: new Error('synthetic backend failure') });
  await mount();
  await select('blood_pressure');
  await fill('120');
  await fill('80', 'secondaryValue');
  await submit();
  assert.equal(current.records.length, 0);
  assert.equal(input().value, '120');
  assert.equal(input('secondaryValue').value, '80');
  assert.equal(container.querySelector('select').value, 'blood_pressure');
  assert.match(alert().textContent, /Try again/);
  assert.equal(status().textContent, '');
  assert.equal(button().disabled, false);
  createResult = async (payload) => ({ data: { ...row, ...payload, id: 'retry-record' }, error: null });
  await submit();
  assert.equal(createCalls.length, 2);
  assert.equal(current.records.length, 1);
  assert.equal(current.records[0].id, 'retry-record');
  assert.equal(current.records[0].secondaryValue, 80);
  assert.equal(alert(), null);
  assert.equal(input().value, '');
  assert.equal(input('secondaryValue').value, '');
});

test('network rejection is actionable and does not claim success', async () => {
  authenticated();
  createResult = async () => { throw new Error('synthetic network rejection'); };
  await mount();
  await fill('72');
  await submit();
  assert.match(alert().textContent, /Could not save/);
  assert.equal(input().value, '72');
  assert.equal(current.records.length, 0);
  assert.equal(status().textContent, '');
});

for (const value of ['', '0', '-1', '1e999', 'NaN']) {
  test(`primary value ${JSON.stringify(value)} is rejected before persistence`, async () => {
    authenticated();
    await mount();
    await fill(value);
    await submit();
    assert.equal(createCalls.length, 0);
    assert.equal(current.records.length, 0);
    assert.equal(input().getAttribute('aria-invalid'), 'true');
    assert.equal(document.activeElement, input());
    assert.equal(input().getAttribute('aria-describedby'), alert().id);
    assert.match(alert().textContent, /greater than zero/);
  });
}

for (const value of ['', '0', '-1', '1e999']) {
  test(`blood pressure secondary value ${JSON.stringify(value)} is required and valid`, async () => {
    authenticated();
    await mount();
    await select('blood_pressure');
    await fill('120');
    await fill(value, 'secondaryValue');
    await submit();
    assert.equal(createCalls.length, 0);
    assert.equal(input('secondaryValue').getAttribute('aria-invalid'), 'true');
    assert.equal(document.activeElement, input('secondaryValue'));
    assert.match(alert().textContent, /diastolic/);
  });
}

test('switching metric never submits a stale blood-pressure secondary value', async () => {
  authenticated();
  await mount();
  await select('blood_pressure');
  await fill('120');
  await fill('80', 'secondaryValue');
  await select('weight');
  await fill('65.5');
  await submit();
  assert.equal(createCalls.length, 1);
  assert.deepEqual(createCalls[0], { user_id: 'synthetic-user', type: 'weight', value: 65.5, unit: 'kg', secondary_value: null });
  assert.equal(current.records[0].secondaryValue, undefined);
  assert.equal(input('secondaryValue'), null);
});

test('failed guest write preserves input and records, then retry persists once', async () => {
  await mount();
  await fill('72');
  const failWrite = mock.method(dom.window.Storage.prototype, 'setItem', () => { throw new Error('synthetic quota failure'); });
  await submit();
  assert.equal(current.records.length, 0);
  assert.equal(localStorage.getItem('healthsync_health_records'), null);
  assert.equal(input().value, '72');
  assert.match(alert().textContent, /Your values are kept/);
  assert.equal(status().textContent, '');
  failWrite.mock.restore();
  await submit();
  assert.equal(current.records.length, 1);
  assert.equal(JSON.parse(localStorage.getItem('healthsync_health_records')).length, 1);
  assert.equal(alert(), null);
  assert.equal(input().value, '');
  await unmount();
  await mount();
  assert.equal(current.records.length, 1);
});

test('a failed second guest write leaves the previously persisted history intact', async () => {
  await mount();
  await fill('72');
  await submit();
  const previous = localStorage.getItem('healthsync_health_records');
  const firstId = current.records[0].id;
  await fill('73');
  const failWrite = mock.method(dom.window.Storage.prototype, 'setItem', () => { throw new Error('synthetic quota failure'); });
  await submit();
  assert.equal(current.records.length, 1);
  assert.equal(current.records[0].id, firstId);
  assert.equal(localStorage.getItem('healthsync_health_records'), previous);
  assert.equal(input().value, '73');
  failWrite.mock.restore();
  await submit();
  assert.equal(current.records.length, 2);
  assert.equal(current.records[1].id, firstId);
  assert.deepEqual(JSON.parse(localStorage.getItem('healthsync_health_records')).map(item => item.value), [73, 72]);
});

test('pending blood-pressure save locks both numeric inputs and the metric selector', async () => {
  authenticated();
  const pending = deferred();
  createResult = () => pending.promise;
  await mount();
  await select('blood_pressure');
  await fill('120');
  await fill('80', 'secondaryValue');
  await submit();
  for (const control of container.querySelectorAll('input, select, button[type="submit"]')) assert.equal(control.disabled, true);
  assert.equal(input('secondaryValue').value, '80');
  await act(async () => pending.resolve({ data: { ...row, ...createCalls[0] }, error: null }));
  assert.equal(current.records[0].secondaryValue, 80);
  assert.equal(input('secondaryValue').disabled, false);
});

test('form controls have explicit labels and live feedback semantics', async () => {
  await mount();
  await select('blood_pressure');
  for (const control of container.querySelectorAll('input, select')) {
    const label = Array.from(container.querySelectorAll('label')).find(item => item.htmlFor === control.id);
    assert.ok(label?.textContent.trim());
  }
  assert.equal(input('secondaryValue').required, true);
  assert.equal(status().getAttribute('aria-live'), 'polite');
  assert.ok(document.getElementById(container.querySelector('form').getAttribute('aria-labelledby')));
});

test('guest deletion still persists after moving writes out of the background effect', async () => {
  await mount();
  await fill('72');
  await submit();
  const id = current.records[0].id;
  await act(async () => { await current.deleteRecord(id); });
  assert.equal(current.records.length, 0);
  assert.deepEqual(JSON.parse(localStorage.getItem('healthsync_health_records')), []);
  await unmount();
  await mount();
  assert.equal(current.records.length, 0);
});
