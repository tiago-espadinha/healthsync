import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { App } from '../app';
import { routes } from '../app.routes';
import { DATA_API } from '../data/account-data';
import { AUTH_CLIENT } from '../data/auth';
import type { DataApi } from '../data/collections';
import { deferred, fakeAuth } from '../data/fake-auth';

const KEY = 'healthsync_health_records';

const reading = (id: string, change = {}) => {
  const now = new Date().toISOString();
  return { id, type: 'heart_rate', value: 72, unit: 'BPM', recordedAt: now, createdAt: now, updatedAt: now, ...change };
};

let fake: ReturnType<typeof fakeAuth>;
let api: ReturnType<typeof fakeApi>;
let fixture: ComponentFixture<App>;
let page: HTMLElement;

function fakeApi() {
  return {
    fetchHealthRecords: vi.fn(async (): Promise<unknown[]> => []),
    fetchAppointments: vi.fn(async () => []),
    fetchMedications: vi.fn(async () => []),
    createHealthRecord: vi.fn(
      async (_user: string, type: string, value: number, unit: string, secondaryValue?: number): Promise<unknown> =>
        reading('created', { type, value, unit, secondaryValue }),
    ),
    deleteHealthRecord: vi.fn(async (): Promise<void> => undefined),
  };
}

/** Lets resolved requests and the renders they schedule finish. Real change detection only. */
async function settle() {
  await new Promise((done) => setTimeout(done));
  await fixture.whenStable();
}

async function open(client: unknown) {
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
  await TestBed.inject(Router).navigateByUrl('/track');
  await settle();
}

/** A new app each time, so only what was stored survives. */
async function openAsGuest() {
  await open(null);
  button('Continue without account').click();
  await settle();
}

async function signIn(id: string | null, event?: string) {
  fake.emit(id, event);
  await settle();
}

async function openSignedIn() {
  await open(fake.asClient);
  await signIn('a');
}

const button = (name: string) =>
  [...page.querySelectorAll('button')].find((item) => (item.getAttribute('aria-label') ?? item.textContent)!.includes(name))!;
const input = (name = 'value') => page.querySelector<HTMLInputElement>(`form [name="${name}"]`)!;
const metric = () => page.querySelector<HTMLSelectElement>('form select')!;
const form = () => page.querySelector('form')!;
const alert = () => page.querySelector('[role="alert"]');
const status = () => page.querySelector('form [role="status"]')!.textContent;
const rows = () => [...page.querySelectorAll('main li')];
const summary = () => page.querySelector('figcaption')?.textContent;
const stored = () => JSON.parse(localStorage.getItem(KEY)!) as { id: string; value: number }[];
const controls = () => [...form().querySelectorAll<HTMLInputElement>('input, select, button')];

async function fill(value: string, name?: string) {
  input(name).value = value;
  input(name).dispatchEvent(new Event('input'));
  await settle();
}

async function select(type: string, field = metric()) {
  field.value = type;
  field.dispatchEvent(new Event('change'));
  await settle();
}

const dispatchSubmit = () => form().dispatchEvent(new Event('submit', { cancelable: true }));

async function submit() {
  dispatchSubmit();
  await settle();
}

async function press(name: string) {
  button(name).click();
  await settle();
}

const failWrites = () =>
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('quota');
  });

beforeEach(() => {
  localStorage.clear();
  fake = fakeAuth();
  api = fakeApi();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  page.remove();
  vi.restoreAllMocks();
});

