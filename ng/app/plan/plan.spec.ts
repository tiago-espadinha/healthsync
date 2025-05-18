import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { App } from '../app';
import { routes } from '../app.routes';
import { DATA_API } from '../data/account-data';
import { AUTH_CLIENT } from '../data/auth';
import type { DataApi } from '../data/collections';
import { deferred, fakeAuth } from '../data/fake-auth';
import { emptyAccount } from '../data/fake-data';

const KEY = 'healthsync_appointments';

const visit = (id: string, change = {}) => ({
  id, doctorName: 'Dr. Example', type: 'dental', date: '2026-01-31', time: '09:30:00', status: 'scheduled',
  recurrence: 'none', createdAt: '2026-01-01T12:00:00Z', updatedAt: '2026-01-01T12:00:00Z', ...change,
});

let fake: ReturnType<typeof fakeAuth>;
let api: ReturnType<typeof fakeApi>;
let fixture: ComponentFixture<App>;
let page: HTMLElement;

function fakeApi() {
  return {
    ...emptyAccount(),
    createAppointment: vi.fn(
      async (_user: string, doctorName: string, type: string, date: string, time: string, recurrence: string, details?: object): Promise<unknown> =>
        visit('created', { doctorName, type, date, time: `${time}:00`, recurrence, ...details }),
    ),
    updateAppointment: vi.fn(async (id: string, change: object): Promise<unknown> => visit(id, change)),
    updateAppointmentStatus: vi.fn(async (): Promise<void> => undefined),
    deleteAppointment: vi.fn(async (): Promise<void> => undefined),
    changeAppointmentDate: vi.fn(async (id: string): Promise<unknown> => visit(id)),
  };
}

/** Lets resolved requests and the renders they schedule finish. Real change detection only. */
async function settle() {
  await new Promise((done) => setTimeout(done));
  await fixture.whenStable();
}

async function open(client: unknown) {
  // A second app in one test stands for a reload.
  page?.remove();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      { provide: AUTH_CLIENT, useValue: client },
      { provide: DATA_API, useValue: api as unknown as DataApi },
    ],
  });
  fixture = TestBed.createComponent(App);
  page = fixture.nativeElement;
  // Focus only works on elements in the document.
  document.body.append(page);
  await TestBed.inject(Router).navigateByUrl('/plan');
  await settle();
}

async function openAsGuest() {
  await open(null);
  button('Continue without account').click();
  await settle();
}

async function signIn(id: string | null) {
  fake.emit(id);
  await settle();
}

async function openSignedIn() {
  await open(fake.asClient);
  await signIn('a');
}

const buttons = (name: string) =>
  [...page.querySelectorAll('button')].filter((item) => (item.getAttribute('aria-label') ?? item.textContent)!.trim().startsWith(name));
const button = (name: string) => buttons(name)[0];
const text = (selector: string) => page.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
const alert = () => text('main [role="alert"]');
const month = () => text('#month');
const panel = () => text('hs-day-panel')!;
const comingUp = () => text('[aria-labelledby="coming-up"]')!;
const announced = () => text('main p.visually-hidden[role="status"]');
const selected = () => page.querySelector('.day[aria-pressed="true"]')!;
const nameOf = (day: Element) => day.querySelector('.visually-hidden')!.textContent;
const booked = () => [...page.querySelectorAll('.day:has(.chip)')].map((day) => day.id.slice(4));
const store = (...rows: object[]) => localStorage.setItem(KEY, JSON.stringify(rows));

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const form = () => page.querySelector('form')!;
const input = (name: string) => form().querySelector<Control>(`[name="${name}"]`)!;
const label = (name: string) => form().querySelector(`label[for="${input(name).id}"]`)!.textContent;
const message = (name: string) => {
  const ids = input(name).getAttribute('aria-describedby')?.split(' ') ?? [];
  return ids.map((id) => document.getElementById(id)).find((item) => item?.classList.contains('field-error'))?.textContent;
};
const status = () => text('hs-day-panel [role="status"]');
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? '[]') as Record<string, unknown>[];

async function fill(values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) {
    input(name).value = value;
    input(name).dispatchEvent(new Event(input(name).matches('select') ? 'change' : 'input', { bubbles: true }));
  }
  await settle();
}

const dispatchSubmit = () => form().dispatchEvent(new Event('submit', { cancelable: true }));

async function submit() {
  dispatchSubmit();
  await settle();
}

const failWrites = () =>
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('quota');
  });

