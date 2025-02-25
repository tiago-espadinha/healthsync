import { supabase } from '../lib/supabase';
import { mapHealthRecord, mapAppointment, mapMedication } from './databaseMappers';
import type { HealthRecord, Appointment, Medication, MetricType, RecurrencePattern } from '../types';

// Health Records
export async function fetchHealthRecords(): Promise<HealthRecord[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('health_records')
    .select('*')
    .order('recorded_at', { ascending: false });

  if (error) throw error;
  return (data ?? []).map(mapHealthRecord);
}

export async function createHealthRecord(
  userId: string,
  type: MetricType,
  value: number,
  unit: string,
  secondaryValue?: number,
  recordedAt?: string
): Promise<HealthRecord> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('health_records')
    .insert({
      user_id: userId,
      type,
      value,
      unit,
      secondary_value: secondaryValue ?? null,
      // Left out when not chosen, so the database sets it.
      ...(recordedAt !== undefined && { recorded_at: recordedAt }),
    })
    .select()
    .single();

  if (error) throw error;
  return mapHealthRecord(data);
}

/** `recordedAt` is left out when the time was not changed. */
export type HealthRecordChange = Pick<HealthRecord, 'value' | 'secondaryValue'> & { recordedAt?: string };

/** Fails when the row no longer exists. */
export async function updateHealthRecord(id: string, change: HealthRecordChange): Promise<HealthRecord> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('health_records')
    .update({
      value: change.value,
      secondary_value: change.secondaryValue ?? null,
      ...(change.recordedAt !== undefined && { recorded_at: change.recordedAt }),
    })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return mapHealthRecord(data);
}

export async function deleteHealthRecord(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase
    .from('health_records')
    .delete()
    .eq('id', id);

  if (error) throw error;
}

// Appointments
export async function fetchAppointments(): Promise<Appointment[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('appointments')
    .select('*')
    .order('date', { ascending: true });

  if (error) throw error;
  return (data ?? []).map(mapAppointment);
}

export async function createAppointment(
  userId: string,
  doctorName: string,
  type: Appointment['type'],
  date: string,
  time: string,
  recurrence: RecurrencePattern = 'none'
): Promise<Appointment> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('appointments')
    .insert({
      user_id: userId,
      doctor_name: doctorName,
      recurrence,
      type,
      date,
      time,
    })
    .select()
    .single();

  if (error) throw error;
  return mapAppointment(data);
}

export type AppointmentChange = Pick<Appointment, 'doctorName' | 'type' | 'date' | 'time' | 'recurrence'>;

export async function updateAppointment(id: string, change: AppointmentChange): Promise<Appointment> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('appointments')
    .update({
      doctor_name: change.doctorName,
      type: change.type,
      date: change.date,
      time: change.time,
      recurrence: change.recurrence,
    })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return mapAppointment(data);
}

export async function updateAppointmentStatus(
  id: string,
  status: Appointment['status']
): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase
    .from('appointments')
    .update({ status })
    .eq('id', id)
    // Without a row to return, an update of nothing would count as saved.
    .select('id')
    .single();

  if (error) throw error;
}

export async function deleteAppointment(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase
    .from('appointments')
    .delete()
    .eq('id', id);

  if (error) throw error;
}

// Medications
export async function fetchMedications(): Promise<Medication[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('medications')
    .select('*')
    .order('time', { ascending: true });

  if (error) throw error;
  return (data ?? []).map(mapMedication);
}

export async function createMedication(
  userId: string,
  name: string,
  time: string,
  dosage?: string
): Promise<Medication> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('medications')
    .insert({
      user_id: userId,
      name,
      time,
      dosage: dosage ?? null,
    })
    .select()
    .single();

  if (error) throw error;
  return mapMedication(data);
}

export type MedicationChange = Pick<Medication, 'name' | 'time' | 'dosage' | 'takenToday'>;

/** Always sends `takenToday`: saving moves `updatedAt`, so an old tick left as it is would look current. */
export async function updateMedication(id: string, change: MedicationChange): Promise<Medication> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('medications')
    .update({
      name: change.name,
      time: change.time,
      dosage: change.dosage ?? null,
      taken_today: change.takenToday,
    })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return mapMedication(data);
}

export async function updateMedicationTaken(id: string, takenToday: boolean): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase
    .from('medications')
    .update({ taken_today: takenToday })
    .eq('id', id)
    // Without a row to return, an update of nothing would count as saved.
    .select('id')
    .single();

  if (error) throw error;
}

export async function resetMedicationsDaily(): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase
    .from('medications')
    .update({ taken_today: false })
    .neq('taken_today', false);

  if (error) throw error;
}

export async function deleteMedication(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase
    .from('medications')
    .delete()
    .eq('id', id);

  if (error) throw error;
}
