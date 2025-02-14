import type { Medication } from '../../../src/types';
import { addDays, dateOf, dayOf, daysBetween } from './days';
import { takenSince } from './doses';

describe('days', () => {
  it('reads a stored day as that day here', () => {
    expect(dayOf(dateOf('2026-03-01'))).toBe('2026-03-01');
    expect(dateOf('2026-03-01').getHours()).toBe(0);
  });

  it('gives the local day just before and after midnight', () => {
    expect(dayOf(new Date(2026, 0, 31, 23, 59))).toBe('2026-01-31');
    expect(dayOf(new Date(2026, 1, 1, 0, 1))).toBe('2026-02-01');
  });

  it('counts across the end of a month and a year', () => {
    expect(daysBetween('2026-02-28', '2026-03-01')).toBe(1);
    expect(daysBetween('2025-12-30', '2026-01-02')).toBe(3);
    expect(addDays('2026-01-02', -3)).toBe('2025-12-30');
  });

  it('counts days of 23 and 25 hours as one each', () => {
    // Clock changes in New York, the zone these tests run in.
    expect(dateOf('2026-03-09').getTime() - dateOf('2026-03-08').getTime()).toBe(23 * 3_600_000);
    expect(daysBetween('2026-03-07', '2026-03-09')).toBe(2);
    expect(daysBetween('2026-10-31', '2026-11-02')).toBe(2);
    expect(addDays('2026-10-31', 2)).toBe('2026-11-02');
  });
});

describe('takenSince', () => {
  const dose = (takenToday: boolean, updatedAt: Date) =>
    ({ takenToday, updatedAt: updatedAt.toISOString() }) as Medication;

  it('counts a dose only from the local day it was marked', () => {
    const late = dose(true, new Date(2026, 0, 10, 23, 59));
    expect(takenSince(late, '2026-01-10')).toBe(true);
    expect(takenSince(late, '2026-01-11')).toBe(false);
    expect(takenSince(dose(true, new Date(2026, 0, 11, 0, 1)), '2026-01-11')).toBe(true);
    expect(takenSince(dose(false, new Date(2026, 0, 11, 9, 0)), '2026-01-11')).toBe(false);
  });
});
