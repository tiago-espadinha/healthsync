import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { AccountData } from '../data/account-data';
import { Clock } from '../data/clock';
import { upcoming } from '../home/summary';
import { DayPanel } from './day-panel';
import { MonthGrid } from './month-grid';
import { bookingsBetween, fullDay, weeksOf } from './month';

const COMING_UP = 4;

/** Belongs to one session: `App` creates a new one when the session changes. */
@Component({
  selector: 'hs-plan',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DayPanel, MonthGrid],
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
      <hs-day-panel [day]="selected()" [appointments]="onDay()" [empty]="empty() ?? 'Nothing booked. A free day.'" />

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
  protected readonly bookings = computed(() => {
    const days = weeksOf(this.selected()).flat();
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

  protected daysText(days: number): string {
    if (days === 0) return 'Today';
    return days === 1 ? '1 day' : `${days} days`;
  }

  protected async retry(): Promise<void> {
    if (this.appointments.loading()) return;
    await this.appointments.load();
    // The button is gone, which would send keyboard users back to the top.
    if (!this.appointments.error()) document.getElementById('day')?.focus();
  }
}
