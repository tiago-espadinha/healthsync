import type { HealthRecord, Medication, RoutineMetric, SymptomEntry, Target } from '../../../src/types';
import { addDays, dateOf, dayOf, daysBetween } from '../data/days';
import { doseWeek } from '../data/doses';
import { LABELS, capitalized, dateText, numberText, readingText, sleepText } from '../readings/format';
import { plain, symptomCounts } from '../visits/visit';

export const CHART_DAYS = 30;
const WEEK = 7;
/** Entries of one symptom needed before anything is said about it. */
const LINES_UP_FROM = 3;

/** Numbers are compared as they are shown, so a verdict never contradicts its figure. */
function rounded(metric: RoutineMetric, value: number): number {
  if (metric === 'weight') return Math.round(value * 10) / 10;
  return metric === 'sleep' ? Math.round(value * 60) / 60 : Math.round(value);
}

export interface Average {
  readonly value: number;
  /** Diastolic; missing when no reading had one. */
  readonly second?: number;
}

export interface DayValue extends Average {
  readonly day: string;
}

const dayOfEntry = ({ recordedAt }: { recordedAt: string }) => dayOf(new Date(recordedAt));

const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

function readingsByDay(records: readonly HealthRecord[], metric: RoutineMetric, from: string, to: string) {
  const days = new Map<string, HealthRecord[]>();
  for (const record of records) {
    if (record.type !== metric) continue;
    const day = dayOfEntry(record);
    if (day < from || day > to) continue;
    days.set(day, [...(days.get(day) ?? []), record]);
  }
  return days;
}

/** Sleep logged on one day is one night. */
const nightOf = (records: readonly HealthRecord[]) => records.reduce((sum, { value }) => sum + value, 0);

function averageOfRows(metric: RoutineMetric, values: readonly number[], seconds: readonly number[]): Average {
  return {
    value: rounded(metric, mean(values)),
    second: seconds.length > 0 ? rounded(metric, mean(seconds)) : undefined,
  };
}

const secondsOf = (records: readonly HealthRecord[]) => records.flatMap(({ secondaryValue }) => secondaryValue ?? []);

/** One value for each local day with a reading, oldest first. */
export function dailyValues(records: readonly HealthRecord[], metric: RoutineMetric, from: string, to: string): DayValue[] {
  return [...readingsByDay(records, metric, from, to)]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, rows]) => {
      const values = metric === 'sleep' ? [nightOf(rows)] : rows.map(({ value }) => value);
      return { day, ...averageOfRows(metric, values, secondsOf(rows)) };
    });
}

/** Over all readings, or over the nights for sleep. */
function average(records: readonly HealthRecord[], metric: RoutineMetric, from: string, to: string): Average | undefined {
  const days = [...readingsByDay(records, metric, from, to).values()];
  if (days.length === 0) return undefined;
  const rows = days.flat();
  const values = metric === 'sleep' ? days.map(nightOf) : rows.map(({ value }) => value);
  return averageOfRows(metric, values, secondsOf(rows));
}

export interface Weeks {
  /** The last 7 days, today included. */
  readonly now?: Average;
  /** The 7 days before those. */
  readonly before?: Average;
}

export const weeks = (records: readonly HealthRecord[], metric: RoutineMetric, today: string): Weeks => ({
  now: average(records, metric, addDays(today, 1 - WEEK), today),
  before: average(records, metric, addDays(today, 1 - 2 * WEEK), addDays(today, -WEEK)),
});

/** `undefined` when it cannot be said: a pressure without its second number. */
export function inTarget(target: Target, { value, second }: Average): boolean | undefined {
  if (target.id === 'blood_pressure') {
    if (value >= target.max!) return false;
    return second === undefined ? undefined : second < target.secondaryMax!;
  }
  return value >= (target.min ?? -Infinity) && value <= (target.max ?? Infinity);
}

