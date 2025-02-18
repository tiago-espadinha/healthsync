import { DestroyRef, Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { supabase } from '../../../src/lib/supabase';

export type AuthClient = Pick<
  SupabaseClient['auth'],
  'getSession' | 'onAuthStateChange' | 'signUp' | 'signInWithPassword' | 'signOut'
>;

/** `null` when no Supabase settings are compiled in: the app is then guest-only. */
export const AUTH_CLIENT = new InjectionToken<AuthClient | null>('AUTH_CLIENT', {
  providedIn: 'root',
  factory: () => supabase?.auth ?? null,
});

export type Owner = 'loading' | 'guest' | `account:${string}`;

/** Whose data is on screen. A new object for every change, so returning to an account is a new one. */
export interface Identity {
  readonly owner: Owner;
  readonly accountId?: string;
}

const NOT_CONFIGURED = 'Supabase not configured';
const UNREACHABLE = 'Could not reach the server. Check your connection and try again.';
const UNEXPECTED = 'Something went wrong. Try again.';
const SIGN_OUT_FAILED = 'Could not sign out. You are still signed in.';

/** An outage or an unreadable answer carries a technical message, sometimes only "{}". */
function messageOf(error: { name: string; message: string }): string {
  if (error.name === 'AuthRetryableFetchError') return UNREACHABLE;
  return error.name === 'AuthUnknownError' ? UNEXPECTED : error.message;
}

@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly client = inject(AUTH_CLIENT);
  private readonly currentUser = signal<User | null>(null);
  private readonly currentIdentity = signal<Identity>({ owner: this.client ? 'loading' : 'guest' });
  private readonly guestChosen = signal(false);
  private readonly restoreError = signal<string | null>(null);

  readonly user = this.currentUser.asReadonly();
  readonly identity = this.currentIdentity.asReadonly();
  readonly loading = computed(() => this.identity().owner === 'loading');
  readonly guestMode = this.guestChosen.asReadonly();
  /** Whether personal data may be shown: there is an account, or guest mode was chosen. */
  readonly entered = computed(() => this.identity().accountId !== undefined || this.guestMode());
  readonly error = this.restoreError.asReadonly();
  readonly canSignIn = this.client !== null;

  constructor() {
    const client = this.client;
    if (!client) return;

    // A stored-session lookup that resolves after an auth event is out of date.
    let settled = false;
    const { data } = client.onAuthStateChange((_event, session) => {
      settled = true;
      this.apply(session?.user ?? null);
    });
    // Supabase reports a failure either way, and may emit a signed-out event first.
    const restoreFailed = () => {
      if (!this.currentUser()) this.restoreError.set('Could not restore your session.');
      if (!settled) this.apply(null);
    };
    client
      .getSession()
      .then(({ data: { session }, error }) => {
        if (error) restoreFailed();
        else if (!settled) this.apply(session?.user ?? null);
      })
      .catch(restoreFailed);
    inject(DestroyRef).onDestroy(() => data.subscription.unsubscribe());
  }

  enterGuestMode(): void {
    this.guestChosen.set(true);
  }

  /** `confirmEmail` when the account cannot be used until the link in an email is opened. */
  async signUp(email: string, password: string): Promise<{ error: string | null; confirmEmail: boolean }> {
    if (!this.client) return { error: NOT_CONFIGURED, confirmEmail: false };
    try {
      const { data, error } = await this.client.signUp({ email, password });
      if (error) return { error: messageOf(error), confirmEmail: false };
      return { error: null, confirmEmail: data.session === null };
    } catch (error) {
      console.error(error);
      return { error: UNEXPECTED, confirmEmail: false };
    }
  }

  async signIn(email: string, password: string): Promise<{ error: string | null }> {
    if (!this.client) return { error: NOT_CONFIGURED };
    try {
      const { error } = await this.client.signInWithPassword({ email, password });
      return { error: error && messageOf(error) };
    } catch (error) {
      console.error(error);
      return { error: UNEXPECTED };
    }
  }

  async signOut(): Promise<{ error: string | null }> {
    if (!this.client) return { error: NOT_CONFIGURED };
    try {
      const { error } = await this.client.signOut();
      if (error) return { error: SIGN_OUT_FAILED };
    } catch {
      return { error: SIGN_OUT_FAILED };
    }
    this.apply(null);
    // Also when there was no account to leave.
    this.guestChosen.set(false);
    return { error: null };
  }

  private apply(user: User | null): void {
    this.currentUser.set(user);
    const owner: Owner = user ? `account:${user.id}` : 'guest';
    if (owner === this.currentIdentity().owner) return;
    this.restoreError.update((error) => (user ? null : error));
    // Guest mode is chosen again after any change of account, however it happened.
    if (this.currentIdentity().owner !== 'loading') this.guestChosen.set(false);
    this.currentIdentity.set({ owner, accountId: user?.id });
  }
}
