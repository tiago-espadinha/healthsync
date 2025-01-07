import type { Database } from '../lib/database.types';
import type { HealthRecord, Appointment, Medication, MetricType } from '../types';

// Mappers (DB row -> app type)
export function mapHealthRecord(row: Database['public']['Tables']['health_records']['Row']): HealthRecord {
  return {
    id: row.id as string,
    type: row.type as MetricType,
    value: Number(row.value),
    unit: row.unit as string,
    secondaryValue: row.secondary_value != null ? Number(row.secondary_value) : undefined,
    recordedAt: row.recorded_at as string,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

export function mapAppointment(row: Database['public']['Tables']['appointments']['Row']): Appointment {
  return {
    id: row.id as string,
    doctorName: row.doctor_name as string,
    type: row.type as Appointment['type'],
    date: row.date as string,
    time: row.time as string,
    status: row.status,
    recurrence: row.recurrence ?? 'none',
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

export function mapMedication(row: Database['public']['Tables']['medications']['Row']): Medication {
  return {
    id: row.id as string,
    name: row.name as string,
    time: row.time as string,
    dosage: (row.dosage as string) || undefined,
    takenToday: row.taken_today as boolean,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}
