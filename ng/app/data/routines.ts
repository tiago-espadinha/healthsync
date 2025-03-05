import type { HealthRecord, Routine, RoutineMetric } from '../../../src/types';
import { addDays, dateOf, dayOf } from './days';

export const ROUTINE_METRICS: readonly RoutineMetric[] = ['blood_pressure', 'weight', 'sleep', 'heart_rate'];

/** 0 is Monday. */
export const weekdayOf = (day: string) => (dateOf(day).getDay() + 6) % 7;

export const weekStart = (day: string) => addDays(day, -weekdayOf(day));

/** A routine asks for nothing before the day it was made. */
export function isScheduled({ repeat, weekday, createdAt }: Routine, day: string): boolean {
  if (day < dayOf(new Date(createdAt))) return false;
  if (repeat === 'daily') return true;
  return repeat === 'weekdays' ? weekdayOf(day) < 5 : weekdayOf(day) === weekday;
}

export const byTime = (a: Routine, b: Routine) => a.time.localeCompare(b.time);

export interface DayRoutine {
  readonly routine: Routine;
  /** The reading that cleared it. */
  readonly reading?: HealthRecord;
}

/**
 * The routines of one day, earliest first. Each reading of that day clears one routine of its
 * metric, in the order they were taken.
 */
export function routinesOn(routines: readonly Routine[], records: readonly HealthRecord[], day: string): DayRoutine[] {
  const readings = records
    .filter((record) => dayOf(new Date(record.recordedAt)) === day)
    .sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt));
  return routines
    .filter((routine) => isScheduled(routine, day))
    .sort(byTime)
    .map((routine) => {
      const index = readings.findIndex((record) => record.type === routine.metric);
      return { routine, reading: index < 0 ? undefined : readings.splice(index, 1)[0] };
    });
}

/** `off`: not asked for that day. `ahead`: asked for later this week. */
export type RoutineState = 'done' | 'missed' | 'due' | 'ahead' | 'off';

export interface RoutineWeek {
  readonly routine: Routine;
  /** Monday first. */
  readonly days: readonly { readonly day: string; readonly state: RoutineState }[];
}

function stateOf(item: DayRoutine | undefined, day: string, today: string): RoutineState {
  if (!item) return 'off';
  if (item.reading) return 'done';
  if (day === today) return 'due';
  if (day > today) return 'ahead';
  // The schedule of today says nothing about what an earlier one asked for.
  return day < (item.routine.scheduledFrom ?? '') ? 'off' : 'missed';
}

export function routineWeek(routines: readonly Routine[], records: readonly HealthRecord[], today: string): RoutineWeek[] {
  const start = weekStart(today);
  const week = Array.from({ length: 7 }, (_, index) => {
    const day = addDays(start, index);
    return { day, items: routinesOn(routines, records, day) };
  });
  return [...routines].sort(byTime).map((routine) => ({
    routine,
    days: week.map(({ day, items }) => {
      const item = items.find((other) => other.routine.id === routine.id);
      return { day, state: stateOf(item, day, today) };
    }),
  }));
}
