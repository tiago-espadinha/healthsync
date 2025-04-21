import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { STORAGE_KEYS } from '../../../src/services/storage';
import { AccountData, DATA_API } from './account-data';
import { AUTH_CLIENT } from './auth';
import type { DataApi } from './collections';
import { deferred, fakeAuth } from './fake-auth';

const flush = () => new Promise((done) => setTimeout(done));

const item = (id: string) => ({
  id,
  type: 'heart_rate',
  value: 72,
  unit: 'BPM',
  name: 'Synthetic',
  time: '12:00',
  date: '2026-01-01',
  status: 'scheduled',
  takenToday: true,
  recordedAt: '2026-01-01T12:00:00Z',
});

function fakeApi() {
  return {
    fetchHealthRecords: vi.fn(async (): Promise<unknown[]> => []),
    createHealthRecord: vi.fn(async (): Promise<unknown> => item('created')),
    updateHealthRecord: vi.fn(async (): Promise<unknown> => item('updated')),
    deleteHealthRecord: vi.fn(async (): Promise<void> => undefined),
    fetchAppointments: vi.fn(async (): Promise<unknown[]> => []),
    createAppointment: vi.fn(async (): Promise<unknown> => item('created')),
    updateAppointment: vi.fn(async (): Promise<unknown> => item('updated')),
    updateAppointmentStatus: vi.fn(async (): Promise<void> => undefined),
    deleteAppointment: vi.fn(async (): Promise<void> => undefined),
    fetchMedications: vi.fn(async (): Promise<unknown[]> => []),
    createMedication: vi.fn(async (): Promise<unknown> => item('created')),
    updateMedicationTaken: vi.fn(async (): Promise<void> => undefined),
    updateMedication: vi.fn(async (): Promise<unknown> => item('updated')),
    deleteMedication: vi.fn(async (): Promise<void> => undefined),
  };
}

let fake: ReturnType<typeof fakeAuth>;
let api: ReturnType<typeof fakeApi>;

function setUp({ guestOnly = false } = {}) {
  TestBed.configureTestingModule({
    providers: [
      { provide: AUTH_CLIENT, useValue: guestOnly ? null : fake.asClient },
      { provide: DATA_API, useValue: api as unknown as DataApi },
    ],
  });
  return TestBed.inject(AccountData);
}

/** Lets effects run and resolved requests settle. */
async function settle() {
  TestBed.tick();
  await flush();
}

async function signIn(id: string | null) {
  fake.emit(id);
  await settle();
}

const ids = (rows: readonly { id: string }[]) => rows.map((row) => row.id);
const seed = (key: string, ...rows: string[]) => localStorage.setItem(key, JSON.stringify(rows.map(item)));

beforeEach(() => {
  localStorage.clear();
  fake = fakeAuth();
  api = fakeApi();
});

const resources = [
  {
    name: 'healthRecords',
    fetch: 'fetchHealthRecords',
    create: 'createHealthRecord',
    add: (data: AccountData) => data.session().healthRecords.add('heart_rate', 72),
  },
  {
    name: 'appointments',
    fetch: 'fetchAppointments',
    create: 'createAppointment',
    add: (data: AccountData) => data.session().appointments.add('Synthetic clinician', 'general', '2026-01-01', '12:00'),
  },
  {
    name: 'medications',
    fetch: 'fetchMedications',
    create: 'createMedication',
    add: (data: AccountData) => data.session().medications.add('Synthetic medication', '12:00'),
  },
] as const;

