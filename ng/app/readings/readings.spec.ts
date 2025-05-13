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

const KEY = 'healthsync_health_records';
const SYMPTOMS = 'healthsync_symptoms';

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
    ...emptyAccount(),
    createHealthRecord: vi.fn(
      async (_user: string, type: string, value: number, unit: string, secondaryValue?: number, recordedAt = new Date().toISOString(), notes?: string): Promise<unknown> =>
        reading('created', { type, value, unit, secondaryValue, recordedAt, notes }),
    ),
    updateHealthRecord: vi.fn(async (id: string, change: object): Promise<unknown> => reading(id, change)),
    createSymptom: vi.fn(async (_user: string, details: object): Promise<unknown> => ({ id: 'symptom', recordedAt: new Date().toISOString(), ...details })),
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

const buttons = (name: string) =>
  [...page.querySelectorAll('button')].filter((item) => (item.getAttribute('aria-label') ?? item.textContent)!.trim().startsWith(name));
const button = (name: string) => buttons(name)[0];
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const input = (name = 'first') => page.querySelector<Control>(`form [name="${name}"]`)!;
const form = () => page.querySelector('form')!;
const alert = () => page.querySelector('main [role="alert"]');
const status = () => page.querySelector('.form-status')!.textContent;
const listStatus = () => page.querySelector('.list [role="status"]')!.textContent;
const title = () => page.querySelector('#log')!.textContent;
const rows = () => [...page.querySelectorAll('main li')].map((row) => row.querySelector('.row-value')!.textContent);
const stored = (key = KEY) => JSON.parse(localStorage.getItem(key) ?? '[]') as Record<string, unknown>[];
const store = (rows: object[], key = KEY) => localStorage.setItem(key, JSON.stringify(rows));
const locked = () => form().querySelector('fieldset')!.disabled;
const message = (name = 'first') =>
  (input(name).getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id))
    .find((item) => item?.classList.contains('field-error'))?.textContent;

async function fill(value: string, name?: string) {
  input(name).value = value;
  input(name).dispatchEvent(new Event('input', { bubbles: true }));
  await settle();
}

async function select(value: string, name = 'type') {
  input(name).value = value;
  input(name).dispatchEvent(new Event('change', { bubbles: true }));
  await settle();
}

