import type { Appointment, HealthRecord, MetricType } from '../../../src/types';
import { pressureBand, sleepWeek, upcoming, weightTrend } from './summary';

const TODAY = '2026-03-10';

const reading = (type: MetricType, value: number, recordedAt: Date) =>
  ({ id: String(recordedAt.getTime()), type, value, recordedAt: recordedAt.toISOString() }) as HealthRecord;

describe('weightTrend', () => {
  const weight = (value: number, month: number, day: number, hour = 8) => reading('weight', value, new Date(2026, month - 1, day, hour));

  it('compares the first and last weight and names the time between them', () => {
    const trend = weightTrend([weight(72.4, 3, 10), weight(74, 2, 1), weight(74.8, 1, 20)], TODAY)!;
    expect(trend.text).toBe('Down 2.4 kg in 7 weeks');
    expect(trend.summary).toBe('Weight from 74.8 kg to 72.4 kg in 7 weeks');
    expect(trend.points.map(({ x, y }) => [x, y])).toEqual([[0, 0], [expect.closeTo(12 / 49, 2), expect.closeTo(1 / 3)], [1, 1]]);
    expect(weightTrend([weight(71, 3, 10), weight(70, 3, 9)], TODAY)!.text).toBe('Up 1 kg in 1 day');
    expect(weightTrend([weight(71, 3, 10, 20), weight(70.5, 3, 10)], TODAY)!.text).toBe('Up 0.5 kg within a day');
  });

  it('draws equal weights, and weights of the same moment, as a line', () => {
    const same = weightTrend([weight(70, 3, 10), weight(70, 3, 10)], TODAY)!;
    expect(same.text).toBe('No change within a day');
    expect(same.points).toEqual([{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }]);
  });

  it('needs two weights in the last 12 weeks', () => {
    // 84 days before is 16 December.
    const recent = weight(70, 3, 10);
    const old = (day: number) => reading('weight', 75, new Date(2025, 11, day, 12));
    expect(weightTrend([recent, old(15)], TODAY)).toBeNull();
    expect(weightTrend([recent, old(16)], TODAY)?.text).toBe('Down 5 kg in 12 weeks');
    expect(weightTrend([recent, reading('steps', 5000, new Date(2026, 2, 9))], TODAY)).toBeNull();
  });
});

describe('sleepWeek', () => {
  const sleep = (hours: number, ...at: [number, number, number, number]) =>
    reading('sleep', hours, new Date(2026, at[0] - 1, at[1], at[2], at[3]));

  it('adds up sleep by the local day of waking, either side of midnight', () => {
    const week = sleepWeek([sleep(6, 3, 10, 0, 1), sleep(1, 3, 9, 23, 59), sleep(7, 3, 9, 7, 0)], TODAY)!;
    expect(week.nights.slice(-2)).toEqual([{ day: '2026-03-09', hours: 8 }, { day: TODAY, hours: 6 }]);
    expect(week.last).toEqual({ day: TODAY, hours: 6 });
    expect(week.average).toBe(7);
    expect(week.summary).toMatch(/^Sleep in the last 7 days: Wednesday not logged,.*Monday 8 h, Tuesday 6 h$/);
  });

  it('covers 7 days across a clock change and leaves out the eighth', () => {
    expect(sleepWeek([sleep(8, 3, 3, 23, 59)], TODAY)).toBeNull();
    const week = sleepWeek([sleep(8, 3, 4, 0, 1)], TODAY)!;
    expect(week.nights).toHaveLength(7);
    expect(week.last.day).toBe('2026-03-04');
  });
});

describe('pressureBand', () => {
  it.each([
    [119, 79, 'Normal'],
    [120, 79, 'Elevated'],
    [129, 79, 'Elevated'],
    [130, 79, 'High'],
    [119, 80, 'High'],
    [125, 80, 'High'],
  ])('%i/%i is %s', (systolic, diastolic, band) => {
    expect(pressureBand(systolic, diastolic)).toBe(band);
  });
});

describe('upcoming', () => {
  const visit = (id: string, date: string, time: string, status = 'scheduled') =>
    ({ id, doctorName: 'Dr. Example', type: 'dental', date, time, status }) as Appointment;
  const now = new Date(2026, 1, 27, 9, 30);

  it('keeps what has not started, soonest first', () => {
    const visits = upcoming(
      [
        visit('later', '2026-03-02', '08:00:00'),
        visit('cancelled', '2026-02-28', '08:00', 'cancelled'),
        visit('completed', '2026-02-28', '08:00', 'completed'),
        visit('now', '2026-02-27', '09:30'),
        visit('started', '2026-02-27', '09:29'),
        visit('yesterday', '2026-02-26', '23:00'),
      ],
      now,
    );
    expect(visits.map(({ id, daysLeft }) => [id, daysLeft])).toEqual([['now', 0], ['later', 3]]);
    expect(visits[1]).toMatchObject({ title: 'Dental', when: 'Mon 2 Mar, 08:00', dayNumber: '02', rest: 'Mon, Mar, 08:00' });
  });

  it('lists a series once, at its next date', () => {
    const series = (id: string, date: string, recurrence: string, change = {}) =>
      ({ ...visit(id, date, '09:00'), recurrence, ...change }) as Appointment;
    const visits = upcoming(
      [
        series('monthly', '2025-01-31', 'monthly'),
        // Today's began at 09:00, so the next one counts.
        series('weekly', '2026-02-20', 'weekly'),
        series('cancelled', '2026-02-20', 'weekly', { status: 'cancelled' }),
        series('later', '2027-01-04', 'yearly'),
      ],
      now,
    );
    expect(visits.map(({ id, date }) => [id, date])).toEqual([
      ['monthly', '2026-02-28'],
      ['weekly', '2026-03-06'],
      ['later', '2027-01-04'],
    ]);
    expect(visits[0]).toMatchObject({ daysLeft: 1, when: 'Sat 28 Feb, 09:00', dayNumber: '28' });
  });

  it('counts calendar days, late in the evening and across a clock change', () => {
    const [soon, far] = upcoming([visit('a', '2026-03-08', '00:30'), visit('b', '2027-01-04', '10:00')], new Date(2026, 2, 7, 23, 59));
    expect(soon.daysLeft).toBe(1);
    expect(far).toMatchObject({ when: 'Mon 4 Jan 2027, 10:00', rest: 'Mon, Jan 2027, 10:00' });
    expect(upcoming([visit('a', '2026-03-09', '09:00')], new Date(2026, 2, 7, 12))[0].daysLeft).toBe(2);
  });
});
