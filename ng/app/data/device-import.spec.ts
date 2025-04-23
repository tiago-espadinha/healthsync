import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import type { DeviceRows } from '../../../src/services/importService';
import { STORAGE_KEYS } from '../../../src/services/storage';
import { AccountData, DATA_API } from './account-data';
import { AUTH_CLIENT } from './auth';
import type { DataApi } from './collections';
import { deferred, fakeAuth } from './fake-auth';
import { emptyAccount } from './fake-data';

const NAMES = Object.keys(STORAGE_KEYS) as (keyof typeof STORAGE_KEYS)[];
const stamp = { createdAt: '2026-01-01T12:00:00Z', updatedAt: '2026-01-01T12:00:00Z' };
const row = (id: string) => ({ id, time: '08:00', ...stamp });

let fake: ReturnType<typeof fakeAuth>;
let api: ReturnType<typeof fakeApi>;

const fakeApi = () => ({
  ...emptyAccount(),
  importDeviceRows: vi.fn(async (_user: string, _owner: string, rows: DeviceRows) => Object.values(rows).flat().length),
});

const flush = () => new Promise((done) => setTimeout(done));

const seed = (key: string, ...ids: string[]) => localStorage.setItem(key, JSON.stringify(ids.map(row)));
const GUEST = STORAGE_KEYS.symptoms;
const OWN = `${STORAGE_KEYS.symptoms}:account:A`;

/** What is stored now, to compare with later. */
const stored = () => ({ ...localStorage }) as Record<string, string>;

async function signIn() {
  TestBed.configureTestingModule({
    providers: [
      { provide: AUTH_CLIENT, useValue: fake.asClient },
      { provide: DATA_API, useValue: api as unknown as DataApi },
    ],
  });
  const data = TestBed.inject(AccountData);
  fake.emit('A');
  TestBed.tick();
  await flush();
  return data;
}

