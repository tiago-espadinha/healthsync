import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { STORAGE_KEYS } from '../../../src/services/storage';
import { App } from '../app';
import { routes } from '../app.routes';
import { DATA_API } from '../data/account-data';
import { AUTH_CLIENT } from '../data/auth';
import type { DataApi } from '../data/collections';
import { deferred, fakeAuth } from '../data/fake-auth';
import { emptyAccount } from '../data/fake-data';

/** A Wednesday. */
const NOW = new Date(2026, 0, 28, 12, 0);
const MADE = new Date(2026, 0, 26, 7).toISOString();

const routine = (id: string, change = {}) => ({
  id, metric: 'weight', repeat: 'daily', time: '08:00', createdAt: MADE, updatedAt: MADE, ...change,
});
const reading = (id: string, at: Date, type = 'weight') => ({
  id, type, value: 72.4, unit: 'kg', recordedAt: at.toISOString(), createdAt: MADE, updatedAt: MADE,
});

let fake: ReturnType<typeof fakeAuth>;
let api: ReturnType<typeof fakeApi>;
let fixture: ComponentFixture<App>;
let page: HTMLElement;

const fakeApi = () => ({
  ...emptyAccount(),
});

async function settle() {
  await new Promise((done) => setTimeout(done));
  await fixture.whenStable();
}

async function go(url: string) {
  await TestBed.inject(Router).navigateByUrl(url);
  await settle();
}

async function open(client: unknown) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      { provide: AUTH_CLIENT, useValue: client },
      { provide: DATA_API, useValue: api as unknown as DataApi },
    ],
  });
  fixture = TestBed.createComponent(App);
  page = fixture.nativeElement;
  document.body.append(page);
  await go('/routines');
}

const store = (key: keyof typeof STORAGE_KEYS, rows: object[]) => localStorage.setItem(STORAGE_KEYS[key], JSON.stringify(rows));

async function openAsGuest(routines: object[] = [], readings: object[] = []) {
  if (routines.length > 0) store('routines', routines);
  if (readings.length > 0) store('healthRecords', readings);
  await open(null);
  await press('Continue without account');
}

async function openSignedIn() {
  await open(fake.asClient);
  fake.emit('a');
  await settle();
}

const button = (name: string) =>
  [...page.querySelectorAll('button')].find((item) => (item.getAttribute('aria-label') ?? item.textContent)!.trim().startsWith(name))!;
async function press(name: string) {
  button(name).click();
  await settle();
}

const text = (selector: string) => page.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
const today = () => text('[aria-labelledby="routines-today"]');
const due = () => text('hs-topic.due');
const week = () => text('hs-routine-week');
const list = () => text('[aria-labelledby="your-routines"]');
const homeDue = () => text('[aria-label="Routines due"]');
const logLinks = () => [...page.querySelectorAll<HTMLAnchorElement>('a[aria-label^="Log reading"]')];
const squares = () => [...page.querySelectorAll('hs-routine-week [role="img"] span')].map((day) => day.className);
const select = (name: string) => page.querySelector<HTMLSelectElement>(`form [name="${name}"]`)!;
const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEYS.routines) ?? '[]') as Record<string, unknown>[];

async function choose(name: string, value: string) {
  select(name).value = value;
  select(name).dispatchEvent(new Event(name === 'time' ? 'input' : 'change', { bubbles: true }));
  await settle();
}

async function submit() {
  page.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  await settle();
}