async function search(text: string) {
  const field = page.querySelector<HTMLInputElement>('#search')!;
  field.value = text;
  field.dispatchEvent(new Event('input'));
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

async function remove(name: string) {
  await press(`Delete ${name}`);
  await press(`Yes, delete ${name}`);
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
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('guest readings', () => {
  it('saves a reading once, clears the form and shows the reading after reopening', async () => {
    await openAsGuest();
    expect(page.textContent).toContain('No entries yet');
    await fill('65,5');
    await submit();
    expect(stored().map(({ type, value }) => [type, value])).toEqual([['weight', 65.5]]);
    expect(input().value).toBe('');
    expect(status()).toBe('Reading saved.');
    expect(document.activeElement?.id).toBe('log');

    await openAsGuest();
    expect(rows()).toEqual(['65.5 kg']);
    expect(page.textContent).toContain('Last reading 65.5 kg.');
  });

  it('keeps the values and the history when a write fails, then a retry saves once', async () => {
    store([reading('r1')]);
    await openAsGuest();
    await fill('73');
    const before = localStorage.getItem(KEY);
    const write = failWrites();
    await submit();
    expect(rows()).toHaveLength(1);
    expect(localStorage.getItem(KEY)).toBe(before);
    expect(input().value).toBe('73');
    expect(alert()?.textContent).toContain('Your values are kept');
    expect(status()).toBe('');

    write.mockRestore();
    await submit();
    expect(stored().map((row) => row['value'])).toEqual([73, 72]);
    expect(alert()).toBeNull();
  });

  it('keeps the metric for the next reading, and Clear empties only the values', async () => {
    await openAsGuest();
    await select('sleep');
    await fill('7');
    await fill('20', 'second');
    await submit();
    expect(rows()).toEqual(['7 h 20 m']);
    expect(input('type').value).toBe('sleep');
    await fill('9');
    await press('Clear');
    expect([input('type').value, input().value]).toEqual(['sleep', '']);
  });

  it('leaves unreadable readings alone and still saves symptoms', async () => {
    localStorage.setItem(KEY, '{broken');
    await openAsGuest();
    expect(alert()?.textContent).toContain('could not be read');
    expect(button('Retry')).toBeUndefined();
    expect(page.textContent).not.toContain('No entries yet');
    expect([...input('type').querySelectorAll('option')].map((option) => option.value)).toEqual(['symptom']);
    await select('Nausea', 'category');
    await submit();
    expect(rows()).toEqual(['Nausea']);
    expect(localStorage.getItem(KEY)).toBe('{broken');
  });

  it('offers no form when nothing can be saved', async () => {
    localStorage.setItem(KEY, '{broken');
    localStorage.setItem(SYMPTOMS, '{broken');
    await openAsGuest();
    expect(form()).toBeNull();
    expect(page.querySelectorAll('main [role="alert"]')).toHaveLength(2);
  });
});

describe('reading notes', () => {
  const noteShown = () => page.querySelector('.rows .notes')?.textContent?.trim();

  it('keeps a guest note through a reload, an edit and clearing', async () => {
    await openAsGuest();
    await fill('70');
    await fill('  After breakfast  ', 'note');
    await submit();
    expect(input('note').value).toBe('');
    const [saved] = stored();
    expect(saved['notes']).toBe('After breakfast');

    await openAsGuest();
    expect(noteShown()).toBe('After breakfast');
    await press('Edit');
    expect(input('note').value).toBe('After breakfast');
    await fill('New scale', 'note');
    await submit();

    await openAsGuest();
    expect(noteShown()).toBe('New scale');
    await press('Edit');
    await fill('71');
    await submit();
    expect(noteShown()).toBe('New scale');
    await press('Edit');
    await fill('', 'note');
    await submit();

    await openAsGuest();
    expect(noteShown()).toBeUndefined();
    expect(stored()[0]).not.toHaveProperty('notes');
    expect(stored()[0]).toMatchObject({ value: 71, recordedAt: saved['recordedAt'] });
  });

  it('sends a note to the account, and clearing it removes it from the list', async () => {
    await openSignedIn();
    await fill('70');
    await fill('After breakfast', 'note');
    await submit();
    expect(api.createHealthRecord.mock.calls[0][6]).toBe('After breakfast');
    expect(noteShown()).toBe('After breakfast');

    api.updateHealthRecord.mockImplementationOnce(async (id: string, change: object) =>
      reading(id, { ...change, notes: undefined }),
    );
    await press('Edit');
    await fill('', 'note');
    await submit();
    expect(api.updateHealthRecord.mock.calls[0][1]).toHaveProperty('notes', undefined);
    expect(noteShown()).toBeUndefined();
  });

  it('saves a blank note as none, and Clear and a failed save treat the note like the values', async () => {
    await openAsGuest();
    await fill('70');
    await fill('   ', 'note');
    await submit();
    expect(stored()[0]).not.toHaveProperty('notes');
    expect(page.querySelector('.rows .notes')).toBeNull();

    await fill('typed', 'note');
    await press('Clear');
    expect(input('note').value).toBe('');

    await fill('71');
    await fill('kept', 'note');
    const write = failWrites();
    await submit();
    expect(input('note').value).toBe('kept');
    write.mockRestore();
  });
});

describe('the list', () => {
  const day = (count: number) => new Date(Date.now() - count * 86_400_000).toISOString();
  const many = Array.from({ length: 45 }, (_, i) => reading(`r${i}`, { value: 50 + i, recordedAt: day(i) }));

  it('reaches every entry in steps and moves the focus to the first new one', async () => {
    store(many);
    await openAsGuest();
    expect(rows()).toHaveLength(20);
    expect(listStatus()).toBe('Showing 20 of 45 entries.');
    await press('Show more');
    expect(rows()).toHaveLength(40);
    expect(document.activeElement?.id).toBe('edit-reading-r20');
    await press('Show more');
    expect(rows()).toHaveLength(45);
    expect(button('Show more')).toBeUndefined();
  });

  it('searches rows not shown yet, within the chosen metric, and starts over at 20', async () => {
    store([...many, reading('w', { type: 'weight', value: 94, recordedAt: day(60) })]);
    await openAsGuest();
    await press('Show more');
    await search('94');
    expect(rows()).toEqual(['94 bpm', '94 kg']);
    await press('Weight');
    expect(rows()).toEqual(['94 kg']);
    expect(button('Weight').getAttribute('aria-pressed')).toBe('true');
    expect(listStatus()).toBe('Showing 1 of 1 matching entry.');
    await search('nothing like this');
    expect(page.textContent).toContain('Nothing matches.');
    await search('');
    await press('All');
    expect(rows()).toHaveLength(20);
  });

  it('asks before deleting, with the focus on Keep', async () => {
    store([reading('r1')]);
    await openAsGuest();
    await press('Delete');
    expect(document.activeElement).toBe(button('Keep'));
    await press('Keep');
    expect(document.activeElement).toBe(button('Delete'));
    expect(stored()).toHaveLength(1);

    await remove('Heart rate 72 bpm');
    expect(rows()).toEqual([]);
    expect(stored()).toEqual([]);
    expect(listStatus()).toBe('Deleted heart rate 72 bpm.');
    expect(document.activeElement?.id).toBe('entries');
  });

  it('keeps a reading that could not be deleted, and deletes once per press', async () => {
    api.fetchHealthRecords.mockResolvedValue([reading('r1')]);
    api.deleteHealthRecord.mockRejectedValueOnce(new Error('offline'));
    await openSignedIn();
    await remove('Heart rate');
    expect(rows()).toHaveLength(1);
    expect(alert()?.textContent).toContain('Could not delete');
    expect(document.activeElement).toBe(button('Delete'));

    api.deleteHealthRecord.mockClear();
    await press('Delete');
    const yes = button('Yes, delete');
    yes.click();
    yes.click();
    await settle();
    expect(api.deleteHealthRecord).toHaveBeenCalledTimes(1);
    expect(rows()).toHaveLength(0);
  });
});

describe('the reading form', () => {
  it('labels every control', async () => {
    await openAsGuest();
    for (const type of ['weight', 'blood_pressure', 'sleep', 'steps', 'symptom']) {
      await select(type);
      for (const control of form().querySelectorAll<HTMLInputElement>('input, select, textarea')) {
        expect(control.labels?.[0]?.textContent?.trim()).toBeTruthy();
      }
    }
    expect(document.getElementById(form().getAttribute('aria-labelledby')!)).not.toBeNull();
  });

  it('shows each problem under its field, focuses the first and saves nothing', async () => {
    await openSignedIn();
    await select('blood_pressure');
    await fill('300');
    await submit();
    expect(message()).toBe('Enter a systolic value between 60 and 260 mmHg.');
    expect(message('second')).toBe('Enter a diastolic value between 30 and 160 mmHg.');
    expect(document.activeElement).toBe(input());
    await fill('120');
    await submit();
    expect(message()).toBeUndefined();
    expect(document.activeElement).toBe(input('second'));
    expect(api.createHealthRecord).not.toHaveBeenCalled();
  });

  it('drops the second value and the messages when the metric changes', async () => {
    await openSignedIn();
    await select('blood_pressure');
    await fill('120');
    await fill('200', 'second');
    await submit();
    await select('weight');
    expect(form().querySelector('[aria-invalid]')).toBeNull();
    await fill('65.5');
    await submit();
    expect(api.createHealthRecord.mock.calls).toEqual([['a', 'weight', 65.5, 'kg', undefined, undefined, undefined]]);
  });

  it('dates a reading with the time chosen, and not in the future', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 2, 1, 10, 30, 20) });
    await openSignedIn();
    expect([input('date').value, input('time').value]).toEqual(['2026-03-01', '10:30']);
    await fill('70');
    await fill('10:31', 'time');
    await submit();
    expect(message('time')).toBe('Choose a time that has passed.');
    await fill('2026-02-28', 'date');
    await submit();
    expect(api.createHealthRecord.mock.calls[0][5]).toBe(new Date(2026, 1, 28, 10, 31).toISOString());
  });

  it('follows the clock until the date is touched, and never rewrites a half-typed date', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 1, 28, 23, 59) });
    await openAsGuest();
    vi.setSystemTime(new Date(2026, 2, 1, 0, 1));
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect([input('date').value, input('time').value]).toEqual(['2026-03-01', '00:01']);

    const write = vi.spyOn(input('date') as HTMLInputElement, 'value', 'set');
    input('date').dispatchEvent(new Event('input', { bubbles: true }));
    vi.setSystemTime(new Date(2026, 2, 1, 0, 5));
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(write).not.toHaveBeenCalled();
    expect(input('time').value).toBe('00:01');
  });
});

