import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import type { DeviceRows } from '../../../src/services/importService';
import { App } from '../app';
import { routes } from '../app.routes';
import { DATA_API } from '../data/account-data';
import { AUTH_CLIENT } from '../data/auth';
import type { DataApi } from '../data/collections';
import { deferred, fakeAuth } from '../data/fake-auth';
import { emptyAccount } from '../data/fake-data';

const KEY = 'healthsync_symptoms';
const stamp = { createdAt: '2026-01-01T12:00:00Z', updatedAt: '2026-01-01T12:00:00Z' };

let fake: ReturnType<typeof fakeAuth>;
let importDeviceRows: ReturnType<typeof fakeImport>;
let fixture: ComponentFixture<App>;
let page: HTMLElement;

const fakeImport = () => vi.fn(async (_user: string, _owner: string, rows: DeviceRows) => Object.values(rows).flat().length);

const seed = (...ids: string[]) =>
  localStorage.setItem(KEY, JSON.stringify(ids.map((id) => ({ id, name: id, severity: 'mild', recordedAt: stamp.createdAt, ...stamp }))));

async function settle() {
  await new Promise((done) => setTimeout(done));
  await fixture.whenStable();
}

async function open(account: string | null = 'a') {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      { provide: AUTH_CLIENT, useValue: fake.asClient },
      { provide: DATA_API, useValue: { ...emptyAccount(), importDeviceRows } as unknown as DataApi },
    ],
  });
  fixture = TestBed.createComponent(App);
  page = fixture.nativeElement;
  // Focus only works on elements in the document.
  document.body.append(page);
  await TestBed.inject(Router).navigateByUrl('/');
  fake.emit(account);
  await settle();
}

async function go(url: string) {
  await TestBed.inject(Router).navigateByUrl(url);
  await settle();
}

const offer = () => page.querySelector('hs-device-import section');
const status = () => page.querySelector('hs-device-import [role="status"]')!.textContent;
const button = (name: string) => [...page.querySelectorAll('button')].find((item) => item.textContent!.trim() === name)!;

async function press(name: string) {
  button(name).focus();
  button(name).click();
  await settle();
}

beforeEach(() => {
  localStorage.clear();
  fake = fakeAuth();
  importDeviceRows = fakeImport();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  page.remove();
  vi.restoreAllMocks();
});

it('offers nothing without entries, or to a guest', async () => {
  await open();
  expect(offer()).toBeNull();
  expect(status()).toBe('');

  seed('x');
  fake.emit(null);
  await settle();
  button('Continue without account').click();
  await settle();
  expect(page.querySelector('hs-home')).not.toBeNull();
  expect(offer()).toBeNull();
});

it('names the account and the number of entries, and what the account keeps', async () => {
  seed('x', 'y');
  await open();
  const text = offer()!.textContent!.replace(/\s+/g, ' ');
  expect(text).toContain('Move 2 entries to your account?');
  expect(text).toContain('(a@example.test). Import them only if they are yours.');
  expect(text).toContain('Your account keeps its own targets');
});

it('runs once, stays focusable meanwhile, and reports how many entries moved', async () => {
  seed('x');
  await open();
  const answer = deferred<number>();
  importDeviceRows.mockReturnValueOnce(answer.promise);
  await press('Import 1 entry');
  const running = button('Importing…');
  expect(running.getAttribute('aria-disabled')).toBe('true');
  expect(button('Not now').getAttribute('aria-disabled')).toBe('true');
  expect(running.disabled).toBe(false);
  expect(document.activeElement).toBe(running);
  expect(status()).toBe('Importing…');
  running.click();
  button('Not now').click();
  await settle();
  expect(offer()).not.toBeNull();

  answer.resolve(0);
  await settle();
  expect(importDeviceRows).toHaveBeenCalledTimes(2);
  expect(offer()).toBeNull();
  expect(status()).toBe('1 entry moved to your account.');
  expect(document.activeElement?.id).toBe('main');

  await go('/track');
  await go('/');
  expect(status()).toBe('');
});

it('keeps the offer and the focus after a failure, and tries again', async () => {
  seed('x', 'y');
  await open();
  importDeviceRows.mockRejectedValueOnce(new Error('refused'));
  await press('Import 2 entries');
  expect(offer()!.querySelector('[role="alert"]')!.textContent).toContain('The import did not finish.');
  expect(document.activeElement).toBe(button('Try again'));
  expect(localStorage.getItem(KEY)).not.toBeNull();

  await press('Try again');
  expect(status()).toBe('2 entries moved to your account.');
  expect(localStorage.getItem(KEY)).toBeNull();
});

it('reports an import that ended while another screen was open', async () => {
  seed('x');
  await open();
  const answer = deferred<number>();
  importDeviceRows.mockReturnValueOnce(answer.promise);
  await press('Import 1 entry');
  await go('/track');
  answer.resolve(0);
  await settle();
  await go('/');
  expect(status()).toBe('1 entry moved to your account.');
});

it('keeps the focus when Home was left and opened again during the import', async () => {
  seed('x');
  await open();
  const answer = deferred<number>();
  importDeviceRows.mockReturnValueOnce(answer.promise);
  await press('Import 1 entry');
  await go('/track');
  await go('/');
  button('Importing…').focus();
  answer.resolve(0);
  await settle();
  expect(document.activeElement?.id).toBe('main');
});

it('stays away after Not now, also on the way back to Home', async () => {
  seed('x');
  await open();
  await press('Not now');
  expect(offer()).toBeNull();
  expect(document.activeElement?.id).toBe('main');
  await go('/track');
  await go('/');
  expect(offer()).toBeNull();
  expect(localStorage.getItem(KEY)).not.toBeNull();
});

it('says that unreadable entries stay, without offering to import them', async () => {
  localStorage.setItem(KEY, '{');
  await open();
  expect(offer()!.textContent).toContain('could not be read');
  expect([...offer()!.querySelectorAll('button')].map((item) => item.textContent!.trim())).toEqual(['Hide for now']);
});

it('moves the focus to the reason when entries became unreadable', async () => {
  seed('x');
  await open();
  localStorage.setItem(KEY, '{');
  await press('Import 1 entry');
  expect(document.activeElement?.textContent).toContain('can\'t be imported');
  expect(importDeviceRows).not.toHaveBeenCalled();
});
