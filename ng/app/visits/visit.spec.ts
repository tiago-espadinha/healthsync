import type { Appointment, HealthRecord, Medication, MetricType, SymptomEntry, SymptomSeverity } from '../../../src/types';
import { doseCount, findVisit, lastVisit, periodOf, readingStats, symptomCounts, visitToOpen, within, type Period } from './visit';

const NOW = new Date(2026, 2, 10, 9, 30);

const appointment = (id: string, date: string, time = '09:00', change: Partial<Appointment> = {}) =>
  ({ id, doctorName: 'Dr. Example', type: 'general', date, time, status: 'scheduled', recurrence: 'none', ...change }) as Appointment;

/** The date the series gives on `day`, as an address leads to it. */
const on = (booked: Appointment, day = booked.date) => findVisit([booked], booked.id, day)!;

const at = (month: number, day: number, hour = 12, minute = 0) => new Date(2026, month - 1, day, hour, minute);

describe('findVisit', () => {
  const single = appointment('single', '2026-03-10');
  const weekly = appointment('weekly', '2026-03-03', '09:00', { recurrence: 'weekly' });

  it('finds the dates an appointment has, and no others', () => {
    expect(findVisit([single, weekly], 'weekly', '2026-03-17')).toEqual({
      appointment: weekly, day: '2026-03-17', date: '2026-03-17', time: '09:00', cancelled: false,
    });
    expect(findVisit([single, weekly], 'single', '2026-03-10')?.appointment).toBe(single);
    expect(findVisit([single, weekly], 'weekly', '2026-03-18')).toBeUndefined();
    expect(findVisit([single, weekly], 'single', '2026-03-17')).toBeUndefined();
    expect(findVisit([single, weekly], 'other', '2026-03-10')).toBeUndefined();
  });

  it.each(['', 'today', '2026-3-17', '2026-02-31', '0026-03-03', '9999-12-31', '2101-01-04', '2026-03-17T09:00'])(
    'refuses "%s" as a day',
    (day) => {
      expect(findVisit([weekly], 'weekly', day)).toBeUndefined();
    },
  );
});

describe('visitToOpen', () => {
  const open = (...appointments: Appointment[]) => {
    const visit = visitToOpen(appointments, NOW);
    return visit && [visit.appointment.id, visit.day];
  };

  it('prefers the next visit of today to one that has started', () => {
    const early = appointment('early', '2026-03-10', '08:00');
    const starting = appointment('starting', '2026-03-10', '09:30');
    const next = appointment('next', '2026-03-10', '09:31');
    const late = appointment('late', '2026-03-10', '17:00');
    expect(open(late, starting, next, early)).toEqual(['next', '2026-03-10']);
    expect(open(starting, early)).toEqual(['starting', '2026-03-10']);
  });

  it('keeps a visit of today that is over, before one on a later day', () => {
    const weekly = appointment('weekly', '2026-03-03', '08:00', { recurrence: 'weekly' });
    expect(open(appointment('tomorrow', '2026-03-11'), weekly)).toEqual(['weekly', '2026-03-10']);
    expect(open(appointment('tomorrow', '2026-03-11'), appointment('done', '2026-03-10', '08:00', { status: 'completed' }))).toEqual([
      'done',
      '2026-03-10',
    ]);
  });

  it('goes on to the next one, without cancelled, completed and past ones', () => {
    expect(
      open(
        appointment('cancelled today', '2026-03-10', '10:00', { status: 'cancelled' }),
        appointment('cancelled', '2026-03-11', '10:00', { status: 'cancelled' }),
        appointment('completed', '2026-03-11', '10:00', { status: 'completed' }),
        appointment('later', '2026-03-13', '11:00'),
        appointment('monthly', '2026-02-13', '10:00', { recurrence: 'monthly' }),
      ),
    ).toEqual(['monthly', '2026-03-13']);
    expect(open(appointment('past', '2026-03-09'))).toBeUndefined();
  });
});

