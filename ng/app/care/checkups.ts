import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Checkup } from '../../../src/types';
import { AccountData } from '../data/account-data';
import { Clock } from '../data/clock';
import { dateOf } from '../data/days';
import { dateText, dayText } from '../readings/format';
import { laterFocus } from '../shell/focus';
import { byUrgency, checkupStatus, doneDay, intervalText, type CheckupStatus } from './checkup';
import { CheckupForm } from './checkup-form';

/** What the form is for: a new checkup, or a change to `checkup`. */
interface Draft {
  readonly checkup?: Checkup;
}

function statusText(status: CheckupStatus, thisYear: number): string {
  if (status.kind === 'overdue') return 'Overdue';
  if (status.kind === 'new') return 'Not done yet';
  const date = dateOf(status.day);
  if (status.kind === 'booked') return `Booked, ${dayText(date, thisYear)}`;
  return `Next due ${date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}`;
}

/** The checkups that come round, and the form that adds or changes one. */
@Component({
  selector: 'hs-checkups',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CheckupForm, RouterLink],
  template: `
    <section class="block" aria-labelledby="checkups">
      <h2 id="checkups" class="block-label" tabindex="-1">Checkups that come round</h2>
      @if (checkups.error(); as error) {
        <p class="notice" role="alert">{{ error }}</p>
      } @else {
        @if (appointments.error()) {
          <p class="meta">Appointments could not be loaded, so bookings may be missing here.</p>
        }
        <ul class="rows">
          @for (row of list(); track row.checkup.id) {
            <li>
              <div class="row-main">
                <p class="name">{{ row.checkup.name }}</p>
                <p class="meta">{{ row.detail }}</p>
              </div>
              @if (row.status; as status) {
                <p [class]="'state ' + status.kind">{{ row.state }}</p>
              }
              @if (confirming() === row.checkup.id) {
                <p class="question" id="delete-checkup-question">Delete {{ row.checkup.name }}? This cannot be undone.</p>
              }
              <div class="actions">
                @if (confirming() === row.checkup.id) {
                  <button
                    type="button"
                    [attr.aria-label]="'Yes, delete ' + row.checkup.name"
                    (click)="remove(row.checkup.id, $event)"
                  >
                    Yes, delete
                  </button>
                  <button type="button" id="keep-checkup" aria-describedby="delete-checkup-question" (click)="keep(row.checkup.id)">
                    Keep
                  </button>
                } @else {
                  @if (row.status && row.status.kind !== 'booked') {
                    <a
                      class="pill"
                      [class.pill-action]="row.status.kind !== 'due'"
                      routerLink="/plan"
                      [state]="{ checkup: row.checkup.id }"
                      [attr.aria-label]="'Book ' + row.checkup.name"
                      >Book</a
                    >
                  }
                  @if (row.status) {
                    <button
                      type="button"
                      [id]="'done-' + row.checkup.id"
                      [attr.aria-label]="'Mark done ' + row.checkup.name"
                      (click)="markDone(row.checkup, $event)"
                    >
                      Mark done
                    </button>
                  }
                  <button
                    type="button"
                    [id]="'edit-' + row.checkup.id"
                    [attr.aria-label]="'Edit ' + row.checkup.name"
                    (click)="open({ checkup: row.checkup })"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    [id]="'delete-' + row.checkup.id"
                    [attr.aria-label]="'Delete ' + row.checkup.name"
                    (click)="ask(row.checkup.id)"
                  >
                    Delete
                  </button>
                }
              </div>
            </li>
          } @empty {
            <li><p>No checkup added yet. Add what comes round, like a flu jab or a dentist visit.</p></li>
          }
        </ul>
        @if (failed(); as message) {
          <p class="notice" role="alert">{{ message }}</p>
        }
        @if (session.accountId) {
          <p class="meta">Checkups are kept in this browser only, not with your account.</p>
        }
        <p class="status" role="status">{{ status() }}</p>
        <button type="button" id="new-checkup" class="pill-action" (click)="open({})">New checkup</button>
      }
    </section>

    @if (draft(); as current) {
      <section class="block block-yellow" aria-labelledby="checkup">
        <h2 id="checkup" tabindex="-1">{{ current.checkup ? 'Edit checkup' : 'New checkup' }}</h2>
        @for (each of [current]; track each) {
          <hs-checkup-form [checkup]="each.checkup" [checkups]="checkups" (saved)="afterSave()" (closed)="close()" />
        }
      </section>
    }
  `,
  styleUrl: './part.css',
  styles: `
    :host {
      flex: 2 1 600px;
    }
    .rows > li {
      gap: 6px 12px;
      padding: 10px 0;
      overflow-wrap: anywhere;
    }
    .rows > li:last-child {
      border-bottom: 0;
    }
    .row-main {
      flex-basis: 200px;
    }
    .name {
      font-weight: 800;
      font-size: var(--text-label);
    }
    .state {
      padding: 4px 12px;
      border: var(--border) solid var(--text);
      border-radius: var(--radius-pill);
      font-weight: 600;
      font-size: var(--text-meta);
    }
    .overdue {
      border-color: var(--inverse);
      background: var(--inverse);
      color: var(--on-inverse);
      font-weight: 800;
    }
    .due {
      border-color: var(--surface-subtle);
      background: var(--surface-subtle);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      width: 100%;
    }
    .question {
      width: 100%;
      font-weight: 600;
    }
  `,
})
export class Checkups {
  protected readonly session = inject(AccountData).session();
  protected readonly checkups = this.session.checkups;
  protected readonly appointments = this.session.appointments;
  private readonly clock = inject(Clock);
  private readonly focus = laterFocus();

