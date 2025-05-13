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

const MADE = new Date(2026, 0, 26, 7).toISOString();
const doctor = (id: string, change = {}) => ({
  id, name: 'Dr Rivera', specialty: 'Cardiology', phone: '+351 210 000 000', createdAt: MADE, updatedAt: MADE, ...change,
});
const medication = { id: 'm', name: 'Lisinopril', dosage: '10 mg', time: '08:00', takenToday: false, createdAt: MADE, updatedAt: MADE };

let fake: ReturnType<typeof fakeAuth>;
let api: ReturnType<typeof fakeApi>;
let fixture: ComponentFixture<App>;
let page: HTMLElement;

const fakeApi = () => ({
  ...emptyAccount(),
  updateMedication: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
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
  await TestBed.inject(Router).navigateByUrl('/care');
  await settle();
}

const store = (key: keyof typeof STORAGE_KEYS, rows: object[]) => localStorage.setItem(STORAGE_KEYS[key], JSON.stringify(rows));
const stored = (key: keyof typeof STORAGE_KEYS) => JSON.parse(localStorage.getItem(STORAGE_KEYS[key]) ?? '[]') as object[];

async function openAsGuest() {
  await open(null);
  await press('Continue without account');
}

const button = (name: string) =>
  [...page.querySelectorAll('button')].find((item) => (item.getAttribute('aria-label') ?? item.textContent)!.trim().startsWith(name))!;
async function press(name: string) {
  button(name).click();
  await settle();
}

const text = (selector: string) => page.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
const card = () => text('[aria-labelledby="emergency-card"]');
const checkups = () => text('[aria-labelledby="checkups"]');
const doctors = () => text('[aria-labelledby="doctors"]');
const field = (name: string) => page.querySelector<HTMLInputElement>(`form [name="${name}"]`)!;

async function fill(values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) field(name).value = value;
  page.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  await settle();
}

beforeEach(() => {
  localStorage.clear();
  fake = fakeAuth();
  api = fakeApi();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  page.remove();
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});

describe('the lists of an account', () => {
  const lists = [
    ['fetchMedications', 'Medications', 'refill', () => text('[aria-labelledby="refill"]'), 'No doses are being counted', { ...medication, name: 'Synthetic', pillCount: 5 }],
    ['fetchContacts', 'Doctors', 'doctors', doctors, 'No doctor added yet', { id: 'd', name: 'Dr Synthetic', specialty: 'General', phone: '000' }],
    ['fetchCheckups', 'Checkups', 'checkups', checkups, 'No checkup added yet', { id: 'c', name: 'Synthetic', everyMonths: 6 }],
    ['fetchEmergencyCard', 'Emergency card', 'emergency-card', card, 'Not added', { id: 'card', allergies: 'Synthetic' }],
  ] as const;

  it.each(lists)('of %s are never called empty while they load or after a failure', async (fetch, label, heading, block, none, row) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const pending = deferred<unknown[]>();
    api[fetch].mockReturnValueOnce(pending.promise).mockResolvedValue([row]);
    await open(fake.asClient);
    fake.emit('a');
    await settle();
    expect(block()).toContain('Loading…');
    expect(page.querySelector(`#${heading}`)!.closest('section')!.querySelector('hs-skeleton')).not.toBeNull();
    expect(block()).not.toContain(none);

    pending.reject(new Error('offline'));
    await settle();
    expect(block()).toContain(`${label}: Could not load your data.`);
    expect(block()).not.toContain(none);

    await press(`Retry ${label}`);
    expect(block()).toContain('Synthetic');
    expect(block()).not.toContain('in this browser');
    expect(document.activeElement?.id).toBe(heading);
  });
});