describe('guest readings', () => {
  it('saves a reading once and shows it in the list and chart after reopening', async () => {
    await openAsGuest();
    expect(page.textContent).toContain('No readings yet');
    await fill('72');
    await submit();
    expect(stored().map((row) => row.value)).toEqual([72]);
    expect(input().value).toBe('');
    expect(status()).toBe('Reading saved.');

    await openAsGuest();
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('72 BPM');
    expect(summary()).toContain('Heart Rate: 1 reading in the last 7 days. Latest 72 BPM.');
  });

  it('saves the chosen metric', async () => {
    await openAsGuest();
    await select('weight');
    await fill('65.5');
    await submit();
    expect(rows()[0].textContent).toMatch(/Weight:\s+65.5 kg/);
    await openAsGuest();
    expect(rows()).toHaveLength(1);
  });

  it('keeps the input when the write fails, then a retry saves once', async () => {
    await openAsGuest();
    await fill('72');
    const write = failWrites();
    await submit();
    expect(rows()).toHaveLength(0);
    expect(input().value).toBe('72');
    expect(alert()?.textContent).toContain('Your values are kept');
    expect(status()).toBe('');

    write.mockRestore();
    await submit();
    expect(stored()).toHaveLength(1);
    expect(alert()).toBeNull();
    expect(input().value).toBe('');
    await openAsGuest();
    expect(rows()).toHaveLength(1);
  });

  it('leaves the saved history intact when a second write fails', async () => {
    await openAsGuest();
    await fill('72');
    await submit();
    const before = localStorage.getItem(KEY);
    await fill('73');
    const write = failWrites();
    await submit();
    expect(rows()).toHaveLength(1);
    expect(localStorage.getItem(KEY)).toBe(before);
    expect(input().value).toBe('73');

    write.mockRestore();
    await submit();
    expect(stored().map((row) => row.value)).toEqual([73, 72]);
  });

  it('deletes a reading for good', async () => {
    await openAsGuest();
    await fill('72');
    await submit();
    await press('Delete Heart Rate 72 BPM');
    expect(rows()).toHaveLength(0);
    expect(page.textContent).toContain('Deleted Heart Rate 72 BPM.');
    expect(document.activeElement?.textContent).toBe('Your readings');
    expect(stored()).toEqual([]);
    await openAsGuest();
    expect(page.textContent).toContain('No readings yet');
  });

  it('leaves unreadable data alone and offers no form that cannot save', async () => {
    localStorage.setItem(KEY, '{broken');
    await openAsGuest();
    expect(alert()?.textContent).toContain('could not be read');
    expect(form()).toBeNull();
    expect(button('Retry')).toBeUndefined();
    expect(page.textContent).not.toContain('No readings yet');
    expect(localStorage.getItem(KEY)).toBe('{broken');
  });

  it('lists the latest 20 readings and says how many there are', async () => {
    localStorage.setItem(KEY, JSON.stringify(Array.from({ length: 21 }, (_, i) => reading(`r${i}`))));
    await openAsGuest();
    expect(rows()).toHaveLength(20);
    expect(page.textContent).toContain('Showing the latest 20 of 21 readings.');
  });
});

