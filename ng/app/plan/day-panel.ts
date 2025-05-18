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
import { appointmentName } from '../data/appointment-name';
import type { AccountSession } from '../data/account-data';
import { DeletedElsewhereError } from '../data/collection';
import { repeatOf } from '../data/recurrence';
import { capitalized } from '../readings/format';
import { fullDay, isCancelled, monthName, weekdayName, type Booking } from './month';
import { REPEATS } from './repeats';

/** What each change is called: once done, and in the message after a failure. */
const CHANGES = {
  cancel: { verb: 'cancel', done: 'Appointment cancelled.' },
  'cancel-date': { verb: 'cancel', done: 'Date cancelled.' },
  restore: { verb: 'restore', done: 'Appointment restored.' },
  'restore-date': { verb: 'restore', done: 'Date restored.' },
  delete: { verb: 'delete', done: 'Appointment deleted.' },
};

type Change = keyof typeof CHANGES;

/** One date of an appointment as the panel shows it. */
function visitOf(booking: Booking) {
  const { appointment, originalDay, day } = booking;
  const { id, doctorName: doctor, notes, status } = appointment;
  const title = appointmentName(appointment);
  const time = booking.time.slice(0, 5);
  // One that is over cannot be cancelled any more.
  const asks: 'cancel' | 'delete' = status === 'cancelled' || status === 'completed' ? 'delete' : 'cancel';
  const repeat = repeatOf(appointment);
  /** This date alone is cancelled, and the rest of the series is not. */
  const skipped = booking.cancelled && asks === 'cancel';
  return {
    key: `${id} ${originalDay}`,
    id,
    originalDay,
    booking,
    title,
    doctor,
    notes,
    time,
    name: `${title} at ${time}, ${doctor}`,
    cancelled: isCancelled(booking),
    skipped,
    asks,
    /** Whether cancelling has to ask which dates are meant. */
    choice: repeat !== undefined && asks === 'cancel',
    label: asks === 'cancel' ? 'Cancel' : 'Delete',
    question:
      asks === 'cancel'
        ? repeat
          ? 'Cancel only this date, or every date of this appointment, past ones included?'
          : 'Cancel this appointment?'
        : [
            `Delete this appointment${repeat ? ' on every date, past ones included' : ''}?`,
            'This cannot be undone.',
            'Questions and notes for its visits are deleted too.',
          ].join(' '),
    about: [
      (status === 'cancelled' || status === 'completed') && `${capitalized(status)}.`,
      skipped && 'This date is cancelled.',
      day !== originalDay && `Moved from ${fullDay(originalDay)}.`,
      repeat && `Repeats ${REPEATS[repeat].toLowerCase()}.`,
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
        @for (visit of visits(); track visit.key) {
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
                <a class="pill" [routerLink]="['/visits', visit.id, visit.originalDay]" [attr.aria-label]="'Open visit: ' + visit.name"
                  >Open visit</a
                >
              }
              @if (session().appointments.canSave) {
                @if (confirming() === visit.id) {
                  @if (visit.choice) {
                    <button
                      class="filled"
                      type="button"
                      [disabled]="locked() || busy().has(visit.id)"
                      [attr.aria-label]="'Only this date: cancel ' + visit.name"
                      (click)="confirm(visit, 'cancel-date', $event)"
                    >
                      Only this date
                    </button>
                    <button
                      type="button"
                      [disabled]="locked() || busy().has(visit.id)"
                      [attr.aria-label]="'Every date: cancel ' + visit.name"
                      (click)="confirm(visit, 'cancel', $event)"
                    >
                      Every date
                    </button>
                  } @else {
                    <button
                      class="filled"
                      type="button"
                      [disabled]="locked() || busy().has(visit.id)"
                      [attr.aria-label]="'Yes, ' + visit.asks + ' ' + visit.name"
                      (click)="confirm(visit, visit.asks, $event)"
                    >
                      Yes, {{ visit.asks }}
                    </button>
                  }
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
                      (click)="edit.emit(visit.booking)"
                    >
                      Edit
                    </button>
                  }
                  <!-- The series of a cancelled date is cancelled from one of its other dates. -->
                  @if (!visit.skipped) {
                    <button
                      type="button"
                      [id]="'ask-' + visit.id"
                      [disabled]="locked() || busy().has(visit.id)"
                      [attr.aria-label]="visit.label + ' ' + visit.name"
                      (click)="ask(visit)"
                    >
                      {{ visit.label }}
                    </button>
                  }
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
  readonly bookings = input.required<readonly Booking[]>();
  /** Said when there is nothing to list. */
  readonly empty = input.required<string>();
  readonly session = input.required<AccountSession>();
  /** What was just done. */
  readonly status = model.required<string>();
  /** While the form saves, so an edit that fails is still there to try again. */
  readonly locked = input(false);
  readonly book = output();
  readonly edit = output<Booking>();
  /** The id of an appointment that is gone. */
  readonly deleted = output<string>();

  protected readonly weekdayName = weekdayName;
  protected readonly monthName = monthName;
  protected readonly number = computed(() => Number(this.day().slice(8)));
  protected readonly visits = computed(() => this.bookings().map(visitOf));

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

  protected confirm(visit: Visit, change: Change, { detail: clicks }: MouseEvent): void {
    // The answers can appear under the button that asks, where a double click would give one.
    if (clicks < 2) void this.change(visit, change);
  }

  protected restore(visit: Visit, { detail: clicks }: MouseEvent): void {
    // "Restore" appears under "Yes, cancel", where the second half of a double click would undo it.
    // A date cancelled alone is restored alone, which leaves the status of a completed series as it is.
    const { appointment, cancelled } = visit.booking;
    if (clicks < 2) void this.change(visit, cancelled && appointment.status !== 'cancelled' ? 'restore-date' : 'restore');
  }

  protected async change(visit: Visit, change: Change): Promise<void> {
    const { id, name } = visit;
    if (this.busy().has(id)) return;
    this.failed.set('');
    this.status.set('');
    this.busy.update((ids) => new Set(ids).add(id));
    const day = this.day();
    let failed = '';
    try {
      await this.apply(visit, change);
    } catch (error) {
      console.error(error);
      failed =
        error instanceof DeletedElsewhereError
          ? `${name} was deleted in another tab.`
          : `Could not ${CHANGES[change].verb} ${name}. Try again.`;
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
    if (change === 'restore' || change === 'restore-date') this.focus(`${failed ? 'restore' : 'edit'}-${id}`);
    else this.focus(`${!failed && change !== 'delete' ? 'restore' : 'ask'}-${id}`);
  }

  private apply({ id, originalDay }: Visit, change: Change): Promise<void> {
    const session = this.session();
    const { appointments } = session;
    if (change === 'delete') return session.deleteAppointment(id);
    if (change === 'cancel') return appointments.setStatus(id, 'cancelled');
    if (change === 'restore') return appointments.setStatus(id, 'scheduled');
    // The rest of this date's change stays: a moved date is cancelled, and restored, where it is.
    const stored = appointments.items().find((row) => row.id === id)?.exceptions?.[originalDay];
    const moved = { ...stored };
    delete moved.cancelled;
    if (change === 'cancel-date') return appointments.changeDate(id, originalDay, { ...moved, cancelled: true });
    return appointments.changeDate(id, originalDay, Object.keys(moved).length > 0 ? moved : undefined);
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
