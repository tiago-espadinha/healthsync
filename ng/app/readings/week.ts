import type { HealthRecord, MetricType } from '../../../src/types';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Readings of one metric from the 7 days before `now`, oldest first. */
export function lastWeek(records: readonly HealthRecord[], type: MetricType, now: number): HealthRecord[] {
  return records
    .filter((record) => record.type === type && Date.parse(record.recordedAt) >= now - WEEK_MS)
    .sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt));
}

export interface Point {
  readonly x: number;
  readonly y: number;
  readonly record: HealthRecord;
}

/** Places readings in a box: time runs left to right over the week, the highest value is at y = 0. */
export function plot(records: readonly HealthRecord[], now: number, width: number, height: number): Point[] {
  const values = records.map((record) => record.value);
  const min = Math.min(...values);
  const range = Math.max(...values) - min;
  return records.map((record) => {
    // A server clock ahead of this one can date a reading after `now`.
    const time = Math.min((Date.parse(record.recordedAt) - now) / WEEK_MS + 1, 1);
    const level = range === 0 ? 0.5 : (record.value - min) / range;
    return { x: time * width, y: (1 - level) * height, record };
  });
}
