import { ChangeDetectionStrategy, Component, Injector, afterNextRender, computed, inject, input, model } from '@angular/core';
import { appointmentName } from '../data/appointment-name';
import { addMonths } from '../data/days';
import { dayAfterKey, fullDay, isCancelled, monthName, weekdayName, weeksOf, type Bookings } from './month';

/** The month of the selected day. The arrow keys move between days, Page Up and Page Down between months. */
@Component({
  selector: 'hs-month-grid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="head">
      <h2 id="month">
        {{ monthName(selected()) }}
        @if (year(); as year) {
          <small>{{ year }}</small>
        }
      </h2>
      <div class="arrows">
        <button type="button" [attr.aria-label]="'Previous month, ' + monthLabel(-1)" (click)="selected.set(monthFrom(-1))">
          <svg aria-hidden="true" viewBox="0 0 18 18"><path d="M11 4L6 9l5 5" /></svg>
        </button>
        <button type="button" [attr.aria-label]="'Next month, ' + monthLabel(1)" (click)="selected.set(monthFrom(1))">
          <svg aria-hidden="true" viewBox="0 0 18 18"><path d="M7 4l5 5-5 5" /></svg>
        </button>
      </div>
    </div>

    <div class="grid" role="grid" aria-labelledby="month">
      <div class="week names" role="row">
        @for (day of weeks()[0]; track $index) {
          <span role="columnheader" [attr.aria-label]="weekdayName(day)"
            >{{ weekdayName(day).slice(0, 1) }}<span class="wide">{{ weekdayName(day).slice(1, 3) }}</span></span
          >
        }
      </div>
      @for (week of cells(); track $index) {
        <div class="week" role="row">
          @for (cell of week; track cell.day) {
            <div role="gridcell">
              <button
                type="button"
                class="day"
                [class.outside]="cell.outside"
                [id]="'day-' + cell.day"
                [tabindex]="cell.day === selected() ? 0 : -1"
                [attr.aria-pressed]="cell.day === selected()"
                [attr.aria-current]="cell.day === today() ? 'date' : null"
                (click)="pick(cell.day)"
                (keydown)="move($event)"
              >
                <span class="visually-hidden">{{ cell.label }}</span>
                <span class="face" aria-hidden="true">
                  {{ cell.number }}
                  @if (cell.booked) {
                    <span class="chip">{{ cell.booked }}</span>
                  }
                </span>
              </button>
            </div>
          }
        </div>
      }
    </div>
    <p class="meta">Today is outlined. Pick any day to see what is booked.</p>
  `,
  styles: `
    :host {
      gap: 14px;
      padding: 24px;
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: 12px;
      width: 100%;
    }
    h2 {
      font-size: var(--text-display-s);
      line-height: 0.95;
      letter-spacing: -0.04em;
    }
    small {
      font-size: 0.4em;
      letter-spacing: -0.02em;
    }
    .arrows {
      display: flex;
      gap: 8px;
      margin-left: auto;
    }
    .arrows button {
      width: 48px;
      height: 48px;
      padding: 0;
    }
    svg {
      width: 18px;
      height: 18px;
      fill: none;
      stroke: currentColor;
      stroke-width: 2.5;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .grid {
      width: 100%;
    }
    .week {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
    }
    .names {
      padding-bottom: 6px;
      font-weight: 600;
      font-size: var(--text-meta);
    }
    .names > span {
      padding-left: 12px;
    }
    /* Buttons touch, and only their faces have gaps, so that a day is easy to hit on a phone. */
    .day {
      position: relative;
      display: block;
      width: 100%;
      height: 90px;
      padding: 3px;
      border: 0;
      border-radius: var(--radius-field);
      background: transparent;
      text-align: left;
    }
    .day:focus-visible {
      outline-offset: -1px;
    }
    .face {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
      height: 100%;
      padding: 8px 6px;
      border: 3px solid transparent;
      border-radius: var(--radius-field);
      background: var(--surface-subtle);
      font-weight: 800;
      font-size: 20px;
      letter-spacing: -0.02em;
    }
    .outside .face {
      background: transparent;
      color: var(--text-muted);
    }
    .day[aria-pressed='true'] .face {
      background: var(--blue);
      color: var(--on-blue);
    }
    .day[aria-current] .face {
      border-color: var(--text);
    }
    .chip {
      max-width: 100%;
      padding: 2px 6px;
      border-radius: var(--radius-pill);
      background: var(--yellow);
      color: var(--on-yellow);
      font-weight: 600;
      font-size: 12px;
      letter-spacing: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .day[aria-pressed='true'] .chip {
      background: var(--on-blue);
    }
    @media (max-width: 767.98px) {
      :host {
        gap: 10px;
        padding: 16px 8px 14px;
      }
      .head {
        align-items: center;
        gap: 8px;
        padding: 0 8px;
      }
      h2 {
        font-size: min(44px, 11vw);
      }
      .arrows {
        gap: 6px;
      }
      .arrows button {
        width: 44px;
        height: 44px;
      }
      .names {
        padding-bottom: 4px;
        font-size: 12px;
        text-align: center;
      }
      .names > span {
        padding: 0;
      }
      .wide {
        display: none;
      }
      .day {
        height: 56px;
        padding: 2px;
      }
      .face {
        align-items: center;
        justify-content: center;
        gap: 3px;
        padding: 0;
        border-radius: 12px;
        font-size: 17px;
        line-height: 1.4;
      }
      /* Every day keeps the room of the mark, so the numbers stay in line. */
      .face::after,
      .chip {
        width: 14px;
        height: 5px;
        padding: 0;
        border-radius: 3px;
        background: var(--text);
        content: '';
        text-indent: 100%;
      }
      .face::after {
        background: transparent;
      }
      .face:has(.chip)::after {
        display: none;
      }
      .day[aria-pressed='true'] .chip {
        background: var(--yellow);
      }
      .meta {
        padding: 0 8px;
      }
    }
    /* Seven days of 44 px need nearly the whole width of a small phone. */
    @media (max-width: 374.98px) {
      :host {
        margin-inline: -14px;
        padding-inline: 0;
      }
    }
    @media (forced-colors: active) {
      .day[aria-pressed='true'] .face {
        forced-color-adjust: none;
        background: Highlight;
        color: HighlightText;
      }
    }
  `,
})
export class MonthGrid {
  readonly selected = model.required<string>();
  readonly today = input.required<string>();
  readonly bookings = input.required<Bookings>();

  protected readonly monthName = monthName;
  protected readonly weekdayName = weekdayName;
  private readonly injector = inject(Injector);

  protected readonly year = computed(() => {
    const year = this.selected().slice(0, 4);
    return year === this.today().slice(0, 4) ? undefined : year;
  });
  /** Only a new month gives new weeks. */
  private readonly month = computed(() => this.selected().slice(0, 7));
  protected readonly weeks = computed(() => weeksOf(`${this.month()}-01`));
  protected readonly cells = computed(() =>
    this.weeks().map((week) =>
      week.map((day) => {
        const booked = (this.bookings().get(day) ?? []).filter((item) => !isCancelled(item));
        const names = booked.map((item) => `, ${appointmentName(item.appointment)} at ${item.time.slice(0, 5)}`);
        return {
          day,
          number: Number(day.slice(8)),
          outside: !day.startsWith(this.month()),
          label: fullDay(day) + names.join(''),
          booked: booked.length > 1 ? `${booked.length} visits` : booked.length === 1 ? appointmentName(booked[0].appointment) : '',
        };
      }),
    ),
  );

  protected monthFrom(count: number): string {
    return addMonths(this.selected(), count);
  }

  protected monthLabel(count: number): string {
    const day = this.monthFrom(count);
    return `${monthName(day)} ${day.slice(0, 4)}`;
  }

  protected move(event: KeyboardEvent): void {
    // Alt and an arrow goes back in the browser.
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const day = dayAfterKey(this.selected(), event.key);
    if (day === undefined) return;
    event.preventDefault();
    this.pick(day);
  }

  /** The focus follows, also when the day is in another month and its button is a new one. */
  protected pick(day: string): void {
    this.selected.set(day);
    afterNextRender({ write: () => document.getElementById(`day-${day}`)?.focus() }, { injector: this.injector });
  }
}
