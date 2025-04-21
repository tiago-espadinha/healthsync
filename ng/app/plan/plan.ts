import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import type { Appointment } from '../../../src/types';
import { AccountData } from '../data/account-data';
import { Clock } from '../data/clock';
import { occurrences } from '../data/recurrence';
import { upcoming } from '../home/summary';
import { askedCheckup } from '../shell/asked';
import { AppointmentForm, type Draft } from './appointment-form';
import { DayPanel } from './day-panel';
import { MonthGrid } from './month-grid';
import { bookingsBetween, fullDay, weeksOf } from './month';

const COMING_UP = 4;

/** Belongs to one session: `App` creates a new one when the session changes. */
@Component({
  selector: 'hs-plan',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppointmentForm, DayPanel, MonthGrid],
  template: `
    @if (appointments.error(); as error) {
      <div class="notice" role="alert">
        <p>Appointments: {{ error }}</p>
        @if (appointments.onServer) {
          <!-- Not disabled while loading, which would lose the focus. -->
          <button type="button" [attr.aria-disabled]="appointments.loading() || null" (click)="retry()">Retry</button>
        }
      </div>
    }

    <hs-month-grid [(selected)]="selected" [today]="clock.today()" [bookings]="bookings()" />

    <div class="side">
      <hs-day-panel
        [day]="selected()"
        [appointments]="onDay()"
        [empty]="empty() ?? 'Nothing booked. A free day.'"
        [session]="session"
        [(status)]="status"
        [locked]="saving()"
        (book)="book()"
        (edit)="startEdit($event)"
        (deleted)="afterDelete($event)"
      />

      @if (draft(); as open) {
        <section class="block block-yellow" aria-labelledby="booking">
          <h2 id="booking" tabindex="-1">{{ open.appointment ? 'Edit appointment' : 'Book an appointment' }}</h2>
          @for (current of [open]; track current) {
            <hs-appointment-form
              [draft]="current"
              [session]="session"
              [(saving)]="saving"
              (saved)="afterSave($event)"
              (unlinked)="sayUnlinked()"
              (closed)="close()"
            />
          }
          <p class="saving" role="status">{{ saving() ? 'Saving…' : '' }}</p>
        </section>
      }

      <section class="block block-subtle" aria-labelledby="coming-up">
        <h2 id="coming-up" class="block-label">Coming up</h2>
        @if (visits().length > 0) {
          <ul class="rows">
            @for (visit of visits(); track visit.id) {
              <li>
                <span class="number">{{ visit.dayNumber }}</span>
                <div class="what">
                  <p class="name">{{ visit.title }}, {{ visit.doctor }}</p>
                  <p class="meta">{{ visit.rest }}</p>
                </div>
                <span class="left">{{ daysText(visit.daysLeft) }}</span>
              </li>
            }
          </ul>
        } @else {
          <p>{{ empty() ?? 'Nothing planned. New appointments show up here.' }}</p>
        }
      </section>
    </div>
    <p class="visually-hidden" role="status">{{ announced() }}</p>
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--gap-block);
    }
    .notice {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
    }
    hs-month-grid {
      flex: 3 1 480px;
    }
    .side {
      display: flex;
      flex: 2 1 300px;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--gap-block);
      min-width: 0;
    }
    .side > * {
      flex: 1 1 300px;
    }
    .block-subtle {
      gap: 10px;
    }
    .saving {
      font-weight: 600;
    }
    .saving:empty {
      margin-top: -16px;
    }
    .rows > li {
      flex-wrap: nowrap;
      padding: 10px 0;
    }
    .rows > li:last-child {
      border-bottom: 0;
    }
    .number {
      flex: none;
      width: 52px;
      font-weight: 800;
      font-size: 30px;
      line-height: 1;
      letter-spacing: -0.03em;
    }
    .what {
      flex: 1;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .name,
    .left {
      font-weight: 600;
    }
    .left {
      flex: none;
    }
    li:first-child .left {
      font-weight: 800;
    }
    @media (max-width: 767.98px) {
      hs-month-grid,
      .side,
      .side > * {
        flex-basis: 100%;
      }
      .number {
        width: 44px;
        font-size: 28px;
      }
    }
  `,
})
export class Plan {
  protected readonly session = inject(AccountData).session();
  protected readonly appointments = this.session.appointments;
  protected readonly clock = inject(Clock);