async function at(now: Date) {
  vi.setSystemTime(now);
  document.dispatchEvent(new Event('visibilitychange'));
  await settle();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  localStorage.clear();
  fake = fakeAuth();
  api = fakeApi();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  page.remove();
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('today', () => {
  it('counts what is logged and names the next routine', async () => {
    const pressure = routine('bp', { metric: 'blood_pressure', time: '20:00' });
    await openAsGuest([pressure, routine('weight')], [reading('r', new Date(2026, 0, 28, 7))]);

    expect(today()).toContain('1 of 2 done so far');
    expect(today()).toContain('Next: Blood pressurePlanned for 20:00');
    expect(due()).toContain('Weight08:00, Logged, 72.4 kg08:00Blood pressure20:00, Due today20:00Log reading');
    expect(logLinks().map((link) => link.getAttribute('aria-label'))).toEqual(['Log reading: Blood pressure, 20:00']);
    expect(logLinks()[0].getAttribute('href')).toBe('/track#log');
  });

  it('is due again after midnight', async () => {
    await openAsGuest([routine('weight')], [reading('r', new Date(2026, 0, 28, 7))]);
    expect(today()).toContain('All done for today.');

    await at(new Date(2026, 0, 29, 0, 1));
    expect(today()).toContain('0 of 1 done so far');
    expect(logLinks()).toHaveLength(1);
  });

  it('says when nothing is asked for', async () => {
    await openAsGuest([routine('weekly', { repeat: 'weekly', weekday: 0 })]);
    expect(today()).toContain('Nothing due today.');
  });

  it('starts empty', async () => {
    await openAsGuest();
    expect(today()).toContain('No routine added yet.');
    expect(week()).toContain('Your week shows here once you add a routine.');
    expect(list()).toContain('Nothing yet.');
  });
});

describe('this week', () => {
  it('shows each day in words and as a square', async () => {
    await openAsGuest([routine('weight')], [reading('r', new Date(2026, 0, 26, 7))]);
    expect(page.querySelector('hs-routine-week [role="img"]')!.getAttribute('aria-label')).toBe(
      'Weight: done 1 of 2 days, missed Tuesday, still due today, still to come Thursday, Friday, Saturday, Sunday',
    );
    expect(squares()).toEqual(['done', 'missed', 'due', 'ahead', 'ahead', 'ahead', 'ahead']);
    expect(week()).toContain('1 of 2');
    expect(text('hs-routine-week .letters')?.replace(/\s/g, '')).toBe('MTWTFSS');
  });
});

describe('form', () => {
  it('announces each addition, and nothing while a later one fails', async () => {
    await openAsGuest();
    const status = () => text('[aria-labelledby="your-routines"] [role="status"]');
    const message = () => page.querySelector('[aria-labelledby="your-routines"] [role="status"] span');
    await submit();
    const first = message();
    await submit();
    expect(status()).toBe('Routine added.');
    expect(message()).not.toBe(first);

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    await submit();
    expect(status()).toBe('');
  });

  it('keeps the days of an old schedule from counting as missed', async () => {
    await openAsGuest([routine('weight')]);
    await press('Edit Weight');
    await choose('time', '09:00');
    await submit();
    expect(stored()[0]['scheduledFrom']).toBeUndefined();

    await press('Edit Weight');
    await choose('repeat', 'weekdays');
    await submit();
    expect(stored()[0]['scheduledFrom']).toBe('2026-01-28');
    expect(squares().slice(0, 3)).toEqual(['off', 'off', 'due']);
  });
});

describe('Home', () => {
  it('shows what is due until its reading is logged', async () => {
    await openAsGuest([routine('weight')]);
    await go('/');
    expect(homeDue()).toContain('Weight08:00');

    logLinks()[0].click();
    await settle();
    expect(TestBed.inject(Router).url).toBe('/track#log');
    expect(page.querySelector<HTMLSelectElement>('[name="type"]')!.value).toBe('weight');
    page.querySelector<HTMLInputElement>('[name="first"]')!.value = '72';
    page.querySelector<HTMLInputElement>('[name="first"]')!.dispatchEvent(new Event('input', { bubbles: true }));
    await submit();

    await go('/');
    expect(homeDue()).toBeUndefined();
  });

  it('names nothing as due while the readings of an account are unknown', async () => {
    api.fetchRoutines.mockResolvedValue([routine('weight')]);
    api.fetchHealthRecords.mockRejectedValue(new Error('offline'));
    await openSignedIn();
    expect(today()).toContain('Your readings could not be shown');
    expect(due()).toContain('Due today: Could not load your data.');
    expect(logLinks()).toEqual([]);
    expect(squares()).toEqual([]);
    expect(list()).not.toContain('in this browser');

    await go('/');
    expect(homeDue()).toBeUndefined();
  });
});

describe('the routines of an account', () => {
  it('are not called missing while they load, and can be retried', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const pending = deferred<unknown[]>();
    api.fetchRoutines.mockReturnValueOnce(pending.promise).mockResolvedValue([routine('weight')]);
    await openSignedIn();
    expect(today()).toContain('Loading your routines…');
    expect(list()).toContain('Loading…');
    expect(page.textContent).not.toMatch(/No routine added yet|Nothing yet|once you add a routine/);

    pending.reject(new Error('offline'));
    await settle();
    expect(today()).toContain('Your routines could not be shown.');
    expect(page.textContent).not.toMatch(/No routine added yet|Nothing yet|once you add a routine/);

    await press('Retry Your routines');
    expect(list()).toContain('Weight');
    expect(document.activeElement?.id).toBe('your-routines');
  });

  it('can be retried on Home, which keeps the block and the focus when none is due', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    api.fetchRoutines.mockRejectedValueOnce(new Error('offline'));
    await openSignedIn();
    await go('/');
    expect(homeDue()).toContain('Routines due: Could not load your data.');

    await press('Retry Routines due');
    expect(homeDue()).toContain('Nothing due now.');
    expect(document.activeElement?.textContent).toBe('Routines due');
  });

  it('are not called done on Home while the readings are unknown', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    api.fetchRoutines.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([routine('weight')]);
    api.fetchHealthRecords.mockRejectedValue(new Error('offline'));
    await openSignedIn();
    await go('/');
    await press('Retry Routines due');
    expect(homeDue()).toContain('Your readings are needed to show what is due.');
  });
});