describe('editing', () => {
  const recordedAt = '2026-01-05T13:14:15.678Z';

  it('changes a value alone without touching its time, then returns to the row', async () => {
    store([reading('r1', { type: 'weight', value: 70, unit: 'kg', recordedAt })]);
    await openAsGuest();
    await press('Edit');
    expect(title()).toBe('Edit weight');
    expect(document.activeElement?.id).toBe('log');
    expect(input('type')).toBeNull();
    expect(input().value).toBe('70');
    await fill('71');
    await press('Save changes');
    expect(stored()).toHaveLength(1);
    expect(stored()[0]).toMatchObject({ id: 'r1', value: 71, recordedAt });
    expect(title()).toBe('Log a reading');
    expect(status()).toBe('Changes saved.');
    expect(document.activeElement).toBe(button('Edit'));
  });

  it('sends the new time of a blood pressure and leaves out an unchanged one', async () => {
    // The saved row is dated today, so the day decides whether 06:00 is past and what it is in UTC.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 2, 1, 10, 30) });
    const row = reading('r1', { type: 'blood_pressure', value: 120, secondaryValue: 80, unit: 'mmHg', recordedAt });
    api.fetchHealthRecords.mockResolvedValue([row]);
    await openSignedIn();
    await press('Edit');
    await fill('79', 'second');
    await submit();
    expect(api.updateHealthRecord.mock.calls).toEqual([['r1', { value: 120, secondaryValue: 79 }]]);
    await press('Edit');
    await fill('06:00', 'time');
    await submit();
    expect(api.updateHealthRecord.mock.calls[1][1]).toMatchObject({ recordedAt: expect.stringMatching(/T11:00:00.000Z$/) });
  });

  it('cancels without saving', async () => {
    store([reading('r1')]);
    await openAsGuest();
    await press('Edit');
    await fill('99');
    await press('Cancel');
    expect(rows()).toEqual(['72 bpm']);
    expect(title()).toBe('Log a reading');
    expect(input().value).toBe('');
    expect(document.activeElement).toBe(button('Edit'));
  });

  it('keeps the edit after a failure, with the rows locked while it saves', async () => {
    api.fetchHealthRecords.mockResolvedValue([reading('r1'), reading('r2')]);
    const pending = deferred<unknown>();
    api.updateHealthRecord.mockReturnValueOnce(pending.promise);
    await openSignedIn();
    await press('Edit');
    await fill('80');
    await submit();
    expect(buttons('Edit').concat(buttons('Delete')).every((item) => item.disabled)).toBe(true);
    pending.reject(new Error('offline'));
    await settle();
    expect(alert()?.textContent).toContain('Could not save');
    expect([title(), input().value]).toEqual(['Edit heart rate', '80']);
    expect(rows()).toEqual(['72 bpm', '72 bpm']);
    expect(button('Edit').disabled).toBe(false);
  });

  it('keeps the typed values and says so when another tab deleted the edited entry', async () => {
    store([reading('r1')]);
    await openAsGuest();
    await press('Edit');
    await fill('80');
    store([]);

    await submit();

    expect(alert()?.textContent).toContain('deleted in another tab');
    expect(input().value).toBe('80');
    expect(status()).toBe('');
    expect(rows()).toEqual([]);
    expect(stored()).toEqual([]);
    await press('Cancel');
    expect(title()).toBe('Log a reading');
  });

  it('starts a new entry when a search hides the edited one before it is deleted', async () => {
    api.fetchHealthRecords.mockResolvedValue([reading('r1'), reading('r2', { value: 80 })]);
    const deletion = deferred<void>();
    api.deleteHealthRecord.mockReturnValueOnce(deletion.promise);
    await openSignedIn();
    await press('Edit');
    await remove('Heart rate');
    page.querySelector<HTMLInputElement>('#search')!.focus();
    await search('nothing like this');
    deletion.resolve();
    await settle();
    expect(title()).toBe('Log a reading');
    // Typing goes on where it was.
    expect(document.activeElement?.id).toBe('search');
    expect(listStatus()).toContain('Deleted');
    await search('');
    expect(listStatus()).toBe('Showing 1 of 1 entry.');
  });

  it.each(['resolves', 'rejects'])('ignores a delete that %s after leaving Track', async (outcome) => {
    api.fetchHealthRecords.mockResolvedValue([reading('r1')]);
    const deletion = deferred<void>();
    api.deleteHealthRecord.mockReturnValueOnce(deletion.promise);
    await openSignedIn();
    await remove('Heart rate');
    await TestBed.inject(Router).navigateByUrl('/plan');
    await settle();
    if (outcome === 'resolves') deletion.resolve();
    else deletion.reject(new Error('offline'));
    await settle();
    // An unhandled rejection would fail this run.
    expect(page.querySelector('h1')!.textContent).toBe('Plan');
  });

  it('starts a new entry when the edited one is deleted, even during a save', async () => {
    api.fetchHealthRecords.mockResolvedValue([reading('r1')]);
    const deletion = deferred<void>();
    const update = deferred<unknown>();
    api.deleteHealthRecord.mockReturnValueOnce(deletion.promise);
    api.updateHealthRecord.mockReturnValueOnce(update.promise);
    await openSignedIn();
    await press('Edit');
    await remove('Heart rate');
    await submit();
    expect(locked()).toBe(true);
    deletion.resolve();
    await settle();
    expect(title()).toBe('Log a reading');
    expect([locked(), status()]).toEqual([false, '']);
    update.reject(new Error('gone'));
    await settle();
    expect(alert()).toBeNull();
    expect(rows()).toEqual([]);
  });
});

