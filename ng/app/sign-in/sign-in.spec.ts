import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { App } from '../app';
import { routes } from '../app.routes';
import { DATA_API } from '../data/account-data';
import { AUTH_CLIENT } from '../data/auth';
import type { DataApi } from '../data/collections';
import { authResult, deferred, fakeAuth } from '../data/fake-auth';

const EMAIL = 'a@example.test';

const weight = (value: number) => {
  const now = new Date().toISOString();
  return { id: `w${value}`, type: 'weight', value, unit: 'kg', recordedAt: now, createdAt: now, updatedAt: now };
};

let fake: ReturnType<typeof fakeAuth>;
let fixture: ComponentFixture<App>;
let page: HTMLElement;
let router: Router;
/** What the server returns, which depends on who is signed in. */
let serverRecords: unknown[];

/** Lets resolved requests and the renders they schedule finish. */
async function settle() {
  await new Promise((done) => setTimeout(done));
  await fixture.whenStable();
}

async function open(client: unknown = fake.asClient, path = '/sign-in') {
  const none = async () => [];
  const api = { fetchHealthRecords: async () => serverRecords, fetchAppointments: none, fetchMedications: none };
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
  router = TestBed.inject(Router);
  await go(path);
}

async function go(path: string) {
  await router.navigateByUrl(path);
  await settle();
}

async function openSignedOut() {
  await open();
  fake.emit(null);
  await settle();
}

const main = () => page.querySelector('main')!;
const text = () => main().textContent;
const input = (name: string) => main().querySelector<HTMLInputElement>(`[name="${name}"]`)!;
const alerts = () => [...main().querySelectorAll('[role="alert"]')].map((item) => item.textContent);
const button = (name: string) => [...main().querySelectorAll('button')].find((item) => item.textContent.trim() === name)!;

async function press(name: string) {
  button(name).click();
  await settle();
}

async function send(email = EMAIL, password = 'password') {
  input('email').value = email;
  input('password').value = password;
  main().querySelector('form')!.requestSubmit();
  await settle();
}

