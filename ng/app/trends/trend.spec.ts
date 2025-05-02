import type { HealthRecord, MetricType, SymptomEntry, Target } from '../../../src/types';
import { dailyValues, inTarget, linesUp, plainWords, pressureWeek, targetNote, targetText, topSymptom, weeks } from './trend';

/** A Wednesday. The tests run in New York, where Greenwich is a day ahead in the evening. */
const TODAY = '2026-01-28';
const NOW = new Date(2026, 0, 28, 12, 0);

const reading = (day: number, value: number, type: MetricType = 'weight', secondaryValue?: number, hour = 9) =>
  ({ id: `${type}-${day}-${hour}-${value}`, type, value, secondaryValue, recordedAt: new Date(2026, 0, day, hour).toISOString() }) as HealthRecord;
const symptom = (day: number, name = 'Headache') =>
  ({ id: `${name}-${day}`, name, severity: 'mild', recordedAt: new Date(2026, 0, day, 22).toISOString() }) as SymptomEntry;
const target = (id: Target['id'], values: Partial<Target>) => ({ id, ...values }) as Target;

const PRESSURE = target('blood_pressure', { max: 130, secondaryMax: 80 });
const SLEEP = target('sleep', { min: 7.5 });

describe('daily values', () => {
  it('counts a late evening reading on its local day', () => {
    expect(dailyValues([reading(27, 70, 'weight', undefined, 23)], 'weight', TODAY, TODAY)).toEqual([]);
    expect(dailyValues([reading(27, 70, 'weight', undefined, 23)], 'weight', '2026-01-27', TODAY)[0].day).toBe('2026-01-27');
  });

  it('includes both ends of the 30 days and nothing outside them', () => {
    const records = [reading(-2, 1), reading(-1, 2), reading(28, 3), reading(29, 4)];
    expect(dailyValues(records, 'weight', '2025-12-30', TODAY).map(({ value }) => value)).toEqual([2, 3]);
  });

  it('adds up sleep and averages other readings, oldest day first', () => {
    const records = [reading(28, 3, 'sleep'), reading(28, 4, 'sleep', undefined, 14), reading(27, 8, 'sleep')];
    expect(dailyValues(records, 'sleep', '2026-01-01', TODAY).map(({ value }) => value)).toEqual([8, 7]);
    const weights = [reading(28, 70), reading(28, 71.3, 'weight', undefined, 14)];
    expect(dailyValues(weights, 'weight', TODAY, TODAY)[0].value).toBe(70.7);
  });

  it('leaves a missing diastolic value out of the average', () => {
    const records = [reading(28, 120, 'blood_pressure', 70), reading(28, 130, 'blood_pressure', undefined, 14)];
    expect(dailyValues(records, 'blood_pressure', TODAY, TODAY)[0]).toMatchObject({ value: 125, second: 70 });
  });
});

describe('weeks', () => {
  it('splits 14 local days into this week and the one before', () => {
    const records = [reading(14, 90), reading(15, 80), reading(21, 78), reading(22, 72), reading(28, 74)];
    expect(weeks(records, 'weight', TODAY)).toEqual({ now: { value: 73 }, before: { value: 79 } });
  });

  it('has nothing for a week without readings', () => {
    expect(weeks([], 'weight', TODAY)).toEqual({ now: undefined, before: undefined });
  });
});

describe('targets', () => {
  it('keeps blood pressure below both numbers', () => {
    expect(inTarget(PRESSURE, { value: 129, second: 79 })).toBe(true);
    expect(inTarget(PRESSURE, { value: 130, second: 70 })).toBe(false);
    expect(inTarget(PRESSURE, { value: 120, second: 80 })).toBe(false);
    expect(inTarget(PRESSURE, { value: 140 })).toBe(false);
    expect(inTarget(PRESSURE, { value: 120 })).toBeUndefined();
  });

  it('includes the ends of a range and the sleep minimum', () => {
    const range = target('weight', { min: 70, max: 73 });
    expect([69.9, 70, 73, 73.1].map((value) => inTarget(range, { value }))).toEqual([false, true, true, false]);
    expect(inTarget(SLEEP, { value: 7.5 })).toBe(true);
  });

  it('says each target in words', () => {
    expect(targetText(PRESSURE)).toBe('below 130/80');
    expect(targetText(target('weight', { min: 70, max: 73 }))).toBe('70 to 73 kg');
    expect(targetText(SLEEP)).toBe('at least 7 h 30 m');
    expect(targetText(target('heart_rate', { min: 55, max: 70 }))).toBe('55 to 70 bpm');
  });

  it('counts only the days that have a reading', () => {
    const records = [reading(10, 120, 'blood_pressure', 70), reading(11, 135, 'blood_pressure', 70)];
    expect(targetNote(records, PRESSURE, TODAY)).toBe('In range on 1 of 2 days logged in the last 30.');
    expect(targetNote([reading(10, 71)], target('weight', { min: 70, max: 73 }), TODAY)).toBe(
      'In range every day logged in the last 30 days.',
    );
    expect(targetNote([], PRESSURE, TODAY)).toBe('Nothing to compare in the last 30 days.');
  });

  it('counts sleep by the nights of the last week', () => {
    const records = [reading(21, 5, 'sleep'), reading(27, 6, 'sleep'), reading(28, 8, 'sleep')];
    expect(targetNote(records, SLEEP, TODAY)).toBe('Under on 1 of 2 nights logged this week.');
  });
});

