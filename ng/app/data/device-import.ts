import { signal } from '@angular/core';
import type { DeviceRows } from '../../../src/services/importService';
import { STORAGE_KEYS, readFromStorage, storageKey } from '../../../src/services/storage';
import type { Scope } from './collection';
import type { DataApi } from './collections';
import { takenDays } from './doses';

const KEYS = Object.keys(STORAGE_KEYS) as (keyof typeof STORAGE_KEYS)[];

/** Throws when anything is unreadable, so that nothing is left behind unnoticed. */
function rowsOf(accountId?: string): DeviceRows {
  const lists = KEYS.map((key) => {
    const rows = readFromStorage<{ id: string } | null>(key, accountId);
    if (rows.some((row) => typeof row?.id !== 'string')) throw new Error('A stored entry has no id.');
    return [key, rows];
  });
  const rows = Object.fromEntries(lists) as DeviceRows;
  return { ...rows, medications: rows.medications.map((row) => ({ ...row, takenDays: takenDays(row) })) };
}

const countOf = (rows: DeviceRows) => Object.values(rows).flat().length;

/** Moves what this browser keeps for guests, and what it once kept for this account, to the account. */
export class DeviceImport {
  private readonly found = signal<number | null>(0);
  private readonly busy = signal(false);
  private readonly failure = signal(false);
  private readonly done = signal<number | null>(null);
  private readonly putOff = signal(false);

  /** `null` when some of it cannot be read; nothing is moved then. */
  readonly entries = this.found.asReadonly();
  readonly running = this.busy.asReadonly();
  readonly failed = this.failure.asReadonly();
  /** How many entries the last import moved, until `forgetMoved`. */
  readonly moved = this.done.asReadonly();
  readonly dismissed = this.putOff.asReadonly();

  constructor(
    private readonly scope: Scope,
    private readonly accountId: string,
    private readonly api: DataApi,
    private readonly reload: () => void,
  ) {
    this.refresh();
  }

  refresh(): void {
    if (this.busy()) return;
    try {
      this.found.set(countOf(rowsOf(this.accountId)) + countOf(rowsOf()));
    } catch (error) {
      console.error(error);
      this.found.set(null);
    }
  }

  dismiss(): void {
    if (!this.busy()) this.putOff.set(true);
  }

  forgetMoved(): void {
    this.done.set(null);
  }

  async run(): Promise<void> {
    if (this.busy()) return;
    this.refresh();
    if (!this.entries()) return;
    this.busy.set(true);
    this.failure.set(false);
    try {
      this.done.set(await this.move());
    } catch (error) {
      console.error(error);
      this.failure.set(true);
    }
    this.busy.set(false);
    this.refresh();
    // Another tab has moved everything meanwhile.
    if (this.entries() === 0) this.failure.set(false);
    // After a failure too, because some rows may have arrived.
    this.reload();
  }

  private async move(): Promise<number> {
    const names = [this.accountId, undefined].flatMap((owner) => KEYS.map((key) => storageKey(key, owner)));
    const before = names.map((name) => localStorage.getItem(name));
    const own = rowsOf(this.accountId);
    const guest = rowsOf();

    // First, because of two targets for one metric the account keeps the one that arrives first.
    const count = await this.api.importDeviceRows(this.accountId, 'account', own);
    this.assertCurrent();
    const total = count + (await this.api.importDeviceRows(this.accountId, 'guest', guest));
    this.assertCurrent();

    // No await from here, so nothing in this tab comes between the check and the removal.
    if (names.some((name, index) => localStorage.getItem(name) !== before[index])) {
      throw new Error('The entries on this device changed during the import.');
    }
    for (const name of names) localStorage.removeItem(name);
    return total;
  }

  private assertCurrent(): void {
    if (!this.scope.isCurrent()) throw new Error('The session changed.');
  }
}
