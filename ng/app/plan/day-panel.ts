import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Appointment } from '../../../src/types';
import { appointmentName } from '../data/appointment-name';
import type { AccountSession } from '../data/account-data';
import { DeletedElsewhereError } from '../data/collection';
import { capitalized } from '../readings/format';
import { monthName, weekdayName } from './month';
import { REPEATS } from './repeats';

/** What each change is called: in its button, once done, and in the message after a failure. */
const CHANGES = {
  cancel: { label: 'Cancel', done: 'Appointment cancelled.' },
  restore: { label: 'Restore', done: 'Appointment restored.' },
  delete: { label: 'Delete', done: 'Appointment deleted.' },
};

type Change = keyof typeof CHANGES;

/** An appointment as the panel shows it. */
function visitOf(appointment: Appointment) {
  const { id, doctorName: doctor, notes, status, recurrence } = appointment;
  const title = appointmentName(appointment);
  const time = appointment.time.slice(0, 5);
  // One that is over cannot be cancelled any more.
  const asks: 'cancel' | 'delete' = status === 'cancelled' || status === 'completed' ? 'delete' : 'cancel';
  const repeats = recurrence !== undefined && recurrence !== 'none';
  return {
    id,
    appointment,
    title,
    doctor,
    notes,
    time,
    name: `${title} at ${time}, ${doctor}`,
    cancelled: status === 'cancelled',
    asks,
    question: [
      `${CHANGES[asks].label} this appointment${repeats ? ' on every date, past ones included' : ''}?`,
      asks === 'delete' && 'This cannot be undone.',
      asks === 'delete' && 'Questions and notes for its visits are deleted too.',
    ]
      .filter(Boolean)
      .join(' '),
    about: [
      (status === 'cancelled' || status === 'completed') && `${capitalized(status)}.`,
      repeats && `Repeats ${REPEATS[recurrence].toLowerCase()}.`,
    ]
      .filter(Boolean)
      .join(' '),
  };
}

type Visit = ReturnType<typeof visitOf>;

/** What is booked on the selected day, cancelled appointments included. */
@Component({
  selector: 'hs-day-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  host: { class: 'block block-blue', role: 'region', 'aria-labelledby': 'day' },
  template: `
    <h2 id="day" tabindex="-1">
      <span class="stat stat-m">{{ number() }}</span>
      <span class="name">{{ weekdayName(day()) }} <br />{{ monthName(day()) }}</span>
    </h2>
    @if (visits().length > 0) {
      <ul>
        @for (visit of visits(); track visit.id) {
          <li>
            <p class="title">{{ visit.time }} {{ visit.title }}</p>
            <p>{{ visit.doctor }}</p>
            @if (visit.notes) {
              <p class="note">{{ visit.notes }}</p>
            }
            @if (visit.about) {
              <p class="about">{{ visit.about }}</p>
            }
            @if (confirming() === visit.id) {
              <p class="about" [id]="'question-' + visit.id">{{ visit.question }}</p>
            }
            <div class="actions">
              @if (confirming() !== visit.id) {
                <a class="pill" [routerLink]="['/visits', visit.id, day()]" [attr.aria-label]="'Open visit: ' + visit.name">Open visit</a>
              }
              @if (session().appointments.canSave) {
                @if (confirming() === visit.id) {
                  <button
                    class="filled"
                    type="button"
                    [disabled]="locked() || busy().has(visit.id)"
                    [attr.aria-label]="'Yes, ' + visit.asks + ' ' + visit.name"
                    (click)="confirm(visit, $event)"
                  >
                    Yes, {{ visit.asks }}
                  </button>
                  <button
                    type="button"
                    [id]="'keep-' + visit.id"
                    [disabled]="busy().has(visit.id)"
                    [attr.aria-label]="'Keep ' + visit.name"
                    [attr.aria-describedby]="'question-' + visit.id"
                    (click)="keep(visit)"
                  >
                    Keep
                  </button>
                } @else {
                  @if (visit.cancelled) {
                    <button
                      type="button"
                      [id]="'restore-' + visit.id"
                      [disabled]="locked() || busy().has(visit.id)"
                      [attr.aria-label]="'Restore ' + visit.name"
                      (click)="restore(visit, $event)"
                    >
                      Restore
                    </button>
                  } @else {
                    <button
                      type="button"
                      [id]="'edit-' + visit.id"
                      [disabled]="locked() || busy().has(visit.id)"
                      [attr.aria-label]="'Edit ' + visit.name"
                      (click)="edit.emit(visit.appointment)"
                    >
                      Edit
                    </button>
                  }
                  <button
                    type="button"
                    [id]="'ask-' + visit.id"
                    [disabled]="locked() || busy().has(visit.id)"
                    [attr.aria-label]="changes[visit.asks].label + ' ' + visit.name"
                    (click)="ask(visit)"
                  >
                    {{ changes[visit.asks].label }}
                  </button>
                }
              }
            </div>
          </li>
        }
      </ul>
    } @else {
      <p class="none">{{ empty() }}</p>
    }
    @if (failed()) {
      <p class="notice" role="alert">{{ failed() }}</p>
    }
    <p class="status" role="status">{{ status() }}</p>
    @if (session().appointments.canSave) {
      <button type="button" id="book" class="filled" [disabled]="locked()" (click)="book.emit()">Book on this day</button>
    }
  `,
  styles: `
    :host {
      gap: 14px;
    }
    h2 {
      display: flex;
      align-items: flex-end;
      gap: 14px;
    }
    .stat {
      line-height: 0.85;
    }
    .name {
      font-size: 24px;
      line-height: 1.05;
      letter-spacing: -0.02em;
    }
    ul {
      display: flex;
      flex-direction: column;
      gap: 14px;
      width: 100%;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li,
    .none {
      width: 100%;
      padding-top: 14px;
      border-top: var(--border) solid var(--text);
      overflow-wrap: anywhere;
    }
    .none,
    .about {
      font-weight: 600;
    }
    .title {
      font-weight: 800;
      font-size: 20px;
    }
    /* Keeps the lines of a list of things to bring. */
    .note {
      white-space: pre-line;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 10px;
    }
    .status {
      font-weight: 600;
    }
    /* Always there, so that screen readers notice its text, but without a gap of its own. */
    .status:empty {
      margin-top: -14px;
    }
    .filled {
      border-color: var(--on-blue);
      background: var(--on-blue);
      color: var(--on-yellow);
      font-weight: 800;
    }
    @media (max-width: 767.98px) {
      .filled {
        min-height: 48px;
      }
      .stat {
        font-size: 84px;
      }
      .name {
        font-size: 22px;
      }
    }
  `,
})
export class DayPanel {
  readonly day = input.required<string>();
  readonly appointments = input.required<readonly Appointment[]>();
  /** Said when there is nothing to list. */
  readonly empty = input.required<string>();
  readonly session = input.required<AccountSession>();
  /** What was just done. */
  readonly status = model.required<string>();
  /** While the form saves, so an edit that fails is still there to try again. */
  readonly locked = input(false);
  readonly book = output();
  readonly edit = output<Appointment>();
  /** The id of an appointment that is gone. */
  readonly deleted = output<string>();