beforeEach(() => {
  localStorage.clear();
  fake = fakeAuth();
  api = fakeApi();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => vi.restoreAllMocks());

it('finds nothing to import on an empty device, in empty lists or under another account', async () => {
  localStorage.setItem(GUEST, '[]');
  seed(`${GUEST}:account:B`, 'theirs');
  const device = (await signIn()).session().deviceImport!;
  expect(device.entries()).toBe(0);
  await device.run();
  expect(api.importDeviceRows).not.toHaveBeenCalled();
});

it('has no import for guests', async () => {
  seed(GUEST, 'g');
  const data = await signIn();
  fake.emit(null);
  expect(data.session().deviceImport).toBeUndefined();
});

it('moves every kind of entry, those of the account first, and clears only what it moved', async () => {
  for (const name of NAMES) {
    seed(STORAGE_KEYS[name], `guest-${name}`);
    seed(`${STORAGE_KEYS[name]}:account:A`, `own-${name}`);
  }
  seed(`${GUEST}:account:B`, 'theirs');
  localStorage.setItem('healthsync_theme', 'dark');
  const data = await signIn();
  const device = data.session().deviceImport!;
  expect(device.entries()).toBe(20);
  api.fetchSymptoms.mockClear();

  await device.run();

  expect(api.importDeviceRows.mock.calls.map(([user, owner]) => [user, owner])).toEqual([['A', 'account'], ['A', 'guest']]);
  for (const [index, prefix] of ['own', 'guest'].entries()) {
    const rows = api.importDeviceRows.mock.calls[index][2];
    for (const name of NAMES) expect(rows[name].map(({ id }) => id)).toEqual([`${prefix}-${name}`]);
  }
  expect(device.moved()).toBe(20);
  expect(device.failed()).toBe(false);
  expect(device.entries()).toBe(0);
  expect(Object.keys(stored()).sort()).toEqual([`${GUEST}:account:B`, 'healthsync_theme'].sort());
  expect(api.fetchSymptoms).toHaveBeenCalledTimes(1);
});

it('sends a tick that only the first version of the app recorded as a day', async () => {
  const updatedAt = new Date(2026, 0, 5, 9).toISOString();
  localStorage.setItem(STORAGE_KEYS.medications, JSON.stringify([{ ...row('m'), takenToday: true, updatedAt }]));
  await (await signIn()).session().deviceImport!.run();
  expect(api.importDeviceRows.mock.calls[1][2].medications[0].takenDays).toEqual([{ day: '2026-01-05', pill: false }]);
});

it.each(['account', 'guest'])('keeps everything when the %s entries are refused, and moves it on a retry', async (refused) => {
  seed(GUEST, 'g');
  seed(OWN, 'a');
  const before = stored();
  const device = (await signIn()).session().deviceImport!;
  const answer = api.importDeviceRows.getMockImplementation()!;
  api.importDeviceRows.mockImplementation(async (user, owner, rows) => {
    if (owner === refused) throw new Error('refused');
    return answer(user, owner, rows);
  });
  api.fetchSymptoms.mockClear();

  await device.run();
  expect(device.failed()).toBe(true);
  expect(device.moved()).toBeNull();
  expect(device.running()).toBe(false);
  expect(device.entries()).toBe(2);
  expect(stored()).toEqual(before);
  // Some may have arrived.
  expect(api.fetchSymptoms).toHaveBeenCalledTimes(1);

  api.importDeviceRows.mockImplementation(answer);
  await device.run();
  expect(device.failed()).toBe(false);
  expect(device.moved()).toBe(2);
  expect(stored()).toEqual({});
});

it.each([
  ['broken text', '{'],
  ['no list', '{}'],
  ['an entry without an id', '[{"name":"x"}]'],
  ['an empty entry', '[null]'],
])('sends nothing and keeps everything when the device holds %s', async (_, text) => {
  seed(GUEST, 'g');
  localStorage.setItem(`${STORAGE_KEYS.targets}:account:A`, text);
  const before = stored();
  const device = (await signIn()).session().deviceImport!;
  expect(device.entries()).toBeNull();
  await device.run();
  expect(api.importDeviceRows).not.toHaveBeenCalled();
  expect(stored()).toEqual(before);
});

it('notices entries that became unreadable since they were counted', async () => {
  seed(GUEST, 'g');
  const device = (await signIn()).session().deviceImport!;
  localStorage.setItem(GUEST, '{');
  await device.run();
  expect(api.importDeviceRows).not.toHaveBeenCalled();
  expect(device.entries()).toBeNull();
});

it('removes nothing when another tab changed an entry meanwhile', async () => {
  seed(GUEST, 'g');
  seed(OWN, 'a');
  const device = (await signIn()).session().deviceImport!;
  const answer = deferred<number>();
  api.importDeviceRows.mockReturnValueOnce(answer.promise);
  const run = device.run();
  seed(STORAGE_KEYS.appointments, 'new');
  const before = stored();
  answer.resolve(1);
  await run;
  expect(device.failed()).toBe(true);
  expect(device.entries()).toBe(3);
  expect(stored()).toEqual(before);
});

it('reports no failure when another tab has moved everything meanwhile', async () => {
  seed(GUEST, 'g');
  const device = (await signIn()).session().deviceImport!;
  const run = device.run();
  localStorage.clear();
  await run;
  expect(device.failed()).toBe(false);
  expect(device.entries()).toBe(0);
});

it.each([
  ['during the first upload', 1],
  ['during the last upload', 2],
])('removes nothing when the account changes %s', async (_, uploads) => {
  seed(GUEST, 'g');
  const before = stored();
  const data = await signIn();
  const device = data.session().deviceImport!;
  const answer = deferred<number>();
  if (uploads === 2) api.importDeviceRows.mockResolvedValueOnce(0);
  api.importDeviceRows.mockReturnValueOnce(answer.promise);
  const run = device.run();
  await flush();
  fake.emit('B');
  answer.resolve(1);
  await run;
  expect(api.importDeviceRows).toHaveBeenCalledTimes(uploads);
  expect(stored()).toEqual(before);
  expect(data.session().deviceImport!.entries()).toBe(1);
});

it('runs once however often it is started, and cannot be put off meanwhile', async () => {
  seed(GUEST, 'g');
  const device = (await signIn()).session().deviceImport!;
  const run = device.run();
  expect(device.running()).toBe(true);
  device.dismiss();
  expect(device.dismissed()).toBe(false);
  await Promise.all([run, device.run()]);
  expect(api.importDeviceRows).toHaveBeenCalledTimes(2);
});

it('counts again when another tab changes the entries', async () => {
  const device = (await signIn()).session().deviceImport!;
  seed(GUEST, 'g', 'h');
  window.dispatchEvent(new StorageEvent('storage', { key: GUEST, storageArea: localStorage }));
  expect(device.entries()).toBe(2);
});
