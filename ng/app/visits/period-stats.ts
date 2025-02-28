import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { AccountSession } from '../data/account-data';
import { Clock } from '../data/clock';
import { dateOf } from '../data/days';
import { Topic } from '../home/topic';
import { dateText, hoursAndMinutes, numberText, sleepText } from '../readings/format';
import { doseCount, readingStats, within, type Period, type Visit } from './visit';

interface Tile {
  readonly label: string;
  /** Missing when there is nothing to show; `note` says why. */
  readonly value?: string;
  readonly note: string;
  readonly yellow?: boolean;
}

const counted = (count: number, one: string) => `${numberText(count)} ${one}${count === 1 ? '' : 's'}`;

type Stats = ReturnType<typeof readingStats>;

function pressureTile(pressure: Stats['pressure']): Tile {
  const label = 'Blood pressure';
  if (!pressure) return { label, note: 'None logged.' };
  const { systolic, diastolic, high } = pressure;
  const value = `${Math.round(systolic.average)}/${diastolic ? Math.round(diastolic.average) : '?'}`;
  return { label, value, note: `Average of ${counted(systolic.count, 'reading')}, ${high} at or above 130/80.` };
}

function weightTile(weight: Stats['weight']): Tile {
  const label = 'Weight';
  if (!weight) return { label, note: 'None logged.' };
  const value = `${numberText(weight.latest)} kg`;
  if (weight.count === 1) return { label, value, note: 'One reading.' };
  const change = Math.round(weight.change * 10) / 10;
  const words = change === 0 ? 'No change' : `${change < 0 ? 'Down' : 'Up'} ${numberText(Math.abs(change))} kg`;
  return { label, value, note: `${words} over ${counted(weight.count, 'reading')}.` };
}

function sleepTile(sleep: Stats['sleep']): Tile {
  const label = 'Sleep';
  if (!sleep) return { label, note: 'None logged.' };
  const { hours, minutes } = hoursAndMinutes(sleep.average);
  // Without the last unit it fits on one line of a phone.
  const value = hours > 0 && minutes > 0 ? `${hours} h ${minutes}` : sleepText(sleep.average);
  return { label, value, note: `Average of ${counted(sleep.count, 'night')}.` };
}

/** The readings and doses a visit looks back on. */
@Component({
  selector: 'hs-period-stats',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Topic],
  template: `
    <hs-topic class="block" [label]="heading()" [source]="session().healthRecords">
      <span aside class="range">{{ range() }}</span>
      @if (!period().last) {
        <p class="meta">No earlier visit to {{ visit().appointment.doctorName }} was found in Plan.</p>
      }
      <ul>
        @for (tile of tiles(); track tile.label) {
          <li [class.block-yellow]="tile.yellow">
            <p class="label">{{ tile.label }}</p>
            @if (tile.value) {
              <p class="value">{{ tile.value }}</p>
            }
            <p class="meta">{{ tile.note }}</p>
          </li>
        }
      </ul>
    </hs-topic>
  `,
  styles: `
    :host {
      display: flex;
    }
    hs-topic {
      flex: 1;
      gap: 14px;
    }
    .range {
      color: var(--text-muted);
    }
    ul {
      display: grid;
      flex: 1;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      width: 100%;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 6px;
      padding: 18px 20px;
      border-radius: 18px;
      background: var(--surface-subtle);
      color: var(--text);
      overflow-wrap: anywhere;
    }
    li.block-yellow {
      background: var(--yellow);
    }
    .label {
      font-weight: 600;
    }
    .value {
      font-weight: 800;
      font-size: 44px;
      line-height: 1;
      letter-spacing: -0.03em;
    }
    @media (max-width: 767.98px) {
      hs-topic {
        gap: 12px;
      }
      .range {
        font-size: var(--text-meta);
      }
      ul {
        gap: 10px;
      }
      li {
        justify-content: flex-start;
        gap: 4px;
        padding: 14px;
      }
      .label {
        font-size: 14px;
      }
      .value {
        font-size: 30px;
      }
    }
  `,
})
export class PeriodStats {
  readonly visit = input.required<Visit>();
  readonly period = input.required<Period>();
  readonly session = input.required<AccountSession>();
  private readonly clock = inject(Clock);

  private readonly isPast = computed(() => this.visit().day < this.clock.today());
  protected readonly heading = computed(() => {
    if (this.period().last) return this.isPast() ? 'Since the visit before' : 'Since your last visit';
    return this.isPast() ? 'The 3 months before' : 'The last 3 months';
  });
  protected readonly range = computed(() => {
    const thisYear = dateOf(this.clock.today()).getFullYear();
    const from = dateText(new Date(this.period().from), thisYear);
    return `${from} to ${this.isPast() ? dateText(dateOf(this.visit().day), thisYear) : 'today'}`;
  });

  protected readonly tiles = computed(() => {
    const { pressure, weight, sleep } = readingStats(within(this.session().healthRecords.items(), this.period()));
    return [pressureTile(pressure), weightTile(weight), sleepTile(sleep), this.dosesTile()];
  });

  private dosesTile(): Tile {
    const { medications } = this.session();
    const tile = { label: 'Doses taken', yellow: true };
    if (medications.onServer) return { ...tile, note: 'Not available with an account yet.' };
    if (medications.error()) return { ...tile, note: 'Your medications could not be shown.' };
    const doses = doseCount(medications.items(), this.period(), this.clock.now());
    if (!doses) return { ...tile, note: 'None recorded.' };
    return { ...tile, value: `${doses.percent}%`, note: doses.missed === 0 ? 'None missed.' : `${numberText(doses.missed)} missed.` };
  }
}
