import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { STORAGE_KEYS } from '../../../src/services/storage';
import { App } from '../app';
import { routes } from '../app.routes';
import { DATA_API } from '../data/account-data';
import { AUTH_CLIENT } from '../data/auth';
import type { DataApi } from '../data/collections';
import { fakeAuth } from '../data/fake-auth';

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
  fetchHealthRecords: vi.fn(async () => []),
  fetchAppointments: vi.fn(async () => []),
  fetchMedications: vi.fn(async (): Promise<unknown[]> => []),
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
    expect(page.querySelector('a[href="tel:912 000 000"]')).not.toBeNull();
    expect(card()).toContain('Card saved.');
    expect(stored('emergencyCard')).toEqual([expect.objectContaining({ allergies: 'Penicillin', callName: 'Ana' })]);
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
    expect(card()).toContain('kept in this browser only');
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
  it('shows what the React app saved, without rewriting it', async () => {
    store('doctorContacts', [doctor('d')]);
    const before = localStorage.getItem(STORAGE_KEYS.doctorContacts);
    await openAsGuest();

    expect(doctors()).toContain('Dr RiveraCardiology+351 210 000 000');
    expect(localStorage.getItem(STORAGE_KEYS.doctorContacts)).toBe(before);
  });

  it('asks for a name, specialty and phone before adding', async () => {
    await openAsGuest();
    await press('New doctor');

    await fill({ name: '  ', email: 'nope' });

    for (const message of ['Enter the name.', 'Enter the specialty.', 'Enter a phone number.', 'Enter a full email']) {
      expect(text('hs-doctor-form')).toContain(message);
    }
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

  it('tells an account that doses are not counted', async () => {
    await open(fake.asClient);
    fake.emit('a');
    await settle();

    expect(refill()).toContain('Refills are not available with an account yet.');
    expect(others()).toContain('Stock is not counted with an account yet.');
  });
});