describe('replacing typed input', () => {
  const warning = () => page.querySelector('.warning')!.textContent;

  // One instant for both rows keeps their order, and no test types the time it already is.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 2, 1, 10, 30) });
    store([reading('a', { value: 61 }), reading('b', { value: 62 })]);
  });

  it('asks once before Edit discards a typed new entry, and again after more typing', async () => {
    await openAsGuest();
    await fill('80');
    await press('Edit');
    expect([title(), input().value]).toEqual(['Log a reading', '80']);
    expect(warning()).toContain('Press Edit again');
    expect(document.activeElement).toBe(page.querySelector('#log'));

    await fill('81');
    expect(warning()).toBe('');
    await press('Edit');
    expect(input().value).toBe('81');

    await press('Edit');
    expect(title()).toBe('Edit heart rate');
    expect(warning()).toBe('');
  });

  it('asks before another row discards a changed edit, but not an unchanged one', async () => {
    await openAsGuest();
    await press('Edit');
    buttons('Edit')[1].click();
    await settle();
    expect([input().value, warning()]).toEqual(['62', '']);

    await fill('90');
    await press('Edit');
    expect(input().value).toBe('90');
    await press('Edit');
    expect(input().value).toBe('61');
  });

  it('counts a symptom or a time, but not a metric or a value taken out again', async () => {
    await openAsGuest();
    await select('sleep');
    await press('Edit');
    expect(title()).toBe('Edit heart rate');

    await press('Cancel');
    await fill('5');
    await fill('');
    await press('Edit');
    expect(title()).toBe('Edit heart rate');

    await press('Cancel');
    await fill('00:01', 'time');
    await press('Edit');
    expect(warning()).toContain('Press Edit again');

    await press('Clear');
    await select('symptom');
    await select('Headache', 'category');
    await press('Edit');
    expect([title(), warning() !== '']).toEqual(['Log a reading', true]);
  });
});

