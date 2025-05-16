import { supabase } from '../lib/supabase';
import {
  mapAppointment,
  mapCheckup,
  mapContact,
  mapDoseDay,
  mapEmergencyCard,
  mapHealthRecord,
  mapMedication,
  mapRoutine,
  mapSymptom,
  mapTarget,
  mapVisit,
} from './databaseMappers';
import type {
  Appointment,
  DateChange,
  Checkup,
  DoctorContact,
  EmergencyCard,
  HealthRecord,
  Medication,
  MetricType,
  RecurrencePattern,
  Routine,
  SymptomEntry,
  TakenDay,
  Target,
  VisitNotes,
  VisitQuestion,
} from '../types';

interface Page<Row> {
  data: Row[] | null;
  count: number | null;
  error: unknown;
}

/**
 * Loads every row in the order of the ids, or fails: the server may cap the rows of one response.
 * `page` answers the rows after an id, with the count of all of those.
 */
async function fetchEvery<Row extends { id: string }>(page: (after?: string) => PromiseLike<Page<Row>>): Promise<Row[]> {
  const rows: Row[] = [];
  let remaining: number;
  do {
    // Continues after the last id, so rows that change meanwhile do not shift the next page.
    const last = rows.at(-1);
    const { data, count, error } = await page(last?.id);

    if (error) throw error;
    const received = data ?? [];
    // The count covers this page and everything after it.
    remaining = (count ?? NaN) - received.length;
    // A later page is empty when the session was lost: row level security then hides every row.
    if (Number.isNaN(remaining) || (received.length === 0 && (last || remaining > 0))) {
      throw new Error('The server did not return every row.');
    }
    rows.push(...received);
  } while (remaining > 0);
  return rows;
}

const newestFirst = <T extends { recordedAt: string }>(entries: T[]) =>
  entries.sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt));

/** What to send for an optional field: `null` clears it, and `undefined` leaves it as it is. */
function sent<T extends object, Field extends keyof T>(change: T, field: Field): NonNullable<T[Field]> | null | undefined {
  return field in change ? (change[field] ?? null) : undefined;
}

// Health Records
/** Newest first. */
export async function fetchHealthRecords(): Promise<HealthRecord[]> {
  const client = supabase;
  if (!client) return [];
  const rows = await fetchEvery((after) => {
    const query = client.from('health_records').select('*', { count: 'exact' });
    return (after ? query.gt('id', after) : query).order('id');
  });
  return newestFirst(rows.map(mapHealthRecord));
}

export async function createHealthRecord(
  userId: string,
  type: MetricType,
  value: number,
  unit: string,
  secondaryValue?: number,
  recordedAt?: string,
  notes?: string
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
      ...(notes !== undefined && { notes }),
    })
    .select()
    .single();

  if (error) throw error;
  return mapHealthRecord(data);
}

/** `recordedAt` is left out when the time was not changed. A `notes` of undefined clears the note. */
export type HealthRecordChange = Pick<HealthRecord, 'value' | 'secondaryValue' | 'notes'> & { recordedAt?: string };

/** Fails when the row no longer exists. */
export async function updateHealthRecord(id: string, change: HealthRecordChange): Promise<HealthRecord> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('health_records')
    .update({
      value: change.value,
      secondary_value: change.secondaryValue ?? null,
      notes: sent(change, 'notes'),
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
/** Earliest date first. */
export async function fetchAppointments(): Promise<Appointment[]> {
  const client = supabase;
  if (!client) return [];
  const rows = await fetchEvery((after) => {
    const query = client.from('appointments').select('*', { count: 'exact' });
    return (after ? query.gt('id', after) : query).order('id');
  });
  return rows.map(mapAppointment).sort((a, b) => a.date.localeCompare(b.date));
}

export type AppointmentDetails = Pick<Appointment, 'title' | 'notes'>;

export async function createAppointment(
  userId: string,
  doctorName: string,
  type: Appointment['type'],
  date: string,
  time: string,
  recurrence: RecurrencePattern = 'none',
  details: AppointmentDetails = {}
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
      title: details.title ?? null,
      notes: details.notes ?? null,
    })
    .select()
    .single();

  if (error) throw error;
  return mapAppointment(data);
}

/** A title or note that is left out stays as it is; one without a value is cleared. */
export type AppointmentChange = Pick<Appointment, 'doctorName' | 'type' | 'date' | 'time' | 'recurrence'> &
  AppointmentDetails &
  Pick<Appointment, 'exceptions'>;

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
      // Left out, the dates that differ from the series stay as they are.
      exceptions: change.exceptions,
      title: sent(change, 'title'),
      notes: sent(change, 'notes'),
    })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return mapAppointment(data);
}