describe.each(resources)('$name isolation', ({ name, fetch, create, add }) => {
  const rows = (data: AccountData) => ids(data.session()[name].items());

  it('never returns guest or prior-account rows after a change of account', async () => {
    seed(STORAGE_KEYS[name], 'guest');
    const data = setUp();
    await signIn(null);
    expect(rows(data)).toEqual(['guest']);

    api[fetch].mockResolvedValue([item('A')]);
    fake.emit('A');
    // Read before any effect runs.
    expect(rows(data)).toEqual([]);
    await settle();
    expect(rows(data)).toEqual(['A']);

    const pending = deferred<unknown[]>();
    api[fetch].mockReturnValue(pending.promise);
    fake.emit('B');
    expect(rows(data)).toEqual([]);
    await settle();
    pending.resolve([item('B')]);
    await settle();
    expect(rows(data)).toEqual(['B']);
  });

  it('restores guest rows on sign-out without storing account rows', async () => {
    seed(STORAGE_KEYS[name], 'guest');
    const stored = localStorage.getItem(STORAGE_KEYS[name]);
    api[fetch].mockResolvedValue([item('A')]);
    const data = setUp();
    await signIn('A');

    await signIn(null);

    expect(rows(data)).toEqual(['guest']);
    expect(localStorage.getItem(STORAGE_KEYS[name])).toBe(stored);
    expect(localStorage.length).toBe(1);
  });

  it('drops a fetch from A that resolves after switching to B', async () => {
    const a = deferred<unknown[]>();
    api[fetch].mockReturnValueOnce(a.promise).mockResolvedValue([item('B')]);
    const data = setUp();
    await signIn('A');
    await signIn('B');

    a.resolve([item('A')]);
    await settle();

    expect(rows(data)).toEqual(['B']);
  });

  it('drops a late save in guest mode or in a new login of the same account', async () => {
    const pending = deferred<unknown>();
    api[create].mockReturnValue(pending.promise);
    const data = setUp();
    await signIn('A');
    const saving = add(data);

    // No read or effect between sign-out and sign-in: it must still be a new session.
    api[fetch].mockResolvedValue([item('new-login')]);
    fake.emit(null);
    fake.emit('A');
    await settle();
    pending.resolve(item('old-save'));
    await expect(saving).rejects.toThrow('session changed');

    expect(rows(data)).toEqual(['new-login']);
    expect(localStorage.length).toBe(0);
  });
});

it('exposes and fetches nothing while auth is loading', async () => {
  seed(STORAGE_KEYS.healthRecords, 'guest');
  seed(STORAGE_KEYS.medications, 'guest');
  const data = setUp();
  await settle();

  await expect(data.session().medications.add('Synthetic', '12:00')).rejects.toThrow('session changed');

  expect(data.session().healthRecords.items()).toEqual([]);
  expect(data.session().medications.items()).toEqual([]);
  expect(api.fetchHealthRecords).not.toHaveBeenCalled();
  expect(ids(JSON.parse(localStorage.getItem(STORAGE_KEYS.medications)!))).toEqual(['guest']);
});

const localResources = [
  { name: 'symptoms', add: (data: AccountData) => data.session().symptoms.add('Synthetic symptom', 'mild') },
  {
    name: 'contacts',
    add: (data: AccountData) =>
      data.session().contacts.add({ name: 'Synthetic contact', specialty: 'General', phone: '000' }),
  },
  {
    name: 'visits',
    add: (data: AccountData) =>
      data.session().visits.addQuestion({ appointment: { id: 'x', recurrence: 'none' }, day: '2026-01-01' }, 'Synthetic question'),
  },
] as const;

describe.each(localResources)('$name isolation', ({ name, add }) => {
  it('keeps local rows apart for guest and each account, across a restart', async () => {
    let data = setUp();
    const rows = () => ids(data.session()[name].items());
    await signIn(null);
    await add(data);
    const [guestId] = rows();

    await signIn('A');
    expect(rows()).toEqual([]);
    await add(data);
    const [aId] = rows();
    await signIn('B');
    expect(rows()).toEqual([]);
    await signIn('A');
    expect(rows()).toEqual([aId]);

    TestBed.resetTestingModule();
    fake = fakeAuth();
    data = setUp();
    await signIn('A');
    expect(rows()).toEqual([aId]);
    await signIn(null);
    expect(rows()).toEqual([guestId]);
  });
});

