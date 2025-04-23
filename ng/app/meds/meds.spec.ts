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

const KEY = 'healthsync_medications';
/** A Saturday. */
const NOW = new Date(2026, 0, 31, 12, 0);

const pill = (id: string, time: string, change = {}) => ({
  id, name: id, time, takenToday: false,
  createdAt: new Date(2026, 0, 31, 7).toISOString(), updatedAt: new Date(2026, 0, 31, 7).toISOString(), ...change,
});

/** What the server sends for a change: the medication without the days taken. */
const answer = (id: string, change = {}) => pill(id, '08:00:00', { takenToday: undefined, ...change });

let fake: ReturnType<typeof fakeAuth>;
let api: ReturnType<typeof fakeApi>;
let fixture: ComponentFixture<App>;
let page: HTMLElement;

function fakeApi() {
  return {
    ...emptyAccount(),
    createMedication: vi.fn(async (_user: string, name: string, time: string, dosage?: string): Promise<unknown> => pill('created', time, { name, dosage })),
    updateMedication: vi.fn(async (id: string, change: object): Promise<unknown> => pill(id, '08:00', change)),
    updateMedicationTaken: vi.fn(async (id: string): Promise<unknown> => answer(id)),
    deleteMedication: vi.fn(async (): Promise<void> => undefined),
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
  document.body.append(page);
  await TestBed.inject(Router).navigateByUrl('/meds');
  await settle();
}

async function openAsGuest(...rows: object[]) {
  if (rows.length > 0) localStorage.setItem(KEY, JSON.stringify(rows));
  await open(null);
  await press('Continue without account');
}

async function openSignedIn(...rows: object[]) {
  api.fetchMedications.mockResolvedValue(rows);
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
const today = () => text('[aria-labelledby="doses-today"]');
const checklist = () => text('hs-doses');
const week = () => text('hs-dose-week');
const schedule = () => text('[aria-labelledby="schedule"]');
const reminders = () => text('hs-reminder-settings');
const boxes = () => [...page.querySelectorAll<HTMLInputElement>('hs-doses input')];
const setting = (name: string) => page.querySelector<HTMLInputElement>(`hs-reminder-settings [name="${name}"]`)!;
const form = () => page.querySelector('form')!;
const input = (name: string) => form().querySelector<HTMLInputElement>(`[name="${name}"]`)!;
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? '[]') as Record<string, unknown>[];

async function fill(values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) {
    input(name).value = value;
    input(name).dispatchEvent(new Event('input', { bubbles: true }));
  }
  await settle();
}

async function submit() {
  form().dispatchEvent(new Event('submit', { cancelable: true }));
  await settle();
}

async function click(box: HTMLInputElement) {
  box.click();
  await settle();
}

const failWrites = () =>
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('quota');
  });