const radio = (name: string) =>
  [...form().querySelectorAll('label')].find((item) => item.textContent!.trim().startsWith(name))!.querySelector('input')!;

async function changeEveryDate() {
  radio('Every date').click();
  await settle();
}

async function press(name: string) {
  button(name).click();
  await settle();
}

async function key(name: string, init = {}) {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init });
  document.activeElement!.dispatchEvent(event);
  await settle();
  return event;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 0, 31, 8, 0) });
  localStorage.clear();
  fake = fakeAuth();
  api = fakeApi();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  page.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the calendar', () => {
  it('starts on today and moves by day, week and month with one tab stop', async () => {
    await openAsGuest();
    expect(month()).toBe('January');
    expect(nameOf(selected())).toBe('Saturday 31 January 2026');
    expect(selected().getAttribute('aria-current')).toBe('date');
    expect(page.querySelectorAll('.day')).toHaveLength(42);

    (selected() as HTMLElement).focus();
    for (const [name, day] of [
      ['PageDown', '2026-02-28'],
      ['ArrowRight', '2026-03-01'],
      ['ArrowUp', '2026-02-22'],
      ['ArrowDown', '2026-03-01'],
      ['ArrowLeft', '2026-02-28'],
      ['PageUp', '2026-01-28'],
    ]) {
      await key(name);
      expect(selected().id, name).toBe(`day-${day}`);
      expect(document.activeElement, name).toBe(selected());
      expect([...page.querySelectorAll('.day[tabindex="0"]')], name).toEqual([selected()]);
    }
    expect(announced()).toBe('Wednesday 28 January 2026. Nothing booked.');
  });

  it('leaves key combinations of the browser alone', async () => {
    await openAsGuest();
    (selected() as HTMLElement).focus();
    expect((await key('ArrowLeft', { altKey: true })).defaultPrevented).toBe(false);
    expect(selected().id).toBe('day-2026-01-31');
  });

  it('changes the month with buttons that name it and keep the focus', async () => {
    await openAsGuest();
    button('Previous month, December 2025').focus();
    await press('Previous month, December 2025');
    expect(month()).toBe('December 2025');
    expect(announced()).toBe('Wednesday 31 December 2025. Nothing booked.');
    expect(document.activeElement).toBe(button('Previous month, November 2025'));
    await press('Next month, January 2026');
    expect(month()).toBe('January');
  });

  it('goes to the month of a day picked outside it', async () => {
    await openAsGuest();
    await press('Sunday 1 February 2026');
    expect(month()).toBe('February');
    expect(document.activeElement).toBe(selected());
    expect(selected().id).toBe('day-2026-02-01');
  });

  it('shows a series on every date, once in coming up, and cancelled visits only in the day panel', async () => {
    store(
      visit('monthly', { recurrence: 'monthly' }),
      visit('off', { type: 'cardiology', status: 'cancelled', time: '08:00' }),
      visit('done', { type: 'general', status: 'completed', date: '2026-01-05' }),
    );
    await openAsGuest();
    expect(booked()).toEqual(['2026-01-05', '2026-01-31']);
    expect(nameOf(selected())).toBe('Saturday 31 January 2026, Dental at 09:30');
    expect(announced()).toContain('1 appointment.');
    expect(panel()).toMatch(/08:00 Cardiology.*Cancelled\..*09:30 Dental.*Repeats every month\./);
    expect(comingUp()).toBe('Coming up31Dental, Dr. ExampleSat, Jan, 09:30Today');

    await press('Next month');
    expect(booked()).toEqual(['2026-01-31', '2026-02-28']);
    expect(panel()).toContain('09:30 Dental');
  });

  it('counts the visits of a day with more than one', async () => {
    store(visit('a'), visit('b', { time: '15:00', type: 'general' }));
    await openAsGuest();
    expect(selected().querySelector('.chip')!.textContent).toBe('2 visits');
    expect(nameOf(selected())).toBe('Saturday 31 January 2026, Dental at 09:30, General at 15:00');
  });

  it('moves today at midnight, but not the selected day', async () => {
    await openAsGuest();
    vi.setSystemTime(new Date(2026, 1, 1, 0, 1));
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(page.querySelector('.day[aria-current="date"]')!.id).toBe('day-2026-02-01');
    expect(selected().id).toBe('day-2026-01-31');
  });
});

