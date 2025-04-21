import type * as api from '../../../src/services/supabaseService';
import type {
  Appointment,
  Checkup,
  DoctorContact,
  EmergencyCard,
  HealthRecord,
  Medication,
  MetricType,
  RecurrencePattern,
  Routine,
  RoutineMetric,
  Target,
  SymptomEntry,
  SymptomSeverity,
  VisitNotes,
} from '../../../src/types';
import { Collection, type Scope } from './collection';
import { doseDay, isTaken, withEdit, withRefill, withTaken, type MedicationEdit } from './doses';

export type DataApi = typeof api;

const UNITS: Record<MetricType, string> = {
  weight: 'kg',
  blood_pressure: 'mmHg',
  sleep: 'hours',
  heart_rate: 'BPM',
  steps: 'steps',
};

function stamped<T extends object>(data: T) {
  const now = new Date().toISOString();
  return { ...data, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
}
import { dayOf } from './days';

const nothing = () => undefined;

const without = <T extends { id: string }>(id: string) => (rows: T[]) => rows.filter((row) => row.id !== id);

const changed = <T extends { id: string }>(id: string, change: Partial<T>) => (rows: T[]) =>
  rows.map((row) => (row.id === id ? { ...row, updatedAt: new Date().toISOString(), ...change } : row));

/** A load that finished while the save was pending may already hold the new row. */
const others = <T extends { id: string }>(rows: T[], added: T) => rows.filter((row) => row.id !== added.id);

/** Keeps the order of rows with the same time, so the newest addition stays first. */
const newestFirst = <T extends { recordedAt: string }>(rows: T[]) =>
  [...rows].sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt));

/** `server` is true for a signed-in account; otherwise the rows live in this browser. */
export class HealthRecords extends Collection<HealthRecord> {
  constructor(private readonly session: Scope, private readonly api: DataApi, server: boolean) {
    super(session, 'healthRecords', server ? () => api.fetchHealthRecords() : undefined);
  }

  /** Without `recordedAt` the reading is dated when it is saved. */
  add(type: MetricType, value: number, secondaryValue?: number, recordedAt?: string): Promise<void> {
    const unit = UNITS[type];
    return this.write<HealthRecord>(
      () => this.api.createHealthRecord(this.session.accountId!, type, value, unit, secondaryValue, recordedAt),
      () => stamped({ type, value, unit, secondaryValue, recordedAt: recordedAt ?? new Date().toISOString() }),
      (rows, record) => newestFirst([record, ...others(rows, record)]),
    );
  }

  update(id: string, change: api.HealthRecordChange): Promise<void> {
    return this.write<Partial<HealthRecord>>(
      () => this.api.updateHealthRecord(id, change),
      () => change,
      (rows, saved) => newestFirst(changed<HealthRecord>(id, saved)(rows)),
      id,
    );
  }

  remove(id: string): Promise<void> {
    return this.write(() => this.api.deleteHealthRecord(id), nothing, without(id));
  }
}

export class Appointments extends Collection<Appointment> {
  constructor(private readonly session: Scope, private readonly api: DataApi, server: boolean) {
    super(session, 'appointments', server ? () => api.fetchAppointments() : undefined);
  }

  add(
    doctorName: string,
    type: Appointment['type'],
    date: string,
    time: string,
    recurrence: RecurrencePattern = 'none',
  ): Promise<Appointment> {
    return this.writeValue<Appointment>(
      () => this.api.createAppointment(this.session.accountId!, doctorName, type, date, time, recurrence),
      () => stamped({ doctorName, type, date, time, recurrence, status: 'scheduled' as const }),
      (rows, appointment) => [...others(rows, appointment), appointment],
    );
  }

  update(id: string, change: api.AppointmentChange): Promise<void> {
    return this.write<Partial<Appointment>>(
      () => this.api.updateAppointment(id, change),
      () => change,
      // An edit leaves the status alone, and its answer may be older than a change made meanwhile.
      (rows, saved) => changed<Appointment>(id, { ...saved, status: rows.find((row) => row.id === id)?.status })(rows),
      id,
    );
  }

  remove(id: string): Promise<void> {
    return this.write(() => this.api.deleteAppointment(id), nothing, without(id));
  }

  setStatus(id: string, status: Appointment['status']): Promise<void> {
    return this.write(() => this.api.updateAppointmentStatus(id, status), nothing, changed<Appointment>(id, { status }), id);
  }
}

export class Medications extends Collection<Medication> {
  constructor(private readonly session: Scope, private readonly api: DataApi, server: boolean) {
    super(session, 'medications', server ? () => api.fetchMedications() : undefined);
  }

