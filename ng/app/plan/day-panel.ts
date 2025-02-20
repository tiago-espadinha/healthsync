import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Appointment } from '../../../src/types';
import { capitalized } from '../readings/format';
import { monthName, weekdayName } from './month';
import { REPEATS } from './repeats';

/** What is booked on the selected day, cancelled appointments included. */
@Component({
  selector: 'hs-day-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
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
            @if (visit.about) {
              <p class="about">{{ visit.about }}</p>
            }
          </li>
        }
      </ul>
    } @else {
      <p class="none">{{ empty() }}</p>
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
    @media (max-width: 767.98px) {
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

  protected readonly weekdayName = weekdayName;
  protected readonly monthName = monthName;
  protected readonly number = computed(() => Number(this.day().slice(8)));
  protected readonly visits = computed(() =>
    this.appointments().map(({ id, type, doctorName, time, status, recurrence }) => ({
      id,
      title: capitalized(type),
      doctor: doctorName,
      time: time.slice(0, 5),
      about: [
        (status === 'cancelled' || status === 'completed') && `${capitalized(status)}.`,
        recurrence && recurrence !== 'none' && `Repeats ${REPEATS[recurrence].toLowerCase()}.`,
      ]
        .filter(Boolean)
        .join(' '),
    })),
  );
}
