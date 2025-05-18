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

/** A Saturday. */
const NOW = new Date(2026, 0, 31, 12, 0);
const STAMP = { createdAt: new Date(2025, 8, 3).toISOString(), updatedAt: new Date(2025, 8, 3).toISOString() };

const booking = (id: string, date: string, change = {}) => ({
  id, doctorName: 'Dr. Example', type: 'general', date, time: '14:00', status: 'scheduled', recurrence: 'none', ...STAMP, ...change,
});
const next = booking('next', '2026-02-08');
const earlier = booking('earlier', '2025-05-12');
const reading = (id: string, type: string, value: number, day: string, change = {}) => ({
  id, type, value, unit: '', recordedAt: `${day}T12:00:00Z`, ...STAMP, ...change,
});
const symptom = (id: string, name: string, severity: string, day: string) => ({
  id, name, severity, recordedAt: `${day}T12:00:00Z`, ...STAMP,
});

let fake: ReturnType<typeof fakeAuth>;
let api: Record<string, ReturnType<typeof vi.fn>>;
let fixture: ComponentFixture<App>;
let page: HTMLElement;

async function settle() {
  await new Promise((done) => setTimeout(done));
  await fixture.whenStable();
}

async function go(url: string) {
  await TestBed.inject(Router).navigateByUrl(url);
  await settle();
}

async function open(client: unknown, path: string) {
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
  document.body.append(page);
  await go(path);
}

async function openAsGuest(path = '/visits') {
  await open(null, path);
  await press('Continue without account');
}

async function openSignedIn(path = '/visits') {
  await open(fake.asClient, path);
  fake.emit('a');
  await settle();
}

const store = (key: string, ...rows: object[]) => localStorage.setItem(`healthsync_${key}`, JSON.stringify(rows));
const stored = (key: string) => JSON.parse(localStorage.getItem(`healthsync_${key}`) ?? '[]') as Record<string, unknown>[];
const button = (name: string) =>
  [...page.querySelectorAll('button')].find((item) => (item.getAttribute('aria-label') ?? item.textContent)!.trim().startsWith(name))!;
async function press(name: string) {
  button(name).click();
  await settle();
}
const text = (selector: string) => page.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
/** With a space between blocks, as they are read. */
function spaced(element?: Element | null) {
  if (!element) return undefined;
  const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  while (texts.nextNode()) parts.push(texts.currentNode.textContent!.trim());
  return parts.filter(Boolean).join(' ');
}
const main = () => text('main')!;
const summary = () => spaced(page.querySelector('.summary'));
const tile = (name: string) =>
  spaced([...page.querySelectorAll('hs-period-stats li')].find((item) => item.textContent!.trim().startsWith(name)));
const alert = () => text('main [role="alert"]');
const status = () => text('hs-after-visit [role="status"]');
const control = (name: string) => page.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
const questions = () => [...page.querySelectorAll('hs-questions li')].map((item) => item.textContent!.trim());

async function type(name: string, value: string) {
  control(name).value = value;
  control(name).dispatchEvent(new Event('input', { bubbles: true }));
  await settle();
}
async function submit(selector: string) {
  page.querySelector(`${selector} form`)!.dispatchEvent(new Event('submit', { cancelable: true }));
  await settle();
}
async function ask(question: string) {
  await type('question', question);
  await submit('hs-questions');
}
const save = () => submit('hs-after-visit');

