import type { Appointment, HealthRecord, Medication, MetricType, SymptomEntry, SymptomSeverity } from '../../../src/types';
import { addDays, addMonths, dateOf, dayOf, isDay } from '../data/days';
import { doseDay, dueAt, takenDays } from '../data/doses';
import { lastOccurrence, nextOccurrence, occurrence, occurrences, type Occurrence } from '../data/recurrence';
import { pressureBand } from '../home/summary';
import { SEVERITIES } from '../readings/format';

/** Without an earlier visit, the period starts this long before its end. */
const MONTHS_WITHOUT_VISIT = 3;

/** One date of an appointment. */
export interface Visit {
  readonly appointment: Appointment;
  /** The day the series gives it, which its address and notes use. */
  readonly day: string;
  /** The day it is on: another one, if this date was moved. */
  readonly date: string;
  readonly time: string;
  /** This date alone, or the whole appointment. */
  readonly cancelled: boolean;
}

const visitOf = (appointment: Appointment, { originalDay, day, time, cancelled }: Occurrence): Visit => ({
  appointment,
  day: originalDay,
  date: day,
  time,
  cancelled: cancelled || appointment.status === 'cancelled',
});

/** As a timestamp. */
const startOf = ({ date, time }: Visit) => dueAt(date, time);

/** The visit an address leads to. `day` can be any text. */
export function findVisit(appointments: readonly Appointment[], id: string, day: string): Visit | undefined {
  const appointment = appointments.find((item) => item.id === id);
  // Checked first, because a repeating appointment has no last date.
  if (!appointment || !isDay(day)) return undefined;
  const found = occurrence(appointment, day);
  return found && visitOf(appointment, found);
}

/** Today's visit: the next one, or the latest once all have started. Without one, the next on a later day. */
export function visitToOpen(appointments: readonly Appointment[], now: Date): Visit | undefined {
  const today = dayOf(now);
  const byStart = (a: Visit, b: Visit) => startOf(a) - startOf(b);
  const visits = appointments
    .flatMap((appointment) => occurrences(appointment, today, today).map((date) => visitOf(appointment, date)))
    .filter(({ cancelled }) => !cancelled)
    .sort(byStart);
  if (visits.length > 0) return visits.find((visit) => startOf(visit) > now.getTime()) ?? visits.at(-1);

  return nextVisit(appointments, now);
}

/** The next one still to start: not one that is over, cancelled or completed. */
export function nextVisit(appointments: readonly Appointment[], now: Date): Visit | undefined {
  return appointments
    .filter(({ status }) => status !== 'cancelled' && status !== 'completed')
    .flatMap((appointment) => {
      const next = nextOccurrence(appointment, now);
      return next ? visitOf(appointment, next) : [];
    })
    .sort((a, b) => startOf(a) - startOf(b))[0];
}

/** Ignores case, extra spaces and how accents are stored. */
export const plain = (text: string) => text.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

/** The latest earlier visit to the same doctor that has started and was not cancelled. */
export function lastVisit(appointments: readonly Appointment[], visit: Visit, now: Date): Visit | undefined {
  const before = startOf(visit);
  const doctor = plain(visit.appointment.doctorName);
  let last: Visit | undefined;
  for (const appointment of appointments) {
    if (appointment.status === 'cancelled' || plain(appointment.doctorName) !== doctor) continue;
    const isEarlier = (found: Visit) => startOf(found) < before && startOf(found) <= now.getTime();
    const latestTo = (day: string) => {
      const found = lastOccurrence(appointment, day);
      return found && visitOf(appointment, found);
    };
    let found = latestTo(dayOf(new Date(Math.min(before, now.getTime()))));
    // The one on the last day may start too late, and then the one before counts.
    if (found && !isEarlier(found)) found = latestTo(addDays(found.date, -1));
    if (!found || !isEarlier(found)) continue;
    if (!last || startOf(found) > startOf(last)) last = found;
  }
  return last;
}

/** What a visit looks back on, as timestamps: `from` belongs to it, `to` does not. */
export interface Period {
  readonly from: number;
  /** The start of the visit, also while that is still to come: nothing is logged ahead of time. */
  readonly to: number;
  /** Missing when there was no earlier visit to start from. */
  readonly last?: Visit;
}

