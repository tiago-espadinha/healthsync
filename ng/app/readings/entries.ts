import type { HealthRecord, MetricType, SymptomEntry } from '../../../src/types';
import { LABELS, readingText, timeText } from './format';

export type EntryType = MetricType | 'symptom';

/** A row of Track: a reading or a symptom. */
export type Entry = EntryText &
  (
    | { readonly type: MetricType; readonly reading: HealthRecord; readonly symptom?: undefined }
    | { readonly type: 'symptom'; readonly symptom: SymptomEntry; readonly reading?: undefined }
  );

interface EntryText {
  /** Unique among readings and symptoms together. */
  readonly key: string;
  readonly recordedAt: string;
  readonly value: string;
  readonly label: string;
  readonly when: string;
  readonly notes?: string;
}

export function entriesOf(
  readings: readonly HealthRecord[],
  symptoms: readonly SymptomEntry[],
  thisYear: number,
): Entry[] {
  const entries: Entry[] = [
    ...readings.map((reading) => ({
      type: reading.type,
      reading,
      key: `reading-${reading.id}`,
      recordedAt: reading.recordedAt,
      value: readingText(reading),
      label: LABELS[reading.type],
      when: timeText(reading.recordedAt, thisYear),
      notes: reading.notes,
    })),
    ...symptoms.map((symptom) => ({
      type: 'symptom' as const,
      symptom,
      key: `symptom-${symptom.id}`,
      recordedAt: symptom.recordedAt,
      value: symptom.name,
      label: `Symptom, ${symptom.severity}`,
      when: timeText(symptom.recordedAt, thisYear),
      notes: symptom.notes,
    })),
  ];
  return entries.sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt));
}

export function matching(entries: readonly Entry[], type: EntryType | 'all', search: string): Entry[] {
  const wanted = search.trim().replace(/\s+/g, ' ').toLowerCase();
  return entries.filter((entry) => {
    if (type !== 'all' && entry.type !== type) return false;
    // The plain number too, so "8000" finds "8,000 steps".
    const text = [entry.when, entry.label, entry.value, entry.reading?.value, entry.notes].join(' ');
    // A note may run over several lines.
    return text.replace(/\s+/g, ' ').toLowerCase().includes(wanted);
  });
}
