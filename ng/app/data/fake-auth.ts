import type { Session, User } from '@supabase/supabase-js';
import { vi } from 'vitest';
import type { AuthClient } from './auth';

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

const sessionFor = (id: string | null) =>
  id ? ({ user: { id, email: `${id}@example.test` } as User } as Session) : null;

/** What auth-js resolves with, for a failure too. */
export function authResult(id: string | null, error: { message: string; name?: string } | null = null) {
  const session = sessionFor(id);
  return { data: { user: session?.user ?? null, session }, error: error && { name: 'AuthApiError', ...error } };
}

/** A Supabase auth client whose session lookup and events the test drives. */
export function fakeAuth() {
  const lookup = deferred<{ data: { session: Session | null }; error: Error | null }>();
  let listener: (event: string, session: Session | null) => void = () => undefined;
  const unsubscribe = vi.fn();
  const client = {
    getSession: vi.fn(() => lookup.promise),
    onAuthStateChange: vi.fn((callback: typeof listener) => {
      listener = callback;
      return { data: { subscription: { unsubscribe } } };
    }),
    signUp: vi.fn(async () => authResult(null)),
    signInWithPassword: vi.fn(async () => authResult(null)),
    signOut: vi.fn(async () => ({ error: null as { message: string } | null })),
  };
  return {
    client,
    asClient: client as unknown as AuthClient,
    unsubscribe,
    emit: (id: string | null, event = id ? 'SIGNED_IN' : 'SIGNED_OUT') => listener(event, sessionFor(id)),
    restore: (id: string | null) => lookup.resolve({ data: { session: sessionFor(id) }, error: null }),
    /** How auth-js reports most failures: a resolved lookup carrying an error. */
    failRestoreWithResult: () => lookup.resolve({ data: { session: null }, error: new Error('offline') }),
    failRestore: () => lookup.reject(new Error('offline')),
  };
}