const moved = { doctorName: 'Dr Synthetic', type: 'dental', date: '2026-02-01', time: '09:30', recurrence: 'monthly' } as const;

const mutations = [
  { api: 'deleteHealthRecord', run: (s: Session) => () => s.healthRecords.remove('shared') },
  { api: 'updateHealthRecord', run: (s: Session) => () => s.healthRecords.update('shared', { value: 1 }) },
  { api: 'deleteAppointment', run: (s: Session) => () => s.appointments.remove('shared') },
  { api: 'updateAppointment', run: (s: Session) => () => s.appointments.update('shared', moved) },
  { api: 'updateAppointmentStatus', run: (s: Session) => () => s.appointments.setStatus('shared', 'completed') },
  { api: 'deleteMedication', run: (s: Session) => () => s.medications.remove('shared') },
  { api: 'updateMedicationTaken', run: (s: Session) => () => s.medications.setTaken('shared', false) },
  { api: 'updateMedication', run: (s: Session) => () => s.medications.update('shared', { name: 'New', time: '09:00' }) },
] as const;

type Session = ReturnType<AccountData['session']>;

describe.each(mutations)('$api', ({ api: name, run }) => {
  it.each([['B'], ['A']])('when late, or retried from an old session, cannot change account %s', async (next) => {
    for (const fetch of [api.fetchHealthRecords, api.fetchAppointments, api.fetchMedications]) {
      fetch.mockResolvedValue([item('shared')]);
    }
    const pending = deferred<unknown>();
    api[name].mockReturnValue(pending.promise as Promise<void>);
    const data = setUp();
    await signIn('A');
    const retained = run(data.session());
    const running = retained();

    await signIn(null);
    await signIn(next);
    const session = data.session();
    const snapshot = () =>
      structuredClone([session.healthRecords.items(), session.appointments.items(), session.medications.items()]);
    const expected = snapshot();
    pending.resolve(item('shared'));
    await expect(running).rejects.toThrow('session changed');
    await expect(retained()).rejects.toThrow('session changed');

    expect(api[name]).toHaveBeenCalledTimes(1);
    expect(snapshot()).toEqual(expected);
  });
});

describe('device storage', () => {
  it('loads what the first version of the app saved, without rewriting it', async () => {
    const saved = {
      healthsync_health_records: 'record',
      healthsync_appointments: 'appointment',
      healthsync_medications: 'medication',
      healthsync_doctor_contacts: 'contact',
      healthsync_symptoms: 'symptom',
    };
    for (const [key, id] of Object.entries(saved)) seed(key, id);
    const before = { ...localStorage };

    const data = setUp({ guestOnly: true });
    await settle();

    const s = data.session();
    expect([s.healthRecords, s.appointments, s.medications, s.contacts, s.symptoms].flatMap((c) => ids(c.items()))).toEqual(
      Object.values(saved),
    );
    expect({ ...localStorage }).toEqual(before);
  });

  it("loads a signed-in user's local symptoms and contacts under their own key", async () => {
    seed('healthsync_symptoms:account:user%2F1', 'symptom');
    seed('healthsync_doctor_contacts:account:user%2F1', 'contact');
    const data = setUp();

    await signIn('user/1');

    expect(ids(data.session().symptoms.items())).toEqual(['symptom']);
    expect(ids(data.session().contacts.items())).toEqual(['contact']);
  });

  it.each(['{bad', '{}', 'null'])('keeps unreadable data (%s) and reports it', async (raw) => {
    localStorage.setItem(STORAGE_KEYS.medications, raw);
    const data = setUp({ guestOnly: true });
    await settle();
    const { medications } = data.session();

    expect(medications.items()).toEqual([]);
    expect(medications.error()).toContain('could not be read');
    await expect(medications.add('Synthetic', '12:00')).rejects.toThrow();
    expect(localStorage.getItem(STORAGE_KEYS.medications)).toBe(raw);
  });

  it('publishes nothing when the write fails', async () => {
    seed(STORAGE_KEYS.medications, 'kept');
    const data = setUp({ guestOnly: true });
    const { medications } = data.session();
    const before = medications.items();
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });

    for (const change of [
      () => medications.add('Synthetic', '12:00'),
      () => medications.remove('kept'),
      () => medications.setTaken('kept', false),
      () => medications.update('kept', { name: 'New', time: '09:00' }),
    ]) {
      await expect(change()).rejects.toThrow('quota');
    }

    expect(medications.items()).toBe(before);
    write.mockRestore();
  });

  it('keeps both of two changes made back to back', async () => {
    const data = setUp({ guestOnly: true });
    const { healthRecords } = data.session();

    await Promise.all([healthRecords.add('weight', 70), healthRecords.add('steps', 10)]);

    expect(healthRecords.items().map((r) => r.type)).toEqual(['steps', 'weight']);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.healthRecords)!)).toEqual(healthRecords.items());
  });
});