describe('emergency card', () => {
  it('lists the medications and saves what is typed', async () => {
    store('medications', [medication]);
    await openAsGuest();
    expect(card()).toContain('Allergies Not added');
    expect(card()).toContain('Medication Lisinopril 10 mg');

    await press('Edit card');
    await fill({ allergies: ' Penicillin ', bloodType: 'A positive', callName: 'Ana', callPhone: '912 000 000' });

    expect(card()).toContain('Allergies Penicillin');
    expect(card()).toContain('Blood type A positive');
    expect(page.querySelector('a[href="tel:912000000"]')).not.toBeNull();
    expect(card()).toContain('Card saved.');
    expect(stored('emergencyCard')).toEqual([expect.objectContaining({ allergies: 'Penicillin', callName: 'Ana' })]);
  });

  it('refuses a phone number without digits', async () => {
    await openAsGuest();
    await press('Edit card');

    await fill({ callPhone: 'ask Ana' });

    expect(text('hs-card-form')).toContain('Enter a phone number, or leave it empty.');
    expect(field('callPhone').getAttribute('aria-invalid')).toBe('true');
    expect(stored('emergencyCard')).toEqual([]);
  });

  it('shows an old phone without digits as text, and saves the other fields around it', async () => {
    store('emergencyCard', [{ id: 'card', callPhone: 'ask Ana', createdAt: MADE, updatedAt: MADE }]);
    await openAsGuest();
    expect(card()).toContain('ask Ana');
    expect(page.querySelector('[aria-labelledby="emergency-card"] a')).toBeNull();

    await press('Edit card');
    await fill({ allergies: 'Latex' });

    expect(stored('emergencyCard')).toEqual([expect.objectContaining({ allergies: 'Latex', callPhone: 'ask Ana' })]);
  });

  it('keeps the typed values when the save fails', async () => {
    await openAsGuest();
    await press('Edit card');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });

    await fill({ allergies: 'Penicillin' });

    expect(text('hs-card-form')).toContain('Could not save.');
    expect(field('allergies').value).toBe('Penicillin');
  });

  it('never reads as taking no medication while the list is not there', async () => {
    api.fetchMedications.mockRejectedValue(new Error('offline'));
    await open(fake.asClient);
    fake.emit('a');
    await settle();

    expect(card()).toContain('Medication Could not be loaded. See Meds.');
    expect(card()).not.toContain('None added');
    expect(button('Print card').getAttribute('aria-disabled')).toBe('true');
    expect(card()).toContain('Saved with your account.');
  });

  it('drops a half-typed card when the account changes', async () => {
    await open(fake.asClient);
    fake.emit('a');
    await settle();
    await press('Edit card');
    field('allergies').value = 'Penicillin';

    fake.emit('b');
    await settle();

    expect(page.querySelector('hs-card-form')).toBeNull();
    expect(card()).toContain('Allergies Not added');
  });

  it('shows a card saved in another tab', async () => {
    await openAsGuest();
    store('emergencyCard', [{ id: 'card', allergies: 'Latex', createdAt: MADE, updatedAt: MADE }]);

    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.emergencyCard, storageArea: localStorage }));
    await settle();

    expect(card()).toContain('Allergies Latex');
  });

  it('offers neither a form nor print for a card that cannot be read, and leaves it alone', async () => {
    localStorage.setItem(STORAGE_KEYS.emergencyCard, '{broken');
    await openAsGuest();

    expect(card()).toContain('could not be read');
    expect(button('Edit card')).toBeUndefined();
    expect(button('Print card')).toBeUndefined();
    expect(localStorage.getItem(STORAGE_KEYS.emergencyCard)).toBe('{broken');
  });
});

describe('doctors', () => {
  it('shows what the first version of the app saved, without rewriting it', async () => {
    store('doctorContacts', [doctor('d')]);
    const before = localStorage.getItem(STORAGE_KEYS.doctorContacts);
    await openAsGuest();

    expect(doctors()).toContain('Dr RiveraCardiology+351 210 000 000');
    expect(localStorage.getItem(STORAGE_KEYS.doctorContacts)).toBe(before);
  });

  it('dials the number without its extension', async () => {
    store('doctorContacts', [doctor('d', { phone: '+351 210 000 000 ext. 12' })]);
    await openAsGuest();

    expect(page.querySelector('[aria-labelledby="doctors"] a')?.getAttribute('href')).toBe('tel:+351210000000');
  });

  it('asks for a name, specialty and phone before adding', async () => {
    await openAsGuest();
    await press('New doctor');

    await fill({ name: '  ', email: 'nope' });

    for (const message of ['Enter the name.', 'Enter the specialty.', 'Enter a phone number.', 'Enter a full email']) {
      expect(text('hs-doctor-form')).toContain(message);
    }
    expect(stored('doctorContacts')).toEqual([]);

    await fill({ name: 'Dr Park', specialty: 'Dentist', phone: 'reception', email: '' });
    expect(text('hs-doctor-form')).toContain('Enter a phone number.');
    expect(stored('doctorContacts')).toEqual([]);

    await fill({ name: ' Dr Park ', specialty: 'Dentist', phone: '210', email: '' });
    expect(doctors()).toContain('Dr ParkDentist210');
    expect(stored('doctorContacts')[0]).not.toHaveProperty('email');
  });

  it('removes an optional detail that was cleared', async () => {
    store('doctorContacts', [doctor('d', { notes: 'Bring results' })]);
    await openAsGuest();
    await press('Edit Dr Rivera');

    await fill({ notes: '' });

    expect(stored('doctorContacts')[0]).not.toHaveProperty('notes');
    expect(stored('doctorContacts')[0]).toEqual(expect.objectContaining({ id: 'd', createdAt: MADE }));
  });

  it('saves only the edited field, so that a change from another tab is kept', async () => {
    store('doctorContacts', [doctor('d')]);
    await openAsGuest();
    await press('Edit Dr Rivera');
    store('doctorContacts', [doctor('d', { notes: 'Bring results' })]);

    await fill({ specialty: 'Surgery' });

    expect(stored('doctorContacts')[0]).toEqual(expect.objectContaining({ specialty: 'Surgery', notes: 'Bring results' }));
  });

  it('deletes only after being asked', async () => {
    store('doctorContacts', [doctor('d')]);
    await openAsGuest();

    await press('Delete Dr Rivera');
    expect(stored('doctorContacts')).toHaveLength(1);
    await press('Yes, delete');

    expect(stored('doctorContacts')).toEqual([]);
    expect(doctors()).toContain('No doctor added yet.');
  });
});

