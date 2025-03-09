import type { Appointment, Checkup } from '../../../src/types';
import { byUrgency, checkupStatus, doneDay, intervalText } from './checkup';

const NOW = new Date(2026, 5, 15, 12);

const checkup = (change: Partial<Checkup> = {}): Checkup => ({
  id: 'c', name: 'Dentist', everyMonths: 6, createdAt: '', updatedAt: '', ...change,
});
const appointment = (date: string, change: Partial<Appointment> = {}): Appointment => ({
  id: 'a', doctorName: 'Dr Rivera', type: 'general', date, time: '09:00', status: 'scheduled',
  recurrence: 'none', createdAt: '', updatedAt: '', ...change,
});

describe('checkupStatus', () => {
  const linked = checkup({ appointmentId: 'a', lastDone: '2025-01-10' });

  it('is booked while the linked appointment is still to come', () => {
    expect(checkupStatus(linked, [appointment('2026-07-01')], NOW)).toEqual({ kind: 'booked', day: '2026-07-01' });
  });

  it.each([
    ['cancelled', appointment('2026-07-01', { status: 'cancelled' })],
    ['completed', appointment('2026-07-01', { status: 'completed' })],
    ['past', appointment('2026-06-01')],
    ['deleted', appointment('2026-07-01', { id: 'other' })],
  ])('is not booked by a %s appointment', (_, row) => {
    expect(checkupStatus(linked, [row], NOW)).toEqual({ kind: 'overdue' });
  });

  it('is due until the interval has passed, that day included', () => {
    expect(checkupStatus(checkup({ lastDone: '2025-12-15' }), [], NOW)).toEqual({ kind: 'due', day: '2026-06-15' });
    expect(checkupStatus(checkup({ lastDone: '2025-12-14' }), [], NOW)).toEqual({ kind: 'overdue' });
  });

  it('is not done yet without a day', () => {
    expect(checkupStatus(checkup(), [], NOW)).toEqual({ kind: 'new' });
  });

  it('does not claim overdue when a booking cannot be looked up', () => {
    expect(checkupStatus(linked, undefined, NOW)).toBeUndefined();
    expect(checkupStatus(checkup({ lastDone: '2025-01-10' }), undefined, NOW)).toEqual({ kind: 'overdue' });
  });
});

describe('doneDay', () => {
  const linked = checkup({ appointmentId: 'a' });

  it('is the day of the booking once that has come', () => {
    expect(doneDay(linked, [appointment('2026-06-01')], NOW)).toBe('2026-06-01');
    expect(doneDay(linked, [appointment('2026-06-01', { recurrence: 'weekly' })], NOW)).toBe('2026-06-15');
  });

  it('does not move the last day back to an older booking', () => {
    const done = { ...linked, lastDone: '2026-06-10' };
    expect(doneDay(done, [appointment('2026-06-01')], NOW)).toBe('2026-06-15');
  });

  it('is today without a booking that has come', () => {
    expect(doneDay(linked, [appointment('2026-07-01')], NOW)).toBe('2026-06-15');
    expect(doneDay(linked, [appointment('2026-06-01', { status: 'cancelled' })], NOW)).toBe('2026-06-15');
    expect(doneDay(checkup(), [appointment('2026-06-01')], NOW)).toBe('2026-06-15');
  });
});

it('puts what is overdue first and then goes by date', () => {
  const sorted = [
    { kind: 'due' as const, day: '2027-01-01' },
    undefined,
    { kind: 'booked' as const, day: '2026-09-01' },
    { kind: 'booked' as const, day: '2026-07-01' },
    { kind: 'new' as const },
    { kind: 'overdue' as const },
  ].sort(byUrgency);
  expect(sorted.map((status) => status && ('day' in status ? status.day : status.kind))).toEqual([
    'overdue', 'new', '2026-07-01', '2026-09-01', '2027-01-01', undefined,
  ]);
});

it.each([
  [1, 'Every month'],
  [6, 'Every 6 months'],
  [12, 'Every year'],
  [24, 'Every 2 years'],
  [18, 'Every 18 months'],
])('says %i months as "%s"', (months, text) => {
  expect(intervalText(months)).toBe(text);
});
