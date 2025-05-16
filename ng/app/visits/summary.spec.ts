import type { Appointment, HealthRecord, Medication, MetricType, SymptomEntry } from '../../../src/types';
import { printable, summaryOf, type Summary, type SummaryData } from './summary';
import { summaryPdf } from './summary-pdf';
import type { Visit } from './visit';

const NOW = new Date(2026, 0, 31, 12, 0);

const visitOn = (day: string, doctorName = 'Dr. Example') =>
  ({ appointment: { id: day, doctorName, type: 'general', date: day, time: '14:00:00' } as Appointment, day, date: day, time: '14:00:00', cancelled: false }) as Visit;
const visit = visitOn('2026-02-08');
const period = { from: new Date(2025, 4, 12, 14).getTime(), to: new Date(2026, 1, 8, 14).getTime(), last: visitOn('2025-05-12') };

const at = (month: number, day: number) => new Date(2026, month - 1, day, 12).toISOString();
const reading = (type: MetricType, value: number, recordedAt: string, secondaryValue?: number) =>
  ({ type, value, secondaryValue, recordedAt }) as HealthRecord;

const build = (change: Partial<SummaryData> = {}, now = NOW) =>
  summaryOf({ visit, period, records: [], symptoms: [], medications: [], questions: [], ...change }, now);
const section = (summary: Summary, heading: string) => summary.sections.find((item) => item.heading.startsWith(heading))!;

describe('summaryOf', () => {
  it('names the visit and the period', () => {
    expect(build().intro).toEqual([
      'General, Dr. Example',
      'Sunday 8 February 2026, 14:00',
      'Covers 12 May 2025 to 31 Jan 2026, since the visit before.',
    ]);
    expect(build({ period: { ...period, last: undefined } }).intro[2]).toContain('no earlier visit found');
  });

  it('ends a past period at the visit, and dates the medication by today', () => {
    const past = build({ visit: visitOn('2026-01-10'), period: { ...period, to: new Date(2026, 0, 10, 14).getTime() } });
    expect(past.intro[2]).toContain('to 10 Jan 2026');
    expect(past.sections[2].heading).toBe('Medication on Saturday 31 January 2026');
  });

  it('gives every metric that was logged in the period', () => {
    const records = [
      reading('blood_pressure', 131, at(1, 20), 70),
      reading('blood_pressure', 110, at(1, 19), 81),
      reading('weight', 72.45, at(1, 18)),
      reading('weight', 73, at(1, 17)),
      reading('sleep', 5, at(1, 16)),
      reading('sleep', 2.5, at(1, 16)),
      reading('heart_rate', 70, at(1, 15)),
      reading('heart_rate', 73, at(1, 14)),
      reading('steps', 12000, at(1, 13)),
      reading('weight', 99, new Date(2025, 4, 1).toISOString()),
    ];
    const { rows, note } = section(build({ records }), 'Readings');
    expect(rows).toEqual([
      ['Blood pressure', '121/76', '110/70', '131/81', '2 readings'],
      ['Weight', '72.7 kg', '72.45 kg', '73 kg', '2 readings'],
      ['Sleep', '7 h 30 m', '7 h 30 m', '7 h 30 m', '1 night'],
      ['Heart rate', '72 bpm', '70 bpm', '73 bpm', '2 readings'],
      ['Steps', '12,000 steps', '12,000 steps', '12,000 steps', '1 reading'],
    ]);
    expect(note).toContain('can come from different readings');
  });

  it('lists symptoms, medication by time, and numbered questions', () => {
    const symptoms = [
      { name: 'Headache', severity: 'mild', recordedAt: at(1, 9) },
      { name: 'headache', severity: 'severe', recordedAt: at(1, 2) },
      { name: 'Too old', severity: 'mild', recordedAt: new Date(2025, 4, 1).toISOString() },
    ] as SymptomEntry[];
    const medications = [
      { name: 'Magnesium', dosage: '200 mg', time: '21:00:00', createdAt: at(1, 3) },
      { name: 'Vitamin D', time: '08:00', createdAt: at(1, 1) },
    ] as Medication[];
    const questions = [{ id: '1', text: 'First?' }, { id: '2', text: 'Second?' }];
    const summary = build({ symptoms, medications, questions });
    expect(section(summary, 'Symptoms').rows).toEqual([['Headache', '2', 'Severe', '9 Jan 2026']]);
    expect(section(summary, 'Medication').rows).toEqual([
      ['Vitamin D', '', '08:00', '1 Jan 2026'],
      ['Magnesium', '200 mg', '21:00', '3 Jan 2026'],
    ]);
    expect(section(summary, 'Questions').rows).toEqual([['1. First?'], ['2. Second?']]);
  });

  it('says what is empty', () => {
    expect(build().sections.map(({ rows, note }) => [rows.length, note])).toEqual([
      [0, 'None logged in this period.'],
      [0, 'None logged in this period.'],
      [0, 'None added.'],
      [0, 'None written down.'],
    ]);
  });
});

describe('printable', () => {
  const doctor = (name: string) => {
    const { summary, replaced } = printable(build({ visit: visitOn('2026-02-08', name) }));
    return [summary.intro[0].replace('General, ', ''), replaced];
  };

  it('keeps Western European text, also with accents stored apart', () => {
    expect(doctor('João Conceição, 5 €, “Œuvre” – Žižek')).toEqual(['João Conceição, 5 €, “Œuvre” – Žižek', false]);
    expect(doctor('Joa\u0303o\n\tSilva')).toEqual(['João Silva', false]);
  });

  it('replaces the rest and says so', () => {
    expect(doctor('Łukasz 日 💊')).toEqual(['?ukasz ? ?', true]);
  });
});

describe('summaryPdf', () => {
  const bytes = (summary: Summary) => {
    const doc = summaryPdf(printable(summary).summary);
    return { pages: doc.getNumberOfPages(), text: new TextDecoder('windows-1252').decode(doc.output('arraybuffer')) };
  };
  const ask = (count: number, text: string) => Array.from({ length: count }, (_, id) => ({ id: `${id}`, text }));

  it('keeps every supported letter and the euro sign in the file', () => {
    const letters = 'ãõçáéíóúâêôàÃÕÇ €‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
    const { pages, text } = bytes(build({ questions: ask(1, letters) }));
    expect(text).toContain(`1. ${letters}`);
    expect(pages).toBe(1);
    expect(text).not.toContain('Page 1');
  });

  it('goes on over more pages without losing a question, and numbers the pages', () => {
    const { pages, text } = bytes(build({ questions: ask(120, 'Why?') }));
    expect(pages).toBe(4);
    expect(text).toContain('(120. Why?)');
    expect(text).toContain('(Page 4 of 4)');
  });

  it('breaks a word that is wider than its column', () => {
    const { text } = bytes(build({ medications: [{ name: 'x'.repeat(80), time: '08:00', createdAt: at(1, 1) } as Medication] }));
    const lines = [...text.matchAll(/\((x+)\)/g)].map(([, line]) => line.length);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.reduce((sum, length) => sum + length)).toBe(80);
  });
});
