import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { STORAGE_KEYS } from '../../../src/services/storage';
import { AccountData, DATA_API } from './account-data';
import { AUTH_CLIENT, Auth } from './auth';
import type { DataApi } from './collections';
import { deferred, fakeAuth } from './fake-auth';
import { Reminders, reminderKind } from './reminders';

const notify = vi.fn();

const medication = (name: string, time = '12:00') => ({ id: name, name, time, takenToday: false });

const taken = (name: string, at: Date, time?: string) => ({
  ...medication(name, time),
  takenToday: true,
  updatedAt: at.toISOString(),
});

let fake: ReturnType<typeof fakeAuth>;
let fetchMedications: ReturnType<typeof vi.fn<() => Promise<unknown[]>>>;

function setUp() {
  const none = async () => [];
  TestBed.configureTestingModule({
    providers: [
      { provide: AUTH_CLIENT, useValue: fake.asClient },
      {
        provide: DATA_API,
        useValue: {
          fetchHealthRecords: none,
          fetchAppointments: none,
          fetchMedications,
        } as unknown as DataApi,
      },
    ],
  });
  return { auth: TestBed.inject(Auth), reminders: TestBed.inject(Reminders), data: TestBed.inject(AccountData) };
}

async function settle(ms = 0) {
  TestBed.tick();
  await vi.advanceTimersByTimeAsync(ms);
  TestBed.tick();
}

const bodies = () => notify.mock.calls.map(([, options]) => (options as NotificationOptions).body);

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('healthsync_reminders_enabled', 'true');
  localStorage.setItem(STORAGE_KEYS.medications, JSON.stringify([medication('Guest pill')]));
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 0, 10, 12, 0));
  notify.mockClear();
  vi.stubGlobal(
    'Notification',
    Object.assign(
      function (title: string, options: NotificationOptions) {
        notify(title, options);
      },
      { permission: 'granted' },
    ),
  );
  fake = fakeAuth();
  fetchMedications = vi.fn(async () => [medication('A pill')]);
});

afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('honours the saved setting and stores a change', async () => {
  const { reminders } = setUp();
  expect(reminders.notifications.on()).toBe(true);

  reminders.notifications.set(false);

  expect(localStorage.getItem('healthsync_reminders_enabled')).toBe('false');
});

it('starts without the early reminder and the nudge, and with the refill warning', () => {
  const { reminders } = setUp();
  expect([reminders.early.on(), reminders.nudge.on(), reminders.refillWarning.on()]).toEqual([false, false, true]);
});

it('keeps a choice until the page closes when it cannot be stored', () => {
  const { reminders } = setUp();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('quota');
  });

  reminders.nudge.set(true);

  expect(reminders.nudge.on()).toBe(true);
});

it('starts guest reminders only once guest mode is chosen', async () => {
  const { auth } = setUp();
  fake.emit(null);
  await settle(60_000);
  expect(notify).not.toHaveBeenCalled();

  auth.enterGuestMode();
  await settle();

  expect(bodies()).toEqual(['Time to take Guest pill']);
});

it('sends nothing while disabled', async () => {
  const { auth, reminders } = setUp();
  reminders.notifications.set(false);
  auth.enterGuestMode();
  fake.emit(null);

  await settle(60_000);

  expect(notify).not.toHaveBeenCalled();
});

it('never names the previous account after a switch, even before effects run', async () => {
  vi.setSystemTime(new Date(2026, 0, 10, 11, 59));
  setUp();
  fake.emit('A');
  await settle();

  fetchMedications.mockResolvedValue([]);
  fake.emit(null);
  // The old timer fires without the effect having been re-run.
  vi.advanceTimersByTime(120_000);
  await settle(120_000);

  expect(notify).not.toHaveBeenCalled();
});

it('ignores medications that load after their account has gone', async () => {
  const late = deferred<unknown[]>();
  fetchMedications.mockReturnValueOnce(late.promise).mockResolvedValue([]);
  setUp();
  fake.emit('A');
  await settle();
  fake.emit('B');
  await settle();

  late.resolve([medication('A pill')]);
  await settle(60_000);

  expect(notify).not.toHaveBeenCalled();
});

