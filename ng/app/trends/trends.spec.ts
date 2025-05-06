import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { STORAGE_KEYS } from '../../../src/services/storage';
import { App } from '../app';
import { routes } from '../app.routes';
import { AccountData, DATA_API } from '../data/account-data';
import { AUTH_CLIENT } from '../data/auth';
import type { DataApi } from '../data/collections';
import { deferred, fakeAuth } from '../data/fake-auth';
import { emptyAccount } from '../data/fake-data';
import { checkTarget } from './target-form';

/** A Wednesday. */
const NOW = new Date(2026, 0, 28, 12, 0);
const stamp = { createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() };
const at = (date: number, hour = 9) => new Date(2026, 0, date, hour).toISOString();

const reading = (date: number, type: string, value: number, secondaryValue?: number) => ({
  id: `${type}-${date}`, type, value, secondaryValue, unit: '', recordedAt: at(date), ...stamp,
});
const symptom = (date: number) => ({ id: `s${date}`, name: 'Headache', severity: 'mild', recordedAt: at(date), ...stamp });
const booking = { id: 'a', doctorName: 'Dr. Example', type: 'general', date: '2026-02-03', time: '14:00', status: 'scheduled', recurrence: 'none', ...stamp };
const notes = { id: 'v', appointmentId: 'old', day: '2026-01-19', questions: [], medicationChanges: 'Dose raised', ...stamp };
const READINGS = [reading(27, 'blood_pressure', 118, 76), reading(20, 'blood_pressure', 124, 80), reading(14, 'weight', 74)];

let fake: ReturnType<typeof fakeAuth>;
let api: ReturnType<typeof fakeApi>;
let fixture: ComponentFixture<App>;
let page: HTMLElement;

const fakeApi = () => ({
  ...emptyAccount(),
  createMedication: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
});

async function settle() {
  await new Promise((done) => setTimeout(done));
  await fixture.whenStable();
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
  await TestBed.inject(Router).navigateByUrl('/trends');
  await settle();
}

const store = (key: keyof typeof STORAGE_KEYS, rows: object[]) => localStorage.setItem(STORAGE_KEYS[key], JSON.stringify(rows));
const stored = (key: keyof typeof STORAGE_KEYS) => JSON.parse(localStorage.getItem(STORAGE_KEYS[key]) ?? '[]') as Record<string, unknown>[];

async function openAsGuest(rows: Partial<Record<keyof typeof STORAGE_KEYS, object[]>> = {}) {
  for (const [key, value] of Object.entries(rows)) store(key as keyof typeof STORAGE_KEYS, value);
  await open(null);
  await press('Continue without account');
}

const button = (name: string) =>
  [...page.querySelectorAll('button')].find((item) => (item.getAttribute('aria-label') ?? item.textContent)!.trim().startsWith(name))!;
async function press(name: string) {
  button(name).click();
  await settle();
}
async function type(name: string, value: string) {
  const input = page.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
  input.value = value;
  input.dispatchEvent(new Event('input'));
  await settle();
}

const text = (selector: string) => page.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
const week = () => text('hs-topic.week');
const chart = () => page.querySelector('hs-trend-chart svg')?.getAttribute('aria-label');
const words = () => text('hs-topic.words');
const targets = () => text('hs-targets');
const linesUp = () => text('hs-lines-up');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  localStorage.clear();
  sessionStorage.clear();
  fake = fakeAuth();
  api = fakeApi();
});

afterEach(() => {
  page.remove();
  vi.useRealTimers();
});