describe('symptoms', () => {
  it('saves a symptom of its own name with severity and notes, on the device of a guest', async () => {
    await openAsGuest();
    await select('symptom');
    expect(form().textContent).toContain('Saved on this device.');
    await submit();
    expect(message('category')).toBe('Choose a symptom.');
    await select('Other', 'category');
    await submit();
    expect(message('name')).toBe('Enter the symptom.');
    await fill(' Hiccups ', 'name');
    await select('severe', 'severity');
    await fill('After lunch', 'notes');
    await submit();
    expect(status()).toBe('Symptom saved.');
    expect(rows()).toEqual(['Hiccups']);
    expect(stored(SYMPTOMS)[0]).toMatchObject({ name: 'Hiccups', severity: 'severe', notes: 'After lunch' });
  });

  it('saves a symptom with an account, and says nothing of this device', async () => {
    await openSignedIn();
    await select('symptom');
    expect(form().textContent).not.toContain('on this device');
    await select('Cough', 'category');
    await submit();
    expect(status()).toBe('Symptom saved.');
    expect(api.createSymptom).toHaveBeenCalledWith('a', expect.objectContaining({ name: 'Cough', severity: 'mild' }));
    expect(rows()).toEqual(['Cough']);
    expect(localStorage.getItem(SYMPTOMS)).toBeNull();

    await signIn('b');
    expect(rows()).toEqual([]);
  });

  it('edits and deletes a symptom next to a reading with the same id', async () => {
    store([reading('same')]);
    store([{ ...reading('same'), name: 'Hiccups', severity: 'mild', type: undefined }], SYMPTOMS);
    await openAsGuest();
    await press('Edit Symptom');
    expect(title()).toBe('Edit symptom');
    expect([input('category').value, input('name').value]).toEqual(['Other', 'Hiccups']);
    await select('Cough', 'category');
    await submit();
    expect(stored(SYMPTOMS)).toMatchObject([{ id: 'same', name: 'Cough', severity: 'mild' }]);
    await remove('Symptom, mild Cough');
    expect(rows()).toEqual(['72 bpm']);
  });

  it('shows the readings of an account when its symptoms cannot be loaded, with a retry', async () => {
    const pending = deferred<unknown[]>();
    api.fetchSymptoms.mockReturnValueOnce(pending.promise);
    await openSignedIn();
    expect(listStatus()).toContain('Loading your entries');
    expect(page.textContent).not.toContain('No entries yet');
    pending.reject(new Error('offline'));
    await settle();
    expect(page.textContent).not.toContain('No entries yet');
    expect(alert()?.textContent).toContain('Symptoms: Could not load');

    api.fetchSymptoms.mockResolvedValue([{ ...reading('s'), name: 'Cough', severity: 'mild', type: undefined }]);
    await press('Retry Symptoms');
    expect(rows()).toEqual(['Cough']);
    expect(document.activeElement?.id).toBe('entries');
  });
});