  protected readonly weekdayName = weekdayName;
  protected readonly monthName = monthName;
  protected readonly number = computed(() => Number(this.day().slice(8)));
  protected readonly visits = computed(() => this.appointments().map(visitOf));

  protected readonly changes = CHANGES;
  protected readonly confirming = linkedSignal<string, string | null>({ source: this.day, computation: () => null });
  protected readonly busy = signal<ReadonlySet<string>>(new Set());
  protected readonly failed = linkedSignal({ source: this.day, computation: () => '' });

  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  /** "Keep" gets the focus, so pressing twice changes nothing. */
  protected ask({ id }: Visit): void {
    this.failed.set('');
    this.status.set('');
    this.confirming.set(id);
    this.focus(`keep-${id}`);
  }

  protected keep({ id }: Visit): void {
    this.confirming.set(null);
    this.focus(`ask-${id}`);
  }

  protected confirm(visit: Visit, { detail: clicks }: MouseEvent): void {
    // "Yes" can appear under the button that asks, where a double click would answer the question.
    if (clicks < 2) void this.change(visit, visit.asks);
  }

  protected restore(visit: Visit, { detail: clicks }: MouseEvent): void {
    // "Restore" appears under "Yes, cancel", where the second half of a double click would undo it.
    if (clicks < 2) void this.change(visit, 'restore');
  }

  protected async change({ id, name }: Visit, change: Change): Promise<void> {
    if (this.busy().has(id)) return;
    this.failed.set('');
    this.status.set('');
    this.busy.update((ids) => new Set(ids).add(id));
    const day = this.day();
    const session = this.session();
    let failed = '';
    try {
      if (change === 'delete') await session.deleteAppointment(id);
      else await session.appointments.setStatus(id, change === 'cancel' ? 'cancelled' : 'scheduled');
    } catch (error) {
      console.error(error);
      failed =
        error instanceof DeletedElsewhereError
          ? `${name} was deleted in another tab.`
          : `Could not ${change} ${name}. Try again.`;
    }
    this.busy.update((ids) => new Set([...ids].filter((other) => other !== id)));
    // Another screen or account has taken over; outputs can no longer be used.
    if (this.destroyRef.destroyed || !this.session().isCurrent()) return;
    // The question may have moved to another appointment meanwhile.
    if (this.confirming() === id) this.confirming.set(null);
    if (failed) this.failed.set(failed);
    else this.status.set(CHANGES[change].done);
    if (!failed && change === 'delete') this.deleted.emit(id);
    if (this.day() !== day || this.confirming()) return;
    if (change === 'restore') this.focus(`${failed ? 'restore' : 'edit'}-${id}`);
    else this.focus(`${!failed && change === 'cancel' ? 'restore' : 'ask'}-${id}`);
  }

  /**
   * Falls back to the day when the appointment is gone. Does nothing when the visitor has
   * gone on to type somewhere else.
   */
  private focus(id: string): void {
    afterNextRender(
      {
        write: () => {
          if (document.activeElement?.matches('input, select, textarea')) return;
          (document.getElementById(id) ?? document.getElementById('day'))?.focus();
        },
      },
      { injector: this.injector },
    );
  }
}
