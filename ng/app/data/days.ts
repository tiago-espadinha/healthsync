/** Local calendar days as `YYYY-MM-DD`, the form in which appointments store theirs. */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Keeps what is booked, which can repeat from there, within years of four digits. */
export const LAST_DAY = '2100-12-31';

/** Two digits, as in dates and times. */
export const pad = (value: number) => String(value).padStart(2, '0');

export const dayOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const parts = (day: string) => day.split('-').map(Number) as [number, number, number];

/** Midnight here. `new Date(day)` would be midnight in Greenwich, which is another day west of it. */
export function dateOf(day: string): Date {
  const [year, month, date] = parts(day);
  return new Date(year, month - 1, date);
}

/** Whether text from outside, such as an address, is a day that can be booked. */
export const isDay = (text: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(text) && text <= LAST_DAY && dayOf(dateOf(text)) === text;

export function addDays(day: string, count: number): string {
  const [year, month, date] = parts(day);
  return dayOf(new Date(year, month - 1, date + count));
}

/** The 31st becomes the last day of a shorter month. */
export function addMonths(day: string, count: number): string {
  const [year, month, date] = parts(day);
  const lastDate = new Date(year, month + count, 0).getDate();
  return dayOf(new Date(year, month - 1 + count, Math.min(date, lastDate)));
}

export function monthsBetween(from: string, to: string): number {
  const [fromYear, fromMonth] = parts(from);
  const [toYear, toMonth] = parts(to);
  return (toYear - fromYear) * 12 + toMonth - fromMonth;
}

/** Counted in the calendar, so a day of 23 or 25 hours is still one. */
export function daysBetween(from: string, to: string): number {
  const count = (day: string) => {
    const [year, month, date] = parts(day);
    return Date.UTC(year, month - 1, date) / DAY_MS;
  };
  return count(to) - count(from);
}