describe('SignIn', () => {
  beforeEach(() => {
    localStorage.clear();
    serverRecords = [];
    fake = fakeAuth();
  });

  it('opens Home when the account changes before the request ends', async () => {
    await openSignedOut();
    const request = deferred<ReturnType<typeof authResult>>();
    fake.client.signInWithPassword.mockReturnValueOnce(request.promise);
    await send();
    fake.emit('a');
    await settle();
    expect(text()).toContain('You are signed in');

    request.resolve(authResult('a'));
    await settle();
    expect(fake.client.signInWithPassword).toHaveBeenCalledExactlyOnceWith({ email: EMAIL, password: 'password' });
    expect(router.url).toBe('/');
    expect(page.querySelector('h1')!.textContent).toBe('Home');
    expect(document.activeElement).toBe(page.querySelector('h1'));
  });

  it('opens Home when the request ends together with the change of account', async () => {
    await openSignedOut();
    fake.client.signInWithPassword.mockImplementationOnce(async () => {
      fake.emit('a');
      return authResult('a');
    });
    await send();
    expect(router.url).toBe('/');
    expect(alerts()).toEqual([]);
  });

  it('shows only the data of the account that signed in', async () => {
    localStorage.setItem('healthsync_health_records', JSON.stringify([weight(61)]));
    await openSignedOut();
    await press('Continue without account');
    expect(text()).toContain('61');

    const signInAs = async (id: string, value: number) => {
      serverRecords = [weight(value)];
      await go('/sign-in');
      fake.client.signInWithPassword.mockImplementationOnce(async () => {
        fake.emit(id);
        return authResult(id);
      });
      await send();
      await vi.waitFor(() => expect(text()).toContain(String(value)));
    };
    await signInAs('a', 72);
    expect(text()).not.toContain('61');

    await go('/sign-in');
    await press('Sign out');
    await signInAs('b', 83);
    expect(text()).not.toContain('61');
    expect(text()).not.toContain('72');
  });

  it('keeps the email and announces why a sign-in failed, then lets it be tried again', async () => {
    await openSignedOut();
    fake.client.signInWithPassword.mockResolvedValueOnce(authResult(null, { message: 'Invalid login credentials' }));
    await send();
    expect(alerts()).toEqual(['Invalid login credentials']);
    expect(input('email').value).toBe(EMAIL);
    expect(router.url).toBe('/sign-in');

    const retry = deferred<ReturnType<typeof authResult>>();
    fake.client.signInWithPassword.mockReturnValueOnce(retry.promise);
    await send();
    expect(alerts()).toEqual([]);
    expect(fake.client.signInWithPassword).toHaveBeenCalledTimes(2);
  });

  it('sends a pending form once and keeps the focus and the mode', async () => {
    await openSignedOut();
    const request = deferred<ReturnType<typeof authResult>>();
    fake.client.signInWithPassword.mockReturnValueOnce(request.promise);
    button('Sign in').focus();
    await send();
    const pending = button('Signing in…');
    expect(pending.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(pending);
    expect(main().querySelector('[role="status"]')!.textContent).toBe('Signing in…');

    await send();
    await press('Create an account');
    await press('Continue without account');
    expect(fake.client.signInWithPassword).toHaveBeenCalledTimes(1);
    expect(router.url).toBe('/sign-in');

    request.resolve(authResult(null, { message: 'Invalid login credentials' }));
    await settle();
    expect(alerts()).toEqual(['Invalid login credentials']);
    expect(button('Sign in').hasAttribute('aria-disabled')).toBe(false);
  });

  it.each([
    ['succeeds', () => (fake.emit('a'), authResult('a'))],
    ['fails', () => authResult(null, { message: 'Invalid login credentials' })],
  ])('leaves a visitor who went to another screen there when the sign-in %s', async (_name, result) => {
    await openSignedOut();
    const request = deferred<ReturnType<typeof authResult>>();
    fake.client.signInWithPassword.mockReturnValueOnce(request.promise);
    await send();
    await go('/track');
    request.resolve(result());
    await settle();
    expect(router.url).toBe('/track');
    expect(alerts()).toEqual([]);
  });

  it('does not turn back a visitor whose next screen is still opening', async () => {
    await openSignedOut();
    const request = deferred<ReturnType<typeof authResult>>();
    fake.client.signInWithPassword.mockReturnValueOnce(request.promise);
    await send();
    const screen = deferred<boolean>();
    router.resetConfig(
      routes.map((route) => (route.path === 'track' ? { ...route, canActivate: [() => screen.promise] } : route)),
    );
    const leaving = router.navigateByUrl('/track');
    fake.emit('a');
    request.resolve(authResult('a'));
    // Not `settle`, which waits for the open navigation too.
    await new Promise((done) => setTimeout(done));
    screen.resolve(true);
    await leaving;
    await settle();
    expect(router.url).toBe('/track');
  });

  it('names what is wrong with each field and focuses the first', async () => {
    await openSignedOut();
    await send('nobody', '');
    expect(text()).toContain('Enter an email address');
    expect(text()).toContain('Enter a password.');
    expect(document.activeElement).toBe(input('email'));
    expect(input('email').value).toBe('nobody');

    await press('Create an account');
    expect(text()).not.toContain('Enter an email address');
    await send(EMAIL, '12345');
    expect(text()).toContain('Use at least 6 characters.');
    expect(document.activeElement).toBe(input('password'));
    expect(fake.client.signInWithPassword).not.toHaveBeenCalled();
    expect(fake.client.signUp).not.toHaveBeenCalled();
  });

  it('switches between signing in and signing up, keeping only the email', async () => {
    await openSignedOut();
    expect(input('password').autocomplete).toBe('current-password');
    fake.client.signInWithPassword.mockResolvedValueOnce(authResult(null, { message: 'Invalid login credentials' }));
    await send();
    input('email').value = 'b@example.test';
    expect(input('password').value).toBe('password');
    await press('Create an account');
    expect(alerts()).toEqual([]);
    expect(input('email').value).toBe('b@example.test');
    expect(input('password').autocomplete).toBe('new-password');
    expect(input('password').value).toBe('');
    expect(document.activeElement!.textContent).toBe('Create an account');
  });

  it('says to check the email when it has to be confirmed, then goes back to signing in', async () => {
    await openSignedOut();
    await press('Create an account');
    await send();
    expect(fake.client.signUp).toHaveBeenCalledExactlyOnceWith({ email: EMAIL, password: 'password' });
    expect(document.activeElement!.textContent).toBe('Check your email');
    expect(text()).toContain(`If ${EMAIL} can be used for a new account`);
    expect(router.url).toBe('/sign-in');

    await press('Back to sign in');
    expect(input('email').value).toBe(EMAIL);
    expect(input('password').value).toBe('');
  });

  it('opens Home after a sign-up that needs no confirmation', async () => {
    await openSignedOut();
    await press('Create an account');
    fake.client.signUp.mockImplementationOnce(async () => {
      fake.emit('a');
      return authResult('a');
    });
    await send();
    expect(router.url).toBe('/');
  });

  it('names the account when already signed in, also from another tab', async () => {
    await openSignedOut();
    input('email').value = 'typed@example.test';
    fake.emit('a');
    await settle();
    expect(main().querySelector('form')).toBeNull();
    expect(text()).toContain(EMAIL);
    expect(main().querySelector('a[href="/"]')).not.toBeNull();
    expect(router.url).toBe('/sign-in');
  });

  it('signs out to an empty form, and says so when that fails', async () => {
    await open();
    fake.emit('a');
    await settle();
    fake.client.signOut.mockResolvedValueOnce({ error: { message: 'server' } });
    await press('Sign out');
    expect(alerts()).toEqual(['Could not sign out. You are still signed in.']);

    await press('Sign out');
    expect(input('email').value).toBe('');
    expect(document.activeElement!.textContent).toBe('Sign in to your account');
  });

  it('explains a guest-only build and offers guest entry', async () => {
    await open(null);
    expect(main().querySelector('form')).toBeNull();
    expect(text()).toContain('Sign-in is not available');
    expect(text()).toContain('stay in this browser and are not encrypted');

    await press('Continue without account');
    expect(router.url).toBe('/');
    expect(text()).toContain('No weight logged yet.');
    expect(document.activeElement).toBe(page.querySelector('h1'));
  });
});
