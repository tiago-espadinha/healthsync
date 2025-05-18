import type { Appointment, DateChange } from '../../../src/types';
import { clockTime } from '../readings/format';
import { addDays, addMonths, dayOf, daysBetween, monthsBetween } from './days';

type Series = Pick<Appointment, 'date' | 'time' | 'recurrence' | 'exceptions'>;

/** One date of an appointment, as it now is. */
export interface Occurrence {
  /** The day the series gives it. It stays when the date is moved, so addresses and notes use it. */
  readonly originalDay: string;
  readonly day: string;
  readonly time: string;
  /** Whether this date alone is cancelled; the appointment's status is about all of them. */
  readonly cancelled: boolean;
}

const inDays = { add: addDays, between: daysBetween };
const inMonths = { add: addMonths, between: monthsBetween };

const STEPS = {
  weekly: { ...inDays, size: 7 },
  biweekly: { ...inDays, size: 14 },
  monthly: { ...inMonths, size: 1 },
  yearly: { ...inMonths, size: 12 },
};

/** What sets one date apart from its series, so that the rest of the date follows later changes to it. */
export function dateChange(
  series: Pick<Appointment, 'time'>,
  originalDay: string,
  { day, time, cancelled }: { day: string; time: string; cancelled?: boolean },
): DateChange | undefined {
  const change = {
    ...(cancelled && { cancelled }),
    ...(day !== originalDay && { date: day }),
    ...(time !== series.time.slice(0, 5) && { time }),
  };
  return Object.keys(change).length > 0 ? change : undefined;
}

/** Every day from `from` on, without an end when the appointment repeats. */
function* daysFrom(series: Pick<Series, 'date' | 'recurrence'>, from: string): Generator<string> {
  const { date } = series;
  const repeat = repeatOf(series);
  if (!repeat) {
    if (date >= from) yield date;
    return;
  }
  const { add, between, size } = STEPS[repeat];
  // Each day is counted from the first one, so the 31st returns after a shorter month.
  for (let index = Math.max(0, Math.floor(between(date, from) / size)); ; index++) {
    const day = add(date, index * size);
    if (day >= from) yield day;
  }
}

/** How often an appointment repeats, or nothing for a single one. */
export function repeatOf({ recurrence }: Pick<Appointment, 'recurrence'>): keyof typeof STEPS | undefined {
  // Appointments saved before repeats existed have no `recurrence`.
  return recurrence === 'none' ? undefined : recurrence;
}

const isSeriesDay = (series: Series, day: string) => daysFrom(series, day).next().value === day;

const occurrenceOn = (series: Series, originalDay: string, change: DateChange = {}): Occurrence => ({
  originalDay,
  day: change.date ?? originalDay,
  time: change.time ?? series.time,
  cancelled: change.cancelled ?? false,
});

/** The dates that differ from their series. */
function changedDates(series: Series): Occurrence[] {
  if (!repeatOf(series)) return [];
  return Object.entries(series.exceptions ?? {})
    .filter(([day]) => isSeriesDay(series, day))
    .map(([day, change]) => occurrenceOn(series, day, change));
}

/** The date a series has on `originalDay`, wherever it has been moved to. */
export function occurrence(series: Series, originalDay: string): Occurrence | undefined {
  if (!isSeriesDay(series, originalDay)) return undefined;
  return occurrenceOn(series, originalDay, repeatOf(series) ? series.exceptions?.[originalDay] : undefined);
}

/** The dates on the days from `from` to `to`, both included, cancelled ones too. */
export function occurrences(series: Series, from: string, to: string): Occurrence[] {
  const changed = changedDates(series);
  const apart = new Set(changed.map(({ originalDay }) => originalDay));
  const found = changed.filter(({ day }) => day >= from && day <= to);
  for (const day of daysFrom(series, from)) {
    if (day > to) break;
    if (!apart.has(day)) found.push(occurrenceOn(series, day));
  }
  return found.sort((a, b) => a.day.localeCompare(b.day));
}

/** The latest date on a day up to `to`, that day included, that is not cancelled. */
export function lastOccurrence(series: Series, to: string): Occurrence | undefined {
  const changed = changedDates(series);
  const apart = new Set(changed.map(({ originalDay }) => originalDay));
  let last = changed
    .filter(({ day, cancelled }) => !cancelled && day <= to)
    .sort((a, b) => a.day.localeCompare(b.day))
    .at(-1);

  const { date } = series;
  const repeat = repeatOf(series);
  if (date > to) return last;
  let day: string | undefined = date;
  if (repeat) {
    const { add, between, size } = STEPS[repeat];
    let index = Math.floor(between(date, to) / size);
    // Months are counted without looking at the date in them, so this can be one too far.
    if (add(date, index * size) > to) index--;
    while (index >= 0 && apart.has(add(date, index * size))) index--;
    day = index >= 0 ? add(date, index * size) : undefined;
  }
  if (day !== undefined && (!last || day > last.day)) last = occurrenceOn(series, day);
  return last;
}

/** The first date that has not started and is not cancelled, if there is one. */
export function nextOccurrence(series: Series, now: Date): Occurrence | undefined {
  const today = dayOf(now);
  const clock = clockTime(now);
  const toCome = ({ day, time }: Occurrence) => day > today || (day === today && time.slice(0, 5) >= clock);
  const changed = changedDates(series);
  const apart = new Set(changed.map(({ originalDay }) => originalDay));
  const found = changed.filter((date) => !date.cancelled && toCome(date));
  for (const day of daysFrom(series, today)) {
    const planned = occurrenceOn(series, day);
    if (apart.has(day) || !toCome(planned)) continue;
    found.push(planned);
    break;
  }
  return found.sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time))[0];
}

/** Whether a date can move to `day`: a series has no two dates on one day, cancelled ones included. */
export function canMoveTo(series: Series, originalDay: string, day: string): boolean {
  if (day !== originalDay && isSeriesDay(series, day)) return false;
  return !changedDates(series).some((date) => date.originalDay !== originalDay && date.day === day);
}
