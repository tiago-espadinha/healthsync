import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi, type Mock } from 'vitest';
import { STORAGE_KEYS } from '../../../src/services/storage';
import { AccountData, DATA_API } from './account-data';
import { AUTH_CLIENT } from './auth';
import type { DataApi } from './collections';
import { deferred, fakeAuth } from './fake-auth';
import { emptyAccount } from './fake-data';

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
  appointmentId: 'x',
  day: '2026-01-01',
  questions: [{ id: 'q', text: 'Why?' }],
});

const SAVES = [
  'createSymptom', 'updateSymptom', 'deleteSymptom',
  'createContact', 'updateContact', 'deleteContact',
  'createRoutine', 'updateRoutine', 'deleteRoutine',
  'createCheckup', 'updateCheckup', 'deleteCheckup',
  'saveTarget', 'deleteTarget', 'saveEmergencyCard',
  'saveVisit', 'createVisitQuestion', 'deleteVisitQuestion',
] as const;
type Saves = Record<(typeof SAVES)[number], Mock<(...args: unknown[]) => Promise<unknown>>>;

function fakeApi() {
  return {
    ...emptyAccount(),
    ...(Object.fromEntries(SAVES.map((name) => [name, vi.fn(async () => item('saved'))])) as Saves),
    createHealthRecord: vi.fn(async (): Promise<unknown> => item('created')),
    updateHealthRecord: vi.fn(async (): Promise<unknown> => item('updated')),
    deleteHealthRecord: vi.fn(async (): Promise<void> => undefined),
    createAppointment: vi.fn(async (): Promise<unknown> => item('created')),
    updateAppointment: vi.fn(async (): Promise<unknown> => item('updated')),
    updateAppointmentStatus: vi.fn(async (): Promise<void> => undefined),
    deleteAppointment: vi.fn(async (): Promise<void> => undefined),
    changeAppointmentDate: vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => item('updated')),
    createMedication: vi.fn(async (): Promise<unknown> => item('created')),
    updateMedicationTaken: vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => item('updated')),
    updateMedication: vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => item('updated')),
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

const contact = { name: 'Synthetic contact', specialty: 'General', phone: '000' };
const visit = { appointment: { id: 'x', recurrence: 'none' }, day: '2026-01-01' } as const;
const routine = { metric: 'weight', repeat: 'daily', time: '08:00' } as const;
const checkup = { name: 'Synthetic checkup', everyMonths: 6 };

const keyOf = (name: keyof typeof STORAGE_KEYS | 'contacts') => STORAGE_KEYS[name === 'contacts' ? 'doctorContacts' : name];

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
  {
    name: 'symptoms',
    fetch: 'fetchSymptoms',
    create: 'createSymptom',
    add: (data: AccountData) => data.session().symptoms.add('Synthetic symptom', 'mild'),
  },
  {
    name: 'contacts',
    fetch: 'fetchContacts',
    create: 'createContact',
    add: (data: AccountData) => data.session().contacts.add(contact),
  },
  {
    name: 'visits',
    fetch: 'fetchVisits',
    create: 'saveVisit',
    add: (data: AccountData) => data.session().visits.update(visit, { said: 'Rest' }),
  },
  {
    name: 'routines',
    fetch: 'fetchRoutines',
    create: 'createRoutine',
    add: (data: AccountData) => data.session().routines.add(routine),
  },
  {
    name: 'targets',
    fetch: 'fetchTargets',
    create: 'saveTarget',
    add: (data: AccountData) => data.session().targets.set('weight', { min: 60 }),
  },
  {
    name: 'emergencyCard',
    fetch: 'fetchEmergencyCard',
    create: 'saveEmergencyCard',
    add: (data: AccountData) => data.session().emergencyCard.set({ allergies: 'Penicillin' }),
  },
  {
    name: 'checkups',
    fetch: 'fetchCheckups',
    create: 'createCheckup',
    add: (data: AccountData) => data.session().checkups.add(checkup),
  },
] as const;