describe('a date changed on its own', () => {
  const weekly = appointment('weekly', '2026-03-03', '09:00', {
    recurrence: 'weekly',
    exceptions: { '2026-03-10': { date: '2026-03-12', time: '15:00' }, '2026-03-17': { cancelled: true } },
  });

  it('keeps its address and takes its new day and time', () => {
    expect(findVisit([weekly], 'weekly', '2026-03-10')).toMatchObject({ day: '2026-03-10', date: '2026-03-12', time: '15:00' });
    expect(findVisit([weekly], 'weekly', '2026-03-12')).toBeUndefined();
    expect(findVisit([weekly], 'weekly', '2026-03-17')?.cancelled).toBe(true);
  });

  it('is opened on its new day, and a cancelled one is passed over', () => {
    expect(visitToOpen([weekly], at(3, 10))).toMatchObject({ day: '2026-03-10', date: '2026-03-12' });
    expect(visitToOpen([weekly], at(3, 17))).toMatchObject({ day: '2026-03-24' });
  });

  it('counts as the last visit on its new day, and not when cancelled', () => {
    expect(lastVisit([weekly], on(weekly, '2026-03-24'), at(3, 23))).toMatchObject({ day: '2026-03-10', date: '2026-03-12' });
  });
});

describe('lastVisit', () => {
  const visit = on(appointment('visit', '2026-03-20', '14:00'));
  const last = (appointments: Appointment[], of = visit, now = NOW) => {
    const found = lastVisit([...appointments, of.appointment], of, now);
    return found && [found.appointment.id, found.day];
  };

  it('takes the latest one of the same doctor that was not cancelled', () => {
    expect(
      last([
        appointment('old', '2025-11-02'),
        appointment('latest', '2026-02-02', '09:00', { status: 'completed' }),
        appointment('older', '2026-01-02'),
        appointment('cancelled', '2026-03-02', '09:00', { status: 'cancelled' }),
        appointment('other', '2026-03-03', '09:00', { doctorName: 'Example' }),
      ]),
    ).toEqual(['latest', '2026-02-02']);
    expect(last([])).toBeUndefined();
  });

  it('matches the doctor in spite of case, spaces and stored accents', () => {
    const accented = on(appointment('visit', '2026-03-20', '14:00', { doctorName: 'Dr. José  Example ' }));
    expect(last([appointment('same', '2026-02-02', '09:00', { doctorName: 'dr. jose\u0301 example' })], accented)).toEqual(['same', '2026-02-02']);
    expect(last([appointment('other', '2026-02-02', '09:00', { doctorName: 'Dr. Jose Example' })], accented)).toBeUndefined();
  });

  it('leaves out one that has not started, on this day or before the visit', () => {
    const between = appointment('between', '2026-03-15');
    expect(last([between])).toBeUndefined();
    expect(last([between], visit, at(3, 16))).toEqual(['between', '2026-03-15']);
    expect(last([appointment('starting', '2026-03-10', '09:30')])).toEqual(['starting', '2026-03-10']);
    expect(last([appointment('soon', '2026-03-10', '09:31')])).toBeUndefined();
  });

  it('finds the earlier dates of a series, also those before today', () => {
    const weekly = appointment('weekly', '2026-03-03', '10:00', { recurrence: 'weekly' });
    // Today's starts at 10:00, so last week's counts until then.
    expect(last([], on(weekly, '2026-03-17'))).toEqual(['weekly', '2026-03-03']);
    expect(last([], on(weekly, '2026-03-17'), at(3, 10, 10))).toEqual(['weekly', '2026-03-10']);
    expect(last([], on(weekly, '2026-03-03'), at(3, 30))).toBeUndefined();
  });

  it('looks back from a past visit, not from now', () => {
    const past = on(appointment('past', '2026-02-10', '09:00'));
    const sameTime = appointment('same time', '2026-02-10', '09:00');
    const earlier = appointment('earlier', '2026-02-10', '08:59');
    expect(last([sameTime, earlier, appointment('after', '2026-02-20')], past)).toEqual(['earlier', '2026-02-10']);
  });
});

