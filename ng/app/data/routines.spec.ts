import type { HealthRecord, Routine } from '../../../src/types';
import { routineWeek, routinesOn, weekStart } from './routines';

// 2025-03-05 is a Wednesday. The specs run in America/New_York.
const at = (day: number, hour = 12, minute = 0, month = 3) => new Date(2025, month - 1, day, hour, minute).toISOString();

const routine = (id: string, change: Partial<Routine> = {}): Routine => ({
  id,
  metric: 'blood_pressure',
  repeat: 'daily',
  time: '08:00',
  createdAt: at(1, 0, 0, 1),
  updatedAt: at(1, 0, 0, 1),
  ...change,
});

const reading = (id: string, recordedAt: string, type: HealthRecord['type'] = 'blood_pressure'): HealthRecord => ({
  id,
  type,
  value: 118,
  unit: '',
  recordedAt,
  createdAt: recordedAt,
  updatedAt: recordedAt,
});

const cleared = (items: ReturnType<typeof routinesOn>) => items.map((item) => [item.routine.id, item.reading?.id]);
const states = (week: ReturnType<typeof routineWeek>) => week[0].days.map((day) => day.state);

describe('routinesOn', () => {
  it('counts readings by the local day', () => {
    const late = reading('late', at(5, 23, 30));
    expect(cleared(routinesOn([routine('a')], [late], '2025-03-05'))).toEqual([['a', 'late']]);
    expect(cleared(routinesOn([routine('a')], [late], '2025-03-06'))).toEqual([['a', undefined]]);
    expect(cleared(routinesOn([routine('a')], [reading('midnight', at(6, 0))], '2025-03-06'))).toEqual([['a', 'midnight']]);
  });

  it('counts a reading taken before the time of the routine', () => {
    const items = routinesOn([routine('a', { time: '20:00' })], [reading('early', at(5, 6))], '2025-03-05');
    expect(cleared(items)).toEqual([['a', 'early']]);
  });

  it('clears one routine for each reading, earliest first', () => {
    const routines = [routine('evening', { time: '20:00' }), routine('morning')];
    expect(cleared(routinesOn(routines, [reading('one', at(5, 21))], '2025-03-05'))).toEqual([
      ['morning', 'one'],
      ['evening', undefined],
    ]);
    const both = [reading('two', at(5, 21)), reading('one', at(5, 7))];
    expect(cleared(routinesOn(routines, both, '2025-03-05'))).toEqual([
      ['morning', 'one'],
      ['evening', 'two'],
    ]);
  });

  it('ignores readings of another metric', () => {
    const items = routinesOn([routine('a')], [reading('w', at(5), 'weight')], '2025-03-05');
    expect(cleared(items)).toEqual([['a', undefined]]);
  });

  it('asks on the chosen days only', () => {
    const weekdays = routine('w', { repeat: 'weekdays' });
    const sundays = routine('s', { repeat: 'weekly', weekday: 6 });
    expect(routinesOn([weekdays, sundays], [], '2025-03-07').map((item) => item.routine.id)).toEqual(['w']);
    expect(routinesOn([weekdays, sundays], [], '2025-03-09').map((item) => item.routine.id)).toEqual(['s']);
  });
});

describe('routineWeek', () => {
  it('runs from Monday to Sunday, also across a month and the change of clocks', () => {
    expect(weekStart('2025-03-02')).toBe('2025-02-24');
    expect(weekStart('2025-03-03')).toBe('2025-03-03');
    const [week] = routineWeek([routine('a')], [], '2025-03-09');
    expect(week.days.map((day) => day.day)).toEqual([3, 4, 5, 6, 7, 8, 9].map((date) => `2025-03-0${date}`));
  });

  it('marks done, missed, due today and still to come', () => {
    const records = [reading('mon', at(3)), reading('wed', at(5))];
    expect(states(routineWeek([routine('a')], records, '2025-03-06'))).toEqual([
      'done',
      'missed',
      'done',
      'due',
      'ahead',
      'ahead',
      'ahead',
    ]);
  });

  it('does not count days before a change of schedule as missed, and keeps the done ones', () => {
    const changed = routine('a', { createdAt: at(1), scheduledFrom: '2025-03-06' });
    const week = routineWeek([changed], [reading('monday', at(3))], '2025-03-06');
    expect(states(week)).toEqual(['done', 'off', 'off', 'due', 'ahead', 'ahead', 'ahead']);
  });

  it('does not count days before the routine was made as missed', () => {
    const made = routine('a', { repeat: 'weekdays', createdAt: at(5, 23) });
    expect(states(routineWeek([made], [], '2025-03-06'))).toEqual(['off', 'off', 'missed', 'due', 'ahead', 'off', 'off']);
  });
});
