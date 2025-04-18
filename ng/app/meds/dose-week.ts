import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Medication } from '../../../src/types';
import { doseWeek, type DoseState } from '../data/doses';
import { weekdayName } from '../plan/month';

type Day = { day: string; state: DoseState };

/** The squares of one row in words, such as "taken 5 of 6 days, missed Friday, still due today". */
function summaryOf(days: Day[]): string {
  const taken = days.filter(({ state }) => state === 'taken').length;
  const missed = days.filter(({ state }) => state === 'missed').map(({ day }) => weekdayName(day));
  const total = taken + missed.length;
  const due = days.filter(({ state }) => state === 'due').map(({ day }) => (day === days.at(-1)!.day ? 'today' : weekdayName(day)));
  const all = total === 1 ? 'taken on 1 day' : `taken on all ${total} days`;
  const parts = [
    total > 0 && (missed.length === 0 ? all : `taken ${taken} of ${total} ${total === 1 ? 'day' : 'days'}`),
    missed.length > 0 && `missed ${missed.join(', ')}`,
    due.length > 0 && `still due ${due.join(' and ')}`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'no doses yet';
}

/** Each medication in the last 7 days, today last. */
@Component({
  selector: 'hs-dose-week',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block block-inverse', role: 'region', 'aria-labelledby': 'week' },
  template: `
    <div class="head">
      <h2 id="week" class="block-label">This week</h2>
      @if (!empty() && total() > 0) {
        <p class="total">{{ taken() }} of {{ total() }}<span class="visually-hidden"> doses taken</span></p>
      }
    </div>
    @if (empty(); as text) {
      <p>{{ text }}</p>
    } @else {
      @for (row of rows(); track row.id) {
        <div class="row">
          <span class="name">{{ row.name }}</span>
          <div class="days" role="img" [attr.aria-label]="row.name + ': ' + row.summary">
            @for (day of row.days; track day.day) {
              <span [class]="day.state"></span>
            }
          </div>
        </div>
      }
      <div class="days letters" aria-hidden="true">
        @for (day of rows()[0].days; track day.day) {
          <span>{{ weekdayName(day.day).charAt(0) }}</span>
        }
      </div>
      <p class="meta">
        Filled is taken, hollow is missed, dashed is still due.
        @if (hasNone()) {
          A dot is before you added it.
        }
      </p>
    }
  `,
  styles: `
    :host {
      gap: 14px;
    }
    .head,
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px 10px;
      width: 100%;
    }
    .total {
      font-weight: 800;
      font-size: 24px;
      line-height: 1.2;
      letter-spacing: -0.02em;
    }
    .name {
      flex: 1 1 84px;
      min-width: 0;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .days {
      display: flex;
      flex: none;
      gap: 6px;
      margin-left: auto;
    }
    .days span {
      display: grid;
      place-items: center;
      width: 24px;
      height: 24px;
      border-radius: 6px;
    }
    .taken {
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
    .none::before {
      content: '';
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--chart-neutral);
    }
    .letters {
      color: var(--text-muted);
      font-weight: 600;
      font-size: 12px;
    }
    .letters span:last-child {
      color: var(--text);
    }
    /* Keeps the names beside the squares when two blocks share a tablet row. */
    @media (max-width: 1023.98px) {
      .days {
        gap: 5px;
      }
      .days span {
        width: 22px;
        height: 22px;
      }
    }
    @media (max-width: 767.98px) {
      :host {
        gap: 12px;
      }
      .total {
        font-size: 22px;
      }
    }
  `,
})
export class DoseWeek {
  /** Sorted by time. */
  readonly medications = input.required<readonly Medication[]>();
  readonly now = input.required<Date>();
  /** Said instead of the chart. */
  readonly empty = input<string>();

  protected readonly weekdayName = weekdayName;
  protected readonly rows = computed(() => {
    const medications = this.medications();
    return medications.map((medication) => {
      const { id, name, time } = medication;
      // Taken more than once a day, a medication has a row for each time.
      const repeated = medications.some((other) => other.id !== id && other.name === name);
      const days = doseWeek(medication, this.now());
      return { id, name: repeated ? `${name} ${time.slice(0, 5)}` : name, days, summary: summaryOf(days) };
    });
  });
  private readonly states = computed(() => this.rows().flatMap(({ days }) => days.map(({ state }) => state)));
  protected readonly taken = computed(() => this.states().filter((state) => state === 'taken').length);
  protected readonly total = computed(() => this.taken() + this.states().filter((state) => state === 'missed').length);
  protected readonly hasNone = computed(() => this.states().includes('none'));
}
