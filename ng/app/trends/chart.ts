import type { RoutineMetric, Target } from '../../../src/types';
import { addDays, dateOf, daysBetween } from '../data/days';
import { LABELS, counted, dateText, numberText, sleepText } from '../readings/format';
import { CHART_DAYS, type DayValue } from './trend';

/** The drawing is stretched to its box, so these are only proportions. */
export const WIDTH = 1000;
export const HEIGHT = 200;

const STEPS = [1, 2, 5, 10, 20, 50, 100, 200];

const NAMES: Record<RoutineMetric, string> = {
  blood_pressure: 'Systolic blood pressure',
  weight: LABELS.weight,
  sleep: LABELS.sleep,
  heart_rate: LABELS.heart_rate,
};

/** The least the chart spans, so that everyday variation does not look dramatic. */
const SPANS: Record<RoutineMetric, number> = { blood_pressure: 20, weight: 4, sleep: 4, heart_rate: 20 };

const valueText = (metric: RoutineMetric, value: number) => {
  if (metric === 'sleep') return sleepText(value);
  if (metric === 'blood_pressure') return numberText(value);
  return `${numberText(value)} ${metric === 'weight' ? 'kg' : 'bpm'}`;
};

const list = (items: readonly string[]) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

export interface Marks {
  /** The day of a medication change, within the chart's days. */
  readonly change?: string;
  /** The symptom logged most, with the days it was logged on. */
  readonly symptom?: { readonly name: string; readonly days: readonly string[] };
}

/** `days` must not be empty. Pressure is charted by its systolic value. */
export function chartOf(metric: RoutineMetric, days: readonly DayValue[], target: Target | undefined, marks: Marks, today: string) {
  const from = addDays(today, 1 - CHART_DAYS);
  // Pressure stays below its target; sleep has no upper end.
  const low = metric === 'blood_pressure' ? undefined : target?.min;
  const high = target?.max;
  const values = days.map(({ value }) => value);
  const shown = [...values, ...[low, high].filter((bound) => bound !== undefined)];
  const middle = (Math.min(...shown) + Math.max(...shown)) / 2;
  const least = Math.max(0, Math.min(...shown, middle - SPANS[metric] / 2));
  const most = Math.max(...shown, middle + SPANS[metric] / 2);
  const step = STEPS.find((size) => Math.ceil(most / size) - Math.floor(least / size) <= 4) ?? 500;
  const bottom = Math.floor(least / step) * step;
  let top = Math.max(Math.ceil(most / step) * step, bottom + step);
  // Room above the upper limit, so that where the target ends can be seen.
  if (high !== undefined && top <= high) top += step;

  const x = (day: string) => (daysBetween(from, day) / (CHART_DAYS - 1)) * WIDTH;
  const y = (value: number) => HEIGHT - ((value - bottom) / (top - bottom)) * HEIGHT;
  const points = days.map(({ day, value }) => ({ day, x: x(day), y: y(value) }));
  const dot = (atX: number, atY: number) => `M${atX} ${atY}h0`;
  const line = points.length === 1 ? dot(points[0].x, points[0].y) : `M${points.map((point) => `${point.x} ${point.y}`).join('L')}`;

  const symptomDays = [...new Set(marks.symptom?.days.filter((day) => day >= from && day <= today))].sort();
  // A day without a reading is marked on the axis, so no value is made up for it.
  const dots = symptomDays.map((day) => dot(x(day), points.find((point) => point.day === day)?.y ?? HEIGHT)).join('');

  const thisYear = dateOf(today).getFullYear();
  const date = (day: string) => dateText(dateOf(day), thisYear);
  const bounded = low !== undefined || high !== undefined;
  const band = bounded
    ? { y: high === undefined ? 0 : y(high), height: (low === undefined ? HEIGHT : y(low)) - (high === undefined ? 0 : y(high)) }
    : undefined;
  const targetWords = !bounded
    ? ''
    : metric === 'blood_pressure'
      ? `The target is below ${numberText(high!)}.`
      : metric === 'sleep'
        ? `The target is at least ${sleepText(low!)}.`
        : `The target is ${numberText(low!)} to ${valueText(metric, high!)}.`;

  const latest = days.at(-1)!;
  const text = [
    `${NAMES[metric]} from ${date(from)} to ${date(today)}, logged on ${counted(days.length, 'day')}.`,
    days.length === 1
      ? `${valueText(metric, latest.value)} on ${date(latest.day)}.`
      : `From ${valueText(metric, days[0].value)} on ${date(days[0].day)} to ${valueText(metric, latest.value)} on ${date(latest.day)}. ` +
        `Lowest ${valueText(metric, Math.min(...values))}, highest ${valueText(metric, Math.max(...values))}.`,
    targetWords,
    marks.change === undefined ? '' : `Medication change on ${date(marks.change)}.`,
    symptomDays.length > 0 ? `${marks.symptom!.name} logged on ${list(symptomDays.map(date))}.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const ticks = [];
  for (let value = bottom; value <= top; value += step) ticks.push({ label: numberText(value), y: y(value) });

  return {
    text,
    line,
    dots,
    band,
    ticks,
    changeX: marks.change === undefined ? undefined : x(marks.change),
    symptom: symptomDays.length > 0 ? marks.symptom!.name : undefined,
    change: marks.change === undefined ? undefined : date(marks.change),
    start: date(from),
    end: date(today),
  };
}
