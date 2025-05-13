import type { HealthRecord, SymptomEntry } from '../../../src/types';
import { entriesOf, matching } from './entries';
import { readingText, sleepText } from './format';

const at = (recordedAt: Date) => ({ recordedAt: recordedAt.toISOString(), createdAt: '', updatedAt: '' });
const reading = (id: string, type: HealthRecord['type'], value: number, when: Date, secondaryValue?: number) =>
  ({ id, type, value, secondaryValue, unit: '', ...at(when) }) satisfies HealthRecord;

const entries = entriesOf(
  [
    reading('w', 'weight', 72.4, new Date(2026, 10, 15, 8, 15)),
    reading('p', 'blood_pressure', 118, new Date(2026, 10, 14, 8, 12), 76),
    reading('t', 'steps', 8000, new Date(2025, 11, 31, 23, 59)),
  ],
  [{ id: 'w', name: 'Headache', severity: 'mild', notes: 'After lunch', ...at(new Date(2026, 10, 15, 7, 5)) } satisfies SymptomEntry],
  2026,
);
const found = (type: Parameters<typeof matching>[1], search: string) => matching(entries, type, search).map((entry) => entry.value);

describe('entriesOf', () => {
  it('merges readings and symptoms, newest first, under keys of their own', () => {
    expect(entries.map(({ value, label, when }) => [value, label, when])).toEqual([
      ['72.4 kg', 'Weight', 'Sun 15 Nov, 08:15'],
      ['Headache', 'Symptom, mild', 'Sun 15 Nov, 07:05'],
      ['118/76', 'Blood pressure', 'Sat 14 Nov, 08:12'],
      ['8,000 steps', 'Steps', 'Wed 31 Dec 2025, 23:59'],
    ]);
    expect(new Set(entries.map((entry) => entry.key)).size).toBe(4);
  });
});

describe('matching', () => {
  it('searches value, metric, day and notes, whatever the case and spacing', () => {
    expect(found('all', '72')).toEqual(['72.4 kg']);
    expect(found('all', ' 14  nov ')).toEqual(['118/76']);
    expect(found('all', 'PRESSURE')).toEqual(['118/76']);
    expect(found('all', 'lunch')).toEqual(['Headache']);
    expect(found('all', '8000')).toEqual(['8,000 steps']);
  });

  it('finds a reading by words on both lines of its note, within its metric', () => {
    const noted = entriesOf([{ ...reading('n', 'weight', 70, new Date(2026, 0, 2)), notes: 'After\nbreakfast' }], [], 2026);
    expect(matching(noted, 'weight', 'after breakfast')).toHaveLength(1);
    expect(matching(noted, 'steps', 'after breakfast')).toHaveLength(0);
    expect(found('all', 'undefined')).toEqual([]);
  });

  it('applies the metric and the search together', () => {
    expect(found('symptom', '15 nov')).toEqual(['Headache']);
    expect(found('weight', 'headache')).toEqual([]);
  });
});

describe('reading text', () => {
  it('writes sleep in hours and minutes without a 60th minute', () => {
    expect([7 + 20 / 60, 8, 0.5, 7.999].map(sleepText)).toEqual(['7 h 20 m', '8 h', '30 m', '8 h']);
  });

  it('shows that a diastolic value is missing', () => {
    expect(readingText({ type: 'blood_pressure', value: 120 })).toBe('120/?');
  });
});
