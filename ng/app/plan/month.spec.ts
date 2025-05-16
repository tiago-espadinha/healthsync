import type { Appointment } from '../../../src/types';
import { bookingsBetween, dayAfterKey, fullDay, weeksOf } from './month';

const booked = (id: string, change: Partial<Appointment>) =>
  ({ id, date: '2026-01-31', time: '09:30', recurrence: 'none', ...change }) as Appointment;

it('shows six weeks from the Monday on or before the 1st', () => {
  const february = weeksOf('2027-02-14');
  expect(february.map((week) => week.length)).toEqual([7, 7, 7, 7, 7, 7]);
  // The 1st is a Monday.
  expect([february[0][0], february[5][6]]).toEqual(['2027-02-01', '2027-03-14']);
  // The 1st is a Sunday.
  expect(weeksOf('2026-11-30')[0]).toEqual([
    '2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01',
  ]);
  // Clocks change on 8 March in the time zone of these tests.
  expect(new Set(weeksOf('2026-03-15').flat()).size).toBe(42);
});

it.each([
  ['2026-02-28', 'ArrowRight', '2026-03-01'],
  ['2026-03-01', 'ArrowLeft', '2026-02-28'],
  ['2026-03-05', 'ArrowUp', '2026-02-26'],
  ['2026-12-28', 'ArrowDown', '2027-01-04'],
  ['2026-01-31', 'PageDown', '2026-02-28'],
  ['2026-03-31', 'PageUp', '2026-02-28'],
  ['2026-03-31', 'Enter', undefined],
])('from %s, %s leads to %s', (day, key, expected) => {
  expect(dayAfterKey(day, key)).toBe(expected);
});

it('lists every date of a series in the range, and orders a day by time', () => {
  const days = bookingsBetween(
    [booked('monthly', { recurrence: 'monthly', time: '14:00:00' }), booked('once', { date: '2026-02-28' }), booked('later', { date: '2026-04-01' })],
    '2026-01-26',
    '2026-03-31',
  );
  expect([...days].map(([day, items]) => [day, items.map(({ appointment }) => appointment.id)]).sort()).toEqual([
    ['2026-01-31', ['monthly']],
    ['2026-02-28', ['once', 'monthly']],
    ['2026-03-31', ['monthly']],
  ]);
});

it('lists a moved date on its new day, at its new time', () => {
  const series = booked('weekly', {
    date: '2026-03-02',
    recurrence: 'weekly',
    exceptions: { '2026-03-02': { date: '2026-03-04', time: '08:00' }, '2026-03-09': { cancelled: true } },
  });
  const days = bookingsBetween([series], '2026-03-01', '2026-03-09');
  expect([...days].map(([day, [{ originalDay, time, cancelled }]]) => [day, originalDay, time, cancelled])).toEqual([
    ['2026-03-04', '2026-03-02', '08:00', false],
    ['2026-03-09', '2026-03-09', '09:30', true],
  ]);
});

it('names a day in full', () => {
  expect(fullDay('2026-11-03')).toBe('Tuesday 3 November 2026');
});