describe('two tabs', () => {
  let close: () => void;

  /** Two instances over one storage, both used by the same person. */
  function openTwo(options?: { guestOnly: boolean }) {
    const first = setUp(options);
    const tab = createEnvironmentInjector([AccountData], TestBed.inject(EnvironmentInjector));
    close = () => tab.destroy();
    return [first, tab.get(AccountData)] as const;
  }

  /** What a browser sends to the other tabs. jsdom sends nothing, so without this a tab has not heard yet. */
  const announce = (key: string | null, storageArea = localStorage) =>
    window.dispatchEvent(new StorageEvent('storage', { key, storageArea }));

  const storedIds = (key: string) => ids(JSON.parse(localStorage.getItem(key)!));

  afterEach(() => close());

  it.each([
    ['an addition', (s: Session) => s.medications.add('Later', '09:00'), 3],
    ['an edit', (s: Session) => s.medications.setTaken('shared', false), 2],
    ['a removal', (s: Session) => s.medications.remove('shared'), 1],
    ['a change of details', (s: Session) => s.medications.update('shared', { name: 'New', time: '09:00' }), 2],
  ] as const)('keeps a row added in one through %s in the other', async (_, change, count) => {
    seed(STORAGE_KEYS.medications, 'shared');
    const [first, second] = openTwo({ guestOnly: true });
    first.session();
    await second.session().medications.add('Added elsewhere', '08:00');

    await change(first.session());

    const { medications } = first.session();
    expect(medications.items().map((row) => row.name)).toContain('Added elsewhere');
    expect(medications.items()).toHaveLength(count);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.medications)!)).toEqual(medications.items());
  });

  it('shows a row the other added, without a reload', async () => {
    const [first, second] = openTwo({ guestOnly: true });
    expect(first.session().symptoms.items()).toEqual([]);
    await second.session().symptoms.add('Headache', 'mild');

    announce(STORAGE_KEYS.symptoms);

    expect(first.session().symptoms.items()).toEqual(second.session().symptoms.items());
    expect(first.session().symptoms.items()).toHaveLength(1);
  });

  it.each([
    ['healthRecords', (s: Session) => s.healthRecords.update('gone', { value: 1 })],
    ['appointments', (s: Session) => s.appointments.setStatus('gone', 'completed')],
    ['medications', (s: Session) => s.medications.setTaken('gone', true)],
    ['medications', (s: Session) => s.medications.update('gone', { name: 'New', time: '09:00' })],
    ['symptoms', (s: Session) => s.symptoms.update('gone', { name: 'Fever', severity: 'mild', notes: undefined })],
    ['doctorContacts', (s: Session) => s.contacts.update('gone', { phone: '1' })],
  ] as const)('rejects an edit in %s of a row the other deleted, and does not bring it back', async (key, edit) => {
    seed(STORAGE_KEYS[key], 'gone', 'kept');
    const [first] = openTwo({ guestOnly: true });
    const session = first.session();
    seed(STORAGE_KEYS[key], 'kept');

    await expect(edit(session)).rejects.toThrow('deleted in another tab');

    expect(storedIds(STORAGE_KEYS[key])).toEqual(['kept']);
    expect(ids(session[key === 'doctorContacts' ? 'contacts' : key].items())).toEqual(['kept']);
  });

  it('accepts deleting a row the other already deleted', async () => {
    seed(STORAGE_KEYS.medications, 'gone', 'kept');
    const [first, second] = openTwo({ guestOnly: true });
    const { medications } = first.session();
    await second.session().medications.remove('gone');

    await medications.remove('gone');

    expect(ids(medications.items())).toEqual(['kept']);
  });

  it('leaves data that became unreadable alone, and recovers with it', async () => {
    seed(STORAGE_KEYS.medications, 'kept');
    const [first] = openTwo({ guestOnly: true });
    const { medications } = first.session();
    localStorage.setItem(STORAGE_KEYS.medications, '{broken');

    await expect(medications.add('Synthetic', '12:00')).rejects.toThrow();
    expect(localStorage.getItem(STORAGE_KEYS.medications)).toBe('{broken');
    expect(medications.error()).toContain('could not be read');
    expect(medications.canSave).toBe(false);

    seed(STORAGE_KEYS.medications, 'repaired');
    announce(STORAGE_KEYS.medications);
    expect(medications.error()).toBeNull();
    expect(medications.canSave).toBe(true);
    expect(ids(medications.items())).toEqual(['repaired']);
  });

  it('follows only the rows of the current account that are kept on the device', async () => {
    const own = `${STORAGE_KEYS.symptoms}:account:A`;
    api.fetchMedications.mockResolvedValue([item('server')]);
    const [first] = openTwo();
    seed(STORAGE_KEYS.symptoms, 'guest');
    announce(STORAGE_KEYS.symptoms);
    expect(first.session().symptoms.items()).toEqual([]);

    await signIn('A');
    const { medications, symptoms } = first.session();
    seed(own, 'own');
    seed(STORAGE_KEYS.medications, 'guest');
    announce(STORAGE_KEYS.symptoms);
    announce(`${STORAGE_KEYS.symptoms}:account:B`);
    announce(own, sessionStorage);
    expect(symptoms.items()).toEqual([]);

    announce(own);
    announce(STORAGE_KEYS.medications);
    expect(ids(symptoms.items())).toEqual(['own']);
    expect(ids(medications.items())).toEqual(['server']);
  });

  it('empties every list when storage is cleared', () => {
    for (const key of Object.values(STORAGE_KEYS)) seed(key, 'row');
    const [first] = openTwo({ guestOnly: true });
    const s = first.session();
    const lists = [s.healthRecords, s.appointments, s.medications, s.symptoms, s.contacts, s.visits, s.emergencyCard, s.checkups];
    expect(lists.flatMap((list) => ids(list.items()))).toHaveLength(8);

    localStorage.clear();
    announce(null);

    expect(lists.flatMap((list) => ids(list.items()))).toEqual([]);
  });

  it('stops following once destroyed', () => {
    const [, second] = openTwo({ guestOnly: true });
    const { symptoms } = second.session();
    close();
    close = () => undefined;
    seed(STORAGE_KEYS.symptoms, 'late');

    announce(STORAGE_KEYS.symptoms);

    expect(symptoms.items()).toEqual([]);
  });
});

