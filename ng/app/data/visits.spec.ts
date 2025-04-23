import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import type { RecurrencePattern, VisitNotes } from '../../../src/types';
import { STORAGE_KEYS } from '../../../src/services/storage';
import { AccountData, DATA_API } from './account-data';
import { AUTH_CLIENT } from './auth';
import { notesOf, type DataApi } from './collections';
import { deferred, fakeAuth } from './fake-auth';
import { emptyAccount } from './fake-data';

const visit = (id: string, day: string, recurrence: RecurrencePattern = 'none') => ({ appointment: { id, recurrence }, day });
const created = { id: 'created', doctorName: 'Dr. Example', type: 'general', date: '2026-03-01', time: '09:00:00' };

const notes = (id: string, day: string, change: Partial<VisitNotes> = {}) => ({ id, appointmentId: 'a', day, questions: [], ...change });

const fakeApi = () => ({
  ...emptyAccount(),
  createAppointment: vi.fn(async () => created),
  deleteAppointment: vi.fn(async (): Promise<void> => undefined),
  saveVisit: vi.fn(
    async (_user: string, { day }: { day: string }, change: Partial<VisitNotes>, knownId?: string): Promise<unknown> =>
      notes(knownId ?? 'saved', day, change),
  ),
  createVisitQuestion: vi.fn(async (_user: string, _visit: string, text: string): Promise<unknown> => ({ id: `id of ${text}`, text })),
  deleteVisitQuestion: vi.fn(async (): Promise<void> => undefined),
});

let api: ReturnType<typeof fakeApi>;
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

const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEYS.visits) ?? '[]') as VisitNotes[];

beforeEach(() => {
  localStorage.clear();
  fake = fakeAuth();
  api = fakeApi();
});

afterEach(() => vi.restoreAllMocks());

it('keeps questions and notes together in one row for a visit', async () => {
  const { visits } = await open();
  const first = visit('a', '2026-01-31');
  await visits.addQuestion(first, 'Same');
  await visits.addQuestion(first, 'Same');
  await visits.update(first, { said: 'Rest' });
  await visits.removeQuestion(visits.items()[0].questions[0].id);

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

describe('the notes of an account', () => {
  const day = visit('a', '2026-01-31');

  it('are created with the first question, and its next one joins them', async () => {
    const { visits } = await open('A');

    await visits.addQuestion(day, 'First');
    await visits.addQuestion(day, 'Second');

    expect(api.saveVisit).toHaveBeenCalledWith('A', { appointmentId: 'a', day: '2026-01-31' }, {}, undefined);
    expect(api.createVisitQuestion.mock.calls).toEqual([['A', 'saved', 'First'], ['A', 'saved', 'Second']]);
    expect(visits.items()).toMatchObject([{ id: 'saved', questions: [{ text: 'First' }, { text: 'Second' }] }]);
    expect(localStorage.length).toBe(0);
  });

  it('are named when known, as another device may have moved them, and follow a single appointment', async () => {
    api.fetchVisits.mockResolvedValue([notes('n', '2026-01-31', { questions: [{ id: 'q', text: 'Why?' }] })]);
    const { visits } = await open('A');

    await visits.update(day, { said: 'Rest' });
    await visits.update(visit('a', '2026-02-10'), { medicationChanges: 'None' });

    expect(api.saveVisit.mock.calls.map(([, { day }, change, knownId]) => [day, change, knownId])).toEqual([
      ['2026-01-31', { said: 'Rest' }, 'n'],
      ['2026-02-10', { medicationChanges: 'None' }, 'n'],
    ]);
    expect(visits.items()).toMatchObject([
      { id: 'n', day: '2026-02-10', said: 'Rest', medicationChanges: 'None', questions: [{ text: 'Why?' }] },
    ]);
  });

  it('keep a question and a note saved while an earlier save was not answered', async () => {
    api.fetchVisits.mockResolvedValue([notes('n', '2026-01-31')]);
    const pending = deferred<unknown>();
    api.saveVisit.mockReturnValueOnce(pending.promise);
    const { visits } = await open('A');
    const first = visits.update(day, { said: 'Rest' });
    await visits.addQuestion(day, 'Why?');
    await visits.update(day, { medicationChanges: 'None' });

    pending.resolve(notes('n', '2026-01-31', { said: 'Rest' }));
    await first;

    expect(visits.items()).toMatchObject([{ said: 'Rest', medicationChanges: 'None', questions: [{ text: 'Why?' }] }]);
  });

  it('get no question once another session has begun', async () => {
    const pending = deferred<unknown>();
    api.saveVisit.mockReturnValueOnce(pending.promise);
    const { visits } = await open('A');
    const adding = visits.addQuestion(day, 'Why?');
    fake.emit(null);
    fake.emit('A');
    pending.resolve(notes('n', '2026-01-31'));

    await expect(adding).rejects.toThrow('session changed');
    expect(api.createVisitQuestion).not.toHaveBeenCalled();
  });

  it('lose only the question that was removed', async () => {
    const questions = [{ id: 'q1', text: 'First' }, { id: 'q2', text: 'Second' }];
    api.fetchVisits.mockResolvedValue([notes('n', '2026-01-31', { questions })]);
    const { visits } = await open('A');

    await visits.removeQuestion('q1');

    expect(api.deleteVisitQuestion.mock.calls).toEqual([['q1']]);
    expect(api.saveVisit).not.toHaveBeenCalled();
    expect(visits.items()[0].questions).toEqual([questions[1]]);
  });

  it('stay as they are when the server refuses', async () => {
    api.fetchVisits.mockResolvedValue([notes('n', '2026-01-31', { questions: [{ id: 'q', text: 'Why?' }] })]);
    const { visits } = await open('A');
    const before = visits.items();
    api.createVisitQuestion.mockRejectedValue(new Error('denied'));
    api.deleteVisitQuestion.mockRejectedValue(new Error('denied'));
    await expect(visits.addQuestion(day, 'Next')).rejects.toThrow('denied');
    await expect(visits.removeQuestion('q')).rejects.toThrow('denied');
    api.saveVisit.mockRejectedValue(new Error('denied'));
    await expect(visits.update(day, { said: 'Rest' })).rejects.toThrow('denied');

    expect(visits.items()).toBe(before);
  });

  it('cannot be changed before they have loaded', async () => {
    api.fetchVisits.mockRejectedValueOnce(new Error('offline'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { visits } = await open('A');
    expect(visits.loaded()).toBe(false);

    await expect(visits.update(day, { said: 'Rest' })).rejects.toThrow('not loaded');
    expect(api.saveVisit).not.toHaveBeenCalled();

    await visits.load();
    await visits.update(day, { said: 'Rest' });
    expect(visits.items()).toMatchObject([{ said: 'Rest' }]);
  });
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
    api.fetchVisits.mockResolvedValue([notes('n', '2026-01-31')]);
    const session = await open('A');
    const pending = deferred<void>();
    api.deleteAppointment.mockReturnValueOnce(pending.promise);
    const deleting = session.deleteAppointment('a');
    await settle();
    expect(session.visits.items()).toHaveLength(1);
    pending.resolve(undefined);
    await deleting;
    expect(session.visits.items()).toEqual([]);
  });

  it('keeps the notes when the server refuses', async () => {
    api.fetchVisits.mockResolvedValue([notes('n', '2026-01-31')]);
    const session = await open('A');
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
