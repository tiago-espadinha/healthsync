import type * as api from '../../../src/services/supabaseService';
import type {
  Appointment,
  DoctorContact,
  HealthRecord,
  Medication,
  MetricType,
  RecurrencePattern,
  SymptomEntry,
  SymptomSeverity,
} from '../../../src/types';
import { Collection, type Scope } from './collection';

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

const nothing = () => undefined;

const without = <T extends { id: string }>(id: string) => (rows: T[]) => rows.filter((row) => row.id !== id);

const changed = <T extends { id: string }>(id: string, change: Partial<T>) => (rows: T[]) =>
  rows.map((row) => (row.id === id ? { ...row, ...change, updatedAt: new Date().toISOString() } : row));

/** A load that finished while the save was pending may already hold the new row. */
const others = <T extends { id: string }>(rows: T[], added: T) => rows.filter((row) => row.id !== added.id);

/** `server` is true for a signed-in account; otherwise the rows live in this browser. */
export class HealthRecords extends Collection<HealthRecord> {
  constructor(private readonly session: Scope, private readonly api: DataApi, server: boolean) {
    super(session, 'healthRecords', server ? () => api.fetchHealthRecords() : undefined);
  }

  add(type: MetricType, value: number, secondaryValue?: number): Promise<void> {
    const unit = UNITS[type];
    return this.write<HealthRecord>(
      () => this.api.createHealthRecord(this.session.accountId!, type, value, unit, secondaryValue),
      () => stamped({ type, value, unit, secondaryValue, recordedAt: new Date().toISOString() }),
      (rows, record) => [record, ...others(rows, record)],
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
  ): Promise<void> {
    return this.write<Appointment>(
      () => this.api.createAppointment(this.session.accountId!, doctorName, type, date, time, recurrence),
      () => stamped({ doctorName, type, date, time, recurrence, status: 'scheduled' as const }),
      (rows, appointment) => [...others(rows, appointment), appointment],
    );
  }

  remove(id: string): Promise<void> {
    return this.write(() => this.api.deleteAppointment(id), nothing, without(id));
  }

  setStatus(id: string, status: Appointment['status']): Promise<void> {
    return this.write(() => this.api.updateAppointmentStatus(id, status), nothing, changed<Appointment>(id, { status }));
  }
}

export class Medications extends Collection<Medication> {
  constructor(private readonly session: Scope, private readonly api: DataApi, server: boolean) {
    super(session, 'medications', server ? () => api.fetchMedications() : undefined);
  }

  add(name: string, time: string, dosage?: string): Promise<void> {
    return this.write<Medication>(
      () => this.api.createMedication(this.session.accountId!, name, time, dosage),
      () => stamped({ name, time, dosage, takenToday: false }),
      (rows, medication) => [...others(rows, medication), medication],
    );
  }

  remove(id: string): Promise<void> {
    return this.write(() => this.api.deleteMedication(id), nothing, without(id));
  }

  async toggleTaken(id: string): Promise<void> {
    const medication = this.items().find((row) => row.id === id);
    if (!medication) return;
    const takenToday = !medication.takenToday;
    await this.write(() => this.api.updateMedicationTaken(id, takenToday), nothing, changed<Medication>(id, { takenToday }));
  }

  resetDaily(): Promise<void> {
    return this.write(
      () => this.api.resetMedicationsDaily(),
      nothing,
      (rows) => rows.map((row) => ({ ...row, takenToday: false, updatedAt: new Date().toISOString() })),
    );
  }
}

export class Symptoms extends Collection<SymptomEntry> {
  constructor(session: Scope) {
    super(session, 'symptoms');
  }

  add(name: string, severity: SymptomSeverity, notes?: string): Promise<void> {
    return this.writeLocal(
      () => stamped({ name, severity, notes, recordedAt: new Date().toISOString() }),
      (rows, entry) => [entry, ...rows],
    );
  }

  remove(id: string): Promise<void> {
    return this.writeLocal(nothing, without(id));
  }
}

type ContactDetails = Omit<DoctorContact, 'id' | 'createdAt' | 'updatedAt'>;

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
    return this.writeLocal(nothing, changed<DoctorContact>(id, details));
  }

  remove(id: string): Promise<void> {
    return this.writeLocal(nothing, without(id));
  }
}
