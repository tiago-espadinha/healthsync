import type { Medication } from '../../../src/types';
import { doseDay, doseWeek, isTaken, needsRefill, stockOf, takenDays, withEdit, withRefill, withTaken } from './doses';

const at = (day: number, hours: number, minutes = 0) => new Date(2026, 0, day, hours, minutes);

const medication = (change: Partial<Medication> = {}): Medication => ({
  id: 'm',
  name: 'Synthetic',
  time: '08:00',
  takenToday: false,
  createdAt: at(1, 7).toISOString(),
  updatedAt: at(1, 7).toISOString(),
  ...change,
});

/** As the first version of the app stored a tick. */
const flagged = (time: string, updatedAt: Date) => medication({ time, takenToday: true, updatedAt: updatedAt.toISOString() });

describe('doseDay', () => {
  it.each([
    ['23:58', at(11, 0, 1), '2026-01-10'],
    ['23:58', at(11, 3, 57), '2026-01-10'],
    ['23:58', at(11, 3, 58), '2026-01-11'],
    ['20:00', at(11, 0, 0), '2026-01-11'],
    ['20:01:00', at(11, 0, 0), '2026-01-10'],
    ['08:00', at(11, 0, 1), '2026-01-11'],
    ['08:00', at(11, 23, 59), '2026-01-11'],
    ['00:05', at(10, 23, 54), '2026-01-10'],
    ['00:05', at(10, 23, 55), '2026-01-11'],
    ['', at(11, 0, 1), '2026-01-11'],
  ])('of a dose at %s, at %s, is %s', (time, now, day) => {
    expect(doseDay(time, now)).toBe(day);
  });

  it('counts four real hours across a clock change', () => {
    // New York, the zone these tests run in, skips 02:00 to 03:00 on 8 March and repeats 01:00 on 1 November.
    expect(doseDay('23:00', new Date(2026, 2, 8, 3, 59))).toBe('2026-03-07');
    expect(doseDay('23:00', new Date(2026, 2, 8, 4, 0))).toBe('2026-03-08');
    expect(doseDay('23:00', new Date(2026, 10, 1, 1, 59))).toBe('2026-10-31');
    expect(doseDay('23:00', new Date(2026, 10, 1, 2, 0))).toBe('2026-11-01');
  });
});

describe('takenDays', () => {
  it('reads a tick without days as one for the dose day it was set on', () => {
    expect(takenDays(flagged('08:00', at(10, 23, 59)))).toEqual([{ day: '2026-01-10', pill: false }]);
    expect(takenDays(flagged('23:58', at(11, 0, 1)))).toEqual([{ day: '2026-01-10', pill: false }]);
    expect(takenDays(medication())).toEqual([]);
  });

  it('follows a later tick or untick without days', () => {
    const days = [{ day: '2026-01-09', pill: true }];
    const ticked = { ...flagged('08:00', at(10, 9)), takenDays: days };
    expect(takenDays(ticked).map(({ day }) => day)).toEqual(['2026-01-09', '2026-01-10']);
    const unticked = medication({ takenDays: [...days, { day: '2026-01-10', pill: true }], updatedAt: at(10, 10).toISOString() });
    expect(takenDays(unticked)).toEqual(days);
  });

  it('are the days alone for an account, whenever the medication was changed', () => {
    const days = [{ day: '2026-01-10', pill: true }];
    const row = medication({ takenToday: undefined, takenDays: days, updatedAt: at(10, 10).toISOString() });
    expect(takenDays(row)).toEqual(days);
    expect(takenDays({ ...row, takenDays: [] })).toEqual([]);
  });
});

