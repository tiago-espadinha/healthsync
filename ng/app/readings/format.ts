import type { HealthRecord, MetricType, SymptomSeverity } from '../../../src/types';
import { pad } from '../data/days';

export const LABELS: Record<MetricType, string> = {
  weight: 'Weight',
  blood_pressure: 'Blood pressure',
  sleep: 'Sleep',
  heart_rate: 'Heart rate',
  steps: 'Steps',
};

export const METRICS = Object.keys(LABELS) as MetricType[];

export const SEVERITIES: readonly SymptomSeverity[] = ['mild', 'moderate', 'severe'];

const UNIT_TEXT = { weight: 'kg', heart_rate: 'bpm', steps: 'steps' } as const;

export const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const numberText = (value: number) => value.toLocaleString('en-US');

export const counted = (count: number, one: string) => `${numberText(count)} ${one}${count === 1 ? '' : 's'}`;

export function hoursAndMinutes(hours: number) {
  const total = Math.round(hours * 60);
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}

export function sleepText(value: number): string {
  const { hours, minutes } = hoursAndMinutes(value);
  return [hours > 0 && `${hours} h`, (minutes > 0 || hours === 0) && `${minutes} m`].filter(Boolean).join(' ');
}

export function readingText({ type, value, secondaryValue }: Pick<HealthRecord, 'type' | 'value' | 'secondaryValue'>): string {
  if (type === 'sleep') return sleepText(value);
  if (type === 'blood_pressure') return `${numberText(value)}/${secondaryValue === undefined ? '?' : numberText(secondaryValue)}`;
  return `${numberText(value)} ${UNIT_TEXT[type]}`;
}

export const clockTime = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

/** "15 Nov", with the year when it is not the one given. */
export function dateText(date: Date, thisYear: number): string {
  const day = `${date.getDate()} ${date.toLocaleDateString('en-US', { month: 'short' })}`;
  return date.getFullYear() === thisYear ? day : `${day} ${date.getFullYear()}`;
}

/** "Sun 15 Nov", with the year when it is not the one given. */
export const dayText = (date: Date, thisYear: number) =>
  `${date.toLocaleDateString('en-US', { weekday: 'short' })} ${dateText(date, thisYear)}`;

export const timeText = (iso: string, thisYear: number) => {
  const date = new Date(iso);
  return `${dayText(date, thisYear)}, ${clockTime(date)}`;
};