export function periodOf(appointments: readonly Appointment[], visit: Visit, now: Date): Period {
  const to = startOf(visit);
  const last = lastVisit(appointments, visit, now);
  if (last) return { from: startOf(last), to, last };
  const end = dayOf(new Date(Math.min(to, now.getTime())));
  return { from: dateOf(addMonths(end, -MONTHS_WITHOUT_VISIT)).getTime(), to };
}

/** The rows of a period, in the order they are given. */
export function within<T extends { recordedAt: string }>(rows: readonly T[], { from, to }: Period): T[] {
  return rows.filter(({ recordedAt }) => {
    const time = Date.parse(recordedAt);
    return time >= from && time < to;
  });
}

export interface Stats {
  readonly average: number;
  readonly lowest: number;
  readonly highest: number;
  readonly count: number;
}

function statsOf(values: readonly number[]): Stats | null {
  if (values.length === 0) return null;
  return {
    average: values.reduce((sum, value) => sum + value, 0) / values.length,
    lowest: Math.min(...values),
    highest: Math.max(...values),
    count: values.length,
  };
}

/** The readings of one period, newest first, in numbers. `null` for what was not logged. */
export function readingStats(records: readonly HealthRecord[]) {
  const of = (type: MetricType) => records.filter((record) => record.type === type);
  const values = (type: MetricType) => of(type).map(({ value }) => value);

  const pressures = of('blood_pressure');
  const systolic = statsOf(values('blood_pressure'));
  const weights = values('weight');
  const weight = statsOf(weights);
  const nights = new Map<string, number>();
  for (const { recordedAt, value } of of('sleep')) {
    const day = dayOf(new Date(recordedAt));
    nights.set(day, (nights.get(day) ?? 0) + value);
  }

  return {
    /** Lowest and highest are per number, so they need not come from one reading. */
    pressure: systolic && {
      systolic,
      diastolic: statsOf(pressures.flatMap(({ secondaryValue }) => secondaryValue ?? [])),
      high: pressures.filter(({ value, secondaryValue = 0 }) => pressureBand(value, secondaryValue) === 'High').length,
    },
    weight: weight && { ...weight, latest: weights[0], change: weights[0] - weights[weights.length - 1] },
    /** Per night: sleep logged on the same day is added up. */
    sleep: statsOf([...nights.values()]),
    heartRate: statsOf(values('heart_rate')),
    steps: statsOf(values('steps')),
  };
}

interface SymptomCount {
  readonly name: string;
  readonly count: number;
  readonly worst: SymptomSeverity;
  readonly lastAt: string;
}

/** Most frequent first. Expects the symptoms of one period, newest first. */
export function symptomCounts(symptoms: readonly SymptomEntry[]): SymptomCount[] {
  const counts = new Map<string, SymptomCount>();
  for (const { name, severity, recordedAt } of symptoms) {
    const key = plain(name);
    const found = counts.get(key) ?? { name, count: 0, worst: severity, lastAt: recordedAt };
    const worst = SEVERITIES.indexOf(severity) > SEVERITIES.indexOf(found.worst) ? severity : found.worst;
    counts.set(key, { ...found, count: found.count + 1, worst });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count);
}

interface DoseCount {
  readonly percent: number;
  readonly taken: number;
  readonly missed: number;
}

/**
 * The doses due in a period and before `now`, or `null` without any. Each medication counts
 * from when it was added and from its first recorded dose, because ticks were not always kept.
 */
export function doseCount(medications: readonly Medication[], { from, to }: Period, now: Date): DoseCount | null {
  const end = Math.min(to, now.getTime());
  const today = dayOf(now);
  let taken = 0;
  let missed = 0;
  for (const medication of medications) {
    const { time, createdAt } = medication;
    const recorded = new Set(takenDays(medication).map(({ day }) => day));
    const [first] = [...recorded].sort();
    if (first === undefined) continue;
    const current = doseDay(time, now);
    const start = dayOf(new Date(from));
    const lastDay = dayOf(new Date(end));
    for (let day = first > start ? first : start; day <= lastDay; day = addDays(day, 1)) {
      const due = dueAt(day, time);
      if (!(due >= from && due < end)) continue;
      if (recorded.has(day)) taken++;
      // Today's dose can still be taken.
      else if (due >= Date.parse(createdAt) && day !== today && day !== current) missed++;
    }
  }
  const total = taken + missed;
  if (total === 0) return null;
  const percent = Math.round((taken / total) * 100);
  return { percent: missed > 0 ? Math.min(percent, 99) : percent, taken, missed };
}