  /** `pillCount` is kept for guests only: the server has no column for it. */
  add(name: string, time: string, dosage?: string, pillCount?: number): Promise<void> {
    return this.write<Medication>(
      () => this.api.createMedication(this.session.accountId!, name, time, dosage),
      () => stamped({ name, time, dosage, takenToday: false, pillCount, fullCount: pillCount }),
      (rows, medication) => [...others(rows, medication), medication],
    );
  }

  update(id: string, edit: MedicationEdit): Promise<void> {
    const now = new Date();
    return this.write<Medication | undefined>(
      () => {
        const { name, time, dosage } = edit;
        const row = this.items().find((medication) => medication.id === id);
        const takenToday = row !== undefined && isTaken(row, doseDay(time, now));
        return this.api.updateMedication(id, { name, time, dosage, takenToday });
      },
      nothing,
      (rows, saved) => rows.map((row) => (row.id === id ? (saved ?? withEdit(row, edit, now)) : row)),
      id,
    );
  }

  remove(id: string): Promise<void> {
    return this.write(() => this.api.deleteMedication(id), nothing, without(id));
  }

  /** For guests only, like the count itself. */
  refill(id: string, count: number): Promise<void> {
    return this.writeLocal(nothing, (rows) => rows.map((row) => (row.id === id ? withRefill(row, count, new Date()) : row)), id);
  }

  /**
   * A guest's tick counts for `day`, or else for the dose that is current; see `doseDay`.
   * An account's day comes from the time the server saves it.
   */
  setTaken(id: string, taken: boolean, day?: string): Promise<void> {
    return this.write(
      () => this.api.updateMedicationTaken(id, taken),
      nothing,
      this.onServer
        ? changed<Medication>(id, { takenToday: taken })
        : (rows) => rows.map((row) => (row.id === id ? withTaken(row, taken, new Date(), day) : row)),
      id,
    );
  }
}

export type SymptomChange = Pick<SymptomEntry, 'name' | 'severity' | 'notes'> & { recordedAt?: string };

export class Symptoms extends Collection<SymptomEntry> {
  constructor(session: Scope) {
    super(session, 'symptoms');
  }

  /** Without `recordedAt` the symptom is dated when it is saved. */
  add(name: string, severity: SymptomSeverity, notes?: string, recordedAt?: string): Promise<void> {
    return this.writeLocal(
      () => stamped({ name, severity, notes, recordedAt: recordedAt ?? new Date().toISOString() }),
      (rows, entry) => newestFirst([entry, ...rows]),
    );
  }

  /** Leave `recordedAt` out when the time was not changed. */
  update(id: string, change: SymptomChange): Promise<void> {
    return this.writeLocal(nothing, (rows) => newestFirst(changed<SymptomEntry>(id, change)(rows)), id);
  }

  remove(id: string): Promise<void> {
    return this.writeLocal(nothing, without(id));
  }
}

export type RoutineDetails = Pick<Routine, 'metric' | 'repeat' | 'weekday' | 'time'>;

export class Routines extends Collection<Routine> {
  constructor(session: Scope) {
    super(session, 'routines');
  }

  add(details: RoutineDetails): Promise<void> {
    return this.writeLocal(
      () => stamped(details),
      (rows, routine) => [...rows, routine],
    );
  }

  update(id: string, details: RoutineDetails): Promise<void> {
    return this.writeLocal(
      nothing,
      (rows: Routine[]) => {
        const old = rows.find((row) => row.id === id);
        const moved =
          old && (old.metric !== details.metric || old.repeat !== details.repeat || old.weekday !== details.weekday);
        return changed<Routine>(id, moved ? { ...details, scheduledFrom: dayOf(new Date()) } : details)(rows);
      },
      id,
    );
  }

  remove(id: string): Promise<void> {
    return this.writeLocal(nothing, without(id));
  }
}

export type TargetValues = Pick<Target, 'min' | 'max' | 'secondaryMax'>;

export class Targets extends Collection<Target> {
  constructor(session: Scope) {
    super(session, 'targets');
  }

  /** Adds the target of a metric, or replaces it. */
  set(metric: RoutineMetric, values: TargetValues): Promise<void> {
    return this.writeLocal(
      () => ({ ...stamped(values), id: metric }),
      // A change keeps the day the target was first set.
      (rows, target) => [...others(rows, target), { ...target, createdAt: rows.find((row) => row.id === metric)?.createdAt ?? target.createdAt }],
    );
  }

  remove(metric: RoutineMetric): Promise<void> {
    return this.writeLocal(nothing, without(metric));
  }
}

export type CardDetails = Partial<Omit<EmergencyCard, 'id' | 'createdAt' | 'updatedAt'>>;

