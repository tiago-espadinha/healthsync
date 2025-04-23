import type { Medication, TakenDay } from '../../../src/types';
import { addDays, dateOf, dayOf } from './days';

/** How long after its time a dose that crossed midnight still belongs to the day before. */
const LATE_MS = 4 * 60 * 60 * 1000;
/** How long before its time a dose can be reminded of, and ticked for the day it is due. */
export const EARLY_MINUTES = 10;
const EARLY_MS = EARLY_MINUTES * 60 * 1000;

export const REFILL_AT = 10;
const WEEK_DAYS = 7;

/** When the dose of `day` is due, as a timestamp. `NaN` for an unreadable time. */
export function dueAt(day: string, time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return dateOf(day).setHours(hours, minutes);
}

/** The local day of the dose that a tick at `now` is for. */
export function doseDay(time: string, now: Date): string {
  const today = dayOf(now);
  const yesterday = addDays(today, -1);
  if (now.getTime() - dueAt(yesterday, time) < LATE_MS) return yesterday;
  const tomorrow = addDays(today, 1);
  return dueAt(tomorrow, time) - now.getTime() <= EARLY_MS ? tomorrow : today;
}

/**
 * The days with a dose taken. For the dose day of the last change `takenToday` decides, when
 * it is there, because the first version of the app recorded nothing else.
 */
export function takenDays({ time, takenToday, takenDays: days = [], updatedAt }: Medication): TakenDay[] {
  if (takenToday === undefined) return days;
  const day = doseDay(time, new Date(updatedAt));
  if (days.some((taken) => taken.day === day) === takenToday) return days;
  return takenToday ? [...days, { day, pill: false }] : days.filter((taken) => taken.day !== day);
}

export const isTaken = (medication: Medication, day: string) => takenDays(medication).some((taken) => taken.day === day);

const EVENING = 18;

/** The dose that a tick at `now` is for, as the checklists show it. */
export function currentDose(medication: Medication, now: Date) {
  const day = doseDay(medication.time, now);
  const due = dueAt(day, medication.time);
  const today = dayOf(now);
  const evening = new Date(due).getHours() >= EVENING ? 'tonight' : 'today';
  return {
    id: medication.id,
    day,
    name: [medication.name, medication.dosage].filter(Boolean).join(', '),
    time: medication.time.slice(0, 5),
    due,
    late: due <= now.getTime(),
    /** Not always today, see `doseDay`. */
    word: day === today ? evening : day < today ? 'yesterday' : 'tomorrow',
    taken: isTaken(medication, day),
  };
}

/**
 * Ticks or unticks the dose of `day`, with the pill it takes or gives back. A checklist passes the day it
 * shows, which can be the one before the current dose by the time it is ticked.
 */
export function withTaken(medication: Medication, taken: boolean, now: Date, day = doseDay(medication.time, now)): Medication {
  const days = takenDays(medication);
  const recorded = days.find((other) => other.day === day);
  if (taken === (recorded !== undefined)) return medication;

  const { pillCount } = medication;
  const pill = recorded ? recorded.pill : pillCount !== undefined && pillCount > 0;
  const next = recorded ? days.filter((other) => other !== recorded) : [...days, { day, pill }];
  const current = doseDay(medication.time, now);
  return {
    ...medication,
    // About the dose day of `updatedAt`, as `takenDays` reads it, which need not be `day`.
    takenToday: next.some((other) => other.day === current),
    takenDays: next,
    pillCount: pillCount !== undefined && pill ? pillCount + (taken ? -1 : 1) : pillCount,
    updatedAt: now.toISOString(),
  };
}

/** `pillCount` is left out when it was not changed, and `null` stops counting. */
export type MedicationEdit = Pick<Medication, 'name' | 'time' | 'dosage'> & { pillCount?: number | null };

/** Keeps the days already taken, and never makes an old tick look like one for the current dose. */
export function withEdit(medication: Medication, { pillCount, ...details }: MedicationEdit, now: Date): Medication {
  const days = takenDays(medication);
  const day = doseDay(details.time, now);
  const edited = {
    ...medication,
    ...details,
    takenToday: days.some((taken) => taken.day === day),
    takenDays: days,
    updatedAt: now.toISOString(),
  };
  if (pillCount === undefined) return edited;
  return {
    ...edited,
    pillCount: pillCount ?? undefined,
    fullCount: pillCount === null ? undefined : medication.pillCount === undefined ? pillCount : medication.fullCount,
    // The new count already includes earlier ticks, so undoing one must not add a pill.
    takenDays: days.map((taken) => ({ ...taken, pill: false })),
  };
}

/** The count held now, after a refill, which is also what counts as full. */
export function withRefill(medication: Medication, count: number, now: Date): Medication {
  const { name, time, dosage } = medication;
  return { ...withEdit(medication, { name, time, dosage, pillCount: count }, now), fullCount: count };
}

/** The medications whose doses are counted, the one that runs out first at the top. */
export function stockOf(medications: readonly Medication[], now: Date) {
  return medications
    .flatMap((medication) => {
      const { id, name, dosage, pillCount: left, fullCount } = medication;
      if (left === undefined) return [];
      const dose = currentDose(medication, now);
      const day = doseDay(medication.time, now);
      return {
        id,
        name,
        dosage,
        left,
        /** Unknown for a count given before it was kept. */
        full: fullCount === undefined ? undefined : Math.max(fullCount, left, 1),
        /** The day of the last dose held, one a day from the next one not taken. */
        lastDay: left > 0 ? addDays(day, left - (dose.taken ? 0 : 1)) : undefined,
      };
    })
    .sort((a, b) => a.left - b.left || a.name.localeCompare(b.name));
}

export const needsRefill = ({ pillCount }: Medication) => pillCount !== undefined && pillCount <= REFILL_AT;

/** `none`: the dose was due before the medication was added. */
export type DoseState = 'taken' | 'missed' | 'due' | 'none';

/** The last 7 days, today last. */
export function doseWeek(medication: Medication, now: Date): { day: string; state: DoseState }[] {
  const today = dayOf(now);
  const current = doseDay(medication.time, now);
  const taken = new Set(takenDays(medication).map(({ day }) => day));
  const stateOf = (day: string): DoseState => {
    if (taken.has(day)) return 'taken';
    if (dueAt(day, medication.time) < Date.parse(medication.createdAt)) return 'none';
    return day === today || day === current ? 'due' : 'missed';
  };
  return Array.from({ length: WEEK_DAYS }, (_, index) => {
    const day = addDays(today, index + 1 - WEEK_DAYS);
    return { day, state: stateOf(day) };
  });
}