describe('loading', () => {
  it('is not shown as an empty day', async () => {
    const pending = deferred<unknown[]>();
    api.fetchAppointments.mockReturnValue(pending.promise);
    await openSignedIn();
    expect([panel(), comingUp(), announced()]).toEqual(Array(3).fill(expect.stringContaining('Loading your appointments…')));
    expect(page.textContent).not.toContain('Nothing booked');
    pending.resolve([visit('a')]);
    await settle();
    expect(panel()).toContain('09:30 Dental');
  });

  it('offers a retry after a failure, and moves on to the day once it works', async () => {
    api.fetchAppointments.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([visit('a')]);
    await openSignedIn();
    expect(alert()).toContain('Appointments: Could not load your data.');
    expect(panel()).toContain('could not be shown');
    await press('Retry');
    expect(alert()).toBeUndefined();
    expect(panel()).toContain('09:30 Dental');
    expect(document.activeElement?.id).toBe('day');
  });

  it('leaves the focus with someone who is typing when a retry finishes', async () => {
    const pending = deferred<unknown[]>();
    api.fetchAppointments.mockRejectedValueOnce(new Error('offline')).mockReturnValue(pending.promise);
    await openSignedIn();
    await press('Retry');
    await press('Book on this day');
    input('doctor').focus();
    pending.resolve([]);
    await settle();
    expect(alert()).toBeUndefined();
    expect(document.activeElement).toBe(input('doctor'));
  });

  it('reports unreadable appointments and leaves them alone', async () => {
    localStorage.setItem(KEY, '{broken');
    await openAsGuest();
    expect(alert()).toContain('could not be read');
    expect(button('Retry')).toBeUndefined();
    expect(button('Book on this day')).toBeUndefined();
    expect(panel()).not.toContain('Nothing booked');
    expect(localStorage.getItem(KEY)).toBe('{broken');
  });
});

describe('booking', () => {
  it('saves a series once and shows it on every date, also after a reload', async () => {
    await openAsGuest();
    expect(form()).toBeNull();
    await press('Book on this day');
    expect(document.activeElement?.id).toBe('booking');
    expect([input('date').value, label('date')]).toEqual(['2026-01-31', 'Date']);
    await fill({ type: 'dental', doctor: '  Dr. Example ', time: '09:30', recurrence: 'monthly' });
    expect(label('date')).toBe('First date');
    await submit();

    expect(form()).toBeNull();
    expect(status()).toBe('Appointment booked.');
    expect(document.activeElement?.id).toBe('day');
    expect(stored()).toHaveLength(1);
    expect(stored()[0]).toMatchObject({
      doctorName: 'Dr. Example', type: 'dental', date: '2026-01-31', time: '09:30', recurrence: 'monthly', status: 'scheduled',
    });

    await openAsGuest();
    expect(booked()).toEqual(['2026-01-31']);
    expect(comingUp().match(/Dental/g)).toHaveLength(1);
    await press('Next month');
    expect(booked()).toEqual(['2026-01-31', '2026-02-28']);
  });

  it('goes to the booked day, which may be in the past', async () => {
    await openAsGuest();
    await press('Book on this day');
    await fill({ doctor: 'Dr. Example', date: '2025-12-02', time: '10:00' });
    await submit();
    expect(selected().id).toBe('day-2025-12-02');
    expect([panel(), status()]).toEqual([expect.stringContaining('10:00 General'), 'Appointment booked.']);
    await press('Wednesday 3 December');
    expect(status()).toBe('');
  });

  it('moves an open booking to another day and keeps the rest', async () => {
    await openAsGuest();
    await press('Book on this day');
    await fill({ doctor: 'Dr. Example', date: '' });
    await submit();
    expect(message('date')).toBe('Enter a full date.');
    await press('Friday 30 January');
    expect(input('date').value).toBe('');
    await press('Book on this day');
    expect([input('date').value, input('doctor').value, message('date')]).toEqual(['2026-01-30', 'Dr. Example', undefined]);
    // The same day again, after typing another one.
    await fill({ date: '2026-03-01', time: '08:00' });
    await press('Book on this day');
    await submit();
    expect(stored()).toMatchObject([{ date: '2026-01-30', time: '08:00' }]);
  });

  it('says what is missing, focuses the first and saves nothing', async () => {
    await openSignedIn();
    await press('Book on this day');
    await fill({ doctor: '   ', date: '0026-01-31' });
    await submit();
    expect(message('doctor')).toBe('Enter the name of the doctor.');
    expect(message('date')).toBe('Enter all four digits of the year.');
    expect(message('time')).toBe('Enter a full time.');
    expect(document.activeElement).toBe(input('doctor'));
    await fill({ date: '2101-01-01' });
    await submit();
    expect(message('date')).toBe('Choose a day before 2101.');
    expect(api.createAppointment).not.toHaveBeenCalled();
  });

  it('keeps the values after a failure and saves once on the retry', async () => {
    api.createAppointment.mockRejectedValueOnce(new Error('offline'));
    await openSignedIn();
    await press('Book on this day');
    await fill({ doctor: 'Dr. Example', time: '09:30' });
    await submit();
    expect(alert()).toContain('Could not save.');
    expect([input('doctor').value, input('time').value]).toEqual(['Dr. Example', '09:30']);
    dispatchSubmit();
    await submit();
    expect(alert()).toBeUndefined();
    expect(api.createAppointment).toHaveBeenCalledTimes(2);
    expect(api.createAppointment).toHaveBeenLastCalledWith('a', 'Dr. Example', 'general', '2026-01-31', '09:30', 'none', {
      title: undefined,
      notes: undefined,
    });
    expect(panel()).toContain('09:30 General');
  });

  it('keeps the values when this device cannot store them', async () => {
    await openAsGuest();
    await press('Book on this day');
    await fill({ doctor: 'Dr. Example', time: '09:30' });
    failWrites();
    await submit();
    expect(alert()).toContain('Could not save.');
    expect(input('doctor').value).toBe('Dr. Example');
    expect(panel()).toContain('Nothing booked');
  });

  it('closes without saving and returns to the button', async () => {
    await openAsGuest();
    await press('Book on this day');
    await fill({ doctor: 'Dr. Example' });
    await press('Close');
    expect(form()).toBeNull();
    expect(document.activeElement).toBe(button('Book on this day'));
    await press('Book on this day');
    expect(input('doctor').value).toBe('');
  });
});