describe('editing', () => {
  it('adds, edits and deletes, keeping the focus in reach', async () => {
    await openAsGuest();
    await choose('metric', 'sleep');
    await choose('repeat', 'weekly');
    await choose('weekday', '4');
    await press('Add routine');
    expect(stored()).toMatchObject([{ metric: 'sleep', repeat: 'weekly', weekday: 4, time: '08:00' }]);
    expect(list()).toContain('SleepEvery Friday, 08:00');
    expect(list()).toContain('Routine added.');
    expect(select('metric').value).toBe('blood_pressure');
    expect(document.activeElement?.id).toBe('your-routines');

    await press('Edit Sleep');
    expect(document.activeElement?.id).toBe('routine');
    await choose('repeat', 'daily');
    await submit();
    expect(stored()).toMatchObject([{ repeat: 'daily' }]);
    expect(stored()[0]).not.toHaveProperty('weekday');
    expect(document.activeElement?.id).toBe(`edit-${stored()[0]['id']}`);

    await press('Delete Sleep');
    expect(document.activeElement?.id).toBe('keep-routine');
    await press('Yes, delete');
    expect(stored()).toEqual([]);
    expect(document.activeElement?.id).toBe('your-routines');
  });

  it('adds one routine for a double click', async () => {
    await openAsGuest();
    await press('Add routine');
    button('Add routine').dispatchEvent(new MouseEvent('click', { detail: 2, bubbles: true, cancelable: true }));
    await settle();
    expect(stored()).toHaveLength(1);
  });

  it('asks for a full time', async () => {
    await openAsGuest();
    await choose('time', '');
    await submit();
    expect(stored()).toEqual([]);
    expect(text('form')).toContain('Enter a full time.');
  });

  it('keeps the values when saving fails', async () => {
    await openAsGuest();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    await choose('metric', 'weight');
    await submit();
    expect(text('form')).toContain('Could not save.');
    expect(select('metric').value).toBe('weight');
  });

  it('leaves unreadable data alone and offers no form', async () => {
    localStorage.setItem(STORAGE_KEYS.routines, '{broken');
    await openAsGuest();
    expect(today()).toContain('Your routines could not be shown.');
    expect(list()).toContain('could not be read');
    expect(page.querySelector('form')).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.routines)).toBe('{broken');
  });

  it('follows another tab, and says when the routine being edited is gone', async () => {
    await openAsGuest([routine('weight')]);
    await press('Edit Weight');
    store('routines', []);
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.routines, storageArea: localStorage }));
    await settle();
    expect(list()).toContain('Nothing yet.');

    await submit();
    expect(text('form')).toContain('deleted in another tab');
    expect(stored()).toEqual([]);
  });

  it('drops the draft with the account', async () => {
    api.fetchRoutines.mockResolvedValue([routine('weight')]);
    await openSignedIn();
    await press('Edit Weight');
    api.fetchRoutines.mockResolvedValue([]);
    fake.emit('b');
    await settle();
    expect(text('[aria-labelledby="routine"] h2')).toBe('New routine');
    expect(list()).toContain('Nothing yet.');
  });
});
