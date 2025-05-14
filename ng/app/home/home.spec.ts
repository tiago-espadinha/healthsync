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

const NOW = new Date(2026, 2, 10, 23, 59);

const stamp = (at: Date) => ({ createdAt: at.toISOString(), updatedAt: at.toISOString() });
const reading = (type: string, value: number, at = NOW, secondaryValue?: number) => ({
  id: `${type}-${at.getTime()}`, type, value, secondaryValue, unit: '', recordedAt: at.toISOString(), ...stamp(at),
});
const dose = (id: string, time: string, takenToday = false, at = NOW) => ({ id, name: id, time, takenToday, ...stamp(at) });
const visit = (id: string, date: string, time = '09:30') => ({
  id, doctorName: `Dr. ${id}`, type: 'dental', date, time, status: 'scheduled', recurrence: 'none', ...stamp(NOW),
});

let fake: ReturnType<typeof fakeAuth>;
let api: ReturnType<typeof fakeApi>;
let fixture: ComponentFixture<App>;
let page: HTMLElement;

function fakeApi() {
  return {
    ...emptyAccount(),
    updateMedicationTaken: vi.fn<(...args: string[]) => Promise<unknown>>(async (id) => ({ ...dose(id, '08:00'), takenToday: undefined })),
  };
}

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
  // Focus only works on elements in the document.
  document.body.append(page);
  await TestBed.inject(Router).navigateByUrl('/');
  await settle();
}

async function openAsGuest(rows: Record<string, object[]> = {}) {
  for (const [key, value] of Object.entries(rows)) localStorage.setItem(`healthsync_${key}`, JSON.stringify(value));
  await open(null);
  button('Continue without account').click();
  await settle();
}

async function openSignedIn() {
  await open(fake.asClient);
  fake.emit('a');
  await settle();
}

async function setTime(time: Date) {
  vi.setSystemTime(time);
  document.dispatchEvent(new Event('visibilitychange'));
  await settle();
}

const button = (name: string) =>
  [...page.querySelectorAll('button')].find((item) => (item.getAttribute('aria-label') ?? item.textContent)!.trim() === name)!;
const block = (label: string) => [...page.querySelectorAll('hs-topic')].find((item) => item.querySelector('h2')!.textContent === label)!;
const text = (label: string) => block(label).textContent!.replace(/\s+/g, ' ');
const boxes = () => [...page.querySelectorAll<HTMLInputElement>('hs-doses input')];

