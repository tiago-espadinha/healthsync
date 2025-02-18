import { TestBed } from '@angular/core/testing';
import { AUTH_CLIENT, Auth, type AuthClient } from './auth';
import { vi } from 'vitest';
import { authResult, fakeAuth } from './fake-auth';

function setUp(client: AuthClient | null) {
  TestBed.configureTestingModule({ providers: [{ provide: AUTH_CLIENT, useValue: client }] });
  return TestBed.inject(Auth);
}

const flush = () => new Promise((done) => setTimeout(done));

describe('Auth', () => {
  it('is guest-only without Supabase settings', async () => {
    const auth = setUp(null);

    expect(auth.identity().owner).toBe('guest');
    expect(auth.canSignIn).toBe(false);
    expect(await auth.signIn('a@example.test', 'password')).toEqual({ error: 'Supabase not configured' });
  });

  it('is loading until the stored session is restored', async () => {
    const fake = fakeAuth();
    const auth = setUp(fake.asClient);
    expect(auth.loading()).toBe(true);

    fake.restore('A');
    await flush();

    expect(auth.identity()).toEqual({ owner: 'account:A', accountId: 'A' });
    expect(auth.user()?.id).toBe('A');
  });

  it('falls back to guest with an error when restoring fails', async () => {
    const fake = fakeAuth();
    const auth = setUp(fake.asClient);

    fake.failRestore();
    await flush();

    expect(auth.identity().owner).toBe('guest');
    expect(auth.error()).toBe('Could not restore your session.');
  });

  it('reports a failed restore that resolves after a signed-out event', async () => {
    const fake = fakeAuth();
    const auth = setUp(fake.asClient);

    fake.emit(null, 'INITIAL_SESSION');
    fake.failRestoreWithResult();
    await flush();

    expect(auth.identity().owner).toBe('guest');
    expect(auth.error()).toBe('Could not restore your session.');
  });

  it('forgets guest mode when the account changes elsewhere', () => {
    const fake = fakeAuth();
    const auth = setUp(fake.asClient);
    fake.emit(null);
    auth.enterGuestMode();

    fake.emit('A');
    fake.emit(null);

    expect(auth.guestMode()).toBe(false);
  });

  it('ignores a stored session that arrives after a newer auth event', async () => {
    const fake = fakeAuth();
    const auth = setUp(fake.asClient);

    fake.emit(null);
    fake.restore('A');
    await flush();

    expect(auth.identity().owner).toBe('guest');
  });

  it('keeps the same identity when the token of the same user refreshes', () => {
    const fake = fakeAuth();
    const auth = setUp(fake.asClient);
    fake.emit('A');
    const identity = auth.identity();

    fake.emit('A', 'TOKEN_REFRESHED');

    expect(auth.identity()).toBe(identity);
  });

  it('treats a return to the same account as a new identity', () => {
    const fake = fakeAuth();
    const auth = setUp(fake.asClient);
    fake.emit('A');
    const first = auth.identity();

    fake.emit(null);
    fake.emit('A');

    expect(auth.identity()).not.toBe(first);
  });

  it('passes on sign-in and sign-up errors', async () => {
    const fake = fakeAuth();
    const auth = setUp(fake.asClient);
    fake.client.signInWithPassword.mockResolvedValueOnce(authResult(null, { message: 'Invalid login' }));
    fake.client.signUp.mockResolvedValueOnce(authResult(null, { message: 'Weak password' }));

    expect(await auth.signIn('a@example.test', 'wrong')).toEqual({ error: 'Invalid login' });
    expect(await auth.signUp('a@example.test', 'short')).toEqual({ error: 'Weak password', confirmEmail: false });
  });

  it('asks to confirm the email only when sign-up opens no session', async () => {
    const fake = fakeAuth();
    const auth = setUp(fake.asClient);

    expect(await auth.signUp('a@example.test', 'password')).toEqual({ error: null, confirmEmail: true });
    fake.client.signUp.mockResolvedValueOnce(authResult('A'));
    expect(await auth.signUp('a@example.test', 'password')).toEqual({ error: null, confirmEmail: false });
  });

  it('explains an outage and an unexpected failure in plain words', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fake = fakeAuth();
    const auth = setUp(fake.asClient);
    const outage = authResult(null, { name: 'AuthRetryableFetchError', message: '{}' });
    const unreachable = 'Could not reach the server. Check your connection and try again.';
    const unexpected = 'Something went wrong. Try again.';

    fake.client.signInWithPassword.mockResolvedValueOnce(outage).mockRejectedValueOnce(new Error('storage is full'));
    fake.client.signUp.mockResolvedValueOnce(outage).mockRejectedValueOnce(new Error('storage is full'));

    expect((await auth.signIn('a@example.test', 'password')).error).toBe(unreachable);
    expect((await auth.signIn('a@example.test', 'password')).error).toBe(unexpected);
    expect((await auth.signUp('a@example.test', 'password')).error).toBe(unreachable);
    expect((await auth.signUp('a@example.test', 'password')).error).toBe(unexpected);
    expect(logged).toHaveBeenCalledTimes(2);
    logged.mockRestore();
  });

  it('leaves guest mode and the account on sign-out', async () => {
    const fake = fakeAuth();
    const auth = setUp(fake.asClient);
    auth.enterGuestMode();
    fake.emit('A');

    expect(await auth.signOut()).toEqual({ error: null });
    expect(auth.identity().owner).toBe('guest');
    expect(auth.guestMode()).toBe(false);
  });

  it('stays signed in and says so when sign-out fails', async () => {
    const fake = fakeAuth();
    const auth = setUp(fake.asClient);
    fake.emit('A');
    const failed = { error: 'Could not sign out. You are still signed in.' };

    fake.client.signOut.mockResolvedValueOnce({ error: { message: 'server' } });
    expect(await auth.signOut()).toEqual(failed);
    fake.client.signOut.mockRejectedValueOnce(new Error('offline'));
    expect(await auth.signOut()).toEqual(failed);

    expect(auth.identity().owner).toBe('account:A');
  });

  it('unsubscribes when destroyed', () => {
    const fake = fakeAuth();
    setUp(fake.asClient);

    TestBed.resetTestingModule();

    expect(fake.unsubscribe).toHaveBeenCalled();
  });
});