it('does not say that no symptom matches while they are unknown', async () => {
  const pending = deferred<unknown[]>();
  api.fetchHealthRecords.mockResolvedValue([reading('r1')]);
  api.fetchSymptoms.mockReturnValueOnce(pending.promise);
  await openSignedIn();
  await press('Symptoms');
  expect(page.textContent).not.toContain('Nothing matches');
  pending.reject(new Error('offline'));
  await settle();
  expect(page.textContent).not.toContain('Nothing matches');
  expect(page.textContent).toContain('There are no entries to show.');
});

describe('signed-in readings', () => {
  it('locks the form while saving, ignores a second submit and returns the focus', async () => {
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
    expect(locked()).toBe(true);

    pending.resolve(reading('saved'));
    await settle();
    expect(rows()).toHaveLength(1);
    expect(status()).toBe('Reading saved.');
    expect(locked()).toBe(false);
    expect(document.activeElement?.id).toBe('log');
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('offers a retry instead of the empty state when loading fails', async () => {
    const pending = deferred<unknown[]>();
    api.fetchHealthRecords.mockReturnValueOnce(pending.promise);
    await openSignedIn();
    expect(listStatus()).toContain('Loading your entries');
    pending.reject(new Error('offline'));
    await settle();
    expect(alert()?.textContent).toContain('Could not load');
    expect(page.textContent).not.toContain('No entries yet');

    api.fetchHealthRecords.mockResolvedValueOnce([reading('r1')]);
    await press('Retry Readings');
    expect(document.activeElement?.id).toBe('entries');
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
    expect(listStatus()).toContain('Loading your entries');

    pending.resolve([]);
    await settle();
    expect(rows()).toHaveLength(2);
    expect(listStatus()).not.toContain('Loading your entries');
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
    await signIn('b');
    expect([input('type').value, input().value]).toEqual(['weight', '']);
    expect(form().querySelector('[aria-invalid]')).toBeNull();
    await fill('99');
    await signIn('a');
    expect(input().value).toBe('');
  });

  it.each(['resolves', 'rejects'])('ignores a save, edit and delete of the previous account that %s late', async (outcome) => {
    const save = deferred<unknown>();
    const deletion = deferred<void>();
    api.fetchHealthRecords.mockResolvedValueOnce([reading('r1'), reading('r2')]);
    api.updateHealthRecord.mockReturnValueOnce(save.promise);
    api.deleteHealthRecord.mockReturnValueOnce(deletion.promise);
    await openSignedIn();
    await remove('Heart rate');
    await press('Edit');
    await fill('80');
    await submit();
    api.fetchHealthRecords.mockResolvedValueOnce([reading('r2')]);
    await signIn('b');
    expect(locked()).toBe(false);
    const errors = vi.mocked(console.error).mock.calls.length;

    if (outcome === 'resolves') {
      save.resolve(reading('r2', { value: 80 }));
      deletion.resolve();
    } else {
      save.reject(new Error('late'));
      deletion.reject(new Error('late'));
    }
    await settle();
    expect(rows()).toEqual(['72 bpm']);
    expect(alert()).toBeNull();
    expect([status(), listStatus()]).toEqual(['', 'Showing 1 of 1 entry.']);
    expect(vi.mocked(console.error).mock.calls.length).toBe(errors + 2);
  });

  it('asks again before guest mode after signing out', async () => {
    await openSignedIn();
    await signIn(null);
    expect(form()).toBeNull();
    expect(button('Continue without account')).toBeDefined();
  });
});