describe('the pressure of the week', () => {
  const records = [reading(20, 124, 'blood_pressure', 80), reading(27, 119, 'blood_pressure', 77)];

  it('compares with last week and the target', () => {
    expect(pressureWeek(records, PRESSURE, TODAY)).toEqual({
      systolic: '119',
      over: 'over 77, on target',
      change: 'Down from 124/80 last week',
    });
  });

  it('gives no verdict without a target', () => {
    expect(pressureWeek([records[1]], undefined, TODAY)).toMatchObject({ over: 'over 77', change: 'Nothing logged the week before' });
  });

  it('says so when the diastolic number is missing', () => {
    expect(pressureWeek([reading(27, 119, 'blood_pressure')], PRESSURE, TODAY)!.over).toBe('over ?');
  });
});

describe('this week in plain words', () => {
  it('describes each metric that was logged', () => {
    const records = [
      reading(20, 124, 'blood_pressure', 80),
      reading(27, 119, 'blood_pressure', 77),
      reading(27, 7.3, 'sleep'),
      reading(20, 72),
      reading(27, 71.4),
      reading(20, 65, 'heart_rate'),
      reading(27, 62, 'heart_rate'),
    ];
    expect(plainWords(records, [SLEEP], [], NOW)).toEqual([
      'Blood pressure averaged 119/77, down from 124/80.',
      'Sleep averaged 7 h 18 m, just under your target.',
      'Weight is down 0.6 kg.',
      'Heart rate averaged 62 bpm, down from 65.',
    ]);
  });

  it('never writes a change of nothing as a fall', () => {
    expect(plainWords([reading(20, 72.01), reading(27, 71.99)], [], [], NOW)).toEqual(['Weight held at 72 kg.']);
  });

  it('names the latest missed doses', () => {
    const made = new Date(2026, 0, 25, 7).toISOString();
    const medication = { id: 'm', name: 'Magnesium', time: '08:00', takenToday: false, createdAt: made, updatedAt: made };
    expect(plainWords([], [], [medication], NOW)).toEqual(['3 doses missed: Magnesium on Sunday, Magnesium on Monday, Magnesium on Tuesday.']);
  });

  it('counts the missed doses it does not name', () => {
    const made = new Date(2026, 0, 23, 7).toISOString();
    const medication = { id: 'm', name: 'Magnesium', time: '08:00', takenToday: false, createdAt: made, updatedAt: made };
    expect(plainWords([], [], [medication], NOW)).toEqual([
      '5 doses missed: Magnesium on Sunday, Magnesium on Monday, Magnesium on Tuesday and 2 more.',
    ]);
  });

  it('says when no dose was missed', () => {
    const made = new Date(2026, 0, 25, 7).toISOString();
    const takenDays = ['2026-01-25', '2026-01-26', '2026-01-27'].map((day) => ({ day, pill: true }));
    const medication = { id: 'm', name: 'Magnesium', time: '08:00', takenDays, createdAt: made, updatedAt: made };
    expect(plainWords([], [], [medication], NOW)).toEqual(['No doses missed.']);
  });
});

describe('a missing diastolic value', () => {
  it('is not reported as a change', () => {
    const records = [reading(27, 120, 'blood_pressure'), reading(20, 120, 'blood_pressure', 80)];
    expect(pressureWeek(records, undefined, TODAY)?.change).toBe('Same as last week');
  });
});

describe('what lines up', () => {
  it('takes the symptom logged most, however it was spelled', () => {
    const top = topSymptom([symptom(20), symptom(22, ' headache '), symptom(23, 'Nausea')], TODAY)!;
    expect(top).toMatchObject({ count: 2 });
    expect(top.days).toEqual(['2026-01-20', '2026-01-22']);
  });

  it('needs 3 entries in the 30 days', () => {
    expect(linesUp([symptom(-5), symptom(20), symptom(21)], [], undefined, TODAY)).toBeUndefined();
    expect(linesUp([symptom(19), symptom(20), symptom(21)], [], undefined, TODAY)).toBe('Headache logged 3 times in the last 30 days.');
  });

  it('compares with as long a stretch before a medication change', () => {
    const symptoms = [symptom(20), symptom(24), symptom(26)];
    expect(linesUp(symptoms, [reading(1, 70)], '2026-01-19', TODAY)).toBe(
      'Headache logged 3 times in the 10 days since the medication change on 19 Jan. Not once in the 10 days before.',
    );
  });

  it('does not call a stretch empty when the entries start inside it', () => {
    expect(linesUp([symptom(20), symptom(24), symptom(26)], [reading(18, 70)], '2026-01-19', TODAY)).not.toContain('before');
  });

  it('says nothing about before when nothing was logged then', () => {
    expect(linesUp([symptom(20), symptom(24), symptom(26)], [], '2026-01-19', TODAY)).toBe(
      'Headache logged 3 times in the 10 days since the medication change on 19 Jan.',
    );
  });
});
