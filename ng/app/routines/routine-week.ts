import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { RoutineState, RoutineWeek as Row } from '../data/routines';
import { weekdayName } from '../plan/month';
import { routineName } from './routine-text';

/** The squares of one row in words, such as "done 2 of 3 days, missed Tuesday, still due today". */
function summaryOf(days: Row['days'], done: number, total: number): string {
  const named = (wanted: RoutineState) => days.filter(({ state }) => state === wanted).map(({ day }) => weekdayName(day));
  const missed = named('missed');
  const ahead = named('ahead');
  const parts = [
    total > 0 && `done ${done} of ${total} ${total === 1 ? 'day' : 'days'}`,
    missed.length > 0 && `missed ${missed.join(', ')}`,
    named('due').length > 0 && 'still due today',
    ahead.length > 0 && `still to come ${ahead.join(', ')}`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'nothing asked for this week';
}

/** Each routine from Monday to Sunday. */
@Component({
  selector: 'hs-routine-week',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block block-inverse', role: 'region', 'aria-labelledby': 'routine-week' },
  template: `
    <h2 id="routine-week" class="block-label">This week</h2>
    @if (empty(); as text) {
      <p>{{ text }}</p>
    } @else {
      @for (row of shown(); track row.id) {
        <div class="row">
          <div class="head">
            <span class="name">{{ row.name }}</span>
            @if (row.count) {
              <span class="count">{{ row.count }}</span>
            }
          </div>
          <div class="days" role="img" [attr.aria-label]="row.name + ': ' + row.summary">
            @for (day of row.days; track day.day) {
              <span [class]="day.state"></span>
            }
          </div>
        </div>
      }
      <div class="days letters" aria-hidden="true">
        @for (day of shown()[0].days; track day.day) {
          <span>{{ weekdayName(day.day).charAt(0) }}</span>
        }
      </div>
      <p class="meta">
        Filled is done, hollow is missed, dashed is still due today, a dot is still to come, dim is not asked for.
      </p>
    }
  `,
  styles: `
    :host {
      gap: 14px;
    }
    .row {
      display: flex;
      flex-direction: column;
      gap: 6px;
      width: 100%;
    }
    .head {
      display: flex;
      justify-content: space-between;
      gap: 12px;
    }
    .name {
      min-width: 0;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .count {
      flex: none;
      font-weight: 800;
    }
    .days {
      display: flex;
      gap: 6px;
    }
    .days span {
      display: grid;
      place-items: center;
      width: 24px;
      height: 24px;
      border-radius: 6px;
    }
    .done {
      background: var(--highlight-on-inverse);
      /* Filled boxes lose their fill in forced colours. */
      forced-color-adjust: none;
    }
    .missed {
      border: var(--border) solid var(--chart-neutral);
    }
    .due {
      border: 3px dashed var(--text);
    }
    .ahead::before {
      content: '';
      /* Keeps it apart from a day off in forced colours. */
      forced-color-adjust: none;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--chart-neutral);
    }
    .off {
      background: color-mix(in srgb, var(--text) 24%, transparent);
    }
    .letters {
      color: var(--text-muted);
      font-weight: 600;
      font-size: 12px;
    }
    @media (max-width: 767.98px) {
      :host {
        gap: 12px;
      }
      .days {
        gap: 5px;
      }
      .days span {
        width: 22px;
        height: 22px;
      }
    }
  `,
})
export class RoutineWeek {
  /** Sorted by time. */
  readonly week = input.required<readonly Row[]>();
  /** Said instead of the chart. */
  readonly empty = input<string>();

  protected readonly weekdayName = weekdayName;
  protected readonly shown = computed(() => {
    const week = this.week();
    return week.map(({ routine, days }) => {
      const name = routineName(routine);
      // Two routines of one metric are told apart by their times.
      const repeated = week.some((row) => row.routine.id !== routine.id && row.routine.metric === routine.metric);
      const done = days.filter(({ state }) => state === 'done').length;
      const total = done + days.filter(({ state }) => state === 'missed').length;
      return {
        id: routine.id,
        name: repeated ? `${name} ${routine.time}` : name,
        count: total > 0 ? `${done} of ${total}` : '',
        days,
        summary: summaryOf(days, done, total),
      };
    });
  });
}
