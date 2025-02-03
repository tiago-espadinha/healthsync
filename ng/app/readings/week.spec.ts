import type { HealthRecord } from '../../../src/types';
import { lastWeek, plot } from './week';

const NOW = Date.parse('2026-01-08T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

const reading = (daysAgo: number, value: number, type: HealthRecord['type'] = 'heart_rate') => {
  const recordedAt = new Date(NOW - daysAgo * DAY).toISOString();
  return { id: `${type}-${daysAgo}`, type, value, unit: '', recordedAt, createdAt: recordedAt, updatedAt: recordedAt };
};

describe('lastWeek', () => {
  it('keeps one metric from the last 7 days, oldest first', () => {
    const records = [reading(0, 1), reading(7, 2), reading(7.01, 3), reading(2, 4), reading(1, 5, 'weight')];
    expect(lastWeek(records, 'heart_rate', NOW).map((record) => record.value)).toEqual([2, 4, 1]);
  });
});

describe('plot', () => {
  const place = (...records: HealthRecord[]) => plot(records, NOW, 70, 100).map(({ x, y }) => [Math.round(x), y]);

  it('spaces readings by time and puts the highest value at the top', () => {
    expect(place(reading(7, 60), reading(6, 80), reading(0, 70))).toEqual([[0, 100], [10, 0], [70, 50]]);
  });

  it('centres a single reading and equal values', () => {
    expect(place(reading(0, 72))).toEqual([[70, 50]]);
    expect(place(reading(7, 72), reading(0, 72))).toEqual([[0, 50], [70, 50]]);
  });

  it('keeps a reading dated slightly ahead of this clock inside the box', () => {
    expect(place(reading(-0.5, 72))).toEqual([[70, 50]]);
  });
});
