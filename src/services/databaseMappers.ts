import type { Database } from '../lib/database.types';
import type {
  Appointment,
  Checkup,
  DoctorContact,
  EmergencyCard,
  HealthRecord,
  Medication,
  MetricType,
  Routine,
  SymptomEntry,
  TakenDay,
  Target,
  VisitNotes,
  VisitQuestion,
} from '../types';

type Row<Name extends keyof Database['public']['Tables']> = Database['public']['Tables'][Name]['Row'];

// Mappers (DB row -> app type)
export function mapHealthRecord(row: Database['public']['Tables']['health_records']['Row']): HealthRecord {
  return {
    id: row.id as string,
    type: row.type as MetricType,
    value: Number(row.value),
    unit: row.unit as string,
    secondaryValue: row.secondary_value != null ? Number(row.secondary_value) : undefined,
    notes: row.notes ?? undefined,
    recordedAt: row.recorded_at as string,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

export function mapAppointment(row: Database['public']['Tables']['appointments']['Row']): Appointment {
  return {
    id: row.id as string,
    doctorName: row.doctor_name as string,
    title: row.title ?? undefined,
    notes: row.notes ?? undefined,
    type: row.type as Appointment['type'],
    date: row.date as string,
    time: row.time as string,
    status: row.status,
    recurrence: row.recurrence ?? 'none',
    exceptions: row.exceptions ?? undefined,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

const optionalNumber = (value: number | null) => (value === null ? undefined : Number(value));

/** Without its `takenDays`, which are rows of their own. */
export function mapMedication(row: Database['public']['Tables']['medications']['Row']): Medication {
  return {
    id: row.id as string,
    name: row.name as string,
    time: row.time as string,
    dosage: (row.dosage as string) || undefined,
    takenToday: row.taken_today || undefined,
    pillCount: optionalNumber(row.pill_count),
    fullCount: optionalNumber(row.full_count),
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

export const mapDoseDay = ({ day, pill }: Pick<Row<'dose_days'>, 'day' | 'pill'>): TakenDay => ({ day, pill });

export function mapSymptom(row: Row<'symptoms'>): SymptomEntry {
  return {
    id: row.id,
    name: row.name,
    severity: row.severity,
    notes: row.notes ?? undefined,
    recordedAt: row.recorded_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapContact(row: Row<'doctor_contacts'>): DoctorContact {
  return {
    id: row.id,
    name: row.name,
    specialty: row.specialty,
    phone: row.phone,
    email: row.email ?? undefined,
    address: row.address ?? undefined,
    notes: row.notes ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapRoutine(row: Row<'routines'>): Routine {
  return {
    id: row.id,
    metric: row.metric,
    repeat: row.repeat,
    weekday: row.weekday ?? undefined,
    // The database answers with seconds.
    time: row.time.slice(0, 5),
    scheduledFrom: row.scheduled_from ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapTarget(row: Row<'targets'>): Target {
  return {
    id: row.metric,
    min: optionalNumber(row.min),
    max: optionalNumber(row.max),
    secondaryMax: optionalNumber(row.secondary_max),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapEmergencyCard(row: Row<'emergency_card'>): EmergencyCard {
  return {
    id: 'card',
    conditions: row.conditions ?? undefined,
    allergies: row.allergies ?? undefined,
    bloodType: row.blood_type ?? undefined,
    callName: row.call_name ?? undefined,
    callPhone: row.call_phone ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCheckup(row: Row<'checkups'>): Checkup {
  return {
    id: row.id,
    name: row.name,
    everyMonths: row.every_months,
    lastDone: row.last_done ?? undefined,
    appointmentId: row.appointment_id ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Keeps the order of the questions, which the query sets. */
export function mapVisit(row: Row<'visits'> & { visit_questions: VisitQuestion[] }): VisitNotes {
  return {
    id: row.id,
    appointmentId: row.appointment_id,
    day: row.day,
    questions: row.visit_questions.map(({ id, text }) => ({ id, text })),
    said: row.said ?? undefined,
    medicationChanges: row.medication_changes ?? undefined,
    followUpId: row.follow_up_id ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