  /** Whether the bookings can be looked up. */
  protected readonly known = computed(() => !this.appointments.loading() && !this.appointments.error());

  protected readonly list = computed(() => {
    const now = this.clock.now();
    const appointments = this.known() ? this.appointments.items() : undefined;
    return this.checkups
      .items()
      .map((checkup) => {
        const status = checkupStatus(checkup, appointments, now);
        const { everyMonths, lastDone } = checkup;
        const last = lastDone ? `, last done on ${dateText(dateOf(lastDone), now.getFullYear())}` : '';
        return {
          checkup,
          status,
          state: status && statusText(status, now.getFullYear()),
          detail: intervalText(everyMonths) + last,
        };
      })
      .sort((a, b) => byUrgency(a.status, b.status) || a.checkup.name.localeCompare(b.checkup.name));
  });

  protected readonly draft = signal<Draft | null>(null);
  /** The checkup whose deletion is being asked about. */
  protected readonly confirming = signal<string | null>(null);
  protected readonly status = signal('');
  protected readonly failed = signal<string | null>(null);

  protected open(draft: Draft): void {
    this.draft.set(draft);
    this.status.set('');
    this.failed.set(null);
    this.focus('checkup');
  }

  protected afterSave(): void {
    const id = this.draft()?.checkup?.id;
    this.draft.set(null);
    this.status.set(id === undefined ? 'Checkup added.' : 'Changes saved.');
    this.focus(id === undefined ? 'checkups' : `edit-${id}`);
  }

  protected close(): void {
    const id = this.draft()?.checkup?.id;
    this.draft.set(null);
    this.focus(id === undefined ? 'new-checkup' : `edit-${id}`, 'checkups');
  }

  protected async markDone(checkup: Checkup, { detail: clicks }: MouseEvent): Promise<void> {
    // A second click would replace the day of the booking, then unlinked, with today.
    if (clicks > 1) return;
    this.failed.set(null);
    this.status.set('');
    try {
      await this.checkups.markDone(checkup.id, doneDay(checkup, this.appointments.items(), this.clock.now()));
    } catch (error) {
      console.error(error);
      this.failed.set(`Could not mark ${checkup.name} as done. Try again.`);
      return;
    }
    this.status.set(`${checkup.name} marked done.`);
    // Its form holds the old day, and saving it would put that back.
    if (this.draft()?.checkup?.id === checkup.id) this.draft.set(null);
    this.focus('checkups');
  }

  /** "Keep" gets the focus, so pressing twice changes nothing. */
  protected ask(id: string): void {
    this.failed.set(null);
    this.status.set('');
    this.confirming.set(id);
    this.focus('keep-checkup');
  }

  protected keep(id: string): void {
    this.confirming.set(null);
    this.focus(`delete-${id}`);
  }

  protected async remove(id: string, { detail: clicks }: MouseEvent): Promise<void> {
    // "Yes" appears near the button that asks, where a double click would answer the question.
    if (clicks > 1) return;
    this.failed.set(null);
    try {
      await this.checkups.remove(id);
    } catch (error) {
      console.error(error);
      this.failed.set('Could not delete this checkup. Try again.');
      this.keep(id);
      return;
    }
    this.confirming.set(null);
    if (this.draft()?.checkup?.id === id) this.draft.set(null);
    this.status.set('Checkup deleted.');
    this.focus('checkups');
  }
}