describe('server collections', () => {
  it('rejects a failed save and leaves the rows alone', async () => {
    api.fetchMedications.mockResolvedValue([item('A')]);
    api.createMedication.mockRejectedValue(new Error('denied'));
    const data = setUp();
    await signIn('A');
    const { medications } = data.session();

    await expect(medications.add('Synthetic', '12:00')).rejects.toThrow('denied');

    expect(ids(medications.items())).toEqual(['A']);
  });

  it('reports a failed load and recovers on retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    api.fetchAppointments.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([item('A')]);
    const data = setUp();
    await signIn('A');
    const { appointments } = data.session();
    expect(appointments.error()).toBe('Could not load your data.');
    expect(appointments.loading()).toBe(false);

    await appointments.load();

    expect(appointments.error()).toBeNull();
    expect(ids(appointments.items())).toEqual(['A']);
  });

  it('reloads when a change was made during the load', async () => {
    const stale = deferred<unknown[]>();
    api.fetchMedications.mockReturnValueOnce(stale.promise).mockResolvedValue([item('old'), item('created')]);
    const data = setUp();
    await signIn('A');
    const { medications } = data.session();

    await medications.add('Synthetic', '12:00');
    stale.resolve([item('old')]);
    await settle();

    expect(ids(medications.items())).toEqual(['old', 'created']);
  });
});

