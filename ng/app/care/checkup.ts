import type { Appointment, Checkup } from '../../../src/types';
import { addMonths, dayOf } from '../data/days';
import { lastOccurrence, nextOccurrence } from '../data/recurrence';

export type CheckupStatus =
  | { readonly kind: 'overdue' }
  | { readonly kind: 'new' }
  | { readonly kind: 'booked'; readonly day: string }
  | { readonly kind: 'due'; readonly day: string };

/**
 * Where a checkup stands. `appointments` is `undefined` while they are not known, and then
 * a checkup with a booking is never called overdue: the answer is `undefined`.
 */
export function checkupStatus(
  { lastDone, everyMonths, appointmentId }: Checkup,
  appointments: readonly Appointment[] | undefined,
  now: Date,
): CheckupStatus | undefined {
  const booked = appointments?.find((row) => row.id === appointmentId);
  if (booked && booked.status !== 'cancelled' && booked.status !== 'completed') {
    const day = nextOccurrence(booked, now);
    if (day) return { kind: 'booked', day };
  }
  if (!lastDone) return { kind: 'new' };
  const due = addMonths(lastDone, everyMonths);
  if (due >= dayOf(now)) return { kind: 'due', day: due };
  return appointmentId && !appointments ? undefined : { kind: 'overdue' };
}

/** The day to record when a checkup is marked done: that of its booking, unless it is yet to come. */
export function doneDay({ appointmentId }: Checkup, appointments: readonly Appointment[], now: Date): string {
  const today = dayOf(now);
  const booked = appointments.find((row) => row.id === appointmentId && row.status !== 'cancelled');
  return (booked && lastOccurrence(booked, today)) ?? today;
}

const ORDER = ['overdue', 'new', 'booked', 'due'];

/** What needs doing first, then by date. */
export function byUrgency(a?: CheckupStatus, b?: CheckupStatus): number {
  const rank = (status?: CheckupStatus) => (status ? ORDER.indexOf(status.kind) : ORDER.length);
  const day = (status?: CheckupStatus) => (status && 'day' in status ? status.day : '');
  return rank(a) - rank(b) || day(a).localeCompare(day(b));
}

export function intervalText(months: number): string {
  if (months === 1) return 'Every month';
  if (months === 12) return 'Every year';
  return months % 12 === 0 ? `Every ${months / 12} years` : `Every ${months} months`;
}