it('sends one reminder per dose, also across signing in again', async () => {
  setUp();
  fake.emit('A');
  await settle(30_000);
  fake.emit(null);
  await settle();
  fake.emit('A');
  await settle(60_000);

  expect(bodies()).toEqual(['Time to take A pill']);
});

it('skips a medication already taken', async () => {
  fetchMedications.mockResolvedValue([taken('A pill', new Date(2026, 0, 10, 0, 1))]);
  setUp();
  fake.emit('A');

  await settle(60_000);

  expect(notify).not.toHaveBeenCalled();
});

it('reminds again the day after a dose was taken, with the app left open', async () => {
  fetchMedications.mockResolvedValue([taken('A pill', new Date(2026, 0, 10, 12, 0))]);
  setUp();
  fake.emit('A');
  await settle(60_000);
  expect(notify).not.toHaveBeenCalled();

  vi.setSystemTime(new Date(2026, 0, 11, 11, 59));
  await settle(60_000);

  expect(bodies()).toEqual(['Time to take A pill']);
});

it('sends nothing after midnight for a late dose taken just before it', async () => {
  vi.setSystemTime(new Date(2026, 0, 11, 0, 1));
  fetchMedications.mockResolvedValue([taken('A pill', new Date(2026, 0, 10, 23, 59), '23:58')]);
  setUp();
  fake.emit('A');

  await settle(30_000);

  expect(notify).not.toHaveBeenCalled();
});

it('reminds of the next evening after a dose ticked just past midnight', async () => {
  vi.setSystemTime(new Date(2026, 0, 11, 0, 1));
  fetchMedications.mockResolvedValue([taken('A pill', new Date(2026, 0, 11, 0, 1), '23:58')]);
  setUp();
  fake.emit('A');
  await settle(30_000);
  expect(notify).not.toHaveBeenCalled();

  vi.setSystemTime(new Date(2026, 0, 11, 23, 58));
  await settle(30_000);

  expect(bodies()).toEqual(['Time to take A pill']);
});

/** Leaves the app open from `from` until `to`. */
async function pass(from: Date, to: Date) {
  vi.setSystemTime(from);
  await settle(to.getTime() - from.getTime());
}

it('sends the early reminder instead of the one on time, and nudges once', async () => {
  localStorage.setItem('healthsync_reminders_early', 'true');
  localStorage.setItem('healthsync_reminders_nudge', 'true');
  vi.setSystemTime(new Date(2026, 0, 10, 11, 45));
  setUp();
  fake.emit('A');
  await settle();

  await pass(new Date(2026, 0, 10, 11, 45), new Date(2026, 0, 10, 13, 0));

  expect(bodies()).toEqual(['Take A pill at 12:00', 'Not ticked yet: A pill, due at 12:00']);
  const tags = notify.mock.calls.map(([, options]) => (options as NotificationOptions).tag);
  expect(tags).toEqual(['A pill_2026-01-10_12:00_early', 'A pill_2026-01-10_12:00_nudge']);
});

it('reminds again when a dose is moved to later the same day', async () => {
  const { auth, data } = setUp();
  auth.enterGuestMode();
  fake.emit(null);
  await settle();
  expect(bodies()).toEqual(['Time to take Guest pill']);

  await data.session().medications.update('Guest pill', { name: 'Guest pill', time: '14:00', dosage: undefined });
  await pass(new Date(2026, 0, 10, 13, 55), new Date(2026, 0, 10, 14, 10));

  expect(bodies()).toEqual(['Time to take Guest pill', 'Time to take Guest pill']);
});

it('reminds on time when the app was not open for the early reminder', async () => {
  localStorage.setItem('healthsync_reminders_early', 'true');
  setUp();
  fake.emit('A');

  await settle(60_000);

  expect(bodies()).toEqual(['Time to take A pill']);
});

