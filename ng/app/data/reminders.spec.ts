import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { STORAGE_KEYS } from '../../../src/services/storage';
import { AccountData, DATA_API } from './account-data';
import { AUTH_CLIENT, Auth } from './auth';
import type { DataApi } from './collections';
import { dayOf } from './days';
import { deferred, fakeAuth } from './fake-auth';
import { Reminders, dueDay } from './reminders';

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
  vi.unstubAllGlobals();
});

it('honours the saved setting and stores a change', async () => {
  const { reminders } = setUp();
  expect(reminders.enabled()).toBe(true);

  reminders.setEnabled(false);

  expect(localStorage.getItem('healthsync_reminders_enabled')).toBe('false');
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
  reminders.setEnabled(false);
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

it('keeps checking after a notification the browser refuses', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  notify.mockImplementationOnce(() => {
    throw new TypeError('Illegal constructor');
  });
  setUp();
  fake.emit('A');

  await settle(30_000);

  expect(notify).toHaveBeenCalledTimes(2);
});

describe('dueDay', () => {
  const at = (hours: number, minutes: number, day = 10) => new Date(2026, 0, day, hours, minutes);

  it('covers the scheduled minute and the five after it', () => {
    expect(dueDay('12:00', at(11, 59))).toBeNull();
    expect(dueDay('12:00', at(12, 0))).toBe(dayOf(at(12, 0)));
    expect(dueDay('12:00', at(12, 5))).toBe(dayOf(at(12, 0)));
    expect(dueDay('12:00', at(12, 6))).toBeNull();
  });

  it('counts a window that crosses midnight as the earlier day', () => {
    expect(dueDay('23:58', at(0, 1, 11))).toBe(dayOf(at(23, 58, 10)));
  });

  it('ignores an unreadable time', () => {
    expect(dueDay('', at(0, 0))).toBeNull();
  });
});