describe('dated rows', () => {
  const dates = (rows: readonly { recordedAt: string }[]) => rows.map((row) => row.recordedAt.slice(0, 10));

  it('places additions and edits by date, and stores them that way', async () => {
    const data = setUp({ guestOnly: true });
    const { healthRecords, symptoms } = data.session();
    await healthRecords.add('weight', 70, undefined, '2026-01-02T08:00:00.000Z');
    await healthRecords.add('weight', 71, undefined, '2026-01-03T08:00:00.000Z');
    await healthRecords.add('weight', 72, undefined, '2026-01-01T08:00:00.000Z');
    expect(dates(healthRecords.items())).toEqual(['2026-01-03', '2026-01-02', '2026-01-01']);

    await healthRecords.update(healthRecords.items()[0].id, { value: 71, recordedAt: '2025-12-31T08:00:00.000Z' });
    expect(dates(healthRecords.items())).toEqual(['2026-01-02', '2026-01-01', '2025-12-31']);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.healthRecords)!)).toEqual(healthRecords.items());

    await symptoms.add('Headache', 'mild', undefined, '2026-01-02T08:00:00.000Z');
    await symptoms.add('Cough', 'mild', undefined, '2026-01-01T08:00:00.000Z');
    expect(symptoms.items().map((row) => row.name)).toEqual(['Headache', 'Cough']);
    await symptoms.update(symptoms.items()[1].id, { name: 'Fever', severity: 'severe', recordedAt: '2026-01-03T08:00:00.000Z' });
    expect(symptoms.items().map((row) => row.name)).toEqual(['Fever', 'Headache']);
  });

  it('keeps the exact time when only the values are edited', async () => {
    const data = setUp({ guestOnly: true });
    const { healthRecords, symptoms } = data.session();
    const time = '2026-01-02T08:12:34.567Z';
    await healthRecords.add('blood_pressure', 120, 80, time);
    await symptoms.add('Headache', 'mild', 'Synthetic', time);

    await healthRecords.update(healthRecords.items()[0].id, { value: 121, secondaryValue: 81 });
    await symptoms.update(symptoms.items()[0].id, { name: 'Headache', severity: 'severe', notes: undefined });

    expect(healthRecords.items()[0]).toMatchObject({ value: 121, secondaryValue: 81, recordedAt: time });
    expect(symptoms.items()[0]).toMatchObject({ severity: 'severe', recordedAt: time });
    expect(symptoms.items()[0].notes).toBeUndefined();
  });

  it('shows the row the server returned after an edit, or no change when it fails', async () => {
    api.fetchHealthRecords.mockResolvedValue([item('new'), { ...item('old'), recordedAt: '2025-12-31T12:00:00Z' }]);
    const data = setUp();
    await signIn('A');
    const { healthRecords } = data.session();

    api.updateHealthRecord.mockRejectedValueOnce(new Error('denied'));
    await expect(healthRecords.update('old', { value: 75 })).rejects.toThrow('denied');
    expect(healthRecords.items().map((row) => row.value)).toEqual([72, 72]);

    api.updateHealthRecord.mockResolvedValue({ ...item('old'), value: 75, recordedAt: '2026-01-02T12:00:00+00:00' });
    await healthRecords.update('old', { value: 75 });
    expect(healthRecords.items().map((row) => [row.id, row.value])).toEqual([['old', 75], ['new', 72]]);
  });
});