describe('editing', () => {
  it('changes the whole series and says so', async () => {
    api.fetchAppointments.mockResolvedValue([visit('a', { recurrence: 'monthly', status: 'confirmed' })]);
    await openSignedIn();
    await press('Next month');
    await press('Edit Dental at 09:30');
    await changeEveryDate();
    expect([input('date').value, input('time').value, label('date')]).toEqual(['2026-01-31', '09:30', 'First date']);
    await fill({ time: '10:15' });
    await submit();
    expect(api.updateAppointment).toHaveBeenCalledExactlyOnceWith('a', {
      doctorName: 'Dr. Example', type: 'dental', date: '2026-01-31', time: '10:15', recurrence: 'monthly',
      title: undefined, notes: undefined,
    });
    expect(selected().id).toBe('day-2026-02-28');
    expect([panel(), status()]).toEqual([expect.stringContaining('10:15 Dental'), 'Changes saved.']);
    expect(document.activeElement).toBe(button('Edit Dental at 10:15'));
  });

  it('names a guest appointment by its title, keeps both fields after a reload and clears them', async () => {
    await openAsGuest();
    await press('Book on this day');
    await fill({ title: '  Eye test  ', doctor: 'Dr. Example', time: '09:30', note: ' Bring glasses ' });
    await submit();
    expect(stored()).toMatchObject([{ title: 'Eye test', notes: 'Bring glasses' }]);

    await openAsGuest();
    expect(panel()).toContain('09:30 Eye testDr. ExampleBring glasses');
    expect(comingUp()).toContain('Eye test, Dr. Example');
    expect(nameOf(selected())).toContain('Eye test at 09:30');
    await press('Edit Eye test at 09:30');
    expect([input('title').value, input('note').value]).toEqual(['Eye test', 'Bring glasses']);
    await fill({ title: '   ', note: '' });
    await submit();

    await openAsGuest();
    expect(stored()[0]).not.toHaveProperty('title');
    expect(stored()[0]).not.toHaveProperty('notes');
    expect(panel()).toContain('09:30 GeneralDr. Example');
    expect(panel()).not.toContain('Bring glasses');
  });

  it('saves and clears the title and note of an account appointment', async () => {
    api.fetchAppointments.mockResolvedValue([visit('a', { title: 'Eye test', notes: 'Bring glasses' })]);
    await openSignedIn();
    expect(panel()).toContain('09:30 Eye testDr. ExampleBring glasses');
    await press('Edit Eye test');
    await fill({ title: '', note: '' });
    await submit();
    const [, change] = api.updateAppointment.mock.calls[0] as [string, Record<string, unknown>];
    expect(change).toHaveProperty('title', undefined);
    expect(change).toHaveProperty('notes', undefined);
  });

  it('follows an appointment to its new day', async () => {
    store(visit('a'));
    await openAsGuest();
    await press('Edit Dental');
    expect(form().textContent).not.toContain('Changes apply');
    await fill({ date: '2026-02-10' });
    await submit();
    expect(selected().id).toBe('day-2026-02-10');
    expect(document.activeElement).toBe(button('Edit Dental'));
    expect(stored()).toMatchObject([{ id: 'a', date: '2026-02-10', status: 'scheduled' }]);
  });

  it('keeps the values and the appointment after a failure', async () => {
    api.fetchAppointments.mockResolvedValue([visit('a')]);
    api.updateAppointment.mockRejectedValueOnce(new Error('offline'));
    await openSignedIn();
    await press('Edit Dental');
    await fill({ time: '10:15' });
    await submit();
    expect(alert()).toContain('Could not save.');
    expect(input('time').value).toBe('10:15');
    expect(panel()).toContain('09:30 Dental');
  });

  it('locks the day panel while saving', async () => {
    const pending = deferred<unknown>();
    api.fetchAppointments.mockResolvedValue([visit('a')]);
    api.updateAppointment.mockReturnValue(pending.promise);
    await openSignedIn();
    await press('Edit Dental');
    await submit();
    const locked = () => [...page.querySelectorAll<HTMLButtonElement>('hs-day-panel button')].map((item) => item.disabled);
    expect(locked()).not.toContain(false);
    pending.resolve(visit('a'));
    await settle();
    expect(locked()).not.toContain(true);
  });
});