describe('refills', () => {
  const counted = (id: string, name: string, pillCount: number) => ({ ...medication, id, name, pillCount, fullCount: 60 });
  const refill = () => text('[aria-labelledby="refill"]');
  const others = () => text('[aria-labelledby="other-stock"]');

  it('leads with the medication that runs out first and lists the others', async () => {
    store('medications', [counted('a', 'Magnesium', 26), counted('b', 'Lisinopril', 9)]);
    await openAsGuest();

    expect(refill()).toContain('9Lisinopril doses leftLasts until');
    expect(others()).toContain('Magnesium, 10 mg26 doses left');
    expect(page.querySelector('[role="img"][aria-label="26 of 60 doses left"]')).not.toBeNull();
  });

  it('saves the count held after a refill, after refusing what is not one', async () => {
    store('medications', [counted('b', 'Lisinopril', 9)]);
    await openAsGuest();
    await press('Mark as refilled');

    await fill({ count: '' });
    expect(refill()).toContain('Enter a whole number from 0 to 9999.');
    expect(stored('medications')[0]).toMatchObject({ pillCount: 9 });

    await fill({ count: '90' });
    expect(refill()).toContain('90Lisinopril doses left');
    expect(refill()).toContain('Lisinopril refilled.');
    expect(stored('medications')[0]).toMatchObject({ pillCount: 90, fullCount: 90 });
  });

  it('points to Meds when nothing is counted', async () => {
    store('medications', [medication]);
    await openAsGuest();

    expect(refill()).toContain('No doses are being counted.');
    expect(page.querySelector('a[href="/meds"].pill')).not.toBeNull();
  });

  it('saves a refill with the account', async () => {
    api.fetchMedications.mockResolvedValue([counted('a', 'Magnesium', 26), counted('b', 'Lisinopril', 9)]);
    api.updateMedication.mockResolvedValue({ ...counted('b', 'Lisinopril', 90), fullCount: 90 });
    await open(fake.asClient);
    fake.emit('a');
    await settle();
    expect(others()).toContain('Magnesium, 10 mg26 doses left');

    await press('Mark as refilled');
    await fill({ count: '90' });
    expect(api.updateMedication.mock.calls).toEqual([['b', { pillCount: 90, fullCount: 90 }, undefined]]);
    expect(refill()).toContain('26Magnesium doses left');
    expect(refill()).toContain('Lisinopril refilled.');
    expect(others()).toContain('Lisinopril, 10 mg90 doses left');
    expect(stored('medications')).toEqual([]);
  });

  it('never says that nothing else is counted while the list is not there', async () => {
    const pending = deferred<unknown[]>();
    api.fetchMedications.mockReturnValueOnce(pending.promise);
    await open(fake.asClient);
    fake.emit('a');
    await settle();
    expect(others()).toContain('Loading…');
    expect(others()).not.toContain('No other medication');

    pending.reject(new Error('offline'));
    await settle();
    expect(others()).toContain('Your medications could not be shown.');
  });
});

