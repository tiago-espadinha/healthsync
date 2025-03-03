import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import type { RecurrencePattern, VisitNotes } from '../../../src/types';
import { STORAGE_KEYS } from '../../../src/services/storage';
import { AccountData, DATA_API } from './account-data';
import { AUTH_CLIENT } from './auth';
import { notesOf, type DataApi } from './collections';
import { deferred, fakeAuth } from './fake-auth';

const visit = (id: string, day: string, recurrence: RecurrencePattern = 'none') => ({ appointment: { id, recurrence }, day });
const created = { id: 'created', doctorName: 'Dr. Example', type: 'general', date: '2026-03-01', time: '09:00:00' };

let api: Record<'fetchHealthRecords' | 'fetchAppointments' | 'fetchMedications' | 'createAppointment' | 'deleteAppointment', ReturnType<typeof vi.fn>>;
let fake: ReturnType<typeof fakeAuth>;

async function settle() {
  TestBed.tick();
  await new Promise((done) => setTimeout(done));
}

async function open(accountId?: string) {
  TestBed.configureTestingModule({
    providers: [
      { provide: AUTH_CLIENT, useValue: accountId ? fake.asClient : null },
      { provide: DATA_API, useValue: api as unknown as DataApi },
    ],
  });
  const data = TestBed.inject(AccountData);
  if (accountId) fake.emit(accountId);
  await settle();
  return data.session();
}

const stored = (key = STORAGE_KEYS.visits as string) => JSON.parse(localStorage.getItem(key) ?? '[]') as VisitNotes[];

beforeEach(() => {
  localStorage.clear();
  fake = fakeAuth();
  api = {
    fetchHealthRecords: vi.fn(async () => []),
    fetchAppointments: vi.fn(async () => []),
    fetchMedications: vi.fn(async () => []),
    createAppointment: vi.fn(async () => created),
    deleteAppointment: vi.fn(async () => undefined),
  };
});

afterEach(() => vi.restoreAllMocks());

it('keeps questions and notes together in one row for a visit', async () => {
  const { visits } = await open();
  const first = visit('a', '2026-01-31');
  await visits.addQuestion(first, 'Same');
  await visits.addQuestion(first, 'Same');
  await visits.update(first, { said: 'Rest' });
  await visits.removeQuestion(first, visits.items()[0].questions[0].id);

  expect(stored()).toMatchObject([{ appointmentId: 'a', day: '2026-01-31', said: 'Rest', questions: [{ text: 'Same' }] }]);
  expect(stored()).toEqual(visits.items());
});

it('takes the notes of a single appointment to its new day', async () => {
  const { visits } = await open();
  await visits.addQuestion(visit('a', '2026-01-31'), 'Why?');
  const moved = visit('a', '2026-02-10');
  expect(notesOf(visits.items(), moved)?.questions).toHaveLength(1);

  await visits.update(moved, { said: 'Rest' });

  expect(stored()).toMatchObject([{ day: '2026-02-10', said: 'Rest', questions: [{ text: 'Why?' }] }]);
});

it('keeps the dates of a repeating appointment apart', async () => {
  const { visits } = await open();
  const january = visit('a', '2026-01-31', 'monthly');
  const february = visit('a', '2026-02-28', 'monthly');
  await visits.update(january, { said: 'January' });
  expect(notesOf(visits.items(), february)).toBeUndefined();
  await visits.update(february, { said: 'February' });

  expect(notesOf(visits.items(), january)?.said).toBe('January');
  expect(notesOf(visits.items(), february)?.said).toBe('February');
  expect(notesOf(visits.items(), visit('a', '2026-01-31'))?.said).toBe('January');
});

it('adds to what another tab saved, without undoing it', async () => {
  const { visits } = await open();
  const key = visit('a', '2026-01-31');
  await visits.addQuestion(key, 'First');
  const [row] = stored();
  const theirs = { ...row, questions: [...row.questions, { id: 'q2', text: 'Theirs' }], medicationChanges: 'None' };
  localStorage.setItem(STORAGE_KEYS.visits, JSON.stringify([theirs]));

  await visits.update(key, { said: 'Rest' });

  expect(stored()).toMatchObject([{ said: 'Rest', medicationChanges: 'None', questions: [{ text: 'First' }, { text: 'Theirs' }] }]);
});

describe('a new appointment', () => {
  it('is returned with its stored id for a guest', async () => {
    const { appointments } = await open();
    const { id } = await appointments.add('Dr. Example', 'general', '2026-03-01', '09:00');
    expect(appointments.items()).toMatchObject([{ id, date: '2026-03-01' }]);
  });

  it('is returned with its server id for an account', async () => {
    const { appointments } = await open('A');
    expect((await appointments.add('Dr. Example', 'general', '2026-03-01', '09:00')).id).toBe('created');
  });
});

describe('deleting an appointment', () => {
  it('deletes its notes on every date and no others', async () => {
    const session = await open();
    const { id } = await session.appointments.add('Dr. Example', 'general', '2026-01-31', '09:00', 'monthly');
    await session.visits.update(visit(id, '2026-01-31', 'monthly'), { said: 'January' });
    await session.visits.update(visit(id, '2026-02-28', 'monthly'), { said: 'February' });
    await session.visits.update(visit('other', '2026-01-31'), { said: 'Other' });

    await session.deleteAppointment(id);

    expect(session.appointments.items()).toEqual([]);
    expect(stored()).toMatchObject([{ appointmentId: 'other' }]);
  });

  it('keeps the notes until the server has deleted it', async () => {
    const session = await open('A');
    await session.visits.update(visit('a', '2026-01-31'), { said: 'Rest' });
    const key = `${STORAGE_KEYS.visits}:account:A`;
    const pending = deferred<undefined>();
    api.deleteAppointment.mockReturnValueOnce(pending.promise);
    const deleting = session.deleteAppointment('a');
    await settle();
    expect(stored(key)).toHaveLength(1);
    pending.resolve(undefined);
    await deleting;
    expect(stored(key)).toEqual([]);
  });

  it('keeps the notes when the server refuses', async () => {
    const session = await open('A');
    await session.visits.update(visit('a', '2026-01-31'), { said: 'Rest' });
    api.deleteAppointment.mockRejectedValue(new Error('offline'));

    await expect(session.deleteAppointment('a')).rejects.toThrow('offline');

    expect(session.visits.items()).toHaveLength(1);
  });

  it('succeeds when its notes cannot be deleted', async () => {
    const session = await open();
    const { id } = await session.appointments.add('Dr. Example', 'general', '2026-01-31', '09:00');
    await session.visits.update(visit(id, '2026-01-31'), { said: 'Rest' });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const save = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key === STORAGE_KEYS.visits) throw new Error('quota');
      save.call(this, key, value);
    });

    await session.deleteAppointment(id);

    expect(session.appointments.items()).toEqual([]);
  });

  it('leaves unreadable notes unchanged', async () => {
    localStorage.setItem(STORAGE_KEYS.visits, '{broken');
    const session = await open();
    const { id } = await session.appointments.add('Dr. Example', 'general', '2026-01-31', '09:00');

    await session.deleteAppointment(id);

    expect(session.appointments.items()).toEqual([]);
    expect(session.visits.canSave).toBe(false);
    expect(localStorage.getItem(STORAGE_KEYS.visits)).toBe('{broken');
  });
});
