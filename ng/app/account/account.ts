import {
  ChangeDetectionStrategy,
  Component,
  EnvironmentInjector,
  Injectable,
  afterNextRender,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { accountStorage, removeAccountFromStorage } from '../../../src/services/storage';
import { AccountData, DATA_API } from '../data/account-data';
import { Auth } from '../data/auth';
import { Clock } from '../data/clock';
import { dayOf } from '../data/days';
import { Control, Field } from '../shell/field';
import { saveFile } from '../shell/save-file';

const CONFIRMATION = 'DELETE';

/** Outlives the screen, which `App` creates again when the deletion ends the session. */
@Injectable({ providedIn: 'root' })
class Deletion {
  readonly done = signal(false);
}

@Component({
  selector: 'hs-account',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Control, Field, RouterLink],
  template: `
    @if (auth.identity().accountId) {
      <section class="block block-yellow" aria-labelledby="account">
        <h2 id="account">Your account</h2>
        @if (auth.user()?.email; as address) {
          <p class="address">{{ address }}</p>
        }
        @if (deletion.done()) {
          <p class="notice" role="alert">
            Your account and its data were deleted, but this browser could not sign out. Press Sign out to finish.
          </p>
        }
        @if (signOutError(); as message) {
          <p class="notice" role="alert">{{ message }}</p>
        }
        <button type="button" [attr.aria-disabled]="busy() !== null || null" (click)="signOut()">
          {{ busy() === 'sign-out' ? 'Signing out…' : 'Sign out' }}
        </button>
      </section>
      <section class="block" aria-labelledby="export">
        <h2 id="export">Download your data</h2>
        <p>One JSON file with every entry stored in your account, and any this browser still holds for it. Keep it somewhere
          private.</p>
        @if (exportFailed()) {
          <p class="notice" role="alert">Could not download your data. Check your connection and try again.</p>
        }
        <button class="pill-action" type="button" [attr.aria-disabled]="busy() !== null || null" (click)="download()">
          Download my data
        </button>
        <p class="status" role="status">{{ exportStatus() }}</p>
      </section>
      <section class="block" aria-labelledby="delete">
        <h2 id="delete">Delete your account</h2>
        <p>
          This removes your account, every entry in it and any this browser still holds for it. It cannot be undone, so
          download your data first if you want to keep it.
        </p>
        <form novalidate aria-labelledby="delete" (submit)="remove($event)">
          <hs-field [label]="'Type ' + confirmation + ' to confirm'" [error]="confirmError()">
            <input
              hsControl
              name="confirmation"
              autocomplete="off"
              autocapitalize="characters"
              spellcheck="false"
              [readOnly]="busy() === 'delete'"
              (input)="typed.set($any($event.target).value); confirmError.set('')"
            />
          </hs-field>
          @if (deleteFailed()) {
            <p class="notice" role="alert">Could not delete your account. Check your connection and try again.</p>
          }
          <button
            class="pill-strong"
            type="submit"
            [attr.aria-disabled]="busy() !== null || typed() !== confirmation || null"
          >
            {{ busy() === 'delete' ? 'Deleting…' : 'Delete account and data' }}
          </button>
        </form>
      </section>
    } @else {
      <section class="block block-yellow" aria-labelledby="account">
        @if (deleted) {
          <h2 id="account" tabindex="-1">Your account was deleted</h2>
          <p>Its entries were removed and you are signed out.</p>
        } @else {
          <h2 id="account" tabindex="-1">You are not signed in</h2>
          @if (auth.canSignIn) {
            <p>Sign in to download your data or delete your account.</p>
            <a class="pill pill-strong" routerLink="/sign-in">Sign in</a>
          } @else {
            <p>This version of HealthSync has no accounts.</p>
          }
        }
      </section>
    }
    <section class="block" aria-labelledby="privacy">
      <h2 id="privacy">Privacy</h2>
      <p>
        Without an account, your entries stay in this browser and are not encrypted. Anyone who can use this browser can
        read them.
      </p>
      <p>
        With an account, your entries are stored in a database hosted by Supabase. Its rules let each signed-in account
        reach only its own entries. Whoever runs that database can still read them.
      </p>
      <p>HealthSync has no advertising, analytics or third-party trackers.</p>
      <p>Deleting an account removes its entries from the database. Backups made by the host may keep them for a while.</p>
    </section>
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--gap-block);
    }
    .block {
      flex: 1 1 300px;
    }
    form {
      display: flex;
      flex-direction: column;
      gap: 16px;
      width: 100%;
    }
    .address {
      overflow-wrap: anywhere;
      font-weight: 600;
    }
    .status {
      font-weight: 600;
    }
    /* Always there, so that screen readers notice its text, but without a gap of its own. */
    .status:empty {
      margin-top: -16px;
    }
  `,
})
export class Account {
  protected readonly auth = inject(Auth);
  protected readonly deletion = inject(Deletion);
  private readonly data = inject(AccountData);
  private readonly api = inject(DATA_API);
  private readonly clock = inject(Clock);
  /** Not the injector of this screen, which is gone after a change of account. */
  private readonly injector = inject(EnvironmentInjector);

