import type { Appointment, HealthRecord, MetricType } from '../../../src/types';
import { appointmentName } from '../data/appointment-name';
import { addDays, dateOf, dayOf, daysBetween } from '../data/days';
import { nextOccurrence } from '../data/recurrence';
import { dayText, numberText, sleepText } from '../readings/format';

const TREND_DAYS = 12 * 7;
const WEEK = 7;

/** Readings are kept newest first. */
export const latest = (records: readonly HealthRecord[], type: MetricType) => records.find((record) => record.type === type);

function spanText(days: number): string {
  if (days === 0) return 'within a day';
  if (days < 14) return `in ${days} ${days === 1 ? 'day' : 'days'}`;
  return `in ${Math.round(days / 7)} weeks`;
}

interface WeightTrend {
  readonly text: string;
  readonly summary: string;
  /** Each reading by time and weight, both from 0 to 1. The heaviest is 0, as SVG counts downwards. */
  readonly points: readonly { readonly x: number; readonly y: number }[];
}

/** The last 12 weeks, or `null` when they hold too few readings to compare. */
export function weightTrend(records: readonly HealthRecord[], today: string): WeightTrend | null {
  const start = addDays(today, -TREND_DAYS);
  const weights = records
    .filter((record) => record.type === 'weight' && dayOf(new Date(record.recordedAt)) >= start)
    .map((record) => ({ time: Date.parse(record.recordedAt), value: record.value }))
    .reverse();
  if (weights.length < 2) return null;

  const first = weights[0];
  const last = weights[weights.length - 1];
  const values = weights.map(({ value }) => value);
  const highest = Math.max(...values);
  const scale = (part: number, whole: number, none: number) => (whole === 0 ? none : part / whole);
  const span = spanText(daysBetween(dayOf(new Date(first.time)), dayOf(new Date(last.time))));
  const change = Math.round((last.value - first.value) * 10) / 10;

  return {
    text: change === 0 ? `No change ${span}` : `${change < 0 ? 'Down' : 'Up'} ${numberText(Math.abs(change))} kg ${span}`,
    summary: `Weight from ${numberText(first.value)} kg to ${numberText(last.value)} kg ${span}`,
    points: weights.map(({ time, value }, index) => ({
      x: scale(time - first.time, last.time - first.time, index / (weights.length - 1)),
      y: scale(highest - value, highest - Math.min(...values), 0.5),
    })),
  };
}

interface SleepWeek {
  /** The last 7 days, today last. Sleep counts for the day it was logged, which is the day of waking. */
  readonly nights: readonly { readonly day: string; readonly hours: number }[];
  readonly last: { readonly day: string; readonly hours: number };
  /** Of the nights that were logged. */
  readonly average: number;
  readonly summary: string;
}

/** `null` when no sleep was logged in the last 7 days. */
export function sleepWeek(records: readonly HealthRecord[], today: string): SleepWeek | null {
  const hours = new Map<string, number>();
  for (const { type, recordedAt, value } of records) {
    if (type !== 'sleep') continue;
    const day = dayOf(new Date(recordedAt));
    hours.set(day, (hours.get(day) ?? 0) + value);
  }
  const nights = Array.from({ length: WEEK }, (_, index) => {
    const day = addDays(today, index - WEEK + 1);
    return { day, hours: hours.get(day) ?? 0 };
  });
  const logged = nights.filter((night) => night.hours > 0);
  if (logged.length === 0) return null;

  const weekday = (day: string) => dateOf(day).toLocaleDateString('en-US', { weekday: 'long' });
  return {
    nights,
    last: logged[logged.length - 1],
    average: logged.reduce((sum, night) => sum + night.hours, 0) / logged.length,
    summary: `Sleep in the last 7 days: ${nights
      .map((night) => `${weekday(night.day)} ${night.hours > 0 ? sleepText(night.hours) : 'not logged'}`)
      .join(', ')}`,
  };
}

export const BANDS = ['Normal', 'Elevated', 'High'] as const;

/** Ranges of the American College of Cardiology and American Heart Association (ACC/AHA), 2017. */
export function pressureBand(systolic: number, diastolic: number): (typeof BANDS)[number] {
  if (systolic >= 130 || diastolic >= 80) return 'High';
  return systolic >= 120 ? 'Elevated' : 'Normal';
}

interface Visit {
  readonly id: string;
  readonly date: string;
  readonly title: string;
  readonly doctor: string;
  readonly daysLeft: number;
  readonly when: string;
  /** "17" and "Tue, Nov, 09:30", for lists that show the day as a large number. */
  readonly dayNumber: string;
  readonly rest: string;
}

/** Appointments that have not started, soonest first. A series is listed once, at its next date. */
export function upcoming(appointments: readonly Appointment[], now: Date): Visit[] {
  const today = dayOf(now);
  const thisYear = now.getFullYear();
  const visits: Visit[] = [];
  for (const item of appointments) {
    if (item.status === 'completed' || item.status === 'cancelled') continue;
    const next = nextOccurrence(item, now);
    if (!next) continue;
    const { day } = next;
    const date = dateOf(day);
    const time = next.time.slice(0, 5);
    const name = (part: Intl.DateTimeFormatOptions) => date.toLocaleDateString('en-US', part);
    const year = date.getFullYear() === thisYear ? '' : ` ${date.getFullYear()}`;
    visits.push({
      id: item.id,
      date: day,
      title: appointmentName(item),
      doctor: item.doctorName,
      daysLeft: daysBetween(today, day),
      when: `${dayText(date, thisYear)}, ${time}`,
      dayNumber: day.slice(8),
      rest: `${name({ weekday: 'short' })}, ${name({ month: 'short' })}${year}, ${time}`,
    });
  }
  const start = ({ date, when }: Visit) => `${date} ${when.slice(-5)}`;
  return visits.sort((a, b) => start(a).localeCompare(start(b)));
}
