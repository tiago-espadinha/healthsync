import type { HealthRecord, Medication, MetricType, SymptomEntry, VisitQuestion } from '../../../src/types';
import { dayOf } from '../data/days';
import { fullDay } from '../plan/month';
import { LABELS, capitalized, counted, dateText, numberText, readingText } from '../readings/format';
import { readingStats, symptomCounts, within, type Period, type Stats, type Visit } from './visit';

interface SummarySection {
  readonly heading: string;
  /** Left out for a plain list. */
  readonly columns?: readonly string[];
  readonly rows: readonly (readonly string[])[];
  /** Shown below the rows, or in their place when there are none. */
  readonly note?: string;
}

/** The text of the page for the doctor, in reading order. */
export interface Summary {
  readonly title: string;
  readonly intro: readonly string[];
  readonly sections: readonly SummarySection[];
  readonly footer: string;
}

export interface SummaryData {
  readonly visit: Visit;
  readonly period: Period;
  readonly records: readonly HealthRecord[];
  readonly symptoms: readonly SymptomEntry[];
  readonly medications: readonly Medication[];
  readonly questions: readonly VisitQuestion[];
}

/** Always with the year: the page is kept and read later. */
const dated = (date: Date) => dateText(date, NaN);

function readingRow(type: MetricType, stats: Stats, second?: Stats | null): string[] {
  const text = (of: 'average' | 'lowest' | 'highest', digits = 3) => {
    const rounded = (from: Stats) => Number(from[of].toFixed(digits));
    return readingText({ type, value: rounded(stats), secondaryValue: second ? rounded(second) : undefined });
  };
  const averageDigits = { weight: 1, sleep: 3, blood_pressure: 0, heart_rate: 0, steps: 0 }[type];
  const count = counted(stats.count, type === 'sleep' ? 'night' : 'reading');
  return [LABELS[type], text('average', averageDigits), text('lowest'), text('highest'), count];
}

function readings(records: readonly HealthRecord[]): SummarySection {
  const { pressure, weight, sleep, heartRate, steps } = readingStats(records);
  const rows = [
    pressure && readingRow('blood_pressure', pressure.systolic, pressure.diastolic),
    weight && readingRow('weight', weight),
    sleep && readingRow('sleep', sleep),
    heartRate && readingRow('heart_rate', heartRate),
    steps && readingRow('steps', steps),
  ].filter((row) => row !== null);
  const perNumber = 'The two numbers of the lowest and highest blood pressure can come from different readings.';
  return {
    heading: 'Readings',
    columns: ['', 'Average', 'Lowest', 'Highest', 'Logged'],
    rows,
    note: rows.length === 0 ? 'None logged in this period.' : pressure && pressure.systolic.count > 1 ? perNumber : undefined,
  };
}

export function summaryOf({ visit, period, records, symptoms, medications, questions }: SummaryData, now: Date): Summary {
  const { appointment, day } = visit;
  const today = fullDay(dayOf(now));
  const until = new Date(Math.min(period.to, now.getTime()));
  const since = period.last ? 'since the visit before' : 'no earlier visit found';
  const symptomRows = symptomCounts(within(symptoms, period)).map(({ name, count, worst, lastAt }) => [
    name,
    numberText(count),
    capitalized(worst),
    dated(new Date(lastAt)),
  ]);
  const medicationRows = [...medications]
    .sort((a, b) => a.time.localeCompare(b.time))
    .map(({ name, dosage, time, createdAt }) => [name, dosage ?? '', time.slice(0, 5), dated(new Date(createdAt))]);

  return {
    title: 'Visit summary',
    intro: [
      // The type, not the title: the page leaves out the person's own title and note.
      `${capitalized(appointment.type)}, ${appointment.doctorName}`,
      `${fullDay(day)}, ${appointment.time.slice(0, 5)}`,
      `Covers ${dated(new Date(period.from))} to ${dated(until)}, ${since}.`,
    ],
    sections: [
      readings(within(records, period)),
      {
        heading: 'Symptoms',
        columns: ['', 'Times', 'Worst', 'Last on'],
        rows: symptomRows,
        note: symptomRows.length === 0 ? 'None logged in this period.' : undefined,
      },
      {
        // Not that of the visit: earlier medication is not stored.
        heading: `Medication on ${today}`,
        columns: ['', 'Dosage', 'Daily at', 'Started'],
        rows: medicationRows,
        note: medicationRows.length === 0 ? 'None added.' : undefined,
      },
      {
        heading: 'Questions to ask',
        rows: questions.map(({ text }, index) => [`${index + 1}. ${text}`]),
        note: questions.length === 0 ? 'None written down.' : undefined,
      },
    ],
    footer: `Made with HealthSync on ${today} from the patient's own entries.`,
  };
}

/** What the standard fonts of a PDF can show: Western European letters and some signs. */
const UNSUPPORTED = /[^ -~¡-ÿ€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/gu;

/** The same text with `?` for what cannot be printed, and whether there was any. */
export function printable(summary: Summary): { summary: Summary; replaced: boolean } {
  let replaced = false;
  const clean = (text: string) =>
    text
      .normalize('NFC')
      .replace(/\s+/g, ' ')
      .replace(UNSUPPORTED, () => {
        replaced = true;
        return '?';
      });
  const cleaned: Summary = {
    title: clean(summary.title),
    intro: summary.intro.map(clean),
    sections: summary.sections.map((section) => ({ ...section, rows: section.rows.map((row) => row.map(clean)) })),
    footer: clean(summary.footer),
  };
  return { summary: cleaned, replaced };
}
