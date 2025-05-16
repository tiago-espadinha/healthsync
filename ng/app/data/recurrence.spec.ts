import type { RecurrencePattern } from '../../../src/types';
import { canMoveTo, lastOccurrence, nextOccurrence, occurrence, occurrences } from './recurrence';

const series = (date: string, recurrence?: RecurrencePattern, time = '09:00') => ({ date, time, recurrence: recurrence! });

const daysOf = (...args: Parameters<typeof occurrences>) => occurrences(...args).map(({ day }) => day);

describe('occurrences', () => {
  it('gives a single appointment its own day, with or without a stored pattern', () => {
    for (const recurrence of ['none', undefined] as const) {
      const single = series('2026-03-10', recurrence);
      expect(daysOf(single, '2026-03-10', '2026-03-10')).toEqual(['2026-03-10']);
      expect(daysOf(single, '2026-03-11', '2027-03-31')).toEqual([]);
      expect(daysOf(single, '2026-02-01', '2026-03-09')).toEqual([]);
    }
  });

  it.each([
    ['weekly', ['2026-03-04', '2026-03-11', '2026-03-18', '2026-03-25']],
    ['biweekly', ['2026-03-04', '2026-03-18']],
    ['monthly', ['2026-03-04']],
    ['yearly', ['2026-03-04']],
  ] as const)('repeats %s from the first day on, and not before it', (recurrence, march) => {
    expect(daysOf(series('2026-03-04', recurrence), '2026-02-23', '2026-03-31')).toEqual(march);
    expect(daysOf(series('2026-03-04', recurrence), '2026-02-01', '2026-03-03')).toEqual([]);
  });

  it('includes both ends of the range, years after the start', () => {
    expect(daysOf(series('2020-01-01', 'weekly'), '2026-03-04', '2026-03-11')).toEqual(['2026-03-04', '2026-03-11']);
    expect(daysOf(series('2020-01-01', 'biweekly'), '2026-03-01', '2026-03-31')).toEqual(['2026-03-04', '2026-03-18']);
  });

  it('keeps the weekday across both clock changes', () => {
    expect(daysOf(series('2026-03-01', 'weekly'), '2026-03-02', '2026-03-15')).toEqual(['2026-03-08', '2026-03-15']);
    expect(daysOf(series('2026-10-25', 'weekly'), '2026-10-26', '2026-11-08')).toEqual(['2026-11-01', '2026-11-08']);
  });

  it('moves the 31st to the last day of shorter months, and back', () => {
    expect(daysOf(series('2025-12-31', 'monthly'), '2026-01-01', '2026-05-31')).toEqual([
      '2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31',
    ]);
    expect(daysOf(series('2027-12-30', 'monthly'), '2028-02-01', '2028-02-29')).toEqual(['2028-02-29']);
  });

  it('moves 29 February to the 28th, except in leap years', () => {
    expect(daysOf(series('2024-02-29', 'yearly'), '2024-03-01', '2028-12-31')).toEqual([
      '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29',
    ]);
  });
});

describe('lastOccurrence', () => {
  it.each([
    ['none', '2026-03-04', '2026-03-04', '2026-03-04'],
    [undefined, '2020-03-04', '2026-03-03', '2020-03-04'],
    ['weekly', '2026-03-04', '2026-03-17', '2026-03-11'],
    ['biweekly', '2026-03-04', '2026-03-18', '2026-03-18'],
    ['monthly', '2026-01-31', '2026-03-30', '2026-02-28'],
    ['monthly', '2026-01-31', '2026-02-28', '2026-02-28'],
    ['yearly', '2024-02-29', '2028-02-28', '2027-02-28'],
  ] as const)('finds the last day of %s from %s up to %s', (recurrence, date, to, last) => {
    expect(lastOccurrence(series(date, recurrence), to)?.day).toBe(last);
  });

  it('finds nothing before the first day', () => {
    for (const recurrence of ['none', 'monthly'] as const) {
      expect(lastOccurrence(series('2026-03-04', recurrence), '2026-03-03')?.day).toBeUndefined();
    }
  });
});