describe('appointment edits', () => {
  it('keeps the id, status and creation time of a guest appointment, and stores the rest', async () => {
    const data = setUp({ guestOnly: true });
    const { appointments } = data.session();
    await appointments.add('Synthetic clinician', 'general', '2026-01-01', '12:00');
    const [before] = appointments.items();
    await appointments.setStatus(before.id, 'cancelled');

    await appointments.update(before.id, moved);

    const { id, createdAt } = before;
    expect(appointments.items()).toEqual([expect.objectContaining({ ...moved, id, createdAt, status: 'cancelled' })]);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.appointments)!)).toEqual(appointments.items());
  });

  it('changes nothing when the write fails', async () => {
    seed(STORAGE_KEYS.appointments, 'kept');
    const data = setUp({ guestOnly: true });
    const { appointments } = data.session();
    const before = appointments.items();
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });

    await expect(appointments.update('kept', moved)).rejects.toThrow('quota');

    expect(appointments.items()).toBe(before);
    write.mockRestore();
  });

  it('shows the row the server returned, or no change when it fails', async () => {
    api.fetchAppointments.mockResolvedValue([item('other'), item('edited')]);
    const data = setUp();
    await signIn('A');
    const { appointments } = data.session();
    const dates = () => appointments.items().map(({ id, date }) => [id, date]);

    api.updateAppointment.mockRejectedValueOnce(new Error('denied'));
    await expect(appointments.update('edited', moved)).rejects.toThrow('denied');
    expect(dates()).toEqual([['other', '2026-01-01'], ['edited', '2026-01-01']]);

    api.updateAppointment.mockResolvedValue({ ...item('edited'), date: '2026-02-02' });
    await appointments.update('edited', moved);
    expect(dates()).toEqual([['other', '2026-01-01'], ['edited', '2026-02-02']]);
  });

  it('keeps an appointment cancelled when an earlier edit is answered last', async () => {
    api.fetchAppointments.mockResolvedValue([{ ...item('edited'), status: 'scheduled' }]);
    const pending = deferred<unknown>();
    api.updateAppointment.mockReturnValue(pending.promise);
    const data = setUp();
    await signIn('A');
    const { appointments } = data.session();
    const edit = appointments.update('edited', moved);
    await appointments.setStatus('edited', 'cancelled');
    pending.resolve({ ...item('edited'), status: 'scheduled', date: '2026-02-02' });
    await edit;
    expect(appointments.items()).toMatchObject([{ status: 'cancelled', date: '2026-02-02' }]);
  });
});