it('sends no nudge for a dose taken after its reminder', async () => {
  localStorage.setItem('healthsync_reminders_nudge', 'true');
  localStorage.setItem(STORAGE_KEYS.medications, JSON.stringify([medication('Guest pill', '23:50')]));
  vi.setSystemTime(new Date(2026, 0, 10, 23, 50));
  const { auth, data } = setUp();
  auth.enterGuestMode();
  fake.emit(null);
  await settle();
  expect(bodies()).toEqual(['Time to take Guest pill']);

  // Past midnight the tick is still for the dose of the evening before.
  await pass(new Date(2026, 0, 10, 23, 50), new Date(2026, 0, 11, 0, 5));
  await data.session().medications.setTaken('Guest pill', true);
  await pass(new Date(2026, 0, 11, 0, 5), new Date(2026, 0, 11, 1, 0));

  expect(notify).toHaveBeenCalledTimes(1);
});

it('counts a dose just after midnight that is ticked early for the next day', async () => {
  localStorage.setItem('healthsync_reminders_early', 'true');
  localStorage.setItem(STORAGE_KEYS.medications, JSON.stringify([medication('Guest pill', '00:05')]));
  vi.setSystemTime(new Date(2026, 0, 10, 23, 55));
  const { auth, data } = setUp();
  auth.enterGuestMode();
  fake.emit(null);
  await settle();
  expect(bodies()).toEqual(['Take Guest pill at 00:05']);

  await data.session().medications.setTaken('Guest pill', true);
  await pass(new Date(2026, 0, 10, 23, 56), new Date(2026, 0, 11, 0, 11));

  expect(notify).toHaveBeenCalledTimes(1);
});

it.each([
  ['23:58', new Date(2026, 0, 11, 3, 58, 10), new Date(2026, 0, 11, 23, 57), new Date(2026, 0, 11, 23, 59)],
  ['00:05', new Date(2026, 0, 10, 23, 55, 10), new Date(2026, 0, 11, 0, 4), new Date(2026, 0, 11, 0, 6)],
])('reminds of the next dose at %s after a late tick for the one before it', async (time, ticked, from, to) => {
  localStorage.setItem(STORAGE_KEYS.medications, JSON.stringify([medication('Guest pill', time)]));
  vi.setSystemTime(ticked);
  const { auth, data } = setUp();
  auth.enterGuestMode();
  fake.emit(null);
  await settle();

  await data.session().medications.setTaken('Guest pill', true, '2026-01-10');
  await pass(from, to);

  expect(bodies()).toEqual(['Time to take Guest pill']);
});

it('keeps checking after a notification the browser refuses', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  notify.mockImplementationOnce(() => {
    throw new TypeError('Illegal constructor');
  });
  const { reminders } = setUp();
  fake.emit('A');

  await settle();
  expect(reminders.refused()).toBe(true);
  await settle(30_000);

  expect(notify).toHaveBeenCalledTimes(2);
  expect(reminders.refused()).toBe(false);
});

describe('reminderKind', () => {
  it.each([
    [11, 49, null],
    [11, 50, 'early'],
    [11, 59, 'early'],
    [12, 0, 'due'],
    [12, 5, 'due'],
    [12, 6, null],
    [12, 29, null],
    [12, 30, 'nudge'],
    [12, 35, 'nudge'],
    [12, 36, null],
  ])('of a dose at 12:00, at %i:%i, is %s', (hours, minutes, kind) => {
    expect(reminderKind('2026-01-10', '12:00', new Date(2026, 0, 10, hours, minutes, 30))).toBe(kind);
  });

  it('follows a dose past midnight', () => {
    expect(reminderKind('2026-01-10', '23:58', new Date(2026, 0, 11, 0, 1))).toBe('due');
    expect(reminderKind('2026-01-10', '23:58', new Date(2026, 0, 11, 0, 30))).toBe('nudge');
  });

  it('ignores an unreadable time', () => {
    expect(reminderKind('2026-01-10', '', new Date(2026, 0, 10))).toBeNull();
  });
});