describe('cancelling, restoring and deleting', () => {
  it('asks first, with the focus on Keep, and can be taken back', async () => {
    store(visit('a'));
    await openAsGuest();
    await press('Cancel Dental');
    expect(document.activeElement).toBe(button('Keep Dental'));
    expect(panel()).toContain('Cancel this appointment?');
    await press('Keep Dental');
    expect(document.activeElement).toBe(button('Cancel Dental'));
    expect(stored()).toMatchObject([{ status: 'scheduled' }]);

    await press('Cancel Dental');
    await press('Yes, cancel Dental');
    expect(stored()).toMatchObject([{ status: 'cancelled' }]);
    expect(booked()).toEqual([]);
    expect(comingUp()).toContain('Nothing planned');
    expect([panel(), status()]).toEqual([expect.stringContaining('Cancelled.'), 'Appointment cancelled.']);
    expect(button('Edit Dental')).toBeUndefined();
    expect(document.activeElement).toBe(button('Restore Dental'));

    button('Restore Dental').dispatchEvent(new MouseEvent('click', { detail: 2, bubbles: true }));
    await settle();
    expect(stored()).toMatchObject([{ status: 'cancelled' }]);
    await press('Restore Dental');
    expect(stored()).toMatchObject([{ status: 'scheduled' }]);
    expect(booked()).toEqual(['2026-01-31']);
    expect([document.activeElement, status()]).toEqual([button('Edit Dental'), 'Appointment restored.']);
  });

  it('deletes cancelled and completed appointments after asking', async () => {
    store(visit('off', { status: 'cancelled' }), visit('done', { type: 'general', status: 'completed' }));
    await openAsGuest();
    expect([button('Cancel General'), button('Edit Dental')]).toEqual([undefined, undefined]);
    for (const name of ['General', 'Dental']) {
      await press(`Delete ${name}`);
      expect(document.activeElement).toBe(button(`Keep ${name}`));
      expect(panel()).toContain(
        'Delete this appointment? This cannot be undone. Questions and notes for its visits are deleted too.',
      );
      // The second half of a double click on "Delete".
      button(`Yes, delete ${name}`).dispatchEvent(new MouseEvent('click', { detail: 2, bubbles: true }));
      await settle();
      expect(panel()).toContain(name);
      await press(`Yes, delete ${name}`);
      expect(panel()).not.toContain(name);
      expect([document.activeElement?.id, status()]).toEqual(['day', 'Appointment deleted.']);
    }
    expect(stored()).toEqual([]);
  });

  it('calls the service once and only after the answer', async () => {
    const pending = deferred<void>();
    api.fetchAppointments.mockResolvedValue([visit('a')]);
    api.updateAppointmentStatus.mockReturnValueOnce(pending.promise);
    await openSignedIn();
    await press('Cancel Dental');
    expect(api.updateAppointmentStatus).not.toHaveBeenCalled();
    const yes = button('Yes, cancel Dental');
    yes.click();
    yes.click();
    pending.resolve();
    await settle();
    expect(api.updateAppointmentStatus).toHaveBeenCalledExactlyOnceWith('a', 'cancelled');
    await press('Restore Dental');
    expect(api.updateAppointmentStatus).toHaveBeenLastCalledWith('a', 'scheduled');
    await press('Cancel Dental');
    await press('Yes, cancel Dental');
    await press('Delete Dental');
    await press('Yes, delete Dental');
    expect(api.deleteAppointment).toHaveBeenCalledExactlyOnceWith('a');
  });

  it('keeps the appointment as it was after a failure', async () => {
    api.fetchAppointments.mockResolvedValue([visit('a'), visit('off', { type: 'general', status: 'cancelled' })]);
    api.updateAppointmentStatus.mockRejectedValue(new Error('offline'));
    api.deleteAppointment.mockRejectedValue(new Error('offline'));
    await openSignedIn();
    await press('Cancel Dental');
    await press('Yes, cancel Dental');
    expect(alert()).toBe('Could not cancel Dental at 09:30, Dr. Example. Try again.');
    expect(document.activeElement).toBe(button('Cancel Dental'));
    expect(booked()).toEqual(['2026-01-31']);
    await press('Restore General');
    expect(alert()).toContain('Could not restore General');
    expect(document.activeElement).toBe(button('Restore General'));
    await press('Delete General');
    await press('Yes, delete General');
    expect(alert()).toContain('Could not delete General');
    expect(document.activeElement).toBe(button('Delete General'));
  });

  it('forgets the question on another day', async () => {
    store(visit('a', { recurrence: 'weekly' }));
    await openAsGuest();
    await press('Cancel Dental');
    await press('Saturday 7 February');
    expect(button('Yes, cancel')).toBeUndefined();
    expect(button('Cancel Dental')).toBeDefined();
  });

  it('leaves a cancelled appointment cancelled when it is edited at the same time', async () => {
    store(visit('a'));
    await openAsGuest();
    await press('Edit Dental');
    await press('Cancel Dental');
    await press('Yes, cancel Dental');
    await fill({ time: '10:15' });
    await submit();
    expect(stored()).toMatchObject([{ time: '10:15', status: 'cancelled' }]);
    expect(document.activeElement?.id).toBe('day');
  });

  it('closes the form of an appointment that is deleted, but not another one', async () => {
    store(visit('a', { status: 'completed' }), visit('b', { type: 'general', status: 'completed' }));
    await openAsGuest();
    await press('Edit Dental');
    await press('Delete General');
    await press('Yes, delete General');
    expect(form()).not.toBeNull();
    await press('Delete Dental');
    await press('Yes, delete Dental');
    expect(form()).toBeNull();
    expect(button('Book on this day').disabled).toBe(false);
  });

  for (const outcome of ['resolves', 'rejects'] as const) {
    it(`has no effect on another account when it ${outcome} late`, async () => {
      const pending = deferred<void>();
      api.fetchAppointments.mockResolvedValue([visit('a')]);
      api.updateAppointmentStatus.mockReturnValue(pending.promise);
      await openSignedIn();
      await press('Cancel Dental');
      await press('Yes, cancel Dental');
      await signIn('b');
      if (outcome === 'resolves') pending.resolve();
      else pending.reject(new Error('offline'));
      await settle();
      expect(booked()).toEqual(['2026-01-31']);
      expect([alert(), status()]).toEqual([undefined, '']);
    });
  }
});