describe('withTaken', () => {
  it('takes one pill, once a day, and gives it back', () => {
    const start = medication({ pillCount: 11 });
    const ticked = withTaken(start, true, at(10, 8));
    expect(ticked).toMatchObject({
      takenToday: true,
      pillCount: 10,
      takenDays: [{ day: '2026-01-10', pill: true }],
      updatedAt: at(10, 8).toISOString(),
    });
    expect(withTaken(ticked, true, at(10, 9))).toBe(ticked);
    expect(withTaken(ticked, false, at(10, 9))).toMatchObject({ takenToday: false, pillCount: 11, takenDays: [] });
    expect(withTaken(ticked, true, at(11, 8))).toMatchObject({ pillCount: 9 });
    expect(withTaken(start, false, at(10, 8))).toBe(start);
  });

  it('gives back only what the tick took', () => {
    const empty = withTaken(medication({ pillCount: 0 }), true, at(10, 8));
    expect(empty).toMatchObject({ takenToday: true, pillCount: 0 });
    expect(withTaken(empty, false, at(10, 9)).pillCount).toBe(0);

    const uncounted = withTaken(medication(), true, at(10, 8));
    expect(uncounted.pillCount).toBeUndefined();
    expect(withTaken(uncounted, false, at(10, 9)).pillCount).toBeUndefined();

    const old = { ...flagged('08:00', at(10, 8)), pillCount: 5 };
    expect(withTaken(old, false, at(10, 9)).pillCount).toBe(5);
  });

  it('ticks the day it is given, and leaves the current dose open', () => {
    const row = withTaken(medication({ time: '23:58' }), true, at(11, 3, 58), '2026-01-10');
    expect(row.takenToday).toBe(false);
    expect(takenDays(row)).toEqual([{ day: '2026-01-10', pill: false }]);

    const both = withTaken(row, true, at(11, 23, 58));
    const unticked = withTaken(both, false, at(11, 23, 59), '2026-01-10');
    expect(unticked.takenToday).toBe(true);
    expect(takenDays(unticked).map(({ day }) => day)).toEqual(['2026-01-11']);
  });

  it('keeps a dose ticked after midnight apart from the next evening', () => {
    const late = withTaken(medication({ time: '23:58' }), true, at(11, 0, 1));
    expect(isTaken(late, '2026-01-10')).toBe(true);
    expect(isTaken(late, doseDay('23:58', at(11, 23, 58)))).toBe(false);
  });

  it('keeps a dose ticked just before midnight for the day it is due', () => {
    const early = withTaken(medication({ time: '00:05' }), true, at(10, 23, 56));
    expect(isTaken(early, '2026-01-10')).toBe(false);
    expect(isTaken(early, doseDay('00:05', at(11, 0, 5)))).toBe(true);
  });
});

describe('withEdit', () => {
  const details = { name: 'Renamed', time: '08:00', dosage: '5 mg' };

  it('does not turn an old tick into one for today', () => {
    const edited = withEdit(flagged('08:00', at(9, 8)), details, at(10, 7));
    expect(edited).toMatchObject({ ...details, takenToday: false });
    expect(takenDays(edited)).toEqual([{ day: '2026-01-09', pill: false }]);
  });

  it("keeps today's tick, also when the time changes", () => {
    const edited = withEdit(flagged('08:00', at(10, 8)), { ...details, time: '21:00' }, at(10, 9));
    expect(edited.takenToday).toBe(true);
    expect(isTaken(edited, '2026-01-10')).toBe(true);
  });

  it('keeps the count unless one is given, and a new count settles earlier ticks', () => {
    const ticked = withTaken(medication({ pillCount: 5 }), true, at(10, 8));
    const renamed = withEdit(ticked, details, at(10, 9));
    expect(withTaken(renamed, false, at(10, 10)).pillCount).toBe(5);

    const refilled = withEdit(ticked, { ...details, pillCount: 30 }, at(10, 9));
    expect(refilled).toMatchObject({ takenToday: true, pillCount: 30 });
    expect(withTaken(refilled, false, at(10, 10)).pillCount).toBe(30);

    expect(withEdit(ticked, { ...details, pillCount: null }, at(10, 9)).pillCount).toBeUndefined();
  });
});