describe('the reading form', () => {
  it('labels every control and announces feedback', async () => {
    await openAsGuest();
    expect(metric().value).toBe('heart_rate');
    await select('blood_pressure');
    for (const control of form().querySelectorAll<HTMLInputElement>('input, select')) {
      expect(control.labels?.[0]?.textContent?.trim()).toBeTruthy();
    }
    expect(input('secondaryValue').required).toBe(true);
    expect(form().querySelector('[role="status"]')?.getAttribute('aria-live')).toBe('polite');
    expect(document.getElementById(form().getAttribute('aria-labelledby')!)).not.toBeNull();
  });

  it.each(['', '0', '-1', '1e999', 'NaN'])('rejects the value %j before saving', async (value) => {
    await openSignedIn();
    await fill(value);
    await submit();
    expect(api.createHealthRecord).not.toHaveBeenCalled();
    expect(input().getAttribute('aria-invalid')).toBe('true');
    expect(input().getAttribute('aria-describedby')).toBe(alert()!.id);
    expect(document.activeElement).toBe(input());
    expect(alert()?.textContent).toContain('greater than zero');
  });

  it.each(['', '0', '-1', '1e999'])('rejects the diastolic value %j before saving', async (value) => {
    await openSignedIn();
    await select('blood_pressure');
    await fill('120');
    await fill(value, 'secondaryValue');
    await submit();
    expect(api.createHealthRecord).not.toHaveBeenCalled();
    expect(input('secondaryValue').getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(input('secondaryValue'));
    expect(alert()?.textContent).toContain('diastolic');
  });
});

describe('signed-in readings', () => {
  it('locks the form while saving and ignores a second submit', async () => {
    const pending = deferred<unknown>();
    api.createHealthRecord.mockReturnValue(pending.promise);
    await openSignedIn();
    await fill('72');
    dispatchSubmit();
    dispatchSubmit();
    await settle();
    expect(api.createHealthRecord).toHaveBeenCalledTimes(1);
    expect(rows()).toHaveLength(0);
    expect(input().value).toBe('72');
    expect(form().getAttribute('aria-busy')).toBe('true');
    expect(status()).toContain('Saving');
    expect(controls().every((control) => control.disabled)).toBe(true);

    pending.resolve(reading('saved'));
    await settle();
    expect(rows()).toHaveLength(1);
    expect(input().value).toBe('');
    expect(status()).toBe('Reading saved.');
    expect(form().getAttribute('aria-busy')).toBe('false');
    expect(controls().some((control) => control.disabled)).toBe(false);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('locks both blood-pressure values while saving', async () => {
    const pending = deferred<unknown>();
    api.createHealthRecord.mockReturnValue(pending.promise);
    await openSignedIn();
    await select('blood_pressure');
    await fill('120');
    await fill('80', 'secondaryValue');
    await submit();
    expect(controls()).toHaveLength(4);
    expect(controls().every((control) => control.disabled)).toBe(true);
    expect(input('secondaryValue').value).toBe('80');

    pending.resolve(reading('saved', { type: 'blood_pressure', value: 120, secondaryValue: 80, unit: 'mmHg' }));
    await settle();
    expect(rows()[0].textContent).toContain('120/80 mmHg');
    expect(input('secondaryValue').disabled).toBe(false);
  });

  it('keeps the form after a server error and a retry adds one reading', async () => {
    api.createHealthRecord.mockRejectedValueOnce(new Error('backend'));
    await openSignedIn();
    await select('blood_pressure');
    await fill('120');
    await fill('80', 'secondaryValue');
    await submit();
    expect(rows()).toHaveLength(0);
    expect([metric().value, input().value, input('secondaryValue').value]).toEqual(['blood_pressure', '120', '80']);
    expect(alert()?.textContent).toMatch(/Could not save.*Try again/);
    expect(status()).toBe('');

    await submit();
    expect(api.createHealthRecord).toHaveBeenCalledTimes(2);
    expect(rows()).toHaveLength(1);
    expect(alert()).toBeNull();
    expect([input().value, input('secondaryValue').value]).toEqual(['', '']);
  });

  it('drops the diastolic value when the metric changes', async () => {
    await openSignedIn();
    await select('blood_pressure');
    await fill('120');
    await fill('80', 'secondaryValue');
    await select('weight');
    await fill('65.5');
    await submit();
    expect(api.createHealthRecord.mock.calls).toEqual([['a', 'weight', 65.5, 'kg', undefined, undefined]]);
    expect(input('secondaryValue')).toBeNull();
  });

  it('offers a retry instead of the empty state when loading fails', async () => {
    const pending = deferred<unknown[]>();
    api.fetchHealthRecords.mockReturnValueOnce(pending.promise);
    await openSignedIn();
    expect(page.textContent).toContain('Loading your readings');
    pending.reject(new Error('offline'));
    await settle();
    expect(alert()?.textContent).toContain('Could not load');
    expect(page.textContent).not.toContain('No readings yet');

    api.fetchHealthRecords.mockResolvedValueOnce([reading('r1')]);
    await press('Retry');
    expect(alert()).toBeNull();
    expect(rows()).toHaveLength(1);
  });

  it('still says it is loading once a new reading is shown', async () => {
    const pending = deferred<unknown[]>();
    api.fetchHealthRecords.mockReturnValueOnce(pending.promise);
    api.fetchHealthRecords.mockResolvedValue([reading('created'), reading('older')]);
    await openSignedIn();
    await fill('72');
    await submit();
    expect(rows()).toHaveLength(1);
    expect(page.textContent).toContain('Loading your readings');

    pending.resolve([]);
    await settle();
    expect(rows()).toHaveLength(2);
    expect(page.textContent).not.toContain('Loading your readings');
  });

  it('keeps a reading that could not be deleted, and deletes once per press', async () => {
    api.fetchHealthRecords.mockResolvedValue([reading('r1')]);
    api.deleteHealthRecord.mockRejectedValueOnce(new Error('offline'));
    await openSignedIn();
    await press('Delete');
    expect(rows()).toHaveLength(1);
    expect(alert()?.textContent).toContain('Could not delete');

    api.deleteHealthRecord.mockClear();
    const again = button('Delete');
    again.click();
    again.click();
    await settle();
    expect(api.deleteHealthRecord).toHaveBeenCalledTimes(1);
    expect(rows()).toHaveLength(0);
  });
});

describe('changing account', () => {
  it('shows no form until the session is known', async () => {
    await open(fake.asClient);
    expect(page.textContent).toContain('Loading…');
    expect(form()).toBeNull();
    expect(button('Continue without account')).toBeUndefined();
  });

  it('keeps typed values when the same account refreshes its token', async () => {
    await openSignedIn();
    await fill('72');
    await signIn('a', 'TOKEN_REFRESHED');
    expect(input().value).toBe('72');
  });

  it('starts an empty form for another account', async () => {
    await openSignedIn();
    await select('blood_pressure');
    await fill('120');
    await submit();
    expect(alert()).not.toBeNull();
    await signIn('b');
    expect(metric().value).toBe('heart_rate');
    expect(input().value).toBe('');
    expect(alert()).toBeNull();
    await fill('99');
    await signIn('a');
    expect(input().value).toBe('');
  });

  it.each(['resolves', 'rejects'])('ignores a save of the previous account that %s late', async (outcome) => {
    const pending = deferred<unknown>();
    api.createHealthRecord.mockReturnValueOnce(pending.promise);
    await openSignedIn();
    await fill('72');
    await submit();
    await signIn('b');
    expect(controls().some((control) => control.disabled)).toBe(false);

    if (outcome === 'resolves') pending.resolve(reading('late'));
    else pending.reject(new Error('late'));
    await settle();
    expect(rows()).toHaveLength(0);
    expect(alert()).toBeNull();
    expect(status()).toBe('');
  });

  it('asks again before guest mode after signing out', async () => {
    await openSignedIn();
    await signIn(null);
    expect(form()).toBeNull();
    expect(button('Continue without account')).toBeDefined();
  });
});

describe('the chart', () => {
  const chartType = () => page.querySelector<HTMLSelectElement>('#chart-type')!;

  it('describes the chosen metric in text and follows changes to the list', async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify([
        reading('r1', { value: 80 }),
        reading('r2', { value: 60, recordedAt: new Date(Date.now() - 86_400_000).toISOString() }),
        reading('r3', { type: 'blood_pressure', value: 120, secondaryValue: 80, unit: 'mmHg' }),
      ]),
    );
    await openAsGuest();
    const chart = page.querySelector('main svg')!;
    expect(chart.getAttribute('role')).toBe('img');
    expect(document.getElementById(chart.getAttribute('aria-labelledby')!)?.textContent).toBe(
      'Heart Rate: 2 readings in the last 7 days. Lowest 60, highest 80. Latest 80 BPM.',
    );
    const dots = [...chart.querySelectorAll('.dot')].map((dot) => `${dot.getAttribute('cx')},${dot.getAttribute('cy')}`);
    expect(new Set(dots).size).toBe(2);
    expect(chart.querySelector('polyline')?.getAttribute('points')).toBe(dots.join(' '));

    await press('Delete Heart Rate 80 BPM');
    expect(summary()).toBe('Heart Rate: 1 reading in the last 7 days. Latest 60 BPM.');
    await select('blood_pressure', chartType());
    expect(summary()).toBe('Systolic blood pressure: 1 reading in the last 7 days. Latest 120/80 mmHg.');
    await select('sleep', chartType());
    expect(page.querySelector('main svg')).toBeNull();
    expect(page.textContent).toContain('No sleep readings in the last 7 days.');
  });
});