describe('medication edits and ticks', () => {
  const night = { name: 'Synthetic', time: '23:58' };

  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
  afterEach(() => vi.useRealTimers());

  it('takes a pill with a guest tick and stores both in one save', async () => {
    vi.setSystemTime(new Date(2026, 0, 10, 7));
    const data = setUp({ guestOnly: true });
    const { medications } = data.session();
    await medications.add(night.name, night.time, '5 mg', 11);
    const [{ id }] = medications.items();
    const write = vi.spyOn(Storage.prototype, 'setItem');

    vi.setSystemTime(new Date(2026, 0, 11, 0, 1));
    await medications.setTaken(id, true);

    expect(write).toHaveBeenCalledTimes(1);
    write.mockRestore();
    expect(medications.items()).toMatchObject([{ pillCount: 10, takenDays: [{ day: '2026-01-10', pill: true }] }]);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.medications)!)).toMatchObject([{ takenToday: true, pillCount: 10 }]);
  });

  it('keeps the taken days of a guest through an edit, without making them current', async () => {
    vi.setSystemTime(new Date(2026, 0, 10, 23, 59));
    const data = setUp({ guestOnly: true });
    const { medications } = data.session();
    await medications.add(night.name, night.time, '5 mg', 11);
    const [{ id, createdAt }] = medications.items();
    await medications.setTaken(id, true);

    vi.setSystemTime(new Date(2026, 0, 11, 12));
    await medications.update(id, { name: 'Renamed', time: '08:00', dosage: undefined });

    const [row] = medications.items();
    expect(row).toMatchObject({ name: 'Renamed', time: '08:00', takenToday: false, pillCount: 10, createdAt });
    expect(row.takenDays).toEqual([{ day: '2026-01-10', pill: true }]);
    expect(row.dosage).toBeUndefined();
  });

  it.each([
    ['clears a tick for an earlier dose', new Date(2026, 0, 10, 8), false],
    ['keeps a tick for the current dose', new Date(2026, 0, 11, 8), true],
  ])('of an account %s, and shows the row the server returned', async (_, tickedAt, takenToday) => {
    vi.setSystemTime(new Date(2026, 0, 11, 12));
    const row = { ...item('edited'), time: '08:00', updatedAt: tickedAt.toISOString() };
    api.fetchMedications.mockResolvedValue([item('other'), row]);
    api.updateMedication.mockResolvedValue({ ...row, name: 'Stored' });
    const data = setUp();
    await signIn('A');
    const { medications } = data.session();

    await medications.update('edited', { name: 'New', time: '09:00', dosage: '5 mg', pillCount: 30 });

    expect(api.updateMedication.mock.calls).toEqual([['edited', { name: 'New', time: '09:00', dosage: '5 mg', takenToday }]]);
    expect(medications.items().map(({ name }) => name)).toEqual(['Synthetic', 'Stored']);
    expect(localStorage.length).toBe(0);
  });

  it('keeps taken days and pill counts out of account rows', async () => {
    api.fetchMedications.mockResolvedValue([{ ...item('A'), takenToday: false }]);
    const data = setUp();
    await signIn('A');
    const { medications } = data.session();

    await medications.setTaken('A', true);

    expect(medications.items()).toMatchObject([{ takenToday: true }]);
    expect(medications.items()[0]).not.toHaveProperty('takenDays');
  });
});

describe('routines', () => {
  const details = { metric: 'weight', repeat: 'daily', time: '08:00' } as const;

  it('keeps those of each account apart in this browser', async () => {
    const data = setUp();
    await signIn('a');
    await data.session().routines.add(details);
    expect(localStorage.getItem(`${STORAGE_KEYS.routines}:account:a`)).toContain('weight');
    expect(localStorage.getItem(STORAGE_KEYS.routines)).toBeNull();

    await signIn('b');
    expect(data.session().routines.items()).toEqual([]);
  });

  it('leaves unreadable data alone', async () => {
    localStorage.setItem(STORAGE_KEYS.routines, '{broken');
    const data = setUp({ guestOnly: true });
    await settle();
    expect(data.session().routines.canSave).toBe(false);
    await expect(data.session().routines.add(details)).rejects.toThrow();
    expect(localStorage.getItem(STORAGE_KEYS.routines)).toBe('{broken');
  });
});

describe('emergency card', () => {
  const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEYS.emergencyCard)!);

  it('stays one row, keeping when it was made and what was not changed', async () => {
    const { emergencyCard } = setUp({ guestOnly: true }).session();

    await emergencyCard.set({ allergies: 'Penicillin', conditions: 'Asthma' });
    const [made] = stored();
    await emergencyCard.set({ conditions: undefined });

    expect(stored()).toEqual([expect.objectContaining({ id: 'card', allergies: 'Penicillin', createdAt: made.createdAt })]);
    expect(stored()[0]).not.toHaveProperty('conditions');
  });

  it('keeps the card of each account apart from the guest one', async () => {
    const data = setUp();
    await signIn(null);
    await data.session().emergencyCard.set({ allergies: 'Guest only' });

    await signIn('a');

    expect(data.session().emergencyCard.items()).toEqual([]);
  });
});
