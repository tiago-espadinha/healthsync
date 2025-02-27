import type { Appointment } from '../../../src/types';
import { clockTime } from '../readings/format';
import { addDays, addMonths, dayOf, daysBetween, monthsBetween } from './days';

type Series = Pick<Appointment, 'date' | 'recurrence'>;

const inDays = { add: addDays, between: daysBetween };
const inMonths = { add: addMonths, between: monthsBetween };

const STEPS = {
  weekly: { ...inDays, size: 7 },
  biweekly: { ...inDays, size: 14 },
  monthly: { ...inMonths, size: 1 },
  yearly: { ...inMonths, size: 12 },
};

/** Every day from `from` on, without an end when the appointment repeats. */
function* daysFrom({ date, recurrence }: Series, from: string): Generator<string> {
  // Appointments saved before repeats existed have no `recurrence`.
  if (!recurrence || recurrence === 'none') {
    if (date >= from) yield date;
    return;
  }
  const { add, between, size } = STEPS[recurrence];
  // Each day is counted from the first one, so the 31st returns after a shorter month.
  for (let index = Math.max(0, Math.floor(between(date, from) / size)); ; index++) {
    const day = add(date, index * size);
    if (day >= from) yield day;
  }
}

/** The days of an appointment from `from` to `to`, both included. */
export function occurrences(series: Series, from: string, to: string): string[] {
  const days: string[] = [];
  for (const day of daysFrom(series, from)) {
    if (day > to) break;
    days.push(day);
  }
  return days;
}

/** The last day of an appointment up to `to`, that day included, if there is one. */
export function lastOccurrence({ date, recurrence }: Series, to: string): string | undefined {
  if (date > to) return undefined;
  if (!recurrence || recurrence === 'none') return date;
  const { add, between, size } = STEPS[recurrence];
  const index = Math.floor(between(date, to) / size);
  const day = add(date, index * size);
  // Months are counted without looking at the date in them, so this can be one too far.
  return day > to ? add(date, (index - 1) * size) : day;
}

/** The day of the first one that has not started, if there is one. */
export function nextOccurrence(series: Series & Pick<Appointment, 'time'>, now: Date): string | undefined {
  const today = dayOf(now);
  const started = series.time.slice(0, 5) < clockTime(now);
  return daysFrom(series, started ? addDays(today, 1) : today).next().value;
}