beforeEach(() => {
  localStorage.clear();
  fake = fakeAuth();
  api = fakeApi();
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  page.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the blocks', () => {
  it('say what is missing for a new user, and link to the form', async () => {
    await openAsGuest();
    expect(text('Weight')).toContain('No weight logged yet.');
    expect(text('Next appointment')).toContain('Nothing booked.');
    expect(text('Sleep')).toContain('No sleep logged in the last 7 days.');
    expect(text('Blood pressure')).toContain('No blood pressure logged yet.');
    expect(text("Today's meds")).toContain('No medication added yet.');
    expect(text('Coming up')).toContain('Nothing planned.');
    expect(block('Weight').querySelector('a')!.getAttribute('href')).toBe('/track#log');
  });

  it('lead from an empty checklist to Meds, which does not link to itself', async () => {
    await openAsGuest();
    const link = block("Today's meds").querySelector('a')!;
    expect(link.textContent).toBe('Add medication');
    link.click();
    await settle();
    expect(TestBed.inject(Router).url).toBe('/meds');
    expect(block("Today's checklist").querySelector('a')).toBeNull();
  });

  it('open the form on the metric of the block', async () => {
    await openAsGuest();
    block('Sleep').querySelector('a')!.click();
    await settle();
    expect(page.querySelector<HTMLSelectElement>('form [name="type"]')!.value).toBe('sleep');
  });

  it('lead with the latest values', async () => {
    const health_records = [
      reading('weight', 72.4),
      reading('blood_pressure', 118, NOW, 76),
      reading('sleep', 7 + 1 / 3, new Date(2026, 2, 9, 7)),
      reading('weight', 74.8, new Date(2026, 1, 10)),
    ];
    const appointments = ['2026-03-12', '2026-03-13', '2026-03-14', '2026-03-15'].map((date, index) => visit(`${index}`, date));
    await openAsGuest({ health_records, appointments });
    expect(text('Weight')).toMatch(/Down 2.4 kg in 4 weeks.*72.4 kg/);
    expect(block('Weight').querySelector('svg')!.getAttribute('aria-label')).toContain('74.8 kg to 72.4 kg');
    expect(text('Next appointment')).toMatch(/2 days to go.*Dental.*Dr. 0.*Thu 12 Mar, 09:30/);
    expect(text('Sleep')).toMatch(/7 h 20 m.*Mon 9 Mar.*Week average 7 h 20 m/);
    expect(text('Blood pressure')).toMatch(/118\/76.*Normal: you/);
    expect(block('Coming up').querySelectorAll('li')).toHaveLength(3);
  });

  it('shows one weight without a chart, and a blood pressure without its second value', async () => {
    await openAsGuest({ health_records: [reading('weight', 70), reading('blood_pressure', 118)] });
    expect(block('Weight').querySelector('svg, .trend')).toBeNull();
    expect(text('Blood pressure')).toContain('118/?');
    expect(block('Blood pressure').querySelector('.meter')).toBeNull();
  });

  it('name an appointment by its title, and leave its note to Plan', async () => {
    await openAsGuest({ appointments: [{ ...visit('a', '2026-03-12'), title: 'Eye test', notes: 'Bring glasses' }] });
    expect(text('Next appointment')).toContain('Eye test');
    expect(text('Next appointment')).not.toContain('Dental');
    expect(text('Coming up')).toContain('Eye test, Dr.');
    expect(page.textContent).not.toContain('Bring glasses');
  });

  it('count down to the next date of a series that began in the past', async () => {
    await openAsGuest({ appointments: [{ ...visit('a', '2026-01-07'), recurrence: 'weekly' }] });
    expect(text('Next appointment')).toMatch(/1 day to go.*Wed 11 Mar, 09:30/);
    expect(block('Coming up').querySelectorAll('li')).toHaveLength(1);
    await setTime(new Date(2026, 2, 11, 9, 31));
    expect(text('Next appointment')).toMatch(/7 days to go.*Wed 18 Mar, 09:30/);
  });

  it('follow the day while the app stays open', async () => {
    await openAsGuest({
      health_records: [reading('sleep', 8, new Date(2026, 2, 4, 8))],
      medications: [dose('Iron', '08:00', true)],
      appointments: [visit('a', '2026-03-11', '00:30')],
    });
    expect(text('Next appointment')).toContain('1 day to go');
    expect(boxes()[0].checked).toBe(true);
    expect(text('Sleep')).toContain('8 h');

    await setTime(new Date(2026, 2, 11, 0, 1));
    expect(text('Next appointment')).toContain('Today');
    expect(boxes()[0].checked).toBe(false);
    expect(text("Today's meds")).toContain('0 of 1 taken');
    expect(text('Sleep')).toContain('No sleep logged');

    await setTime(new Date(2026, 2, 11, 0, 31));
    expect(text('Next appointment')).toContain('Nothing booked.');
  });
});

describe('one source failing', () => {
  it('leaves the others alone, and Retry returns the focus to its block', async () => {
    api.fetchMedications.mockResolvedValue([dose('Iron', '08:00')]);
    api.fetchAppointments.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
    await openSignedIn();
    expect(text('Next appointment')).toContain('Could not load your data.');
    expect(text('Coming up')).toContain('Could not load your data.');
    expect(boxes()).toHaveLength(1);
    expect(text('Weight')).toContain('No weight logged yet.');

    const retry = button('Retry Next appointment');
    retry.focus();
    retry.click();
    await settle();
    expect(document.activeElement).toBe(retry);

    api.fetchAppointments.mockResolvedValueOnce([visit('a', '2026-03-12')]);
    retry.click();
    await settle();
    expect(text('Next appointment')).toContain('2 days to go');
    expect(document.activeElement).toBe(block('Next appointment').querySelector('h2'));
  });

  it('says it is loading, not that there is nothing', async () => {
    const pending = deferred<unknown[]>();
    api.fetchHealthRecords.mockReturnValueOnce(pending.promise);
    await openSignedIn();
    expect(text('Weight')).toContain('Loading…');
    expect(text('Weight')).not.toContain('No weight');
    expect(block('Weight').querySelector('hs-skeleton')?.getAttribute('aria-hidden')).toBe('true');
    pending.resolve([reading('weight', 70)]);
    await settle();
    expect(text('Weight')).toContain('70 kg');
    expect(block('Weight').querySelector('hs-skeleton')).toBeNull();
  });

  it('offers no retry for unreadable data on this device', async () => {
    localStorage.setItem('healthsync_medications', '{broken');
    await openAsGuest();
    expect(text("Today's meds")).toContain('could not be read');
    expect(button("Retry Today's meds")).toBeUndefined();
  });
});

