import type { MetricType } from '../../../src/types';
import { dateOf } from '../data/days';
import { numberText } from './format';

export interface Range {
  readonly min: number;
  readonly max: number;
  readonly unit: string;
}

export const RANGES = {
  weight: { min: 20, max: 300, unit: ' kg' },
  systolic: { min: 60, max: 260, unit: ' mmHg' },
  diastolic: { min: 30, max: 160, unit: ' mmHg' },
  heart_rate: { min: 25, max: 250, unit: ' bpm' },
  steps: { min: 1, max: 100_000, unit: '' },
} satisfies Record<string, Range>;

export const between = ({ min, max, unit }: Range) => `between ${numberText(min)} and ${numberText(max)}${unit}`;

/** What was typed: `second` holds the diastolic value, or the minutes of sleep. */
export interface Typed {
  readonly first: string;
  readonly second: string;
}

export type Checked =
  | { readonly value: number; readonly secondaryValue?: number; readonly errors?: undefined }
  | { readonly errors: Partial<Typed> };

/** Accepts a decimal point or comma. */
function decimal(text: string): number {
  const plain = text.trim().replace(',', '.');
  return /^\d+(\.\d+)?$/.test(plain) ? Number(plain) : NaN;
}

/** Digits only, so "7.5" is not taken for 75. */
const whole = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : NaN);

/** Also accepts "10,000", which as a decimal would be 10. */
const count = (text: string) => whole(/^\s*\d{1,3}([., ]\d{3})+\s*$/.test(text) ? text.replace(/[., ]/g, '') : text);

const inside = (value: number, { min, max }: Range) => value >= min && value <= max;

export function checkReading(type: MetricType, { first, second }: Typed): Checked {
  switch (type) {
    case 'blood_pressure': {
      const value = decimal(first);
      const secondaryValue = decimal(second);
      const errors: { first?: string; second?: string } = {};
      if (!inside(value, RANGES.systolic)) errors.first = `Enter a systolic value ${between(RANGES.systolic)}.`;
      if (!inside(secondaryValue, RANGES.diastolic)) {
        errors.second = `Enter a diastolic value ${between(RANGES.diastolic)}.`;
      } else if (secondaryValue >= value) errors.second = 'The diastolic value must be below the systolic one.';
      return errors.first || errors.second ? { errors } : { value, secondaryValue };
    }
    case 'sleep': {
      const hours = first.trim() === '' && second.trim() !== '' ? 0 : whole(first);
      const minutes = second.trim() === '' ? 0 : whole(second);
      if (!(hours <= 24)) return { errors: { first: 'Enter whole hours from 0 to 24.' } };
      if (!(minutes <= 59)) return { errors: { second: 'Enter whole minutes from 0 to 59.' } };
      const total = hours * 60 + minutes;
      if (total === 0 || total > 24 * 60) return { errors: { first: 'Enter more than 0 and at most 24 hours of sleep.' } };
      return { value: total / 60 };
    }
    case 'steps': {
      const value = count(first);
      return inside(value, RANGES.steps) ? { value } : { errors: { first: `Enter a whole number ${between(RANGES.steps)}.` } };
    }
    default: {
      const value = decimal(first);
      return inside(value, RANGES[type]) ? { value } : { errors: { first: `Enter a value ${between(RANGES[type])}.` } };
    }
  }
}

export interface When {
  readonly date: string;
  readonly time: string;
}

export type CheckedTime =
  | { readonly recordedAt: string; readonly errors?: undefined }
  | { readonly errors: { readonly date?: string; readonly time?: string } };

/** `date` and `time` as the native inputs give them, in local time; empty while incomplete. */
export function checkTime({ date, time }: When, now: Date): CheckedTime {
  if (date === '' || time === '') {
    return { errors: { ...(date === '' && { date: 'Enter a full date.' }), ...(time === '' && { time: 'Enter a full time.' }) } };
  }
  // Two digits typed as the year arrive as the year 26, which `Date` would take for 1926.
  if (date < '1900') return { errors: { date: 'Enter all four digits of the year.' } };
  const at = dateOf(date);
  const [hours, minutes] = time.split(':').map(Number);
  at.setHours(hours, minutes);
  if (at <= now) return { recordedAt: at.toISOString() };
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  return { errors: at >= midnight ? { date: 'Choose today or an earlier day.' } : { time: 'Choose a time that has passed.' } };
}