/** Moves or cancels one date of a series; without a `change` it follows the series again. */
export async function changeAppointmentDate(id: string, day: string, change?: DateChange): Promise<Appointment> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase.rpc('change_appointment_date', { appointment: id, day, change });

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
/** Earliest time of day first, with the days each was taken. */
export async function fetchMedications(): Promise<Medication[]> {
  const client = supabase;
  if (!client) return [];
  const [rows, days] = await Promise.all([
    fetchEvery((after) => {
      const query = client.from('medications').select('*', { count: 'exact' });
      return (after ? query.gt('id', after) : query).order('id');
    }),
    fetchEvery((after) => {
      const query = client.from('dose_days').select('id, medication_id, day, pill', { count: 'exact' });
      return (after ? query.gt('id', after) : query).order('id');
    }),
  ]);

  const taken = new Map<string, TakenDay[]>();
  for (const row of days) {
    const of = taken.get(row.medication_id);
    if (of) of.push(mapDoseDay(row));
    else taken.set(row.medication_id, [mapDoseDay(row)]);
  }
  return rows
    .map((row) => ({ ...mapMedication(row), takenDays: taken.get(row.id) ?? [] }))
    .sort((a, b) => a.time.localeCompare(b.time));
}

export async function createMedication(
  userId: string,
  name: string,
  time: string,
  dosage?: string,
  pillCount?: number,
): Promise<Medication> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('medications')
    .insert({
      user_id: userId,
      name,
      time,
      dosage: dosage ?? null,
      pill_count: pillCount ?? null,
      full_count: pillCount ?? null,
    })
    .select()
    .single();

  if (error) throw error;
  return mapMedication(data);
}

/** Holds only what was changed; an optional field without a value is cleared. */
export type MedicationChange = Partial<Pick<Medication, 'name' | 'time' | 'dosage' | 'pillCount' | 'fullCount'>>;

/** `oldDay` is the day that a `takenToday` still on the row is for, so that the server can keep it. */
export async function updateMedication(id: string, change: MedicationChange, oldDay?: string): Promise<Medication> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase.rpc('edit_medication', {
    medication: id,
    changes: {
      name: change.name,
      time: change.time,
      dosage: sent(change, 'dosage'),
      pill_count: sent(change, 'pillCount'),
      full_count: sent(change, 'fullCount'),
    },
    old_day: oldDay,
  });

  if (error) throw error;
  return mapMedication(data);
}

/** Ticks or unticks the dose of `day`, with the pill it takes or gives back. See `updateMedication` for `oldDay`. */
export async function updateMedicationTaken(id: string, day: string, taken: boolean, oldDay?: string): Promise<Medication> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase.rpc('set_dose_taken', { medication: id, dose_day: day, taken, old_day: oldDay });

  if (error) throw error;
  return mapMedication(data);
}

export async function deleteMedication(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase
    .from('medications')
    .delete()
    .eq('id', id);

  if (error) throw error;
}

// Symptoms
/** Newest first. */
export async function fetchSymptoms(): Promise<SymptomEntry[]> {
  const client = supabase;
  if (!client) return [];
  const rows = await fetchEvery((after) => {
    const query = client.from('symptoms').select('*', { count: 'exact' });
    return (after ? query.gt('id', after) : query).order('id');
  });
  return newestFirst(rows.map(mapSymptom));
}

/** Without `recordedAt` the database dates a new symptom, and an edited one keeps its time. */
export type SymptomChange = Pick<SymptomEntry, 'name' | 'severity' | 'notes'> & { recordedAt?: string };

const symptomColumns = ({ name, severity, notes, recordedAt }: SymptomChange) => ({
  name,
  severity,
  notes: notes ?? null,
  ...(recordedAt !== undefined && { recorded_at: recordedAt }),
});

export async function createSymptom(userId: string, details: SymptomChange): Promise<SymptomEntry> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('symptoms')
    .insert({ user_id: userId, ...symptomColumns(details) })
    .select()
    .single();

  if (error) throw error;
  return mapSymptom(data);
}

export async function updateSymptom(id: string, change: SymptomChange): Promise<SymptomEntry> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase.from('symptoms').update(symptomColumns(change)).eq('id', id).select().single();

  if (error) throw error;
  return mapSymptom(data);
}

export async function deleteSymptom(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase.from('symptoms').delete().eq('id', id);

  if (error) throw error;
}