  /** Whether this screen is the one that follows a deletion. */
  protected readonly deleted = !this.auth.identity().accountId && this.deletion.done();
  protected readonly confirmation = CONFIRMATION;
  protected readonly typed = signal('');
  protected readonly confirmError = signal('');
  protected readonly busy = signal<'sign-out' | 'export' | 'delete' | null>(null);
  protected readonly signOutError = signal<string | null>(null);
  protected readonly exportFailed = signal(false);
  protected readonly exportStatus = signal('');
  protected readonly deleteFailed = signal(false);

  constructor() {
    // Said once: a later visit must not speak of another account.
    this.deletion.done.set(false);
    if (this.deleted) this.focus('#account');
  }

  protected async signOut(): Promise<void> {
    if (this.busy()) return;
    this.busy.set('sign-out');
    this.signOutError.set(null);
    const { error } = await this.auth.signOut();
    this.busy.set(null);
    this.signOutError.set(error);
    // The pressed button is gone, which would send keyboard users back to the top.
    if (!error) this.focus('#account');
  }

  protected async download(): Promise<void> {
    if (this.busy()) return;
    this.busy.set('export');
    this.exportFailed.set(false);
    this.exportStatus.set('Collecting your data…');
    const session = this.data.session();
    const email = this.auth.user()?.email;
    try {
      const tables = await this.api.exportRows(session.accountId!);
      // Without the session, the database answers as if there were no rows.
      if (!session.isCurrent()) return;
      const now = this.clock.now();
      // Entries of an earlier version that never reached the server, and that a deletion removes.
      const thisBrowser = accountStorage(session.accountId!);
      const file = JSON.stringify({ exportedAt: now.toISOString(), email, ...tables, thisBrowser }, null, 2);
      saveFile(new Blob([file], { type: 'application/json' }), `healthsync-export-${dayOf(now)}.json`);
      this.exportStatus.set('Your data was downloaded.');
    } catch (error) {
      console.error(error);
      this.exportStatus.set('');
      this.exportFailed.set(true);
    } finally {
      this.busy.set(null);
    }
  }

  protected async remove(event: Event): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;
    if (this.typed() !== CONFIRMATION) {
      this.confirmError.set(`Type ${CONFIRMATION} in capital letters.`);
      this.focus('hs-account [aria-invalid]');
      return;
    }
    const session = this.data.session();
    this.busy.set('delete');
    this.deleteFailed.set(false);
    try {
      await this.api.deleteAccount();
    } catch (error) {
      console.error(error);
      this.deleteFailed.set(true);
      this.busy.set(null);
      return;
    }
    removeAccountFromStorage(session.accountId!);
    // Someone else may have signed in meanwhile, and must stay signed in.
    if (!session.isCurrent()) return;
    this.deletion.done.set(true);
    // The server no longer knows the account, so it cannot refuse; only an unreachable one can.
    await this.auth.signOut();
    this.busy.set(null);
  }

  private focus(selector: string): void {
    afterNextRender({ write: () => document.querySelector<HTMLElement>(selector)?.focus() }, { injector: this.injector });
  }
}