describe('the period', () => {
  const visit = on(appointment('visit', '2026-03-20', '14:00'));
  const logged = (id: string, date: Date) => ({ id, recordedAt: date.toISOString() });

  it('runs from the start of the last visit to the start of this one', () => {
    const period = periodOf([appointment('last', '2026-02-02', '09:15:00'), visit.appointment], visit, NOW);
    expect(period).toMatchObject({ from: at(2, 2, 9, 15).getTime(), to: at(3, 20, 14).getTime(), last: { day: '2026-02-02' } });
    const rows = [
      logged('at this visit', at(3, 20, 14)),
      // Logged a moment ago, and so after the last tick of the clock.
      logged('new', at(3, 10, 9, 31)),
      logged('at last visit', at(2, 2, 9, 15)),
      logged('before', at(2, 2, 9, 14)),
    ];
    expect(within(rows, period).map(({ id }) => id)).toEqual(['new', 'at last visit']);
  });

  it('is 3 months long without an earlier visit, counted back from today or from a past visit', () => {
    const upcoming = periodOf([visit.appointment], visit, NOW);
    expect(upcoming).toEqual({ from: new Date(2025, 11, 10).getTime(), to: at(3, 20, 14).getTime() });
    // 31 May has no counterpart in February.
    const past = on(appointment('past', '2026-05-31'));
    expect(periodOf([past.appointment], past, at(7, 1)).from).toBe(at(2, 28, 0).getTime());
  });
});

describe('readingStats', () => {
  const reading = (type: MetricType, value: number, date = at(3, 1), secondaryValue?: number) =>
    ({ id: String(Math.random()), type, value, secondaryValue, recordedAt: date.toISOString() }) as HealthRecord;

  it('has nothing for what was not logged', () => {
    expect(readingStats([])).toEqual({ pressure: null, weight: null, sleep: null, heartRate: null, steps: null });
  });

  it('takes blood pressure per number and counts readings at or above 130/80', () => {
    const { pressure } = readingStats([
      reading('blood_pressure', 129, at(3, 4), 79),
      reading('blood_pressure', 130, at(3, 3), 70),
      reading('blood_pressure', 110, at(3, 2), 80),
      // Saved without a second number.
      reading('blood_pressure', 119, at(3, 1)),
    ]);
    expect(pressure).toEqual({
      systolic: { average: 122, lowest: 110, highest: 130, count: 4 },
      diastolic: { average: expect.closeTo(76.33, 2), lowest: 70, highest: 80, count: 3 },
      high: 2,
    });
  });

  it('compares the latest weight with the first', () => {
    const { weight } = readingStats([reading('weight', 72.4, at(3, 3)), reading('weight', 75, at(3, 2)), reading('weight', 74.2, at(3, 1))]);
    expect(weight).toMatchObject({ latest: 72.4, change: expect.closeTo(-1.8), lowest: 72.4, highest: 75, count: 3 });
    expect(readingStats([reading('weight', 70)]).weight).toMatchObject({ latest: 70, change: 0, count: 1 });
  });

  it('adds up sleep per night before averaging', () => {
    const { sleep } = readingStats([reading('sleep', 6, at(3, 2, 7)), reading('sleep', 1, at(3, 1, 15)), reading('sleep', 7, at(3, 1, 7))]);
    expect(sleep).toEqual({ average: 7, lowest: 6, highest: 8, count: 2 });
  });

  it('keeps heart rate and steps apart', () => {
    const { heartRate, steps } = readingStats([reading('heart_rate', 60), reading('steps', 8000), reading('heart_rate', 70)]);
    expect(heartRate).toEqual({ average: 65, lowest: 60, highest: 70, count: 2 });
    expect(steps).toMatchObject({ average: 8000, count: 1 });
  });
});