export function targetText(target: Target): string {
  const { id, min, max, secondaryMax } = target;
  if (id === 'blood_pressure') return `below ${numberText(max!)}/${numberText(secondaryMax!)}`;
  if (id === 'sleep') return `at least ${sleepText(min!)}`;
  return `${numberText(min!)} to ${numberText(max!)} ${id === 'weight' ? 'kg' : 'bpm'}`;
}

/** How the recent days compare with the target: the last 7 for sleep, the last 30 otherwise. */
export function targetNote(records: readonly HealthRecord[], target: Target, today: string): string {
  const sleep = target.id === 'sleep';
  const span = sleep ? WEEK : CHART_DAYS;
  const judged = dailyValues(records, target.id, addDays(today, 1 - span), today)
    .map((day) => inTarget(target, day))
    .filter((met) => met !== undefined);
  if (judged.length === 0) return `Nothing to compare in the last ${span} days.`;
  const out = judged.filter((met) => !met).length;
  if (sleep) return out === 0 ? 'Met every night logged this week.' : `Under on ${out} of ${nights(judged.length)} logged this week.`;
  if (out === 0) return `In range every day logged in the last ${span} days.`;
  return `In range on ${judged.length - out} of ${judged.length} days logged in the last ${span}.`;
}

const nights = (count: number) => `${count} ${count === 1 ? 'night' : 'nights'}`;

export const averageText = (metric: RoutineMetric, { value, second }: Average) =>
  readingText({ type: metric, value, secondaryValue: second });

function direction(now: Average, before: Average): 'up' | 'down' | 'same' {
  // A missing diastolic value is not a fall to nothing.
  const second = now.second !== undefined && before.second !== undefined ? now.second - before.second : 0;
  const change = now.value - before.value || second;
  if (change === 0) return 'same';
  return change > 0 ? 'up' : 'down';
}

/** The big figure of the week, with what to say about it. */
export function pressureWeek(records: readonly HealthRecord[], target: Target | undefined, today: string) {
  const { now, before } = weeks(records, 'blood_pressure', today);
  if (!now) return undefined;
  const met = target && inTarget(target, now);
  const verdict = met === undefined ? '' : met ? ', on target' : ', above target';
  let change = 'Nothing logged the week before';
  if (before) {
    const way = direction(now, before);
    change = way === 'same' ? 'Same as last week' : `${capitalized(way)} from ${averageText('blood_pressure', before)} last week`;
  }
  return {
    systolic: numberText(now.value),
    over: `over ${now.second === undefined ? '?' : numberText(now.second)}${verdict}`,
    change,
  };
}

/** Within this of the sleep target counts as close. */
const CLOSE_HOURS = 0.25;

function pressureSentence({ now, before }: Weeks): string | undefined {
  if (!now) return undefined;
  const start = `Blood pressure averaged ${averageText('blood_pressure', now)}`;
  if (!before) return `${start}.`;
  const way = direction(now, before);
  return way === 'same' ? `${start}, the same as the week before.` : `${start}, ${way} from ${averageText('blood_pressure', before)}.`;
}

function sleepSentence({ now }: Weeks, target: Target | undefined): string | undefined {
  if (!now) return undefined;
  const start = `Sleep averaged ${sleepText(now.value)}`;
  if (!target) return `${start}.`;
  if (inTarget(target, now)) return `${start}, meeting your target.`;
  return `${start}, ${target.min! - now.value <= CLOSE_HOURS ? 'just ' : ''}under your target.`;
}

function weightSentence({ now, before }: Weeks): string | undefined {
  if (!now) return undefined;
  if (!before) return `Weight averaged ${averageText('weight', now)}.`;
  const change = rounded('weight', now.value - before.value);
  if (change === 0) return `Weight held at ${averageText('weight', now)}.`;
  return `Weight is ${change < 0 ? 'down' : 'up'} ${numberText(Math.abs(change))} kg.`;
}