/** Saving fails for the rows of these kinds. */
function failWrites(...keys: string[]) {
  const original = Storage.prototype.setItem;
  return vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
    if (keys.some((name) => key.startsWith(`healthsync_${name}`))) throw new Error('quota');
    original.call(this, key, value);
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  localStorage.clear();
  fake = fakeAuth();
  api = {
    ...emptyAccount(),
    createAppointment: vi.fn(async () => booking('created', '2026-03-01')),
    saveVisit: vi.fn(async (_user: string, key: object, change: object) => ({ id: 'n', ...key, questions: [], ...change })),
  };
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  page.remove();
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('which visit', () => {
  it('opens the next visit and counts the days', async () => {
    store('appointments', earlier, next);
    await openAsGuest();
    expect(summary()).toMatch(/^General, Dr. Example 8 days to go Sunday 8 February 2026, 14:00 The readings/);
  });

  it('opens the visit of an address, past ones too', async () => {
    store('appointments', booking('weekly', '2026-01-02', { recurrence: 'weekly' }));
    await openAsGuest('/visits/weekly/2026-01-30');
    expect(summary()).toContain('1 day ago Friday 30 January 2026');
    await go('/visits/weekly/2026-02-06');
    expect(summary()).toContain('6 days to go');
  });

  it('keeps the visit that is open when an earlier one is booked in another tab', async () => {
    store('appointments', next);
    await openAsGuest();
    await type('said', 'Half a sentence');
    store('appointments', next, booking('sooner', '2026-02-01'));
    window.dispatchEvent(new StorageEvent('storage', { key: 'healthsync_appointments', storageArea: localStorage }));
    await settle();
    expect(summary()).toContain('Sunday 8 February');
    expect(control('said').value).toBe('Half a sentence');
  });

  it('says so without a visit, and for an address that leads to none', async () => {
    store('appointments', next);
    await openAsGuest('/visits/next/2026-02-09');
    expect(main()).toContain('There is no visit at this address.');
    localStorage.clear();
    await openAsGuest();
    expect(main()).toContain('No visit coming up.');
    expect(page.querySelector('main a[href="/plan"]')).not.toBeNull();
  });

  it('leaves nothing typed for one visit in the next', async () => {
    store('appointments', next, earlier);
    await openAsGuest('/visits/next/2026-02-08');
    await type('said', 'For the other one');
    await go('/visits/earlier/2025-05-12');
    expect(control('said').value).toBe('');
  });

  it('offers a retry when the appointments of an account cannot be loaded, then focuses the visit', async () => {
    api.fetchAppointments.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([next]);
    await openSignedIn();
    expect(alert()).toContain('Could not load your data.');
    await press('Retry');
    expect(summary()).toContain('8 days to go');
    expect(document.activeElement).toBe(page.querySelector('#visit'));
  });
});

describe('since the last visit', () => {
  it('says in view that an account is loading, with no skeleton', async () => {
    api.fetchAppointments.mockReturnValueOnce(new Promise<never>(() => {}));
    await openSignedIn();
    const line = [...page.querySelectorAll('hs-topic p')].find((item) => item.textContent === 'Loading…');
    expect(line?.classList.contains('visually-hidden')).toBe(false);
    expect(page.querySelector('hs-skeleton')).toBeNull();
  });

  it('sums up the readings, symptoms and medication from the last visit on', async () => {
    store('appointments', earlier, next);
    store('health_records',
      reading('w2', 'weight', 72.4, '2026-01-20'),
      reading('p2', 'blood_pressure', 132, '2026-01-10', { secondaryValue: 78 }),
      reading('p1', 'blood_pressure', 110, '2026-01-09', { secondaryValue: 70 }),
      reading('s1', 'sleep', 7.2, '2025-12-09'),
      reading('w1', 'weight', 74.2, '2025-06-01'),
      reading('w0', 'weight', 99, '2025-05-01'),
    );
    store('symptoms',
      symptom('h2', 'Headache', 'mild', '2026-01-09'),
      symptom('d', 'Dizziness', 'moderate', '2025-11-02'),
      symptom('h1', 'Headache', 'severe', '2025-10-09'),
      symptom('old', 'Fatigue', 'mild', '2025-05-01'),
    );
    store('medications', { id: 'm', name: 'Magnesium', dosage: '200 mg', time: '21:00', takenToday: false, ...STAMP });
    await openAsGuest();
    expect(text('hs-period-stats h2')).toBe('Since your last visit');
    expect(text('.range')).toBe('12 May 2025 to today');
    expect(tile('Blood pressure')).toBe('Blood pressure 121/74 Average of 2 readings, 1 at or above 130/80.');
    expect(tile('Weight')).toBe('Weight 72.4 kg Down 1.8 kg over 2 readings.');
    expect(tile('Sleep')).toBe('Sleep 7 h 12 Average of 1 night.');
    expect(tile('Doses')).toBe('Doses taken None recorded.');
    const list = spaced(page.querySelector('.block-subtle'));
    expect(list).toContain('Headache Up to severe, last on 9 Jan 2×');
    expect(list).toContain('Dizziness Moderate, 2 Nov 2025 1×');
    expect(list).not.toContain('Fatigue');
    expect(list).toContain('Magnesium, 200 mg, daily at 21:00 Started 3 Sep 2025');
  });

  it('shows the share of doses taken', async () => {
    const takenDays = ['2026-01-27', '2026-01-28', '2026-01-30'].map((day) => ({ day, pill: true }));
    store('appointments', next);
    store('medications', { id: 'm', name: 'Magnesium', time: '08:00', takenToday: false, takenDays, ...STAMP });
    await openAsGuest();
    expect(tile('Doses')).toBe('Doses taken 75% 1 missed.');
  });

  it('falls back to 3 months and says why', async () => {
    store('appointments', next, booking('other', '2026-01-02', { doctorName: 'Dr. Other' }));
    await openAsGuest();
    expect(text('hs-period-stats h2')).toBe('The last 3 months');
    expect(text('hs-period-stats')).toContain('31 Oct 2025 to today');
    expect(text('hs-period-stats')).toContain('No earlier visit to Dr. Example was found in Plan.');
  });

  it('ends at the visit when that is over', async () => {
    store('appointments', earlier, booking('past', '2026-01-10'));
    await openAsGuest('/visits/past/2026-01-10');
    expect(text('hs-period-stats h2')).toBe('Since the visit before');
    expect(text('.range')).toBe('12 May 2025 to 10 Jan');
  });

  it('shows the doses of an account once they are there, with their own retry', async () => {
    const pending = deferred<unknown[]>();
    const takenDays = [{ day: '2026-01-29', pill: true }];
    api.fetchAppointments.mockResolvedValue([next]);
    api.fetchMedications.mockReturnValueOnce(pending.promise);
    await openSignedIn();
    expect(tile('Doses')).toBe('Doses taken Loading…');
    expect(main()).not.toContain('in this browser');

    pending.reject(new Error('offline'));
    await settle();
    expect(tile('Doses')).toContain('Could not load your data.');
    expect(tile('Weight')).toBe('Weight None logged.');

    api.fetchMedications.mockResolvedValue([{ id: 'm', name: 'Magnesium', time: '08:00', takenDays, ...STAMP }]);
    await press('Retry Doses');
    expect(tile('Doses')).toBe('Doses taken 50% 1 missed.');
    expect(document.activeElement?.textContent).toBe('The last 3 months');
  });

  it('leaves the focus where someone is typing when a retry ends', async () => {
    const retry = deferred<unknown[]>();
    api.fetchAppointments.mockResolvedValue([next]);
    api.fetchMedications.mockRejectedValueOnce(new Error('offline')).mockReturnValueOnce(retry.promise);
    await openSignedIn();
    await press('Retry Doses');
    control('question').focus();
    retry.resolve([]);
    await settle();
    expect(tile('Doses')).toBe('Doses taken None recorded.');
    expect(document.activeElement).toBe(control('question'));
  });
});

describe('questions', () => {
  beforeEach(() => store('appointments', next));

  it('adds and removes questions, and keeps them', async () => {
    await openAsGuest();
    await ask('  First?  ');
    await ask('Second?');
    expect(questions()).toEqual(['First?', 'Second?']);
    expect(control('question').value).toBe('');
    await press('Remove question: First?');
    expect(document.activeElement).toBe(button('Remove question: Second?'));
    expect(text('hs-questions [role="status"]')).toBe('1 question saved for this visit.');
    await openAsGuest();
    expect(questions()).toEqual(['Second?']);
    await press('Remove question: Second?');
    expect(document.activeElement).toBe(control('question'));
  });

  it('saves nothing for an empty question or a second submit', async () => {
    await openAsGuest();
    await ask('   ');
    expect(control('question').getAttribute('aria-invalid')).toBe('true');
    await type('question', 'Once?');
    void submit('hs-questions');
    await submit('hs-questions');
    expect(questions()).toEqual(['Once?']);
  });

  it('keeps the text when saving fails', async () => {
    await openAsGuest();
    failWrites('visits');
    await ask('Lost?');
    expect(control('question').value).toBe('Lost?');
    expect(alert()).toContain('Could not save the question.');
  });

  it('names a question that failed late, and keeps the one being typed', async () => {
    let refuse: (error: Error) => void = () => undefined;
    api.fetchAppointments.mockResolvedValue([next]);
    api.saveVisit.mockReturnValueOnce(new Promise((_, fail) => { refuse = fail; }));
    await openSignedIn();
    await ask('First?');
    await type('question', 'Second');
    refuse(new Error('offline'));
    await settle();
    expect(control('question').value).toBe('Second');
    expect(alert()).toContain('Could not save this question: First?');
  });
});

describe('after the visit', () => {
  const followUps = () => stored('appointments').filter(({ id }) => id !== 'next');

  beforeEach(() => store('appointments', { ...next, recurrence: 'monthly' }));

  it('heads the page with the title, and copies neither title nor note to a new follow-up', async () => {
    await openAsGuest();
    const titled = stored('appointments').map((row) => ({ ...row, title: 'Annual review', notes: 'Fasting' }));
    store('appointments', ...titled);

    await openAsGuest('/visits/next/2026-02-08');
    expect(text('#visit')).toBe('Annual review, Dr. Example');
    await type('followUp', '2026-03-10');
    await save();
    const [booked] = followUps();
    expect(booked).not.toHaveProperty('title');
    expect(booked).not.toHaveProperty('notes');
  });

  it('keeps the title and note of a follow-up that it moves', async () => {
    await openAsGuest();
    await type('followUp', '2026-03-10');
    await save();
    const rows = stored('appointments').map((row) => (row.date === '2026-03-10' ? { ...row, title: 'Results', notes: 'Fasting' } : row));
    localStorage.setItem('healthsync_appointments', JSON.stringify(rows));

    await openAsGuest('/visits/next/2026-02-08');
    await type('followUp', '2026-03-12');
    await save();
    expect(followUps()).toMatchObject([{ date: '2026-03-12', title: 'Results', notes: 'Fasting' }]);
  });

  it('saves the notes and books the follow-up once, then moves it', async () => {
    await openAsGuest();
    await type('said', 'Rest more');
    await type('medicationChanges', 'Half a tablet');
    await type('followUp', '2026-03-10');
    await save();
    expect(status()).toBe('Visit notes saved. Follow-up booked for Tue 10 Mar, 14:00.');
    const [booked] = followUps();
    expect(booked).toMatchObject({ doctorName: 'Dr. Example', type: 'general', date: '2026-03-10', time: '14:00', recurrence: 'none' });
    expect(stored('visits')).toMatchObject([{ said: 'Rest more', medicationChanges: 'Half a tablet', followUpId: booked.id }]);

    await openAsGuest('/visits/next/2026-02-08');
    expect(control('said').value).toBe('Rest more');
    expect(control('followUp').value).toBe('2026-03-10');
    await type('followUp', '2026-03-12');
    await save();
    expect(status()).toContain('Follow-up moved to Thu 12 Mar');
    expect(followUps()).toMatchObject([{ id: booked.id, date: '2026-03-12' }]);
  });

  it('leaves a follow-up that was moved in Plan alone, with its own doctor and time', async () => {
    const moved = booking('f', '2026-04-01', { doctorName: 'Dr. Other', time: '08:15' });
    store('appointments', next, moved);
    store('visits', { id: 'v', appointmentId: 'next', day: '2026-02-08', questions: [], followUpId: 'f', ...STAMP });
    await openAsGuest();
    expect(control('followUp').value).toBe('2026-04-01');
    await type('said', 'Fine');
    await save();
    expect(followUps()).toEqual([moved]);
    await type('followUp', '2026-04-02');
    await save();
    expect(followUps()).toMatchObject([{ id: 'f', date: '2026-04-02', doctorName: 'Dr. Other', time: '08:15' }]);
  });

  /** A weekly follow-up from 1 April on, linked to the visit. */
  async function openWithSeries(change = {}) {
    store('appointments', next, booking('f', '2026-04-01', { recurrence: 'weekly', ...change }));
    store('visits', { id: 'v', appointmentId: 'next', day: '2026-02-08', questions: [], followUpId: 'f', ...STAMP });
    await openAsGuest('/visits/next/2026-02-08');
  }
  const series = () => followUps()[0];

  it('moves only the booked date of a repeating follow-up', async () => {
    await openWithSeries({ exceptions: { '2026-04-08': { cancelled: true } } });
    expect(control('followUp').value).toBe('2026-04-01');
    expect(text('hs-after-visit .field-hint')).toBe('The follow-up repeats. Only this date moves.');
    await type('followUp', '2026-04-03');
    await save();
    expect(status()).toBe('Visit notes saved. Follow-up moved to Fri 3 Apr, 14:00.');
    expect(series()).toMatchObject({
      date: '2026-04-01',
      time: '14:00',
      recurrence: 'weekly',
      exceptions: { '2026-04-01': { date: '2026-04-03' }, '2026-04-08': { cancelled: true } },
    });
    expect(followUps()).toHaveLength(1);

    await openAsGuest('/visits/next/2026-02-08');
    expect(control('followUp').value).toBe('2026-04-03');
    await type('followUp', '2026-04-01');
    await save();
    expect(series()['exceptions']).toEqual({ '2026-04-08': { cancelled: true } });
  });

  it('keeps the time that the booked date was given in Plan', async () => {
    await openWithSeries({ exceptions: { '2026-04-01': { date: '2026-04-02', time: '08:15' } } });
    expect(control('followUp').value).toBe('2026-04-02');
    await type('followUp', '2026-04-03');
    await save();
    expect(status()).toContain('Follow-up moved to Fri 3 Apr, 08:15.');
    expect(series()['exceptions']).toEqual({ '2026-04-01': { date: '2026-04-03', time: '08:15' } });
  });

  it('refuses a day that another date of the series is on', async () => {
    await openWithSeries();
    await type('followUp', '2026-04-08');
    await save();
    expect(text('hs-after-visit .field-error')).toBe('This appointment already has a date on that day.');
    expect(series()).not.toHaveProperty('exceptions');
  });

  it('leaves a cancelled booked date to Plan', async () => {
    await openWithSeries({ exceptions: { '2026-04-01': { cancelled: true } } });
    expect(control('followUp')).toBeNull();
    expect(page.textContent).toContain('This follow-up date is cancelled. Change it in Plan.');
    await type('said', 'Fine');
    await save();
    expect(status()).toBe('Visit notes saved.');
    expect(stored('visits')[0].followUpId).toBe('f');
  });

  it('lets go of a cleared repeating follow-up, and leaves its dates alone', async () => {
    await openWithSeries();
    await type('followUp', '');
    await save();
    expect(status()).toContain('stays in Plan');
    expect(stored('visits')[0].followUpId).toBeUndefined();
    expect(series()).toMatchObject({ date: '2026-04-01', recurrence: 'weekly' });
    expect(series()).not.toHaveProperty('exceptions');
  });

  it('lets go of a cleared follow-up and says that it stays in Plan', async () => {
    store('appointments', next, booking('f', '2026-04-01'));
    store('visits', { id: 'v', appointmentId: 'next', day: '2026-02-08', questions: [], followUpId: 'f', ...STAMP });
    await openAsGuest();
    await type('followUp', '');
    await save();
    expect(status()).toContain('stays in Plan');
    expect(followUps()).toHaveLength(1);
    expect(stored('visits')[0].followUpId).toBeUndefined();
  });

  it('books a new follow-up when the first was cancelled in Plan', async () => {
    store('appointments', next, booking('f', '2026-04-01', { status: 'cancelled' }));
    store('visits', { id: 'v', appointmentId: 'next', day: '2026-02-08', questions: [], followUpId: 'f', ...STAMP });
    await openAsGuest();
    expect(control('followUp').value).toBe('');
    await type('followUp', '2026-04-01');
    await save();
    expect(followUps()).toHaveLength(2);
    expect(stored('visits')[0].followUpId).not.toBe('f');
  });

  it('does not book twice when the link to the follow-up could not be saved', async () => {
    await openAsGuest();
    await type('followUp', '2026-03-10');
    const failing = failWrites('visits');
    await save();
    expect(alert()).toContain('Your notes are saved, but the follow-up date is not.');
    failing.mockRestore();
    await save();
    expect(alert()).toBeUndefined();
    expect(status()).toContain('Follow-up booked for');
    expect(followUps()).toHaveLength(1);
    expect(stored('visits')[0].followUpId).toBe(followUps()[0].id);
  });

  it('says that a booking stays in Plan when its date is cleared before it was linked', async () => {
    await openAsGuest();
    await type('followUp', '2026-03-10');
    const failing = failWrites('visits');
    await save();
    failing.mockRestore();
    await type('followUp', '');
    await save();
    expect(status()).toContain('stays in Plan');
    expect(followUps()).toHaveLength(1);
    await type('followUp', '2026-03-11');
    await save();
    expect(followUps()).toHaveLength(2);
  });

  it('does not call text saved that was typed while saving', async () => {
    let answer: (row: unknown) => void = () => undefined;
    api.fetchAppointments.mockResolvedValue([next]);
    api.createAppointment.mockReturnValue(new Promise((done) => { answer = done; }));
    await openSignedIn();
    await type('said', 'Rest');
    await type('followUp', '2026-03-01');
    await save();
    await type('said', 'Rest more');
    answer(booking('created', '2026-03-01'));
    await settle();
    expect(status()).toContain('Follow-up booked for Sun 1 Mar, 14:00. What you changed since is not saved yet.');
    await save();
    expect(status()).toBe('Visit notes saved.');
  });

  it('of an account can be written only once its notes have loaded', async () => {
    api.fetchAppointments.mockResolvedValue([next]);
    api.fetchVisits.mockRejectedValueOnce(new Error('offline'));
    await openSignedIn();
    expect(main()).toContain('Questions to ask: Could not load your data.');
    expect(control('said')).toBeNull();

    api.fetchVisits.mockResolvedValue([{ id: 'n', appointmentId: next.id, day: next.date, questions: [], said: 'Rest' }]);
    await press('Retry After the visit');
    expect(control('said').value).toBe('Rest');
  });

  it('keeps the notes when an account cannot book the follow-up', async () => {
    api.fetchAppointments.mockResolvedValue([next]);
    api.createAppointment.mockRejectedValue(new Error('offline'));
    await openSignedIn();
    await type('said', 'Rest more');
    await type('followUp', '2026-03-10');
    await save();
    expect(alert()).toContain('Your notes are saved, but the follow-up date is not.');
    expect(control('followUp').value).toBe('2026-03-10');
    expect(api.saveVisit.mock.calls.map(([, , change]) => change)).toEqual([{ said: 'Rest more' }]);
  });

  it.each([
    ['2026-02-08', 'Choose a day after the visit.'],
    ['0026-03-10', 'Enter all four digits of the year.'],
    ['2101-01-01', 'Choose a day before 2101.'],
  ])('refuses %s as the follow-up and saves nothing', async (day, message) => {
    await openAsGuest();
    await type('said', 'Rest more');
    await type('followUp', day);
    await save();
    expect(text('hs-after-visit .field-error')).toBe(message);
    expect(document.activeElement).toBe(control('followUp'));
    expect(stored('visits')).toEqual([]);
  });

  it('offers no follow-up for a cancelled visit', async () => {
    store('appointments', { ...next, status: 'cancelled' });
    await openAsGuest('/visits/next/2026-02-08');
    expect(summary()).toContain('This visit was cancelled.');
    expect(control('followUp')).toBeNull();
  });
});

describe('summary for the doctor', () => {
  let saved: Blob[];
  let names: string[];
  const about = () => text('#summary-about');
  const pdfText = async () => new TextDecoder('windows-1252').decode(await saved[0].arrayBuffer());
  const said = () => text('hs-download-summary [role="status"]');
  /** The first download also loads the code that makes the PDF, which is slow on a busy machine. */
  const download = async () => {
    await press('Download summary');
    await vi.waitFor(() => expect(said() ?? '').not.toContain('Making'), 20_000);
    await settle();
  };

  beforeEach(() => {
    saved = [];
    names = [];
    URL.createObjectURL = vi.fn((blob: Blob) => `blob:${saved.push(blob)}`);
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    store('appointments', earlier, next);
  });

  it('puts what the page shows into a file named after the visit, once', async () => {
    store('health_records', reading('w', 'weight', 72.4, '2026-01-20'), reading('old', 'weight', 99, '2025-05-01'));
    store('symptoms', symptom('h', 'Headache', 'mild', '2026-01-09'));
    store('medications', { id: 'm', name: 'Magnesium', time: '21:00', takenToday: false, ...STAMP });
    await openAsGuest();
    store('appointments', ...stored('appointments').map((row) => ({ ...row, title: 'Own title', notes: 'Own reminder' })));
    await openAsGuest();
    await ask('Still needed?');
    await type('said', 'Private note');
    await save();
    button('Download summary').click();
    await download();
    expect(names).toEqual(['visit-summary-2026-02-08.pdf']);
    const pdf = await pdfText();
    for (const part of ['72.4 kg', 'Headache', 'Magnesium', '1. Still needed?']) expect(pdf).toContain(part);
    expect(pdf).not.toContain('99 kg');
    expect(pdf).not.toContain('Private note');
    for (const own of ['Own title', 'Own reminder']) expect(pdf).not.toContain(own);
    expect(said()).toBe('Summary downloaded.');
  });

  it('warns about characters that cannot be shown', async () => {
    await openAsGuest();
    await ask('日?');
    await download();
    expect(said()).toContain('replaced with a question mark');
  });

  it('can be tried again after a failure', async () => {
    await openAsGuest();
    vi.mocked(URL.createObjectURL).mockImplementationOnce(() => { throw new Error('refused'); });
    await download();
    expect(alert()).toContain('Could not make the summary.');
    expect(said()).toBe('');
    await download();
    expect(alert()).toBeUndefined();
    expect(said()).toBe('Summary downloaded.');
  });

  it('waits for all data of an account, and makes nothing when some is missing', async () => {
    let answer: (rows: unknown[]) => void = () => undefined;
    api.fetchAppointments.mockResolvedValue([next]);
    api.fetchHealthRecords.mockReturnValueOnce(new Promise((done) => { answer = done; }));
    api.fetchMedications.mockRejectedValueOnce(new Error('offline'));
    await openSignedIn();
    expect(about()).toContain('could not be loaded');
    await press('Retry');
    expect(about()).toContain('once your data has loaded');
    expect(button('Download summary').getAttribute('aria-disabled')).toBe('true');
    await press('Download summary');
    expect(saved).toEqual([]);
    answer([]);
    await settle();
    expect(about()).toContain('go into a PDF');
    await download();
    expect(saved).toHaveLength(1);
  });
});

it('opens from the day in Plan', async () => {
  store('appointments', booking('today', '2026-01-31'));
  await openAsGuest('/plan');
  const link = page.querySelector<HTMLAnchorElement>('hs-day-panel a')!;
  expect(link.getAttribute('href')).toBe('/visits/today/2026-01-31');
  link.click();
  await settle();
  expect(summary()).toContain('Today');
});