export class EmergencyCards extends Collection<EmergencyCard> {
  constructor(session: Scope) {
    super(session, 'emergencyCard');
  }

  /** Leave out what was not changed, so that it does not undo a change from another tab. */
  set(change: CardDetails): Promise<void> {
    return this.writeLocal(
      () => stamped({}),
      (rows, added) => [{ ...added, ...rows[0], ...change, id: 'card', updatedAt: added.updatedAt }],
    );
  }
}

export type CheckupDetails = Pick<Checkup, 'name' | 'everyMonths' | 'lastDone'>;

export class Checkups extends Collection<Checkup> {
  constructor(session: Scope) {
    super(session, 'checkups');
  }

  add(details: CheckupDetails): Promise<void> {
    return this.writeLocal(
      () => stamped(details),
      (rows, checkup) => [...rows, checkup],
    );
  }

  update(id: string, change: Partial<CheckupDetails>): Promise<void> {
    return this.writeLocal(nothing, changed<Checkup>(id, change), id);
  }

  /** Records the appointment booked for the next one. */
  link(id: string, appointmentId: string): Promise<void> {
    return this.writeLocal(nothing, changed<Checkup>(id, { appointmentId }), id);
  }

  /** The booking that led to this one no longer counts. */
  markDone(id: string, day: string): Promise<void> {
    return this.writeLocal(nothing, changed<Checkup>(id, { lastDone: day, appointmentId: undefined }), id);
  }

  remove(id: string): Promise<void> {
    return this.writeLocal(nothing, without(id));
  }
}

export type ContactDetails = Omit<DoctorContact, 'id' | 'createdAt' | 'updatedAt'>;

export class Contacts extends Collection<DoctorContact> {
  constructor(session: Scope) {
    super(session, 'doctorContacts');
  }

  add(details: ContactDetails): Promise<void> {
    return this.writeLocal(
      () => stamped(details),
      (rows, contact) => [...rows, contact],
    );
  }

  update(id: string, details: Partial<ContactDetails>): Promise<void> {
    return this.writeLocal(nothing, changed<DoctorContact>(id, details), id);
  }

  remove(id: string): Promise<void> {
    return this.writeLocal(nothing, without(id));
  }
}

/** One date of an appointment. */
export interface VisitKey {
  readonly appointment: Pick<Appointment, 'id' | 'recurrence'>;
  readonly day: string;
}

export type VisitChange = Partial<Pick<VisitNotes, 'said' | 'medicationChanges' | 'followUpId'>>;

/** Each date of a repeating appointment has its own notes. Those of a single one follow it to another day. */
export function notesOf(rows: readonly VisitNotes[], { appointment, day }: VisitKey): VisitNotes | undefined {
  const own = rows.filter((row) => row.appointmentId === appointment.id);
  const sameDay = own.find((row) => row.day === day);
  // Appointments saved before repeats existed have no `recurrence`.
  if (sameDay || (appointment.recurrence && appointment.recurrence !== 'none')) return sameDay;
  return own.sort((a, b) => b.day.localeCompare(a.day))[0];
}

export class Visits extends Collection<VisitNotes> {
  constructor(session: Scope) {
    super(session, 'visits');
  }

  addQuestion(visit: VisitKey, text: string): Promise<void> {
    const question = { id: crypto.randomUUID(), text };
    return this.change(visit, ({ questions }) => ({ questions: [...questions, question] }));
  }

  removeQuestion(visit: VisitKey, id: string): Promise<void> {
    return this.change(visit, ({ questions }) => ({ questions: questions.filter((question) => question.id !== id) }));
  }

  /** Leave out what was not changed, so that it does not undo a change from another tab. */
  update(visit: VisitKey, change: VisitChange): Promise<void> {
    return this.change(visit, () => change);
  }

  /** Deletes the notes for every date of an appointment. */
  async removeAppointment(id: string): Promise<void> {
    if (!this.items().some((row) => row.appointmentId === id)) return;
    await this.writeLocal(nothing, (rows) => rows.filter((row) => row.appointmentId !== id));
  }

  /** The first change to a visit creates its row. */
  private change(visit: VisitKey, change: (notes: VisitNotes) => Partial<VisitNotes>): Promise<void> {
    const { appointment, day } = visit;
    return this.writeLocal(
      () => stamped({ appointmentId: appointment.id, day, questions: [] }),
      (rows, added) => {
        const notes = notesOf(rows, visit) ?? added;
        const saved = { ...notes, ...change(notes), day, updatedAt: added.updatedAt };
        return [...others(rows, saved), saved];
      },
    );
  }
}