// Doctor contacts
export async function fetchContacts(): Promise<DoctorContact[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('doctor_contacts').select('*').order('created_at');

  if (error) throw error;
  return data.map(mapContact);
}

export type ContactDetails = Omit<DoctorContact, 'id' | 'createdAt' | 'updatedAt'>;

/** Holds only what was changed; an optional field without a value is cleared. */
export type ContactChange = Partial<ContactDetails>;

export async function createContact(userId: string, details: ContactDetails): Promise<DoctorContact> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('doctor_contacts')
    .insert({
      user_id: userId,
      name: details.name,
      specialty: details.specialty,
      phone: details.phone,
      email: details.email ?? null,
      address: details.address ?? null,
      notes: details.notes ?? null,
    })
    .select()
    .single();

  if (error) throw error;
  return mapContact(data);
}

export async function updateContact(id: string, change: ContactChange): Promise<DoctorContact> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('doctor_contacts')
    .update({
      name: change.name,
      specialty: change.specialty,
      phone: change.phone,
      email: sent(change, 'email'),
      address: sent(change, 'address'),
      notes: sent(change, 'notes'),
    })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return mapContact(data);
}

export async function deleteContact(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase.from('doctor_contacts').delete().eq('id', id);

  if (error) throw error;
}

// Routines
export async function fetchRoutines(): Promise<Routine[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('routines').select('*').order('created_at');

  if (error) throw error;
  return data.map(mapRoutine);
}

/** `scheduledFrom` is left out when it was not changed. */
export type RoutineChange = Pick<Routine, 'metric' | 'repeat' | 'weekday' | 'time' | 'scheduledFrom'>;

const routineColumns = ({ metric, repeat, weekday, time, scheduledFrom }: RoutineChange) => ({
  metric,
  repeat,
  weekday: weekday ?? null,
  time,
  ...(scheduledFrom !== undefined && { scheduled_from: scheduledFrom }),
});

export async function createRoutine(userId: string, details: RoutineChange): Promise<Routine> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('routines')
    .insert({ user_id: userId, ...routineColumns(details) })
    .select()
    .single();

  if (error) throw error;
  return mapRoutine(data);
}

export async function updateRoutine(id: string, change: RoutineChange): Promise<Routine> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase.from('routines').update(routineColumns(change)).eq('id', id).select().single();

  if (error) throw error;
  return mapRoutine(data);
}

export async function deleteRoutine(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase.from('routines').delete().eq('id', id);

  if (error) throw error;
}

// Targets
export async function fetchTargets(): Promise<Target[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('targets').select('*');

  if (error) throw error;
  return data.map(mapTarget);
}

export type TargetValues = Pick<Target, 'min' | 'max' | 'secondaryMax'>;

/** Adds the target of a metric, or replaces its values. */
export async function saveTarget(userId: string, metric: Target['id'], values: TargetValues): Promise<Target> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('targets')
    .upsert(
      {
        user_id: userId,
        metric,
        min: values.min ?? null,
        max: values.max ?? null,
        secondary_max: values.secondaryMax ?? null,
      },
      { onConflict: 'user_id,metric' },
    )
    .select()
    .single();

  if (error) throw error;
  return mapTarget(data);
}

export async function deleteTarget(userId: string, metric: Target['id']): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase.from('targets').delete().eq('user_id', userId).eq('metric', metric);

  if (error) throw error;
}

// Emergency card
/** The one card of the account, or none. */
export async function fetchEmergencyCard(): Promise<EmergencyCard[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('emergency_card').select('*');

  if (error) throw error;
  return data.map(mapEmergencyCard);
}

/** Holds only what was changed; a field without a value is cleared. */
export type CardDetails = Partial<Omit<EmergencyCard, 'id' | 'createdAt' | 'updatedAt'>>;

export async function saveEmergencyCard(userId: string, change: CardDetails): Promise<EmergencyCard> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('emergency_card')
    .upsert(
      {
        user_id: userId,
        conditions: sent(change, 'conditions'),
        allergies: sent(change, 'allergies'),
        blood_type: sent(change, 'bloodType'),
        call_name: sent(change, 'callName'),
        call_phone: sent(change, 'callPhone'),
      },
      { onConflict: 'user_id' },
    )
    .select()
    .single();

  if (error) throw error;
  return mapEmergencyCard(data);
}

// Checkups
export async function fetchCheckups(): Promise<Checkup[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('checkups').select('*').order('created_at');

  if (error) throw error;
  return data.map(mapCheckup);
}