describe('checkups', () => {
  const checkup = (id: string, name: string, change = {}) => ({ id, name, everyMonths: 12, createdAt: MADE, updatedAt: MADE, ...change });
  const booking = {
    id: 'a', doctorName: 'Dr Rivera', type: 'general', date: '2090-03-10', time: '09:00', status: 'scheduled',
    recurrence: 'none', createdAt: MADE, updatedAt: MADE,
  };
  it('puts what is overdue first and offers to book what is not booked', async () => {
    store('appointments', [booking]);
    store('checkups', [checkup('d', 'Dentist', { appointmentId: 'a' }), checkup('f', 'Flu vaccine', { lastDone: '2020-10-09' })]);
    await openAsGuest();

    expect(checkups()).toContain('Flu vaccineEvery year, last done on 9 Oct 2020Overdue');
    expect(checkups()).toMatch(/Overdue.*DentistEvery yearBooked, Fri 10 Mar 2090/);
    expect(page.querySelector('[aria-label="Book Flu vaccine"]')).not.toBeNull();
    expect(page.querySelector('[aria-label="Book Dentist"]')).toBeNull();
  });

  it('asks for a name and an interval before adding', async () => {
    await openAsGuest();
    await press('New checkup');

    await fill({ name: ' ', months: '61', lastDone: '2090-01-01' });
    for (const message of ['Enter the name.', 'Enter a whole number from 1 to 60.', 'Enter today or an earlier day.']) {
      expect(text('hs-checkup-form')).toContain(message);
    }
    expect(stored('checkups')).toEqual([]);

    await fill({ name: ' Eye test ', months: '24', lastDone: '' });
    expect(checkups()).toContain('Eye testEvery 2 yearsNot done yet');
    expect(stored('checkups')[0]).not.toHaveProperty('lastDone');
  });

  it('changes a checkup and keeps its booking', async () => {
    store('appointments', [booking]);
    store('checkups', [checkup('d', 'Dentist', { appointmentId: 'a', lastDone: '2025-02-03' })]);
    await openAsGuest();

    await press('Edit Dentist');
    await fill({ name: 'Hygienist' });

    expect(stored('checkups')).toEqual([
      expect.objectContaining({ id: 'd', name: 'Hygienist', everyMonths: 12, lastDone: '2025-02-03', appointmentId: 'a' }),
    ]);
    expect(checkups()).toContain('Changes saved.');
  });

  it('deletes only after being asked, and keeps the appointment booked for it', async () => {
    store('appointments', [booking]);
    store('checkups', [checkup('d', 'Dentist', { appointmentId: 'a' })]);
    await openAsGuest();

    await press('Delete Dentist');
    expect(stored('checkups')).toHaveLength(1);
    await press('Yes, delete Dentist');

    expect(stored('checkups')).toEqual([]);
    expect(stored('appointments')).toHaveLength(1);
    expect(checkups()).toContain('Checkup deleted.');
  });

  it('keeps a checkup that could not be deleted, and says so', async () => {
    store('checkups', [checkup('d', 'Dentist')]);
    await openAsGuest();
    await press('Delete Dentist');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });

    await press('Yes, delete Dentist');

    expect(button('Delete Dentist')).toBeDefined();
    expect(checkups()).toContain('Could not delete this checkup. Try again.');
  });

  it('records the day it was done and forgets the booking that led to it', async () => {
    store('appointments', [{ ...booking, date: '2026-02-03' }]);
    store('checkups', [checkup('d', 'Dentist', { appointmentId: 'a' })]);
    await openAsGuest();

    await press('Mark done Dentist');

    expect(stored('checkups')[0]).toMatchObject({ lastDone: '2026-02-03' });
    expect(stored('checkups')[0]).not.toHaveProperty('appointmentId');
    expect(checkups()).toContain('Dentist marked done.');
    // A held Enter must not press it again and record today instead.
    expect(document.activeElement?.id).toBe('checkups');
  });

  it('does not call a booked checkup overdue while appointments cannot be loaded', async () => {
    api.fetchAppointments.mockRejectedValue(new Error('offline'));
    const row = checkup('d', 'Dentist', { appointmentId: 'a', lastDone: '2020-01-01' });
    api.fetchCheckups.mockResolvedValue([row]);
    await open(fake.asClient);
    fake.emit('a');
    await settle();

    expect(checkups()).toContain('bookings may be missing');
    expect(checkups()).not.toContain('Overdue');
    expect(button('Mark done Dentist')).toBeUndefined();
    expect(page.querySelector('[aria-label="Book Dentist"]')).toBeNull();
  });

  it('books from Plan and links the appointment booked', async () => {
    store('checkups', [checkup('d', 'Dentist')]);
    await openAsGuest();

    page.querySelector<HTMLAnchorElement>('[aria-label="Book Dentist"]')!.click();
    await settle();
    expect(text('hs-appointment-form')).toContain('For your checkup: Dentist');
    field('doctor').value = 'Dr Rivera';
    field('doctor').dispatchEvent(new Event('input'));
    field('time').value = '10:30';
    field('time').dispatchEvent(new Event('input'));
    await fill({});

    const [booked] = stored('appointments') as { id: string }[];
    expect(stored('checkups')[0]).toMatchObject({ appointmentId: booked.id });
  });

  it('books only once when the checkup cannot be told', async () => {
    store('checkups', [checkup('d', 'Dentist')]);
    await openAsGuest();
    page.querySelector<HTMLAnchorElement>('[aria-label="Book Dentist"]')!.click();
    await settle();
    store('checkups', []);
    field('doctor').value = 'Dr Rivera';
    field('doctor').dispatchEvent(new Event('input'));
    field('time').value = '10:30';
    field('time').dispatchEvent(new Event('input'));

    await fill({});

    expect(stored('appointments')).toHaveLength(1);
    expect(page.querySelector('hs-appointment-form')).toBeNull();
    expect(page.textContent).toContain('your checkup could not be updated');
  });
});
