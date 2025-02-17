import { signal } from '@angular/core';
import { STORAGE_KEYS, readFromStorage, saveToStorage } from '../../../src/services/storage';

/** The account session a collection belongs to. */
export interface Scope {
  readonly accountId?: string;
  readonly ready: boolean;
  isCurrent(): boolean;
}

/**
 * The rows of one owner. Kept on the server when `fetch` is given, otherwise in this
 * browser. Rows are saved before they are published, and nothing is read or changed
 * once the session is no longer current.
 */
export class Collection<T extends { id: string }> {
  private readonly rows = signal<T[]>([]);
  private readonly failure = signal<string | null>(null);
  private readonly pending = signal(false);
  private revision = 0;
  private unreadable = false;

  readonly items = this.rows.asReadonly();
  readonly error = this.failure.asReadonly();
  readonly loading = this.pending.asReadonly();
  /** Whether a failed load can be tried again; rows on this device are read only once. */
  readonly onServer: boolean;

  /** False when rows on this device are unreadable, because a save would overwrite them. */
  get canSave(): boolean {
    return !this.unreadable;
  }

  constructor(
    private readonly scope: Scope,
    private readonly key: keyof typeof STORAGE_KEYS,
    private readonly fetch?: () => Promise<T[]>,
  ) {
    this.onServer = fetch !== undefined;
    if (!scope.ready || fetch) return;
    try {
      this.rows.set(readFromStorage<T>(key, scope.accountId));
    } catch {
      this.unreadable = true;
      this.failure.set('Saved data on this device could not be read. It has been left unchanged.');
    }
  }

  /** Loads server rows; also the retry after a failure. */
  async load(): Promise<void> {
    const fetch = this.fetch;
    if (!fetch || !this.scope.isCurrent()) return;
    this.pending.set(true);
    try {
      let rows: T[];
      let revision: number;
      do {
        revision = this.revision;
        rows = await fetch();
        if (!this.scope.isCurrent()) return;
        // A change made meanwhile may be missing from this response.
      } while (revision !== this.revision);
      this.rows.set(rows);
      this.failure.set(null);
    } catch (error) {
      console.error(error);
      this.failure.set('Could not load your data.');
    } finally {
      this.pending.set(false);
    }
  }

  /** For collections that have no server side. */
  protected writeLocal<R>(device: () => R, apply: (rows: T[], value: R) => T[]): Promise<void> {
    return this.write(() => Promise.reject(new Error('This data is kept on this device.')), device, apply);
  }

  /**
   * `server` runs for a server collection, `device` for a local one. A failure, or a
   * session that is not current, rejects and leaves the rows as they were.
   */
  protected async write<R>(
    server: () => Promise<R>,
    device: () => R,
    apply: (rows: T[], value: R) => T[],
  ): Promise<void> {
    this.assertCurrent();
    if (this.unreadable) throw new Error('Saved data on this device could not be read.');

    if (this.fetch) {
      const value = await server();
      this.assertCurrent();
      this.rows.update((rows) => apply(rows, value));
    } else {
      // No await here, so back-to-back changes each build on the one before.
      const next = apply(this.rows(), device());
      saveToStorage(this.key, next, this.scope.accountId);
      this.rows.set(next);
    }
    this.revision++;
  }

  private assertCurrent(): void {
    if (!this.scope.ready || !this.scope.isCurrent()) throw new Error('The session changed.');
  }
}