it('asks for a refill from 10 pills down, and only when they are counted', () => {
  const asks = [undefined, 11, 10, 0].map((pillCount) => needsRefill(medication({ pillCount })));
  expect(asks).toEqual([false, false, true, true]);
});

describe('doseWeek', () => {
  const states = (row: Medication, now: Date) => doseWeek(row, now).map(({ state }) => state);

  it('ends today and tells taken, missed and still due apart', () => {
    const takenOn = ['2026-01-04', '2026-01-08'].map((day) => ({ day, pill: false }));
    const row = medication({ takenDays: takenOn });
    expect(doseWeek(row, at(10, 12)).map(({ day }) => day.slice(8))).toEqual(['04', '05', '06', '07', '08', '09', '10']);
    expect(states(row, at(10, 12))).toEqual(['taken', 'missed', 'missed', 'missed', 'taken', 'missed', 'due']);
  });

  it('counts only doses due after the medication was added', () => {
    const added = (hours: number) => medication({ createdAt: at(9, hours).toISOString() });
    expect(states(added(7), at(10, 12)).slice(4)).toEqual(['none', 'missed', 'due']);
    expect(states(added(9), at(10, 12)).slice(4)).toEqual(['none', 'none', 'due']);
    expect(states(added(9), at(9, 12))).toEqual(Array(7).fill('none'));
  });

  it("keeps last night's dose due while it can still be ticked", () => {
    const row = medication({ time: '23:58' });
    expect(states(row, at(11, 0, 30)).slice(4)).toEqual(['missed', 'due', 'due']);
    expect(states(row, at(11, 4)).slice(4)).toEqual(['missed', 'missed', 'due']);
  });
});

describe('withRefill', () => {
  it('sets the count and the full mark, and keeps an undo from adding a pill', () => {
    const now = new Date(2026, 0, 10, 12);
    const ticked = withTaken(medication({ pillCount: 9, fullCount: 30 }), true, now);
    const refilled = withRefill(ticked, 60, now);
    expect(refilled).toMatchObject({ pillCount: 60, fullCount: 60, takenToday: true });
    expect(withTaken(refilled, false, now).pillCount).toBe(60);
  });
});

describe('the full mark', () => {
  const now = new Date(2026, 0, 10, 12);
  const edit = (row: Medication, pillCount: number | null) =>
    withEdit(row, { name: row.name, time: row.time, pillCount }, now);

  it('is set by a first count, kept by a correction and dropped with the count', () => {
    const counted = edit(medication(), 30);
    expect(counted.fullCount).toBe(30);
    expect(edit(counted, 12).fullCount).toBe(30);
    expect(edit(counted, null).fullCount).toBeUndefined();
  });
});

describe('stockOf', () => {
  const now = new Date(2026, 0, 10, 12);

  it('puts the fewest doses first and leaves out what is not counted', () => {
    const rows = [
      medication({ id: 'a', pillCount: 26, fullCount: 60 }),
      medication({ id: 'b' }),
      medication({ id: 'c', pillCount: 9 }),
    ];
    expect(stockOf(rows, now).map(({ id, left, full }) => [id, left, full])).toEqual([['c', 9, undefined], ['a', 26, 60]]);
  });

  it('counts one dose a day from the next one not taken', () => {
    const row = medication({ time: '08:00', pillCount: 3 });
    expect(stockOf([row], now)[0].lastDay).toBe('2026-01-12');
    expect(stockOf([withTaken(row, true, now)], now)[0].lastDay).toBe('2026-01-12');
  });

  it('has no last day when none are left, and never shows more than full', () => {
    expect(stockOf([medication({ pillCount: 0 })], now)[0].lastDay).toBeUndefined();
    expect(stockOf([medication({ pillCount: 40, fullCount: 30 })], now)[0].full).toBe(40);
  });
});