function heartSentence({ now, before }: Weeks): string | undefined {
  if (!now) return undefined;
  const start = `${LABELS.heart_rate} averaged ${averageText('heart_rate', now)}`;
  if (!before) return `${start}.`;
  const way = direction(now, before);
  return way === 'same' ? `${start}, the same as the week before.` : `${start}, ${way} from ${numberText(before.value)}.`;
}

const NAMED_DOSES = 3;

function doseSentence(medications: readonly Medication[], now: Date): string | undefined {
  if (medications.length === 0) return undefined;
  const missed = medications
    .flatMap((medication) =>
      doseWeek(medication, now)
        .filter(({ state }) => state === 'missed')
        .map(({ day }) => ({ day, name: medication.name })),
    )
    .sort((a, b) => a.day.localeCompare(b.day));
  if (missed.length === 0) return 'No doses missed.';
  const named = missed
    .slice(-NAMED_DOSES)
    .map(({ day, name }) => `${name} on ${dateOf(day).toLocaleDateString('en-US', { weekday: 'long' })}`);
  const more = missed.length - named.length;
  const count = missed.length === 1 ? '1 dose' : `${missed.length} doses`;
  return `${count} missed: ${named.join(', ')}${more > 0 ? ` and ${more} more` : ''}.`;
}

/** The last 7 days against the 7 before. Leave `medications` empty when doses are not known. */
export function plainWords(
  records: readonly HealthRecord[],
  targets: readonly Target[],
  medications: readonly Medication[],
  now: Date,
): string[] {
  const today = dayOf(now);
  const of = (metric: RoutineMetric) => weeks(records, metric, today);
  const sleepTarget = targets.find((target) => target.id === 'sleep');
  return [
    pressureSentence(of('blood_pressure')),
    sleepSentence(of('sleep'), sleepTarget),
    weightSentence(of('weight')),
    heartSentence(of('heart_rate')),
    doseSentence(medications, now),
  ].filter((sentence) => sentence !== undefined);
}

/** The symptom logged most in the chart's days, with the days it was logged on. */
export function topSymptom(symptoms: readonly SymptomEntry[], today: string) {
  const from = addDays(today, 1 - CHART_DAYS);
  const inChart = symptoms.filter((entry) => dayOfEntry(entry) >= from && dayOfEntry(entry) <= today);
  const [top] = symptomCounts(inChart);
  if (!top) return undefined;
  // Every spelling that was counted as this one.
  const days = symptoms.filter((entry) => plain(entry.name) === plain(top.name)).map(dayOfEntry);
  return { name: top.name, count: top.count, days };
}

const times = (count: number) => (count === 0 ? 'not once' : count === 1 ? 'once' : `${count} times`);

/**
 * What the person's own entries show together, or `undefined` with too few of them.
 * `change` is the day of the latest medication change in the chart's days.
 */
export function linesUp(
  symptoms: readonly SymptomEntry[],
  records: readonly HealthRecord[],
  change: string | undefined,
  today: string,
): string | undefined {
  const top = topSymptom(symptoms, today);
  if (!top || top.count < LINES_UP_FROM) return undefined;
  const { name, count, days } = top;
  if (change === undefined) return `${name} logged ${times(count)} in the last ${CHART_DAYS} days.`;

  const span = daysBetween(change, today) + 1;
  const length = span === 1 ? 'day' : `${span} days`;
  const since = days.filter((day) => day >= change && day <= today).length;
  const text = `${name} logged ${times(since)} in the ${length} since the medication change on ${dateText(dateOf(change), dateOf(today).getFullYear())}.`;
  const from = addDays(change, -span);
  // Unless the entries go back over the whole stretch before, it cannot be said to be empty.
  if (![...symptoms, ...records].some((entry) => dayOfEntry(entry) <= from)) return text;
  const before = days.filter((day) => day >= from && day < change).length;
  return `${text} ${capitalized(times(before))} in the ${length} before.`;
}
