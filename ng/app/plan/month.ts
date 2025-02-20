import type { Appointment } from '../../../src/types';
import { addDays, addMonths, dateOf } from '../data/days';
import { occurrences } from '../data/recurrence';

const WEEK = 7;
const WEEKS = 6;

/** The weeks around the month of `day`, Monday first. Always six, so the page keeps its height. */
export function weeksOf(day: string): string[][] {
  const first = `${day.slice(0, 8)}01`;
  const monday = addDays(first, -((dateOf(first).getDay() + 6) % WEEK));
  return Array.from({ length: WEEKS }, (_, week) =>
    Array.from({ length: WEEK }, (_, index) => addDays(monday, week * WEEK + index)),
  );
}

/** The day a key leads to from `day`, if it is one that moves. */
export function dayAfterKey(day: string, key: string): string | undefined {
  switch (key) {
    case 'ArrowLeft':
      return addDays(day, -1);
    case 'ArrowRight':
      return addDays(day, 1);
    case 'ArrowUp':
      return addDays(day, -WEEK);
    case 'ArrowDown':
      return addDays(day, WEEK);
    case 'PageUp':
      return addMonths(day, -1);
    case 'PageDown':
      return addMonths(day, 1);
    default:
      return undefined;
  }
}

export type Bookings = ReadonlyMap<string, readonly Appointment[]>;

/** The appointments of each day from `from` to `to`, earliest first. */
export function bookingsBetween(appointments: readonly Appointment[], from: string, to: string): Bookings {
  const days = new Map<string, Appointment[]>();
  for (const appointment of [...appointments].sort((a, b) => a.time.localeCompare(b.time))) {
    for (const day of occurrences(appointment, from, to)) days.set(day, [...(days.get(day) ?? []), appointment]);
  }
  return days;
}

const named = (day: string, part: Intl.DateTimeFormatOptions) => dateOf(day).toLocaleDateString('en-US', part);

export const weekdayName = (day: string) => named(day, { weekday: 'long' });
export const monthName = (day: string) => named(day, { month: 'long' });

/** "Tuesday 17 November 2026" */
export const fullDay = (day: string) => `${weekdayName(day)} ${Number(day.slice(8))} ${monthName(day)} ${day.slice(0, 4)}`;