export type CheckupDetails = Pick<Checkup, 'name' | 'everyMonths' | 'lastDone'>;

export async function createCheckup(userId: string, details: CheckupDetails): Promise<Checkup> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('checkups')
    .insert({
      user_id: userId,
      name: details.name,
      every_months: details.everyMonths,
      last_done: details.lastDone ?? null,
    })
    .select()
    .single();

  if (error) throw error;
  return mapCheckup(data);
}

/** Holds only what was changed; an optional field without a value is cleared. */
export type CheckupChange = Partial<CheckupDetails & Pick<Checkup, 'appointmentId'>>;

export async function updateCheckup(id: string, change: CheckupChange): Promise<Checkup> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('checkups')
    .update({
      name: change.name,
      every_months: change.everyMonths,
      last_done: sent(change, 'lastDone'),
      appointment_id: sent(change, 'appointmentId'),
    })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return mapCheckup(data);
}

export async function deleteCheckup(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase.from('checkups').delete().eq('id', id);

  if (error) throw error;
}

// Visits
const VISIT_COLUMNS = '*, visit_questions(id, text)';

export async function fetchVisits(): Promise<VisitNotes[]> {
  const client = supabase;
  if (!client) return [];
  const rows = await fetchEvery((after) => {
    const query = client.from('visits').select(VISIT_COLUMNS, { count: 'exact' });
    return (after ? query.gt('id', after) : query)
      .order('id')
      .order('created_at', { referencedTable: 'visit_questions' });
  });
  return rows.map(mapVisit);
}

/** Holds only what was changed; a field without a value is cleared. */
export type VisitChange = Partial<Pick<VisitNotes, 'said' | 'medicationChanges' | 'followUpId'>>;

/**
 * Saves the notes for one day of an appointment, and creates them when there are none.
 * Notes already known are named by `knownId`, and move to `day`: another device may have moved them.
 */
export async function saveVisit(
  userId: string,
  { appointmentId, day }: Pick<VisitNotes, 'appointmentId' | 'day'>,
  change: VisitChange,
  knownId?: string,
): Promise<VisitNotes> {
  if (!supabase) throw new Error('Supabase not configured');
  const columns = {
    day,
    said: sent(change, 'said'),
    medication_changes: sent(change, 'medicationChanges'),
    follow_up_id: sent(change, 'followUpId'),
  };
  const visits = supabase.from('visits');
  const query = knownId
    ? visits.update(columns).eq('id', knownId)
    : visits.upsert({ user_id: userId, appointment_id: appointmentId, ...columns }, { onConflict: 'appointment_id,day' });
  const { data, error } = await query
    .select(VISIT_COLUMNS)
    .order('created_at', { referencedTable: 'visit_questions' })
    .single();

  if (error) throw error;
  return mapVisit(data);
}

export async function createVisitQuestion(userId: string, visitId: string, text: string): Promise<VisitQuestion> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('visit_questions')
    .insert({ user_id: userId, visit_id: visitId, text })
    .select('id, text')
    .single();

  if (error) throw error;
  return data;
}

export async function deleteVisitQuestion(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase.from('visit_questions').delete().eq('id', id);

  if (error) throw error;
}

// Account
const PAGED_TABLES = [
  'health_records', 'appointments', 'medications', 'dose_days', 'symptoms', 'doctor_contacts',
  'visits', 'visit_questions', 'routines', 'checkups',
] as const;
/** These have no id, and one account has a handful of rows at most. */
const SHORT_TABLES = ['targets', 'emergency_card'] as const;

/** Every row of the account, table by table, as the database holds it. Fails rather than leave any out. */
export async function exportRows(userId: string): Promise<Record<string, unknown[]>> {
  const client = supabase;
  if (!client) throw new Error('Supabase not configured');
  const paged = PAGED_TABLES.map(async (table) => {
    const rows = await fetchEvery((after) => {
      const query = client.from(table).select('*', { count: 'exact' }).eq('user_id', userId);
      return (after ? query.gt('id', after) : query).order('id');
    });
    return [table, rows] as const;
  });
  const short = SHORT_TABLES.map(async (table) => {
    const { data, error } = await client.from(table).select('*').eq('user_id', userId);
    if (error) throw error;
    return [table, data] as const;
  });
  return Object.fromEntries(await Promise.all([...paged, ...short]));
}

/** Removes the signed-in person's account, and with it all of their rows. */
export async function deleteAccount(): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase.rpc('delete_account');
  if (error) throw error;
}