describe('symptomCounts', () => {
  const symptom = (name: string, severity: SymptomSeverity, day: number) =>
    ({ id: String(day), name, severity, recordedAt: at(3, day).toISOString() }) as SymptomEntry;

  it('counts each name once, with its worst severity and last time', () => {
    expect(
      symptomCounts([
        symptom('Dizziness', 'moderate', 8),
        symptom('Headache', 'mild', 7),
        symptom('headache ', 'severe', 5),
        symptom('Headache', 'moderate', 3),
      ]),
    ).toEqual([
      { name: 'Headache', count: 3, worst: 'severe', lastAt: at(3, 7).toISOString() },
      { name: 'Dizziness', count: 1, worst: 'moderate', lastAt: at(3, 8).toISOString() },
    ]);
  });
});

describe('doseCount', () => {
  const period: Period = { from: at(3, 1, 9).getTime(), to: at(3, 20, 14).getTime() };
  const medication = (time: string, days: string[], change: Partial<Medication> = {}) =>
    ({
      id: time,
      name: 'Example',
      time,
      takenToday: false,
      takenDays: days.map((day) => ({ day, pill: false })),
      createdAt: new Date(2026, 0, 1).toISOString(),
      // Long ago, so that `takenDays` alone decides.
      updatedAt: new Date(2026, 0, 1).toISOString(),
      ...change,
    }) as Medication;
  const march = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, index) => `2026-03-${String(from + index).padStart(2, '0')}`);

  it('counts the doses due after the last visit and before now', () => {
    // On 1 March the visit was at 09:00, after the dose. Today's is taken.
    expect(doseCount([medication('08:00', ['2026-02-20', ...march(1, 4), '2026-03-10'])], period, NOW)).toEqual({
      percent: 44,
      taken: 4,
      missed: 5,
    });
  });

  it("does not count today's open dose as missed", () => {
    expect(doseCount([medication('08:00', march(2, 9))], period, NOW)).toEqual({ percent: 100, taken: 8, missed: 0 });
    // Due at 23:00 yesterday, and still yesterday's to take shortly after midnight.
    expect(doseCount([medication('23:00', march(1, 8))], period, at(3, 10, 1))).toMatchObject({ taken: 8, missed: 0 });
    expect(doseCount([medication('23:00', march(1, 8))], period, at(3, 10, 4))).toMatchObject({ taken: 8, missed: 1 });
  });

  it('starts at the first recorded dose, and when the medication was added', () => {
    expect(doseCount([medication('08:00', march(5, 8))], period, NOW)).toMatchObject({ taken: 4, missed: 1 });
    const added = { createdAt: at(3, 6, 12).toISOString() };
    // Ticked for the morning before it was added.
    expect(doseCount([medication('08:00', ['2026-03-06', '2026-03-08'], added)], period, NOW)).toMatchObject({ taken: 2, missed: 2 });
  });

  it('knows nothing about a medication that was never ticked', () => {
    expect(doseCount([], period, NOW)).toBeNull();
    expect(doseCount([medication('08:00', [])], period, NOW)).toBeNull();
    expect(doseCount([medication('08:00', []), medication('07:00', march(2, 9))], period, NOW)).toMatchObject({ missed: 0 });
  });

  it('ends at the start of a past visit', () => {
    const past = { from: period.from, to: at(3, 5, 8).getTime() };
    expect(doseCount([medication('08:00', march(1, 9))], past, NOW)).toMatchObject({ taken: 3, missed: 0 });
  });

  it('never rounds up to 100% when one was missed', () => {
    const long = { from: new Date(2025, 0, 1).getTime(), to: period.to };
    const days: string[] = [];
    for (let date = new Date(2025, 0, 2); date < at(3, 9, 0); date.setDate(date.getDate() + 1)) {
      days.push(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`);
    }
    const old = { createdAt: new Date(2025, 0, 1).toISOString(), updatedAt: new Date(2025, 0, 1).toISOString() };
    expect(doseCount([medication('08:00', days, old)], long, NOW)).toMatchObject({ percent: 99, missed: 1 });
  });
});
