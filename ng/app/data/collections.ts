import type { importDeviceRows } from '../../../src/services/importService';
import type * as api from '../../../src/services/supabaseService';
import type {
  CardDetails,
  CheckupChange,
  CheckupDetails,
  ContactChange,
  ContactDetails,
  RoutineChange,
  SymptomChange,
  TargetValues,
  VisitChange,
} from '../../../src/services/supabaseService';
import type {
  Appointment,
  DateChange,
  DateChanges,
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
  VisitQuestion,
} from '../../../src/types';
import { Collection, DeletedElsewhereError, type Scope } from './collection';
import { dayOf } from './days';
import { doseDay, takenDays, withEdit, withRefill, withTaken, type MedicationEdit } from './doses';
import { repeatOf } from './recurrence';

export type DataApi = typeof api & { importDeviceRows: typeof importDeviceRows };
export type { CardDetails, CheckupDetails, ContactChange, ContactDetails, TargetValues, VisitChange };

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
  add(type: MetricType, value: number, secondaryValue?: number, recordedAt?: string, notes?: string): Promise<void> {
    const unit = UNITS[type];
    return this.write<HealthRecord>(
      () => this.api.createHealthRecord(this.session.accountId!, type, value, unit, secondaryValue, recordedAt, notes),
      () => stamped({ type, value, unit, secondaryValue, notes, recordedAt: recordedAt ?? new Date().toISOString() }),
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

function withDate(exceptions: DateChanges = {}, day: string, change?: DateChange): DateChanges {
  const next = { ...exceptions };
  if (change) next[day] = change;
  else delete next[day];
  return next;
}

/**
 * The changed dates on screen, if they are from a later save than the answer: answers can
 * arrive out of order. Server times have one format and offset, so they compare as text.
 */
function newerDates(row: Appointment | undefined, answer: Partial<Appointment>) {
  if (!row || !answer.updatedAt || answer.updatedAt >= row.updatedAt) return undefined;
  return { exceptions: row.exceptions, updatedAt: row.updatedAt };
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
    details: api.AppointmentDetails = {},
  ): Promise<Appointment> {
    return this.writeValue<Appointment>(
      () => this.api.createAppointment(this.session.accountId!, doctorName, type, date, time, recurrence, details),
      () => stamped({ ...details, doctorName, type, date, time, recurrence, status: 'scheduled' as const }),
      (rows, appointment) => [...others(rows, appointment), appointment],
    );
  }

  update(id: string, change: api.AppointmentChange): Promise<void> {
    return this.write<Partial<Appointment>>(
      () => this.api.updateAppointment(id, change),
      () => change,
      // An edit leaves the status alone, and its answer may be older than a change made meanwhile.
      (rows, saved) => {
        const row = rows.find((other) => other.id === id);
        return changed<Appointment>(id, { ...saved, status: row?.status, ...newerDates(row, saved) })(rows);
      },
      id,
    );
  }

  /** Moves or cancels one date of a series; without a `change` it follows the series again. */
  changeDate(id: string, day: string, change?: DateChange): Promise<void> {
    return this.write<Appointment | undefined>(
      () => this.api.changeAppointmentDate(id, day, change),
      () => undefined,
      // Without an answer from a server, the change is made to the row as it is stored.
      (rows, saved) => {
        const row = rows.find((other) => other.id === id);
        const dates = saved
          ? { exceptions: saved.exceptions, updatedAt: saved.updatedAt, ...newerDates(row, saved) }
          : { exceptions: withDate(row?.exceptions, day, change) };
        return changed<Appointment>(id, dates)(rows);
      },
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
  private lastChange: Promise<void> = Promise.resolve();

  constructor(private readonly session: Scope, private readonly api: DataApi, server: boolean) {
    super(session, 'medications', server ? () => api.fetchMedications() : undefined);
  }

  add(name: string, time: string, dosage?: string, pillCount?: number): Promise<void> {
    return this.write<Medication>(
      () => this.api.createMedication(this.session.accountId!, name, time, dosage, pillCount),
      () => stamped({ name, time, dosage, takenToday: false, pillCount, fullCount: pillCount }),
      (rows, medication) => [...others(rows, medication), medication],
    );
  }

  update(id: string, edit: MedicationEdit): Promise<void> {
    const now = new Date();
    const { name, time, dosage } = edit;
    return this.change(
      id,
      (row) => withEdit(row, edit, now),
      (row, oldDay) => {
        const { pillCount, fullCount } = withEdit(row, edit, now);
        const counts = edit.pillCount === undefined ? {} : { pillCount, fullCount };
        return this.api.updateMedication(id, { name, time, dosage, ...counts }, oldDay);
      },
    );
  }

  remove(id: string): Promise<void> {
    return this.write(() => this.api.deleteMedication(id), nothing, without(id));
  }

  refill(id: string, count: number): Promise<void> {
    const now = new Date();
    return this.change(
      id,
      (row) => withRefill(row, count, now),
      (_, oldDay) => this.api.updateMedication(id, { pillCount: count, fullCount: count }, oldDay),
    );
  }

  /** Counts for `day`, or else for the dose that is current; see `doseDay`. */
  setTaken(id: string, taken: boolean, day?: string): Promise<void> {
    const now = new Date();
    return this.change(
      id,
      (row) => withTaken(row, taken, now, day),
      (row, oldDay) => this.api.updateMedicationTaken(id, day ?? doseDay(row.time, now), taken, oldDay),
    );
  }

  /**
   * One at a time with an account: each answer replaces the whole row, so one that arrives late
   * would bring back what a later change had replaced.
   */
  private change(...change: Parameters<Medications['writeChange']>): Promise<void> {
    const run = () => this.writeChange(...change);
    if (!this.onServer) return run();
    this.lastChange = this.lastChange.then(run, run);
    return this.lastChange;
  }

  /** The server answers with the medication alone, so the days it was taken are worked out here for accounts too. */
  private writeChange(
    id: string,
    next: (row: Medication) => Medication,
    save: (row: Medication, oldDay?: string) => Promise<Medication>,
  ): Promise<void> {
    return this.write<Medication | undefined>(
      () => {
        const row = this.items().find((medication) => medication.id === id);
        if (!row) throw new DeletedElsewhereError();
        return save(row, row.takenToday ? doseDay(row.time, new Date(row.updatedAt)) : undefined);
      },
      nothing,
      (rows, saved) =>
        rows.map((row) => {
          if (row.id !== id) return row;
          return saved ? { ...saved, takenDays: takenDays(next(row)) } : next(row);
        }),
      id,
    );
  }
}

export class Symptoms extends Collection<SymptomEntry> {
  constructor(private readonly session: Scope, private readonly api: DataApi, server: boolean) {
    super(session, 'symptoms', server ? () => api.fetchSymptoms() : undefined);
  }

  /** Without `recordedAt` the symptom is dated when it is saved. */
  add(name: string, severity: SymptomSeverity, notes?: string, recordedAt?: string): Promise<void> {
    return this.write<SymptomEntry>(
      () => this.api.createSymptom(this.session.accountId!, { name, severity, notes, recordedAt }),
      () => stamped({ name, severity, notes, recordedAt: recordedAt ?? new Date().toISOString() }),
      (rows, entry) => newestFirst([entry, ...others(rows, entry)]),
    );
  }

  /** Leave `recordedAt` out when the time was not changed. */
  update(id: string, change: SymptomChange): Promise<void> {
    return this.write<Partial<SymptomEntry>>(
      () => this.api.updateSymptom(id, change),
      () => change,
      (rows, saved) => newestFirst(changed<SymptomEntry>(id, saved)(rows)),
      id,
    );
  }

  remove(id: string): Promise<void> {
    return this.write(() => this.api.deleteSymptom(id), nothing, without(id));
  }
}

export type RoutineDetails = Pick<Routine, 'metric' | 'repeat' | 'weekday' | 'time'>;

/** A change of the metric or the days starts the routine again from today. */
function rescheduled(rows: readonly Routine[], id: string, details: RoutineDetails): RoutineChange {
  const old = rows.find((row) => row.id === id);
  const moved =
    old && (old.metric !== details.metric || old.repeat !== details.repeat || old.weekday !== details.weekday);
  return moved ? { ...details, scheduledFrom: dayOf(new Date()) } : details;
}

export class Routines extends Collection<Routine> {
  constructor(private readonly session: Scope, private readonly api: DataApi, server: boolean) {
    super(session, 'routines', server ? () => api.fetchRoutines() : undefined);
  }

  add(details: RoutineDetails): Promise<void> {
    return this.write<Routine>(
      () => this.api.createRoutine(this.session.accountId!, details),
      () => stamped(details),
      (rows, routine) => [...others(rows, routine), routine],
    );
  }

  update(id: string, details: RoutineDetails): Promise<void> {
    return this.write<Partial<Routine>>(
      () => this.api.updateRoutine(id, rescheduled(this.items(), id, details)),
      () => details,
      (rows, saved) => changed<Routine>(id, this.onServer ? saved : rescheduled(rows, id, details))(rows),
      id,
    );
  }

  remove(id: string): Promise<void> {
    return this.write(() => this.api.deleteRoutine(id), nothing, without(id));
  }
}

export class Targets extends Collection<Target> {
  constructor(private readonly session: Scope, private readonly api: DataApi, server: boolean) {
    super(session, 'targets', server ? () => api.fetchTargets() : undefined);
  }

  /** Adds the target of a metric, or replaces it. */
  set(metric: RoutineMetric, values: TargetValues): Promise<void> {
    return this.write<Target>(
      () => this.api.saveTarget(this.session.accountId!, metric, values),
      () => ({ ...stamped(values), id: metric }),
      // A change keeps the day the target was first set.
      (rows, target) => [...others(rows, target), { ...target, createdAt: rows.find((row) => row.id === metric)?.createdAt ?? target.createdAt }],
    );
  }

  remove(metric: RoutineMetric): Promise<void> {
    return this.write(() => this.api.deleteTarget(this.session.accountId!, metric), nothing, without(metric));
  }
}

export class EmergencyCards extends Collection<EmergencyCard> {
  constructor(private readonly session: Scope, private readonly api: DataApi, server: boolean) {
    super(session, 'emergencyCard', server ? () => api.fetchEmergencyCard() : undefined);
  }

  /** Leave out what was not changed, so that it does not undo a change from another tab. */
  set(change: CardDetails): Promise<void> {
    return this.write<Partial<EmergencyCard>>(
      () => this.api.saveEmergencyCard(this.session.accountId!, change),
      () => ({ ...change, updatedAt: new Date().toISOString() }),
      (rows, saved) => [{ ...stamped({}), ...rows[0], ...saved, id: 'card' }],
    );
  }
}

export class Checkups extends Collection<Checkup> {
  constructor(private readonly session: Scope, private readonly api: DataApi, server: boolean) {
    super(session, 'checkups', server ? () => api.fetchCheckups() : undefined);
  }

  add(details: CheckupDetails): Promise<void> {
    return this.write<Checkup>(
      () => this.api.createCheckup(this.session.accountId!, details),
      () => stamped(details),
      (rows, checkup) => [...others(rows, checkup), checkup],
    );
  }

  update(id: string, change: CheckupChange): Promise<void> {
    return this.write<Partial<Checkup>>(
      () => this.api.updateCheckup(id, change),
      () => change,
      (rows, saved) => changed<Checkup>(id, saved)(rows),
      id,
    );
  }

  /** Records the appointment booked for the next one. */
  link(id: string, appointmentId: string): Promise<void> {
    return this.update(id, { appointmentId });
  }

  /** The booking that led to this one no longer counts. */
  markDone(id: string, day: string): Promise<void> {
    return this.update(id, { lastDone: day, appointmentId: undefined });
  }

  remove(id: string): Promise<void> {
    return this.write(() => this.api.deleteCheckup(id), nothing, without(id));
  }
}

export class Contacts extends Collection<DoctorContact> {
  constructor(private readonly session: Scope, private readonly api: DataApi, server: boolean) {
    super(session, 'doctorContacts', server ? () => api.fetchContacts() : undefined);
  }

  add(details: ContactDetails): Promise<void> {
    return this.write<DoctorContact>(
      () => this.api.createContact(this.session.accountId!, details),
      () => stamped(details),
      (rows, contact) => [...others(rows, contact), contact],
    );
  }

  /** Leave out what was not changed, so that it does not undo a change from another tab. */
  update(id: string, change: ContactChange): Promise<void> {
    return this.write<Partial<DoctorContact>>(
      // The server refuses a change of nothing.
      async () => (Object.keys(change).length ? this.api.updateContact(id, change) : {}),
      () => change,
      (rows, saved) => changed<DoctorContact>(id, saved)(rows),
      id,
    );
  }

  remove(id: string): Promise<void> {
    return this.write(() => this.api.deleteContact(id), nothing, without(id));
  }
}

/** One date of an appointment. */
interface VisitKey {
  readonly appointment: Pick<Appointment, 'id' | 'recurrence'>;
  readonly day: string;
}

/** Each date of a repeating appointment has its own notes. Those of a single one follow it to another day. */
export function notesOf(rows: readonly VisitNotes[], { appointment, day }: VisitKey): VisitNotes | undefined {
  const own = rows.filter((row) => row.appointmentId === appointment.id);
  const sameDay = own.find((row) => row.day === day);
  // Appointments saved before repeats existed have no `recurrence`.
  if (sameDay || repeatOf(appointment)) return sameDay;
  return own.sort((a, b) => b.day.localeCompare(a.day))[0];
}

const emptyNotes = ({ appointment, day }: VisitKey): VisitNotes =>
  stamped({ appointmentId: appointment.id, day, questions: [] });

/** Changes the notes already here, because `saved` may be older than another change to them. */
function withNotes(
  rows: VisitNotes[],
  visit: VisitKey,
  saved: VisitNotes,
  change: (notes: VisitNotes) => Partial<VisitNotes>,
): VisitNotes[] {
  const notes = notesOf(rows, visit) ?? saved;
  const next = { ...notes, ...change(notes), day: visit.day, updatedAt: saved.updatedAt };
  return [...others(rows, next), next];
}

export class Visits extends Collection<VisitNotes> {
  constructor(private readonly session: Scope, private readonly api: DataApi, server: boolean) {
    super(session, 'visits', server ? () => api.fetchVisits() : undefined);
  }

  addQuestion(visit: VisitKey, text: string): Promise<void> {
    return this.write<{ notes: VisitNotes; question: VisitQuestion }>(
      async () => {
        const notes = await this.save(visit, {});
        this.assertCurrent();
        return { notes, question: await this.api.createVisitQuestion(this.session.accountId!, notes.id, text) };
      },
      () => ({ notes: emptyNotes(visit), question: { id: crypto.randomUUID(), text } }),
      (rows, { notes, question }) =>
        withNotes(rows, visit, notes, ({ questions }) => ({ questions: [...others(questions, question), question] })),
    );
  }

  removeQuestion(id: string): Promise<void> {
    return this.write(
      () => this.api.deleteVisitQuestion(id),
      nothing,
      (rows) => rows.map((row) => ({ ...row, questions: without<VisitQuestion>(id)(row.questions) })),
    );
  }

  /** Leave out what was not changed, so that it does not undo a change from another tab. */
  update(visit: VisitKey, change: VisitChange): Promise<void> {
    return this.write<VisitNotes>(
      () => this.save(visit, change),
      () => emptyNotes(visit),
      (rows, notes) => withNotes(rows, visit, notes, () => change),
    );
  }

  /** Drops the notes for every date of a deleted appointment. The server has deleted its own with it. */
  async removeAppointment(id: string): Promise<void> {
    if (!this.items().some((row) => row.appointmentId === id)) return;
    await this.write(() => Promise.resolve(), nothing, (rows) => rows.filter((row) => row.appointmentId !== id));
  }

  /** The first change to a visit creates its row. */
  private async save(visit: VisitKey, change: VisitChange): Promise<VisitNotes> {
    // Without the rows, notes that should follow a moved appointment would be left behind.
    if (!this.loaded()) throw new Error('The visit notes have not loaded.');
    const { appointment, day } = visit;
    const knownId = notesOf(this.items(), visit)?.id;
    return this.api.saveVisit(this.session.accountId!, { appointmentId: appointment.id, day }, change, knownId);
  }
}
