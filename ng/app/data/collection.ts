import { signal } from '@angular/core';
import { STORAGE_KEYS, readFromStorage, saveToStorage, storageKey } from '../../../src/services/storage';

/** The account session a collection belongs to. */
export interface Scope {
  readonly accountId?: string;
  readonly ready: boolean;
  isCurrent(): boolean;
}

/** The row to change is no longer stored, because another tab deleted it. */
export class DeletedElsewhereError extends Error {
  constructor() {
    super('The entry was deleted in another tab.');
  }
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
  private readonly fetched = signal(false);
  private revision = 0;
  private unreadable = false;

  readonly items = this.rows.asReadonly();
  readonly error = this.failure.asReadonly();
  readonly loading = this.pending.asReadonly();
  /** Whether the rows were read at least once. */
  readonly loaded = this.fetched.asReadonly();
  /** Whether a failed load can be tried again; rows on this device are read again on every change. */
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
    if (scope.ready && !fetch) this.showStored();
  }

  /** Follows a change another tab made to `changedKey`; `null` means all storage was cleared. */
  refresh(changedKey: string | null): void {
    if (!this.scope.ready || this.onServer) return;
    if (changedKey === null || changedKey === storageKey(this.key, this.scope.accountId)) this.showStored();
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
      this.fetched.set(true);
      this.failure.set(null);
    } catch (error) {
      console.error(error);
      this.failure.set('Could not load your data.');
    } finally {
      this.pending.set(false);
    }
  }

  /** For changes that have no server side. */
  protected writeLocal<R>(device: () => R, apply: (rows: T[], value: R) => T[], changedId?: string): Promise<void> {
    return this.write(() => Promise.reject(new Error('This data is kept on this device.')), device, apply, changedId);
  }

  /**
   * `server` runs for a server collection, `device` for a local one. A failure, or a
   * session that is not current, rejects and changes nothing. Pass `changedId` when editing
   * a row, so that a local edit rejects if another tab deleted it.
   */
  protected async write<R>(
    server: () => Promise<R>,
    device: () => R,
    apply: (rows: T[], value: R) => T[],
    changedId?: string,
  ): Promise<void> {
    await this.writeValue(server, device, apply, changedId);
  }

  /** Like `write`, for callers that need what was saved, such as the id of a new row. */
  protected async writeValue<R>(
    server: () => Promise<R>,
    device: () => R,
    apply: (rows: T[], value: R) => T[],
    changedId?: string,
  ): Promise<R> {
    this.assertCurrent();
    let value: R;

    if (this.fetch) {
      value = await server();
      this.assertCurrent();
      this.rows.update((rows) => apply(rows, value));
    } else {
      // Another tab may have saved since. No await here, so nothing in this tab comes in between.
      const stored = this.readStored();
      if (changedId !== undefined && !stored.some((row) => row.id === changedId)) {
        this.rows.set(stored);
        throw new DeletedElsewhereError();
      }
      value = device();
      const next = apply(stored, value);
      saveToStorage(this.key, next, this.scope.accountId);
      this.rows.set(next);
    }
    this.revision++;
    return value;
  }

  private showStored(): void {
    try {
      this.rows.set(this.readStored());
    } catch {
      // Reported by `error`.
    }
  }

  private readStored(): T[] {
    try {
      const stored = readFromStorage<T>(this.key, this.scope.accountId);
      this.unreadable = false;
      this.fetched.set(true);
      this.failure.set(null);
      return stored;
    } catch (error) {
      this.unreadable = true;
      this.failure.set('Saved data on this device could not be read. It has been left unchanged.');
      throw error;
    }
  }

  protected assertCurrent(): void {
    if (!this.scope.ready || !this.scope.isCurrent()) throw new Error('The session changed.');
  }
}
