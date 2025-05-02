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

const OWN = 'healthsync_symptoms:account:a';
const KEPT = ['healthsync_symptoms', 'healthsync_symptoms:account:b'];

let fake: ReturnType<typeof fakeAuth>;
let fixture: ComponentFixture<App>;
let page: HTMLElement;
let api: ReturnType<typeof accountApi>;
let downloads: ReturnType<typeof vi.fn<(name: string) => void>>;

const accountApi = () => ({
  ...emptyAccount(),
  exportRows: vi.fn(async (): Promise<Record<string, unknown[]>> => ({ symptoms: [{ name: 'Cough' }] })),
  deleteAccount: vi.fn(async () => undefined),
});

async function settle() {
  await new Promise((done) => setTimeout(done));
  await fixture.whenStable();
}

async function open(user: string | null) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      { provide: AUTH_CLIENT, useValue: fake.asClient },
      { provide: DATA_API, useValue: api as unknown as DataApi },
    ],
  });
  fixture = TestBed.createComponent(App);
  page = fixture.nativeElement;
  document.body.append(page);
  await TestBed.inject(Router).navigateByUrl('/account');
  fake.emit(user);
  await settle();
}

const screen = () => page.querySelector('hs-account')!;
const headings = () => [...screen().querySelectorAll('h2')].map((heading) => heading.textContent!.trim());
const button = (name: string) =>
  [...screen().querySelectorAll('button')].find((found) => found.textContent!.trim() === name)!;

/** What the downloaded file holds. */
const exported = async () => JSON.parse(await (vi.mocked(URL.createObjectURL).mock.lastCall![0] as Blob).text()) as object;

async function press(name: string) {
  button(name).click();
  await settle();
}

async function type(value: string) {
  const input = screen().querySelector('input')!;
  input.value = value;
  input.dispatchEvent(new Event('input'));
  await settle();
}

beforeEach(() => {
  localStorage.clear();
  for (const key of [OWN, ...KEPT]) localStorage.setItem(key, '[]');
  fake = fakeAuth();
  api = accountApi();
  downloads = vi.fn<(name: string) => void>();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    if (this.download) downloads(this.download);
  });
  URL.createObjectURL = vi.fn(() => 'blob:export');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  page.remove();
  vi.restoreAllMocks();
});

describe('Account', () => {
  it('shows the privacy notice and a way to sign in, and no data actions, without an account', async () => {
    await open(null);

    expect(headings()).toEqual(['You are not signed in', 'Privacy']);
    expect(screen().querySelector('a')!.getAttribute('href')).toBe('/sign-in');
    expect(screen().querySelectorAll('button')).toHaveLength(0);
  });

  it('downloads the rows of the account as a file', async () => {
    await open('a');
    await press('Download my data');

    expect(api.exportRows).toHaveBeenCalledWith('a');
    expect(downloads).toHaveBeenCalledWith(expect.stringMatching(/^healthsync-export-\d{4}-\d\d-\d\d\.json$/));
    expect(screen().textContent).toContain('Your data was downloaded.');
    expect(await exported()).toMatchObject({ symptoms: [{ name: 'Cough' }], thisBrowser: { symptoms: [] } });
  });

  it('exports what this browser holds even when it cannot be read', async () => {
    localStorage.setItem(OWN, '{broken');
    await open('a');
    await press('Download my data');

    expect(await exported()).toMatchObject({ thisBrowser: { symptoms: '{broken' } });
  });

  it('downloads nothing when a read fails, and can try again', async () => {
    api.exportRows.mockRejectedValueOnce(new Error('offline'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await open('a');
    await press('Download my data');

    expect(downloads).not.toHaveBeenCalled();
    expect(screen().querySelector('[role="alert"]')!.textContent).toContain('Could not download your data.');

    await press('Download my data');
    expect(downloads).toHaveBeenCalledTimes(1);
  });

  it('downloads nothing when the account changed while the rows were read', async () => {
    const rows = deferred<Record<string, unknown[]>>();
    api.exportRows.mockReturnValueOnce(rows.promise);
    await open('a');
    await press('Download my data');

    fake.emit(null);
    rows.resolve({ symptoms: [] });
    await settle();

    expect(downloads).not.toHaveBeenCalled();
  });

  it('deletes only once DELETE is typed', async () => {
    await open('a');
    await type('delete');
    expect(button('Delete account and data').getAttribute('aria-disabled')).toBe('true');
    await press('Delete account and data');

    expect(api.deleteAccount).not.toHaveBeenCalled();
    expect(screen().querySelector('input')!.getAttribute('aria-invalid')).toBe('true');
    expect(screen().textContent).toContain('Type DELETE in capital letters.');
  });

  it('keeps the session and the device after a refused deletion, and can try again', async () => {
    api.deleteAccount.mockRejectedValueOnce(new Error('refused'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await open('a');
    await type('DELETE');
    await press('Delete account and data');

    expect(screen().querySelector('[role="alert"]')!.textContent).toContain('Could not delete your account.');
    expect(fake.client.signOut).not.toHaveBeenCalled();
    expect(localStorage.getItem(OWN)).toBe('[]');

    await press('Delete account and data');
    expect(api.deleteAccount).toHaveBeenCalledTimes(2);
  });

  it('signs out after a deletion, confirms it, and removes only what the browser kept for the account', async () => {
    await open('a');
    await type('DELETE');
    await press('Delete account and data');

    expect(fake.client.signOut).toHaveBeenCalled();
    expect(headings()).toEqual(['Your account was deleted', 'Privacy']);
    expect(document.activeElement!.textContent).toBe('Your account was deleted');
    expect(localStorage.getItem(OWN)).toBeNull();
    for (const key of KEPT) expect(localStorage.getItem(key)).toBe('[]');
  });

  it('says that the account was deleted only once', async () => {
    await open('a');
    await type('DELETE');
    await press('Delete account and data');

    const router = TestBed.inject(Router);
    await router.navigateByUrl('/sign-in');
    await router.navigateByUrl('/account');
    await settle();

    expect(headings()[0]).toBe('You are not signed in');
  });

  it('leaves another account that signed in during the deletion alone', async () => {
    const deletion = deferred<undefined>();
    api.deleteAccount.mockReturnValueOnce(deletion.promise);
    await open('a');
    await type('DELETE');
    await press('Delete account and data');

    fake.emit('b');
    deletion.resolve(undefined);
    await settle();

    expect(fake.client.signOut).not.toHaveBeenCalled();
    expect(screen().textContent).not.toContain('deleted, but');
    expect(localStorage.getItem(OWN)).toBeNull();
  });

  it('says that the account is gone when this browser could not sign out', async () => {
    fake.client.signOut.mockResolvedValueOnce({ error: { message: 'offline' } });
    await open('a');
    await type('DELETE');
    await press('Delete account and data');

    expect(screen().textContent).toContain('were deleted, but this browser could not sign out');
    expect(screen().textContent).not.toContain('still signed in');

    await press('Sign out');
    expect(headings()[0]).toBe('Your account was deleted');
  });
});
