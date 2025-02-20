import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { App } from '../app';
import { routes } from '../app.routes';
import { DATA_API } from '../data/account-data';
import { AUTH_CLIENT } from '../data/auth';
import type { DataApi } from '../data/collections';
import { deferred, fakeAuth } from '../data/fake-auth';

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
    fetchHealthRecords: vi.fn(async () => []),
    fetchAppointments: vi.fn(async (): Promise<unknown[]> => []),
    fetchMedications: vi.fn(async () => []),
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

  it('reports unreadable appointments and leaves them alone', async () => {
    localStorage.setItem(KEY, '{broken');
    await openAsGuest();
    expect(alert()).toContain('could not be read');
    expect(button('Retry')).toBeUndefined();
    expect(panel()).not.toContain('Nothing booked');
    expect(localStorage.getItem(KEY)).toBe('{broken');
  });
});