describe('one date of a repeating appointment', () => {
  // Saturdays from 31 January 2026.
  const weekly = (change: object = {}) => visit('a', { recurrence: 'weekly', ...change });

  it('is moved on its own, shown on its new day, and put back', async () => {
    store(weekly());
    await openAsGuest();
    await press('Saturday 7 February');
    await press('Edit Dental');
    const shown = [...form().querySelectorAll('[name]')].filter((item) => !item.closest('[hidden]'));
    expect(shown.map((item) => item.getAttribute('name'))).toEqual(['extent', 'extent', 'date', 'time']);
    expect(text('form .series')).toBe('Dental, Dr. Example, Saturday 7 February 2026');
    expect([input('date').value, input('time').value, label('date')]).toEqual(['2026-02-07', '09:30', 'Date']);
    await fill({ date: '2026-02-10', time: '11:00' });
    await submit();
    expect(stored()).toMatchObject([{ date: '2026-01-31', time: '09:30:00', exceptions: { '2026-02-07': { date: '2026-02-10', time: '11:00' } } }]);
    expect(selected().id).toBe('day-2026-02-10');
    expect([panel(), status()]).toEqual([expect.stringContaining('Moved from Saturday 7 February 2026.'), 'Changes saved.']);
    expect(booked()).toEqual(['2026-01-31', '2026-02-10', '2026-02-14', '2026-02-21', '2026-02-28', '2026-03-07']);
    expect(comingUp()).toContain('09:30');
    expect(page.querySelector('hs-day-panel a')!.getAttribute('href')).toBe('/visits/a/2026-02-07');

    await press('Edit Dental at 11:00');
    await fill({ date: '2026-02-07', time: '09:30' });
    await submit();
    expect(stored()[0]['exceptions']).toEqual({});
    expect(booked()).toContain('2026-02-07');
  });

  it('shows what it would save after the choice of dates changes', async () => {
    store(weekly());
    await openAsGuest();
    await press('Edit Dental');
    await fill({ time: '12:00' });
    await changeEveryDate();
    expect(input('time').value).toBe('09:30');
    await fill({ doctor: 'Dr. New' });
    radio('Only this date').click();
    await settle();
    await changeEveryDate();
    expect(input('doctor').value).toBe('Dr. New');
  });

  it('stays cancelled when it is saved from a form that was already open', async () => {
    store(weekly());
    await openAsGuest();
    await press('Edit Dental');
    await press('Cancel Dental');
    await press('Only this date: cancel Dental');
    const written = () => stored()[0]['updatedAt'];
    // A retried import replaces only rows with a newer time.
    expect(written()).not.toBe('2026-01-01T12:00:00Z');
    await fill({ time: '11:00' });
    await submit();
    expect(stored()[0]['exceptions']).toEqual({ '2026-01-31': { time: '11:00', cancelled: true } });
  });

  it('follows a new repeat also for a date cancelled while the form was open', async () => {
    store(weekly());
    await openAsGuest();
    await press('Edit Dental');
    await changeEveryDate();
    await press('Cancel Dental');
    await press('Only this date: cancel Dental');
    await fill({ recurrence: 'monthly' });
    expect(form().textContent).toContain('will follow the series again');
    await submit();
    expect(stored()[0]['exceptions']).toEqual({});
  });

  it('cannot move onto another date of the series', async () => {
    store(weekly({ exceptions: { '2026-02-14': { cancelled: true } } }));
    await openAsGuest();
    await press('Edit Dental');
    for (const day of ['2026-02-07', '2026-02-14']) {
      await fill({ date: day });
      await submit();
      expect(message('date')).toBe('This appointment already has a date on that day.');
    }
    expect(stored()[0]['exceptions']).toEqual({ '2026-02-14': { cancelled: true } });
  });

  it('is cancelled on its own and restored', async () => {
    store(weekly({ exceptions: { '2026-01-31': { time: '11:00' } } }));
    await openAsGuest();
    await press('Cancel Dental');
    expect(document.activeElement).toBe(button('Keep Dental'));
    expect(panel()).toContain('Cancel only this date, or every date of this appointment, past ones included?');
    await press('Only this date: cancel Dental');
    expect(stored()).toMatchObject([{ status: 'scheduled', exceptions: { '2026-01-31': { time: '11:00', cancelled: true } } }]);
    expect([panel(), status()]).toEqual([expect.stringContaining('This date is cancelled.'), 'Date cancelled.']);
    expect([button('Edit Dental'), button('Cancel Dental')]).toEqual([undefined, undefined]);
    expect(document.activeElement).toBe(button('Restore Dental'));
    // January's grid ends on 8 February.
    expect(booked()).toEqual(['2026-02-07']);

    await press('Restore Dental');
    expect(stored()[0]['exceptions']).toEqual({ '2026-01-31': { time: '11:00' } });
    expect([document.activeElement, status()]).toEqual([button('Edit Dental'), 'Date restored.']);
  });

  it('is restored without reopening a completed series', async () => {
    store(weekly({ status: 'completed', exceptions: { '2026-01-31': { cancelled: true } } }));
    await openAsGuest();
    await press('Restore Dental');
    expect(stored()).toMatchObject([{ status: 'completed', exceptions: {} }]);
    expect([document.activeElement, status()]).toEqual([button('Edit Dental'), 'Date restored.']);
  });

  it('keeps the other dates when every date is cancelled', async () => {
    store(weekly({ exceptions: { '2026-02-07': { time: '11:00' } } }));
    await openAsGuest();
    await press('Cancel Dental');
    await press('Every date: cancel Dental');
    expect(stored()).toMatchObject([{ status: 'cancelled', exceptions: { '2026-02-07': { time: '11:00' } } }]);
    expect(booked()).toEqual([]);
  });

  it.each([
    ['first date', { date: '2026-02-01' }],
    ['repeat', { recurrence: 'monthly' }],
  ])('follows the series again after a new %s, as the form says first', async (_, change) => {
    store(weekly({ exceptions: { '2026-02-07': { cancelled: true } } }));
    await openAsGuest();
    await press('Edit Dental');
    await changeEveryDate();
    await fill({ time: '10:00' });
    expect(form().textContent).not.toContain('will follow the series again');
    await fill(change as Record<string, string>);
    expect(form().textContent).toContain('will follow the series again');
    await submit();
    expect(stored()[0]['exceptions']).toEqual({});
  });

  it('is kept through other changes to the series', async () => {
    store(weekly({ exceptions: { '2026-02-07': { cancelled: true } } }));
    await openAsGuest();
    await press('Edit Dental');
    await changeEveryDate();
    await fill({ time: '10:00' });
    await submit();
    expect(stored()).toMatchObject([{ time: '10:00', exceptions: { '2026-02-07': { cancelled: true } } }]);
  });

  it('is sent to the server as that date alone', async () => {
    api.fetchAppointments.mockResolvedValue([weekly()]);
    api.changeAppointmentDate.mockResolvedValue(weekly({ exceptions: { '2026-01-31': { cancelled: true } } }));
    await openSignedIn();
    await press('Cancel Dental');
    await press('Only this date: cancel Dental');
    expect(api.changeAppointmentDate).toHaveBeenCalledExactlyOnceWith('a', '2026-01-31', { cancelled: true });
    expect(api.updateAppointmentStatus).not.toHaveBeenCalled();
    expect(panel()).toContain('This date is cancelled.');
  });
});