describe.each(resources)('$name isolation', ({ name, fetch, create, add }) => {
  const rows = (data: AccountData) => ids(data.session()[name].items());

  it('never returns guest or prior-account rows after a change of account', async () => {
    seed(keyOf(name), 'guest');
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
    seed(keyOf(name), 'guest');
    const stored = localStorage.getItem(keyOf(name));
    api[fetch].mockResolvedValue([item('A')]);
    const data = setUp();
    await signIn('A');

    await signIn(null);

    expect(rows(data)).toEqual(['guest']);
    expect(localStorage.getItem(keyOf(name))).toBe(stored);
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
  { api: 'updateSymptom', run: (s: Session) => () => s.symptoms.update('shared', { name: 'Fever', severity: 'mild' }) },
  { api: 'deleteSymptom', run: (s: Session) => () => s.symptoms.remove('shared') },
  { api: 'updateContact', run: (s: Session) => () => s.contacts.update('shared', contact) },
  { api: 'deleteContact', run: (s: Session) => () => s.contacts.remove('shared') },
  { api: 'updateRoutine', run: (s: Session) => () => s.routines.update('shared', routine) },
  { api: 'deleteRoutine', run: (s: Session) => () => s.routines.remove('shared') },
  { api: 'updateCheckup', run: (s: Session) => () => s.checkups.markDone('shared', '2026-02-01') },
  { api: 'deleteCheckup', run: (s: Session) => () => s.checkups.remove('shared') },
  { api: 'deleteTarget', run: (s: Session) => () => s.targets.remove('weight') },
  { api: 'createVisitQuestion', run: (s: Session) => () => s.visits.addQuestion(visit, 'Synthetic question') },
  { api: 'deleteVisitQuestion', run: (s: Session) => () => s.visits.removeQuestion('q') },
] as const;

type Session = ReturnType<AccountData['session']>;

describe.each(mutations)('$api', ({ api: name, run }) => {
  it.each([['B'], ['A']])('when late, or retried from an old session, cannot change account %s', async (next) => {
    for (const { fetch } of resources) api[fetch].mockResolvedValue([item('shared')]);
    const pending = deferred<unknown>();
    api[name].mockReturnValue(pending.promise as Promise<void>);
    const data = setUp();
    await signIn('A');
    const retained = run(data.session());
    const running = retained();
    // A question is sent after its visit is saved.
    await flush();

    await signIn(null);
    await signIn(next);
    const session = data.session();
    const snapshot = () =>
      structuredClone(resources.map(({ name }) => session[name].items()));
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

  it('neither shows nor changes what an account left on this device', async () => {
    seed('healthsync_symptoms:account:user%2F1', 'symptom');
    const before = { ...localStorage };
    const data = setUp();
    await signIn('user/1');

    expect(data.session().symptoms.items()).toEqual([]);
    await data.session().symptoms.add('Fever', 'mild');

    expect({ ...localStorage }).toEqual(before);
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
    ['doctorContacts', (s: Session) => s.contacts.update('gone', contact)],
    ['checkups', (s: Session) => s.checkups.markDone('gone', '2026-01-02')],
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

  it('follows the rows of a guest only, not those of an account', async () => {
    api.fetchSymptoms.mockResolvedValue([item('server')]);
    const [first] = openTwo();
    seed(STORAGE_KEYS.symptoms, 'guest');
    announce(STORAGE_KEYS.symptoms);
    // Not known yet who it is.
    expect(first.session().symptoms.items()).toEqual([]);

    await signIn('A');
    seed(`${STORAGE_KEYS.symptoms}:account:A`, 'old');
    announce(STORAGE_KEYS.symptoms);
    announce(`${STORAGE_KEYS.symptoms}:account:A`);
    announce(null);
    expect(ids(first.session().symptoms.items())).toEqual(['server']);

    await signIn(null);
    seed(STORAGE_KEYS.symptoms, 'changed');
    announce(STORAGE_KEYS.symptoms, sessionStorage);
    expect(ids(first.session().symptoms.items())).toEqual(['guest']);
    announce(STORAGE_KEYS.symptoms);
    expect(ids(first.session().symptoms.items())).toEqual(['changed']);
  });

  it('empties every list when storage is cleared', () => {
    for (const key of Object.values(STORAGE_KEYS)) seed(key, 'row');
    const [first] = openTwo({ guestOnly: true });
    const s = first.session();
    const lists = [
      s.healthRecords, s.appointments, s.medications, s.symptoms, s.contacts,
      s.visits, s.routines, s.targets, s.emergencyCard, s.checkups,
    ];
    expect(lists.flatMap((list) => ids(list.items()))).toHaveLength(Object.keys(STORAGE_KEYS).length);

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

it('sends nothing for a doctor saved without changes', async () => {
  api.fetchContacts.mockResolvedValue([item('a')]);
  const data = setUp();
  await signIn('A');

  await data.session().contacts.update('a', {});

  expect(api.updateContact).not.toHaveBeenCalled();
});

/** One edit and one deletion for each list, with what they send. */
const accountChanges = [
  ['symptoms', 'fetchSymptoms', 'updateSymptom', ['a', { name: 'Fever', severity: 'mild' }], (s: Session) => s.symptoms.update('a', { name: 'Fever', severity: 'mild' }), 'deleteSymptom', ['a'], (s: Session) => s.symptoms.remove('a')],
  ['contacts', 'fetchContacts', 'updateContact', ['a', contact], (s: Session) => s.contacts.update('a', contact), 'deleteContact', ['a'], (s: Session) => s.contacts.remove('a')],
  ['routines', 'fetchRoutines', 'updateRoutine', ['a', expect.objectContaining(routine)], (s: Session) => s.routines.update('a', routine), 'deleteRoutine', ['a'], (s: Session) => s.routines.remove('a')],
  ['checkups', 'fetchCheckups', 'updateCheckup', ['a', { lastDone: '2026-02-01', appointmentId: undefined }], (s: Session) => s.checkups.markDone('a', '2026-02-01'), 'deleteCheckup', ['a'], (s: Session) => s.checkups.remove('a')],
] as const;

describe.each(accountChanges)('%s of an account', (name, fetch, edit, edited, runEdit, remove, removed, runRemove) => {
  it('sends an edit and a deletion, and shows what the server stored', async () => {
    api[fetch].mockResolvedValue([item('a'), item('b')]);
    api[edit].mockResolvedValue({ ...item('a'), name: 'Stored' });
    const data = setUp();
    await signIn('A');
    const session = data.session();

    await runEdit(session);
    expect(api[edit].mock.calls).toEqual([edited]);
    expect(session[name].items()).toMatchObject([{ id: 'a', name: 'Stored' }, { id: 'b', name: 'Synthetic' }]);

    await runRemove(session);
    expect(api[remove].mock.calls).toEqual([removed]);
    expect(ids(session[name].items())).toEqual(['b']);
    expect(localStorage.length).toBe(0);
  });

  it('changes nothing when the server refuses', async () => {
    api[fetch].mockResolvedValue([item('a')]);
    api[edit].mockRejectedValue(new Error('denied'));
    api[remove].mockRejectedValue(new Error('denied'));
    const data = setUp();
    await signIn('A');
    const session = data.session();
    const before = session[name].items();

    await expect(runEdit(session)).rejects.toThrow('denied');
    await expect(runRemove(session)).rejects.toThrow('denied');

    expect(session[name].items()).toBe(before);
    expect(localStorage.length).toBe(0);
  });
});

/** One addition for each list that no other test adds to, with what it sends after the account. */
const accountAdditions = [
  ['contacts', 'fetchContacts', 'createContact', contact, (s: Session) => s.contacts.add(contact)],
  ['routines', 'fetchRoutines', 'createRoutine', routine, (s: Session) => s.routines.add(routine)],
  ['checkups', 'fetchCheckups', 'createCheckup', checkup, (s: Session) => s.checkups.add(checkup)],
] as const;

describe.each(accountAdditions)('a new row in the %s of an account', (name, fetch, create, details, run) => {
  it('is sent for its owner and shown as the server stored it', async () => {
    api[fetch].mockResolvedValue([item('a')]);
    api[create].mockResolvedValue(item('new'));
    const data = setUp();
    await signIn('A');

    await run(data.session());

    expect(api[create].mock.calls).toEqual([['A', details]]);
    expect(ids(data.session()[name].items())).toEqual(['a', 'new']);
    expect(localStorage.length).toBe(0);
  });

  it('is not shown when the server refuses', async () => {
    api[create].mockRejectedValue(new Error('denied'));
    const data = setUp();
    await signIn('A');

    await expect(run(data.session())).rejects.toThrow('denied');

    expect(data.session()[name].items()).toEqual([]);
    expect(localStorage.length).toBe(0);
  });
});

describe('the target and the card of an account', () => {
  it('replace the one there is, with what the server stored', async () => {
    api.fetchTargets.mockResolvedValue([{ id: 'weight', min: 50 }]);
    api.saveTarget.mockResolvedValue({ id: 'weight', min: 60 });
    api.fetchEmergencyCard.mockResolvedValue([{ id: 'card', allergies: 'Old' }]);
    api.saveEmergencyCard.mockResolvedValue({ id: 'card', allergies: undefined, conditions: 'Asthma' });
    const data = setUp();
    await signIn('A');
    const { targets, emergencyCard } = data.session();

    await targets.set('weight', { min: 60 });
    await emergencyCard.set({ allergies: undefined });

    expect(api.saveTarget.mock.calls).toEqual([['A', 'weight', { min: 60 }]]);
    expect(targets.items()).toEqual([{ id: 'weight', min: 60 }]);
    expect(api.saveEmergencyCard.mock.calls).toEqual([['A', { allergies: undefined }]]);
    expect(emergencyCard.items()).toMatchObject([{ id: 'card', allergies: undefined, conditions: 'Asthma' }]);

    await targets.remove('weight');
    expect(api.deleteTarget.mock.calls).toEqual([['A', 'weight']]);
    expect(targets.items()).toEqual([]);
  });

  it('stay as they are when the server refuses', async () => {
    api.fetchTargets.mockResolvedValue([{ id: 'weight', min: 50 }]);
    api.fetchEmergencyCard.mockResolvedValue([{ id: 'card', allergies: 'Old' }]);
    for (const save of ['saveTarget', 'deleteTarget', 'saveEmergencyCard'] as const) api[save].mockRejectedValue(new Error('denied'));
    const data = setUp();
    await signIn('A');
    const { targets, emergencyCard } = data.session();

    await expect(targets.set('weight', { min: 60 })).rejects.toThrow('denied');
    await expect(targets.remove('weight')).rejects.toThrow('denied');
    await expect(emergencyCard.set({ allergies: 'New' })).rejects.toThrow('denied');

    expect(targets.items()).toEqual([{ id: 'weight', min: 50 }]);
    expect(emergencyCard.items()).toEqual([{ id: 'card', allergies: 'Old' }]);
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

  /** The row as the server answers it after the change made at `second`. */
  const answered = (second: number, days: string[], change = {}) => ({
    ...item('series'),
    updatedAt: `2026-01-02T00:00:0${second}+00:00`,
    exceptions: Object.fromEntries(days.map((day) => [day, { cancelled: true }])),
    ...change,
  });

  async function openSeries() {
    api.fetchAppointments.mockResolvedValue([answered(0, [])]);
    const data = setUp();
    await signIn('A');
    return data.session().appointments;
  }

  it('keeps both date changes when they are answered in reverse order', async () => {
    const appointments = await openSeries();
    const [first, second] = [deferred<unknown>(), deferred<unknown>()];
    api.changeAppointmentDate.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const changes = ['2026-01-01', '2026-01-08'].map((day) => appointments.changeDate('series', day, { cancelled: true }));
    second.resolve(answered(2, ['2026-01-01', '2026-01-08']));
    first.resolve(answered(1, ['2026-01-01']));
    await Promise.all(changes);
    expect(Object.keys(appointments.items()[0].exceptions!)).toEqual(['2026-01-01', '2026-01-08']);
  });

  it('keeps a date change when an earlier edit of the series is answered after it', async () => {
    const appointments = await openSeries();
    const pending = deferred<unknown>();
    api.updateAppointment.mockReturnValue(pending.promise);
    api.changeAppointmentDate.mockResolvedValue(answered(2, ['2026-01-08']));
    const edit = appointments.update('series', moved);
    await appointments.changeDate('series', '2026-01-08', { cancelled: true });
    pending.resolve(answered(1, [], { date: '2026-02-02' }));
    await edit;
    expect(appointments.items()).toMatchObject([{ date: '2026-02-02', exceptions: { '2026-01-08': { cancelled: true } } }]);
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

  describe('of an account', () => {
    /** As a change answers, without the days. */
    const answer = (change: object = {}) => ({ ...item('edited'), time: '08:00', takenToday: undefined, ...change });
    const stored = (change: object = {}) => answer({ takenDays: [], ...change });

    async function account(...rows: object[]) {
      vi.setSystemTime(new Date(2026, 0, 11, 12));
      api.fetchMedications.mockResolvedValue(rows);
      const data = setUp();
      await signIn('A');
      return data.session().medications;
    }

    it('ticks and unticks a day, showing the count the server answers with', async () => {
      const medications = await account(item('other'), stored({ pillCount: 11 }));
      // Another device has taken one meanwhile.
      api.updateMedicationTaken.mockResolvedValue(answer({ pillCount: 9 }));
      await medications.setTaken('edited', true);
      expect(api.updateMedicationTaken).toHaveBeenLastCalledWith('edited', '2026-01-11', true, undefined);
      expect(medications.items()[1]).toMatchObject({ pillCount: 9, takenDays: [{ day: '2026-01-11', pill: true }] });

      api.updateMedicationTaken.mockResolvedValue(answer({ pillCount: 10 }));
      await medications.setTaken('edited', false, '2026-01-11');
      expect(api.updateMedicationTaken).toHaveBeenLastCalledWith('edited', '2026-01-11', false, undefined);
      expect(medications.items()[1]).toMatchObject({ pillCount: 10, takenDays: [] });
      expect(localStorage.length).toBe(0);
    });

    it('keeps an old tick as a day with the first change', async () => {
      const updatedAt = new Date(2026, 0, 10, 8).toISOString();
      const medications = await account(stored({ takenToday: true, updatedAt }));
      api.updateMedicationTaken.mockResolvedValue(answer());
      await medications.setTaken('edited', true);
      expect(api.updateMedicationTaken).toHaveBeenLastCalledWith('edited', '2026-01-11', true, '2026-01-10');
      expect(medications.items()[0].takenDays?.map(({ day }) => day)).toEqual(['2026-01-10', '2026-01-11']);
    });

    it('sends the counts of an edit only when the count was changed', async () => {
      const taken = [{ day: '2026-01-10', pill: true }];
      const medications = await account(stored({ pillCount: 10, fullCount: 30, takenDays: taken }));
      const details = { name: 'New', time: '09:00', dosage: '5 mg' };
      api.updateMedication.mockResolvedValue(answer({ name: 'Stored', pillCount: 10, fullCount: 30 }));

      await medications.update('edited', details);
      expect(api.updateMedication).toHaveBeenLastCalledWith('edited', details, undefined);
      expect(medications.items()).toMatchObject([{ name: 'Stored', takenDays: taken }]);

      await medications.update('edited', { ...details, pillCount: 12 });
      expect(api.updateMedication).toHaveBeenLastCalledWith('edited', { ...details, pillCount: 12, fullCount: 30 }, undefined);
      // The new count already includes that dose.
      expect(medications.items()[0].takenDays).toEqual([{ day: '2026-01-10', pill: false }]);

      await medications.update('edited', { ...details, pillCount: null });
      expect(api.updateMedication).toHaveBeenLastCalledWith('edited', { ...details, pillCount: undefined, fullCount: undefined }, undefined);
    });

    it('sends only the counts of a refill', async () => {
      const medications = await account(stored({ pillCount: 3, fullCount: 30 }));
      api.updateMedication.mockResolvedValue(answer({ pillCount: 60, fullCount: 60 }));
      await medications.refill('edited', 60);
      expect(api.updateMedication.mock.calls).toEqual([['edited', { pillCount: 60, fullCount: 60 }, undefined]]);
      expect(medications.items()).toMatchObject([{ pillCount: 60, fullCount: 60 }]);
    });

    it('sends a change only after the one before it was answered', async () => {
      const medications = await account(stored({ pillCount: 3 }));
      const tick = deferred<unknown>();
      api.updateMedicationTaken.mockReturnValueOnce(tick.promise);
      api.updateMedication.mockResolvedValue(answer({ pillCount: 60, fullCount: 60 }));
      const ticked = medications.setTaken('edited', true);
      const refilled = medications.refill('edited', 60);
      await new Promise((done) => setTimeout(done));
      expect(api.updateMedication).not.toHaveBeenCalled();

      tick.reject(new Error('offline'));
      await expect(ticked).rejects.toThrow('offline');
      await refilled;
      expect(medications.items()).toMatchObject([{ pillCount: 60, takenDays: [] }]);
    });

    it('removes a medication once the server has deleted it', async () => {
      const medications = await account(item('other'), stored());
      api.deleteMedication.mockRejectedValueOnce(new Error('offline'));
      const before = medications.items();

      await expect(medications.remove('edited')).rejects.toThrow('offline');
      expect(medications.items()).toBe(before);

      await medications.remove('edited');
      expect(api.deleteMedication).toHaveBeenLastCalledWith('edited');
      expect(ids(medications.items())).toEqual(['other']);
    });

    it('changes nothing when a save fails or the medication is not there', async () => {
      const medications = await account(stored({ pillCount: 3 }));
      const before = medications.items();
      api.updateMedicationTaken.mockRejectedValue(new Error('offline'));
      api.updateMedication.mockRejectedValue(new Error('offline'));
      await expect(medications.setTaken('edited', true)).rejects.toThrow('offline');
      await expect(medications.refill('edited', 60)).rejects.toThrow('offline');
      expect(medications.items()).toBe(before);

      api.updateMedicationTaken.mockClear();
      await expect(medications.setTaken('gone', true)).rejects.toThrow();
      expect(api.updateMedicationTaken).not.toHaveBeenCalled();
    });
  });
});

describe('routines', () => {
  afterEach(() => vi.useRealTimers());

  it('start again from today when the days change, but not when the time does', async () => {
    // Already the next day in UTC, as these tests run on New York time.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 0, 10, 23, 30) });
    api.fetchRoutines.mockResolvedValue([{ ...routine, id: 'r' }]);
    api.updateRoutine.mockImplementation(async (id, change) => ({ ...(change as object), id }));
    const account = setUp();
    await signIn('A');
    const { routines } = account.session();

    await routines.update('r', { ...routine, time: '09:00' });
    expect(api.updateRoutine).toHaveBeenLastCalledWith('r', { ...routine, time: '09:00' });
    await routines.update('r', { ...routine, repeat: 'weekdays' });

    expect(api.updateRoutine).toHaveBeenLastCalledWith('r', { ...routine, repeat: 'weekdays', scheduledFrom: '2026-01-10' });
  });

  it('leaves unreadable data alone', async () => {
    localStorage.setItem(STORAGE_KEYS.routines, '{broken');
    const data = setUp({ guestOnly: true });
    await settle();
    expect(data.session().routines.canSave).toBe(false);
    await expect(data.session().routines.add(routine)).rejects.toThrow();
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
});