describe('Trends', () => {
  it('says what is missing without readings, and offers no verdict', async () => {
    await openAsGuest();
    expect(week()).toContain('No blood pressure logged in the last 7 days.');
    expect(text('hs-topic.chart')).toContain('No blood pressure logged in the last 30 days.');
    expect(linesUp()).toContain('Nothing yet.');
    expect(words()).toContain('Nothing logged in the last 7 days.');
    expect(targets()).toContain('Blood pressure, no target');
    expect(page.textContent).not.toMatch(/Infinity|NaN|undefined/);
  });

  it('shows the week, and the chart of the chosen metric in words', async () => {
    await openAsGuest({ healthRecords: READINGS });
    expect(week()).toContain('118 over 76Down from 124/80 last weekNo target set');
    expect(chart()).toBe(
      'Systolic blood pressure from 30 Dec 2025 to 28 Jan, logged on 2 days. ' +
        'From 124 on 20 Jan to 118 on 27 Jan. Lowest 118, highest 124.',
    );
    await press('Weight');
    expect(button('Weight').getAttribute('aria-pressed')).toBe('true');
    expect(chart()).toContain('74 kg on 14 Jan.');
    await press('Sleep');
    expect(text('hs-topic.chart')).toContain('No sleep logged in the last 30 days.');
  });

  it('marks a medication change and a repeated symptom, and adds the finding to the next visit once', async () => {
    await openAsGuest({
      healthRecords: READINGS,
      symptoms: [symptom(27), symptom(24), symptom(21)],
      visits: [notes],
      appointments: [booking],
    });
    expect(chart()).toContain('Medication change on 19 Jan. Headache logged on 21 Jan, 24 Jan and 27 Jan.');
    expect(linesUp()).toContain('Headache logged 3 times in the 10 days since the medication change on 19 Jan.');

    await press('Add to questions for Dr. Example');
    const questions = stored('visits').find((row) => row['appointmentId'] === 'a')!['questions'] as { text: string }[];
    expect(questions.map((question) => question.text)).toEqual([expect.stringContaining('Headache logged 3 times')]);
    expect(linesUp()).toContain('Added to your questions for Dr. Example, Tue 3 Feb.');
    expect(document.activeElement?.textContent).toContain('Added to your questions');
    expect(button('Add to questions')).toBeUndefined();
  });

  it('takes the finding past a visit earlier today, and does not add it again the next day', async () => {
    const earlier = { ...booking, id: 'done', date: '2026-01-28', time: '09:00' };
    await openAsGuest({ symptoms: [symptom(27), symptom(24), symptom(21)], appointments: [earlier, booking] });
    await press('Add to questions');
    expect(stored('visits')).toMatchObject([{ appointmentId: 'a' }]);

    store('symptoms', [symptom(28), symptom(27), symptom(24), symptom(21)]);
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.symptoms, storageArea: localStorage }));
    await settle();
    expect(linesUp()).toContain('logged 4 times');
    expect(button('Add to questions')).toBeUndefined();
  });

  it('does not claim there is no target when targets cannot be read', async () => {
    localStorage.setItem(STORAGE_KEYS.targets, '{');
    await openAsGuest({ healthRecords: READINGS });
    expect(week()).toContain('Your target could not be read');
  });

  it('sends to Plan when no visit is booked', async () => {
    await openAsGuest({ symptoms: [symptom(27), symptom(24), symptom(21)] });
    expect(page.querySelector('hs-lines-up a')?.getAttribute('href')).toBe('/plan');
  });

  it('sets, edits and removes a target', async () => {
    await openAsGuest({ healthRecords: READINGS });
    await press('Set blood pressure target');
    expect(document.activeElement?.getAttribute('name')).toBe('first');
    await press('Save');
    expect(targets()).toContain('Enter a systolic value between 60 and 260 mmHg.');

    await type('first', '130');
    await type('second', '80');
    await press('Save');
    expect(stored('targets')).toMatchObject([{ id: 'blood_pressure', max: 130, secondaryMax: 80 }]);
    expect(targets()).toContain('Blood pressure, below 130/80In range on 1 of 2 days');
    expect(targets()).toContain('Target saved.');
    expect(document.activeElement).toBe(button('Edit blood pressure target'));
    expect(week()).toContain('over 76, on target');
    expect(week()).toContain('Your target is below 130/80');
    expect(chart()).toContain('The target is below 130.');

    await press('Edit blood pressure target');
    await type('first', '110');
    await press('Close');
    expect(stored('targets')).toMatchObject([{ max: 130 }]);
    await press('Edit blood pressure target');
    await press('Remove');
    expect(stored('targets')).toEqual([]);
    expect(targets()).toContain('Target removed.');
  });

  it('keeps the screen readable when the readings cannot be read', async () => {
    localStorage.setItem(STORAGE_KEYS.healthRecords, '{');
    await openAsGuest();
    expect(week()).not.toContain('No blood pressure logged');
    expect(page.querySelector('hs-topic.week [role="alert"]')).not.toBeNull();
    expect(chart()).toBeUndefined();
  });

  it('says for an account what is still loading, and offers a retry for each part that failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const entries = [deferred<unknown[]>(), deferred<unknown[]>(), deferred<unknown[]>()];
    api.fetchSymptoms.mockReturnValueOnce(entries[0].promise);
    api.fetchVisits.mockReturnValueOnce(entries[1].promise);
    api.fetchTargets.mockReturnValueOnce(entries[2].promise);
    api.fetchHealthRecords.mockResolvedValue(READINGS);
    await open(fake.asClient);
    fake.emit('a');
    await settle();
    expect(linesUp()).toBe('Loading your entries…');
    expect(targets()).toContain('Loading…');
    expect(page.querySelector('.targets hs-skeleton')).not.toBeNull();
    expect(week()).toContain('Loading your target…');

    for (const { reject } of entries) reject(new Error('offline'));
    await settle();
    expect(linesUp()).toBe('Your symptoms and medication changes could not be shown, so nothing can be compared.');
    expect(targets()).not.toContain('no target');

    await press('Retry Symptoms');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Metric');
    await press('Retry Medication changes');
    expect(linesUp()).toContain('Nothing yet.');
    await press('Retry Your targets');
    expect(targets()).toContain('Blood pressure, no target');
    expect(document.activeElement?.id).toMatch(/^target-/);
    expect(page.querySelector('[role="alert"]')).toBeNull();
  });

  it('tells an account of missed doses once they are there, with their own retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const pending = deferred<unknown[]>();
    api.fetchMedications.mockReturnValueOnce(pending.promise);
    await open(fake.asClient);
    fake.emit('a');
    await settle();
    expect(words()).toContain('Loading…');
    expect(words()).not.toContain('Nothing logged');

    pending.reject(new Error('offline'));
    await settle();
    expect(words()).toContain('Medications: Could not load your data.');
    api.createMedication.mockResolvedValue({ id: 'new', name: 'Iron', time: '08:00', ...stamp });
    await TestBed.inject(AccountData).session().medications.add('Iron', '08:00');
    await settle();
    expect(words()).not.toContain('missed');
    expect(words()).not.toContain('Nothing logged');

    api.fetchMedications.mockResolvedValue([{ id: 'm', name: 'Magnesium', time: '08:00', createdAt: at(20), updatedAt: at(20) }]);
    await press('Retry Medications');
    expect(words()).toContain('missed: ');
    expect(document.activeElement?.textContent).toBe('This week in plain words');
  });

  it('drops an unsaved target when an account signs in', async () => {
    await open(fake.asClient);
    fake.emit('a');
    await settle();
    await press('Set weight target');
    await type('first', '70');
    fake.emit('b');
    await settle();
    expect(page.querySelector('hs-target-form')).toBeNull();
    expect(words()).not.toContain('dose');
  });
});

describe('checkTarget', () => {
  it('holds a target to the limits of a reading, in order', () => {
    expect(checkTarget('weight', { first: '73', second: '70' })).toHaveProperty('errors.second');
    expect(checkTarget('heart_rate', { first: '5', second: '70' })).toHaveProperty('errors.first');
    expect(checkTarget('blood_pressure', { first: '80', second: '90' })).toHaveProperty('errors.second');
    expect(checkTarget('sleep', { first: '7', second: '30' })).toEqual({ values: { min: 7.5 } });
    expect(checkTarget('weight', { first: '70,5', second: '73' })).toEqual({ values: { min: 70.5, max: 73 } });
  });
});