describe('an appointment deleted in another tab', () => {
  it('keeps the typed values and says why they were not saved', async () => {
    store(visit('a'));
    await openAsGuest();
    await press('Edit Dental');
    await fill({ time: '10:15' });
    store();
    await submit();
    expect(alert()).toContain('deleted in another tab');
    expect(input('time').value).toBe('10:15');
    expect([stored(), booked()]).toEqual([[], []]);
    await press('Close');
    expect(document.activeElement?.id).toBe('day');
  });

  it('is not cancelled, and leaves the day panel', async () => {
    store(visit('a'));
    await openAsGuest();
    await press('Cancel Dental');
    store();
    await press('Yes, cancel Dental');
    expect(alert()).toBe('Dental at 09:30, Dr. Example was deleted in another tab.');
    expect(panel()).toContain('Nothing booked');
    expect(document.activeElement?.id).toBe('day');
    expect(stored()).toEqual([]);
  });
});

describe('a save that is still running', () => {
  for (const outcome of ['resolves', 'rejects'] as const) {
    it(`has no effect on another account when it ${outcome}`, async () => {
      const pending = deferred<unknown>();
      api.createAppointment.mockReturnValue(pending.promise);
      await openSignedIn();
      await press('Book on this day');
      await fill({ doctor: 'Dr. Example', time: '09:30' });
      await submit();
      await signIn('b');
      if (outcome === 'resolves') pending.resolve(visit('created'));
      else pending.reject(new Error('offline'));
      await settle();
      expect(form()).toBeNull();
      expect(alert()).toBeUndefined();
      expect([panel(), status()]).toEqual([expect.stringContaining('Nothing booked'), '']);
    });
  }

  it('finishes after leaving Plan', async () => {
    const pending = deferred<unknown>();
    api.createAppointment.mockReturnValue(pending.promise);
    await openSignedIn();
    await press('Book on this day');
    await fill({ doctor: 'Dr. Example', time: '09:30' });
    await submit();
    await TestBed.inject(Router).navigateByUrl('/');
    pending.resolve(visit('created'));
    await settle();
    await TestBed.inject(Router).navigateByUrl('/plan');
    await settle();
    expect(panel()).toContain('09:30 Dental');
  });
});