describe("today's meds", () => {
  it('lists doses by time and stores a tick for today', async () => {
    const yesterday = new Date(2026, 2, 9, 9);
    await openAsGuest({ medications: [dose('Late', '21:30'), dose('Early', '08:00:00', true, yesterday)] });
    expect([...page.querySelectorAll('hs-doses label')].map((row) => row.textContent!.replace(/\s+/g, ' ').trim())).toEqual([
      'Early 08:00',
      'Late 21:30',
    ]);
    // Ticked yesterday, which no longer counts.
    expect(boxes()[0].checked).toBe(false);
    boxes()[0].click();
    await settle();
    expect(text("Today's meds")).toContain('1 of 2 taken');
    const stored = JSON.parse(localStorage.getItem('healthsync_medications')!);
    expect(stored[1]).toMatchObject({ takenToday: true, updatedAt: NOW.toISOString() });
  });

  it.each([
    ['the 4-hour limit', '23:58', new Date(2026, 2, 11, 3, 57, 50), new Date(2026, 2, 11, 3, 58, 10), '2026-03-10'],
    ['10 minutes before a dose after midnight', '00:05', new Date(2026, 2, 10, 23, 54, 50), new Date(2026, 2, 10, 23, 55, 10), '2026-03-10'],
  ])('stores the dose shown when a tick comes just after %s', async (_, time, shown, ticked, day) => {
    await openAsGuest({ medications: [{ ...dose('Iron', time), pillCount: 20 }] });
    const stored = () => JSON.parse(localStorage.getItem('healthsync_medications')!)[0];
    await setTime(shown);

    vi.setSystemTime(ticked);
    boxes()[0].click();
    await settle();

    // `takenToday` is about the next dose, which is current by now and still open.
    expect(stored()).toMatchObject({ takenToday: false, takenDays: [{ day, pill: true }], pillCount: 19 });
    expect(boxes()[0].checked).toBe(true);
    await setTime(new Date(ticked.getTime() + 30_000));
    expect(boxes()[0].checked).toBe(false);
  });

  it('unticks the dose shown, not the next one', async () => {
    await openAsGuest({ medications: [{ ...dose('Iron', '23:58'), pillCount: 20 }] });
    await setTime(new Date(2026, 2, 11, 3, 57, 50));
    boxes()[0].click();
    await settle();

    vi.setSystemTime(new Date(2026, 2, 11, 3, 58, 10));
    boxes()[0].click();
    await settle();

    const stored = JSON.parse(localStorage.getItem('healthsync_medications')!)[0];
    expect(stored).toMatchObject({ takenToday: false, takenDays: [], pillCount: 20 });
  });

  it('ignores a second press while saving, and resets the box when it fails', async () => {
    const pending = deferred<unknown>();
    api.fetchMedications.mockResolvedValue([dose('Iron', '08:00')]);
    api.updateMedicationTaken.mockReturnValueOnce(pending.promise);
    await openSignedIn();
    boxes()[0].focus();
    boxes()[0].click();
    await settle();
    expect(boxes()[0].getAttribute('aria-disabled')).toBe('true');
    boxes()[0].click();
    expect(boxes()[0].checked).toBe(true);
    expect(api.updateMedicationTaken.mock.calls).toEqual([['Iron', '2026-03-10', true, undefined]]);

    pending.reject(new Error('offline'));
    await settle();
    expect(boxes()[0].checked).toBe(false);
    expect(document.activeElement).toBe(boxes()[0]);
    expect(page.querySelector('hs-doses [role="alert"]')!.textContent).toContain('Could not save Iron');

    boxes()[0].click();
    await settle();
    expect(text("Today's meds")).toContain('1 of 1 taken');
    expect(page.querySelector('hs-doses [role="alert"]')).toBeNull();
  });
});