  protected readonly selected = signal(this.clock.today());
  /** Only a new month gives new bookings to work out. */
  private readonly month = computed(() => this.selected().slice(0, 7));
  protected readonly bookings = computed(() => {
    const days = weeksOf(`${this.month()}-01`).flat();
    return bookingsBetween(this.appointments.items(), days[0], days[days.length - 1]);
  });
  protected readonly onDay = computed(() => this.bookings().get(this.selected()) ?? []);
  protected readonly visits = computed(() => upcoming(this.appointments.items(), this.clock.now()).slice(0, COMING_UP));

  /** Said instead of "nothing booked" while that is not known. */
  protected readonly empty = computed(() => {
    if (this.appointments.loading()) return 'Loading your appointments…';
    return this.appointments.error() ? 'Your appointments could not be shown.' : undefined;
  });
  protected readonly announced = computed(() => {
    const count = this.onDay().filter(({ status }) => status !== 'cancelled').length;
    const booked = count === 0 ? (this.empty() ?? 'Nothing booked.') : `${count} ${count === 1 ? 'appointment' : 'appointments'}.`;
    return `${fullDay(this.selected())}. ${booked}`;
  });

  /** The booking or edit in the form, if it is open. */
  protected readonly draft = signal<Draft | null>(this.askedDraft());
  protected readonly saving = signal(false);
  /** What was just done. Gone once another day is selected. */
  protected readonly status = linkedSignal({ source: this.selected, computation: () => '' });
  private readonly form = viewChild(AppointmentForm);
  private readonly injector = inject(Injector);

  constructor() {
    if (this.draft()) this.focus('booking');
  }

  protected book(): void {
    const day = this.selected();
    const draft = this.draft();
    if (draft && !draft.appointment) this.form()?.moveTo(day);
    else this.draft.set({ day });
    this.status.set('');
    this.focus('booking');
  }

  protected startEdit(appointment: Appointment): void {
    this.draft.set({ day: this.selected(), appointment });
    this.status.set('');
    this.focus('booking');
  }

  protected afterSave(date: string): void {
    const id = this.draft()?.appointment?.id;
    const day = this.selected();
    const saved = this.appointments.items().find((appointment) => appointment.id === id);
    // An edited series may still have a date on the selected day.
    if (!saved || occurrences(saved, day, day).length === 0) this.selected.set(date);
    this.draft.set(null);
    this.status.set(id === undefined ? 'Appointment booked.' : 'Changes saved.');
    this.focus(id === undefined ? 'day' : `edit-${id}`);
  }

  protected sayUnlinked(): void {
    this.status.set('Appointment booked, but your checkup could not be updated.');
  }

  protected afterDelete(id: string): void {
    if (this.draft()?.appointment?.id !== id) return;
    this.draft.set(null);
    // A save of the deleted appointment has nobody left to report to.
    this.saving.set(false);
  }

  protected close(): void {
    const id = this.draft()?.appointment?.id;
    this.draft.set(null);
    this.focus(id === undefined ? 'book' : `edit-${id}`);
  }

  /** Care names the checkup whose "Book" led here. */
  private askedDraft(): Draft | null {
    const asked = askedCheckup(inject(Router));
    const checkup = this.session.checkups.items().find((row) => row.id === asked);
    return checkup ? { day: this.clock.today(), checkup } : null;
  }

  protected daysText(days: number): string {
    if (days === 0) return 'Today';
    return days === 1 ? '1 day' : `${days} days`;
  }

  protected async retry(): Promise<void> {
    if (this.appointments.loading()) return;
    await this.appointments.load();
    if (!this.appointments.error()) this.focus('day');
  }

  /**
   * The pressed button may be gone, which would send keyboard users back to the top. Does
   * nothing when the visitor has gone on to type somewhere.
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