/** A browser with this answer to a request for permission. */
function stubNotifications(permission: NotificationPermission, answer: NotificationPermission = permission) {
  const stub = Object.assign(vi.fn(), {
    permission,
    requestPermission: vi.fn(async () => (stub.permission = answer)),
  });
  vi.stubGlobal('Notification', stub);
  return stub;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  localStorage.clear();
  fake = fakeAuth();
  api = fakeApi();
  stubNotifications('default');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  page.remove();
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('doses today', () => {
  it('counts what was taken and names the earliest dose left', async () => {
    await openAsGuest(pill('Night', '21:30', { dosage: '200 mg' }), pill('Morning', '08:00:00'), pill('Noon', '13:00'));
    expect(today()).toContain('0 of 3 taken so far');
    expect(today()).toContain('Next: MorningWas due today at 08:00');
    expect(checklist()).toMatch(/Morning Was due today 08:00.*Noon Due today 13:00.*Night, 200 mg Due tonight 21:30/);

    await click(boxes()[0]);
    expect(today()).toContain('1 of 3 taken so far');
    expect(today()).toContain('Next: NoonToday at 13:00');
    await click(boxes()[1]);
    expect(today()).toContain('Next: Night, 200 mgTonight at 21:30');
    await click(boxes()[2]);
    expect(today()).toContain('All taken for today.');
  });

  it('puts a late dose of the day before first', async () => {
    vi.setSystemTime(new Date(2026, 1, 1, 0, 1));
    await openAsGuest(pill('Morning', '08:00'), pill('Late', '23:58'));
    expect(today()).toContain('Next: LateWas due yesterday at 23:58');
    await click(boxes()[1]);
    expect(stored()[1]['takenDays']).toEqual([{ day: '2026-01-31', pill: false }]);
  });

  it('says when the reminder comes, only if one will', async () => {
    stubNotifications('granted');
    await openAsGuest(pill('Night', '21:30'));
    expect(today()).not.toContain('reminder');
    await click(setting('notifications'));
    expect(today()).toContain('Tonight at 21:30, reminder at 21:30');
    await click(setting('early'));
    expect(today()).toContain('Tonight at 21:30, reminder at 21:20');
  });
});

describe('stock', () => {
  it('takes a pill for a tick, gives it back, and warns at 10', async () => {
    await openAsGuest(pill('Iron', '08:00', { pillCount: 11 }));
    expect(schedule()).toContain('Daily 08:00, 11 left');
    expect(schedule()).not.toContain('refill soon');

    await click(boxes()[0]);
    expect(schedule()).toContain('10 left, refill soon');
    await click(setting('refill'));
    expect(schedule()).toContain('10 left');
    expect(schedule()).not.toContain('refill soon');
    await click(boxes()[0]);
    expect(schedule()).toContain('11 left');
  });
});

describe('this week', () => {
  it('shows each day in words and adds up what was due', async () => {
    const createdAt = new Date(2026, 0, 28, 7).toISOString();
    const takenDays = [{ day: '2026-01-28', pill: false }, { day: '2026-01-30', pill: false }];
    await openAsGuest(pill('Iron', '21:00', { createdAt, takenDays }));
    expect(week()).toContain('2 of 3 doses taken');
    expect(week()).toContain('A dot is before you added it.');
    expect(page.querySelector('hs-dose-week [role="img"]')!.getAttribute('aria-label')).toBe(
      'Iron: taken 2 of 3 days, missed Thursday, still due today',
    );
    expect([...page.querySelectorAll('hs-dose-week [role="img"] span')].map((day) => day.className)).toEqual([
      'none', 'none', 'none', 'taken', 'missed', 'taken', 'due',
    ]);
    expect(text('hs-dose-week .letters')?.replace(/\s/g, '')).toBe('SMTWTFS');
  });

  it("names the day of last night's dose while it can still be ticked", async () => {
    vi.setSystemTime(new Date(2026, 0, 31, 0, 30));
    const createdAt = new Date(2026, 0, 30, 7).toISOString();
    await openAsGuest(pill('Iron', '23:58', { createdAt }));
    expect(page.querySelector('hs-dose-week [role="img"]')!.getAttribute('aria-label')).toBe('Iron: still due Friday and today');
  });

  it('tells rows of the same medication apart by their time', async () => {
    await openAsGuest(pill('a', '08:00', { name: 'Iron' }), pill('b', '20:00', { name: 'Iron' }));
    expect([...page.querySelectorAll('hs-dose-week .name')].map((name) => name.textContent)).toEqual(['Iron 08:00', 'Iron 20:00']);
  });
});

describe('the form', () => {
  it('adds a medication from the empty screen', async () => {
    await openAsGuest();
    for (const block of [today, checklist, schedule]) expect(block()).toContain('No medication added yet.');
    expect(week()).toContain('Your week shows here once you add a medication.');

    await press('New medication');
    expect(document.activeElement?.id).toBe('medication');
    await fill({ name: ' Iron ', dosage: ' 10 mg ', time: '21:30', pillCount: '30' });
    await submit();

    expect(stored()).toMatchObject([{ name: 'Iron', dosage: '10 mg', time: '21:30', pillCount: 30, takenToday: false }]);
    expect(schedule()).toContain('Medication added.');
    expect(form()).toBeNull();
    expect(document.activeElement?.id).toBe('schedule');
  });

  it('says what is wrong and keeps what was typed', async () => {
    await openAsGuest();
    await press('New medication');
    await fill({ name: ' ', pillCount: '2.5' });
    await submit();
    expect(text('form')).toContain('Enter the name of the medication.');
    expect(text('form')).toContain('Enter a full time.');
    expect(text('form')).toContain('Enter a whole number from 0 to 9999');
    expect(document.activeElement).toBe(input('name'));

    await fill({ name: 'Iron', time: '08:00', pillCount: '' });
    failWrites();
    await submit();
    expect(text('form [role="alert"]')).toContain('Could not save.');
    expect(input('name').value).toBe('Iron');
    expect(stored()).toEqual([]);
  });

  it('leaves the pill count alone unless it was edited', async () => {
    await openAsGuest(pill('Iron', '08:00', { pillCount: 20 }));
    await press('Edit Iron');
    await click(boxes()[0]);
    await fill({ name: 'Zinc' });
    await submit();
    expect(stored()[0]).toMatchObject({ name: 'Zinc', pillCount: 19 });
    expect(schedule()).toContain('Changes saved.');
    expect(document.activeElement?.id).toBe('edit-Iron');

    await press('Edit Zinc');
    await fill({ pillCount: '' });
    await submit();
    expect(stored()[0]['pillCount']).toBeUndefined();
  });

  it('asks before it deletes', async () => {
    await openAsGuest(pill('Iron', '08:00'), pill('Zinc', '09:00'));
    await press('Edit Iron');
    await press('Delete medication');
    expect(document.activeElement?.id).toBe('keep-medication');
    await press('Keep');
    expect(document.activeElement?.id).toBe('delete-medication');
    await press('Delete medication');
    button('Yes, delete').dispatchEvent(new MouseEvent('click', { detail: 2 }));
    await settle();
    expect(stored()).toHaveLength(2);

    await press('Yes, delete');
    expect(stored().map(({ id }) => id)).toEqual(['Zinc']);
    expect(schedule()).toContain('Medication deleted.');
    expect(form()).toBeNull();
  });

  it('keeps the medication when it cannot be deleted', async () => {
    await openAsGuest(pill('Iron', '08:00'));
    await press('Edit Iron');
    await press('Delete medication');
    failWrites();
    await press('Yes, delete');
    expect(text('form [role="alert"]')).toContain('Could not delete');
    expect(stored()).toHaveLength(1);
  });

  it('explains when another tab deleted the medication', async () => {
    await openAsGuest(pill('Iron', '08:00'));
    await press('Edit Iron');
    localStorage.setItem(KEY, '[]');
    await submit();
    expect(text('form [role="alert"]')).toContain('deleted in another tab');
  });
});

describe('with an account', () => {
  it('counts the pills, shows the week and warns to refill', async () => {
    const early = new Date(2026, 0, 28, 7).toISOString();
    const takenDays = [{ day: '2026-01-29', pill: true }];
    await openSignedIn(answer('Iron', { pillCount: 11, takenDays, createdAt: early, updatedAt: early }));
    expect(week()).toContain('1 of 3 doses taken');
    expect(schedule()).toContain('Daily 08:00, 11 left');
    expect(setting('refill').disabled).toBe(false);

    api.updateMedicationTaken.mockResolvedValueOnce(answer('Iron', { pillCount: 10, createdAt: early }));
    await click(boxes()[0]);
    expect(week()).toContain('2 of 4 doses taken');
    expect(schedule()).toContain('10 left, refill soon');

    await press('New medication');
    await fill({ name: 'Zinc', time: '09:00', pillCount: '30' });
    await submit();
    expect(api.createMedication.mock.calls).toEqual([['a', 'Zinc', '09:00', undefined, 30]]);
    expect(schedule()).toContain('Zinc');
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('never saves an edit and a tick at the same time', async () => {
    await openSignedIn(pill('Iron', '08:00:00'));
    const tick = deferred<unknown>();
    api.updateMedicationTaken.mockReturnValueOnce(tick.promise);
    await press('Edit Iron');
    await click(boxes()[0]);
    expect(button('Save changes').getAttribute('aria-disabled')).toBe('true');
    await submit();
    expect(api.updateMedication).not.toHaveBeenCalled();
    tick.resolve(answer('Iron'));
    await settle();

    const edit = deferred<unknown>();
    api.updateMedication.mockReturnValueOnce(edit.promise);
    await submit();
    expect(boxes()[0].getAttribute('aria-disabled')).toBe('true');
    await click(boxes()[0]);
    expect(api.updateMedicationTaken).toHaveBeenCalledTimes(1);
    expect(boxes()[0].checked).toBe(true);
    edit.resolve(answer('Iron'));
    await settle();
    expect(boxes()[0].checked).toBe(true);
    expect(boxes()[0].getAttribute('aria-disabled')).toBeNull();
    expect(form()).toBeNull();
  });

  it('offers a retry when the medications could not be loaded', async () => {
    api.fetchMedications.mockRejectedValueOnce(new Error('offline'));
    await open(fake.asClient);
    fake.emit('a');
    await settle();
    expect(checklist()).toContain('Could not load your data.');
    for (const block of [today, week, schedule]) expect(block()).toContain('Your medications could not be shown.');
    expect(page.querySelector('hs-skeleton')).toBeNull();
    api.fetchMedications.mockResolvedValue([pill('Iron', '08:00')]);
    await press("Retry Today's checklist");
    expect(today()).toContain('0 of 1');
  });

  it('says that it is loading', async () => {
    api.fetchMedications.mockReturnValue(deferred<unknown[]>().promise);
    await open(fake.asClient);
    fake.emit('a');
    await settle();
    for (const block of [today, week, schedule]) expect(block()).toContain('Loading your medications…');
    // Doses today, the checklist and the schedule.
    expect(page.querySelectorAll('hs-skeleton[aria-hidden="true"]')).toHaveLength(3);
  });
});

it('changes nothing when the saved medications are unreadable', async () => {
  localStorage.setItem(KEY, '{broken');
  await openAsGuest();
  expect(checklist()).toContain('could not be read');
  for (const block of [today, week, schedule]) expect(block()).toContain('Your medications could not be shown.');
  expect(button('New medication')).toBeUndefined();
});

describe('reminder switches', () => {
  it('asks the browser, and turns on once it allows', async () => {
    const browser = stubNotifications('default', 'granted');
    await openAsGuest();
    expect(setting('early').disabled).toBe(true);
    await click(setting('notifications'));
    expect(browser.requestPermission).toHaveBeenCalledTimes(1);
    expect(setting('notifications').checked).toBe(true);
    expect(localStorage.getItem('healthsync_reminders_enabled')).toBe('true');
    expect(setting('early').disabled).toBe(false);

    await click(setting('notifications'));
    expect(localStorage.getItem('healthsync_reminders_enabled')).toBe('false');
    expect(setting('nudge').disabled).toBe(true);
  });

  it('stays off when the question is closed without an answer', async () => {
    await openAsGuest();
    await click(setting('notifications'));
    expect(setting('notifications').checked).toBe(false);
    expect(localStorage.getItem('healthsync_reminders_enabled')).toBeNull();
    expect(reminders()).toContain('has not allowed notifications yet');
  });

  it('explains blocked notifications, also when they were switched on before', async () => {
    localStorage.setItem('healthsync_reminders_enabled', 'true');
    const browser = stubNotifications('denied');
    await openAsGuest();
    expect(setting('notifications').checked).toBe(false);
    expect(setting('notifications').disabled).toBe(true);
    expect(reminders()).toContain('Notifications are blocked.');

    browser.permission = 'granted';
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(setting('notifications').checked).toBe(true);
    expect(reminders()).toContain('only arrive while HealthSync is open');
  });

  it('explains a browser without notifications', async () => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(window, 'Notification');
    await openAsGuest();
    expect(reminders()).toContain('This browser cannot show notifications.');
    expect(setting('notifications').disabled).toBe(true);
  });

  it('says when the browser refused a reminder it had allowed', async () => {
    localStorage.setItem('healthsync_reminders_enabled', 'true');
    stubNotifications('granted').mockImplementation(() => {
      throw new TypeError('Illegal constructor');
    });
    await openAsGuest(pill('Iron', '12:00'));
    expect(reminders()).toContain('refused the last reminder');
  });
});