describe('nextOccurrence', () => {
  const now = new Date(2026, 2, 10, 9, 30);

  it('takes today until the minute it starts has passed', () => {
    expect(nextOccurrence(series('2026-03-03', 'weekly', '09:30:00'), now)?.day).toBe('2026-03-10');
    expect(nextOccurrence(series('2026-03-03', 'weekly', '09:29'), now)?.day).toBe('2026-03-17');
    expect(nextOccurrence(series('2026-03-10', 'none', '09:29'), now)?.day).toBeUndefined();
  });

  it('finds the next month or year of a series from the past, and the start of a later one', () => {
    expect(nextOccurrence(series('2024-03-10', 'monthly', '08:00'), now)?.day).toBe('2026-04-10');
    expect(nextOccurrence(series('2020-03-09', 'yearly'), now)?.day).toBe('2027-03-09');
    expect(nextOccurrence(series('2026-05-01', 'weekly'), now)?.day).toBe('2026-05-01');
  });
});

describe('dates changed on their own', () => {
  // Weekly from Tuesday 3 March: one date moved a week and two days on, one cancelled.
  const changed = {
    ...series('2026-03-03', 'weekly', '09:00'),
    exceptions: {
      '2026-03-10': { date: '2026-03-19', time: '15:00' },
      '2026-03-17': { cancelled: true },
      // Not a date of the series.
      '2026-03-11': { date: '2026-03-12' },
    },
  };

  it('are listed on the day they are on, with the others left alone', () => {
    expect(occurrences(changed, '2026-03-01', '2026-03-24')).toEqual([
      { originalDay: '2026-03-03', day: '2026-03-03', time: '09:00', cancelled: false },
      { originalDay: '2026-03-17', day: '2026-03-17', time: '09:00', cancelled: true },
      { originalDay: '2026-03-10', day: '2026-03-19', time: '15:00', cancelled: false },
      { originalDay: '2026-03-24', day: '2026-03-24', time: '09:00', cancelled: false },
    ]);
    // Moved in from outside the range asked for.
    expect(daysOf(changed, '2026-03-18', '2026-03-20')).toEqual(['2026-03-19']);
  });

  it('are found by the day the series gives them', () => {
    expect(occurrence(changed, '2026-03-10')?.day).toBe('2026-03-19');
    expect(occurrence(changed, '2026-03-19')).toBeUndefined();
    expect(occurrence(changed, '2026-03-11')).toBeUndefined();
  });

  it('are skipped when cancelled, and counted on their new day', () => {
    expect(nextOccurrence(changed, new Date(2026, 2, 4))).toMatchObject({ day: '2026-03-19', time: '15:00' });
    expect(nextOccurrence(changed, new Date(2026, 2, 19, 15, 1))?.day).toBe('2026-03-24');
    expect(lastOccurrence(changed, '2026-03-18')?.day).toBe('2026-03-03');
    expect(lastOccurrence(changed, '2026-03-23')?.day).toBe('2026-03-19');
    expect(lastOccurrence(changed, '2026-03-24')?.day).toBe('2026-03-24');
  });

  it('keep to days that no other date is on', () => {
    expect(canMoveTo(changed, '2026-03-24', '2026-03-24')).toBe(true);
    expect(canMoveTo(changed, '2026-03-24', '2026-03-25')).toBe(true);
    // Another date of the series, moved away or cancelled, and where one was moved to.
    for (const day of ['2026-03-10', '2026-03-17', '2026-03-19']) expect(canMoveTo(changed, '2026-03-24', day)).toBe(false);
    expect(canMoveTo(changed, '2026-03-10', '2026-03-19')).toBe(true);
  });

  it('do not apply to an appointment that does not repeat', () => {
    const single = { ...changed, recurrence: 'none' as const };
    expect(daysOf(single, '2026-03-01', '2026-03-31')).toEqual(['2026-03-03']);
  });
});
