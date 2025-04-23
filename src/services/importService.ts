import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../lib/database.types';
import { supabase } from '../lib/supabase';
import type {
  Appointment,
  Checkup,
  DoctorContact,
  EmergencyCard,
  HealthRecord,
  Medication,
  Routine,
  SymptomEntry,
  Target,
  VisitNotes,
} from '../types';
import { fetchEmergencyCard, fetchVisits, saveEmergencyCard, saveVisit } from './supabaseService';

/** Everything one owner kept on this device. `takenDays` has to hold every tick; `takenToday` is not read. */
export interface DeviceRows {
  healthRecords: HealthRecord[];
  appointments: Appointment[];
  medications: Medication[];
  symptoms: SymptomEntry[];
  doctorContacts: DoctorContact[];
  visits: VisitNotes[];
  routines: Routine[];
  targets: Target[];
  emergencyCard: EmergencyCard[];
  checkups: Checkup[];
}

type Tables = Database['public']['Tables'];
type Insert<Name extends keyof Tables> = Tables[Name]['Insert'];
type Dated = 'health_records' | 'appointments' | 'medications' | 'symptoms' | 'doctor_contacts' | 'visits' | 'routines' | 'checkups';

/** Below the 1000 rows that Supabase answers with by default. */
const BATCH = 500;
/** Ids in one address, which servers limit in length. */
const IDS = 100;
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

function batches<T>(rows: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(rows.length / size) }, (_, index) => rows.slice(index * size, (index + 1) * size));
}

/** The rows are checked where they are made; the client cannot type a table that varies. */
function table(name: keyof Tables) {
  if (!supabase) throw new Error('Supabase not configured');
  return (supabase as unknown as SupabaseClient).from(name);
}

/** Adds the rows that are not there yet, and answers the ids of those, for a table that has ids. */
async function addMissing<Name extends keyof Tables>(name: Name, rows: Insert<Name>[], key = 'id'): Promise<Set<string>> {
  const added = new Set<string>();
  for (const batch of batches(rows, BATCH)) {
    const { data, error } = await table(name).upsert(batch, { onConflict: key, ignoreDuplicates: true }).select(key);
    if (error) throw error;
    if (key === 'id') for (const { id } of data as unknown as { id: string }[]) added.add(id);
  }
  return added;
}

/**
 * Also replaces rows from an earlier attempt that were changed on the device since. A change in the
 * account is newer than the one it replaced here, so it stays.
 */
async function addOrRenew<Name extends Dated>(name: Name, rows: (Insert<Name> & { id: string; updated_at: string })[]): Promise<void> {
  const added = await addMissing(name, rows);
  for (const batch of batches(rows.filter(({ id }) => !added.has(id)), IDS)) {
    const { data, error } = await table(name).select('id, updated_at').in('id', batch.map(({ id }) => id));
    if (error) throw error;
    const changedAt = new Map(data.map((row) => [row.id as string, Date.parse(row.updated_at)]));
    const newer = batch.filter(({ id, updated_at }) => Date.parse(updated_at) > (changedAt.get(id) ?? -Infinity));
    if (newer.length === 0) continue;
    const { error: refused } = await table(name).upsert(newer);
    if (refused) throw refused;
  }
}

async function existingAppointments(ids: string[]): Promise<Set<string>> {
  const found = new Set<string>();
  for (const batch of batches([...new Set(ids)], IDS)) {
    const { data, error } = await table('appointments').select('id').in('id', batch);
    if (error) throw error;
    for (const { id } of data) found.add(id);
  }
  return found;
}

/** The same id on every attempt, and another one for each account and each owner on the device. */
async function derivedId(...parts: string[]): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(parts)));
  const bytes = new Uint8Array(digest).slice(0, 16);
  // Marks a UUID of version 8, whose content is up to the app.
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

type IdOf = (id: string) => Promise<string>;

/** What every table shares. */
const owned = async (userId: string, idOf: IdOf, row: { id: string; createdAt: string; updatedAt: string }) => ({
  id: await idOf(row.id),
  user_id: userId,
  created_at: row.createdAt,
  updated_at: row.updatedAt,
});

const mapped = <T, R>(rows: T[], change: (row: T) => Promise<R>) => Promise.all(rows.map(change));

async function importReadings(userId: string, idOf: IdOf, { healthRecords, symptoms }: DeviceRows): Promise<void> {
  await addOrRenew('health_records', await mapped(healthRecords, async (row) => ({
    ...(await owned(userId, idOf, row)),
    type: row.type,
    value: row.value,
    unit: row.unit,
    secondary_value: row.secondaryValue ?? null,
    recorded_at: row.recordedAt,
  })));
  await addOrRenew('symptoms', await mapped(symptoms, async (row) => ({
    ...(await owned(userId, idOf, row)),
    name: row.name,
    severity: row.severity,
    notes: row.notes ?? null,
    recorded_at: row.recordedAt,
  })));
}

async function importMedications(userId: string, idOf: IdOf, medications: Medication[]): Promise<void> {
  await addOrRenew('medications', await mapped(medications, async (row) => ({
    ...(await owned(userId, idOf, row)),
    name: row.name,
    time: row.time,
    dosage: row.dosage ?? null,
    taken_today: false,
    pill_count: row.pillCount ?? null,
    full_count: row.fullCount ?? null,
  })));
  const days = await mapped(medications, async ({ id, takenDays = [] }) => {
    const medication_id = await idOf(id);
    return takenDays.map(({ day, pill }) => ({ user_id: userId, medication_id, day, pill }));
  });
  await addMissing('dose_days', days.flat(), 'medication_id,day');
}

/** Fields that the account left empty and the device did not. */
function missingFrom<T extends object, Field extends keyof T>(account: T | undefined, device: T, fields: readonly Field[]) {
  const missing = fields.filter((field) => device[field] && !account?.[field]);
  return Object.fromEntries(missing.map((field) => [field, device[field]])) as Partial<Pick<T, Field>>;
}

/** Answers how many had an appointment. Notes without one are never shown, so they are left out. */
async function importVisits(
  userId: string,
  idOf: IdOf,
  visits: VisitNotes[],
  linkOf: (appointmentId?: string) => Promise<string | null>,
): Promise<number> {
  if (visits.length === 0) return 0;
  const stored = await fetchVisits();
  const added: (Insert<'visits'> & { id: string; updated_at: string })[] = [];
  const questions: Insert<'visit_questions'>[] = [];
  let count = 0;
  for (const visit of visits) {
    const appointmentId = await linkOf(visit.appointmentId);
    if (!appointmentId) continue;
    count++;
    const base = await owned(userId, idOf, visit);
    const followUpId = (await linkOf(visit.followUpId)) ?? undefined;
    const { day, said, medicationChanges } = visit;
    // The account may hold notes for that date already, and there is one row for each.
    const same = stored.find((row) => row.id !== base.id && row.appointmentId === appointmentId && row.day === day);
    if (same) {
      const change = missingFrom(same, { ...visit, followUpId }, ['said', 'medicationChanges', 'followUpId']);
      if (Object.keys(change).length > 0) await saveVisit(userId, { appointmentId, day }, change, same.id);
    } else {
      added.push({
        ...base,
        appointment_id: appointmentId,
        day,
        said: said ?? null,
        medication_changes: medicationChanges ?? null,
        follow_up_id: followUpId ?? null,
      });
    }
    for (const [index, { id, text }] of visit.questions.entries()) {
      questions.push({
        id: await idOf(id),
        user_id: userId,
        visit_id: same?.id ?? base.id,
        text,
        // Questions are shown in the order they were made.
        created_at: new Date(Date.parse(visit.createdAt) + index).toISOString(),
      });
    }
  }
  await addOrRenew('visits', added);
  await addMissing('visit_questions', questions);
  return count;
}

async function importPlans(userId: string, idOf: IdOf, rows: DeviceRows): Promise<number> {
  const { appointments, checkups, visits } = rows;
  await addOrRenew('appointments', await mapped(appointments, async (row) => ({
    ...(await owned(userId, idOf, row)),
    doctor_name: row.doctorName,
    type: row.type,
    date: row.date,
    time: row.time,
    status: row.status,
    // Appointments saved before repeats existed have none.
    recurrence: row.recurrence ?? 'none',
  })));

  // Rows kept under an account can refer to an appointment that was always on the server.
  const local = new Set(appointments.map(({ id }) => id));
  const idThere = async (id: string) => (local.has(id) ? idOf(id) : id);
  const links = [...visits.flatMap((visit) => [visit.appointmentId, visit.followUpId]), ...checkups.map((row) => row.appointmentId)];
  const ids = await mapped(links.filter((id) => id !== undefined), idThere);
  const there = await existingAppointments(ids.filter((id) => UUID.test(id)));
  const linkOf = async (id?: string) => {
    const linked = id === undefined ? undefined : await idThere(id);
    return linked !== undefined && there.has(linked) ? linked : null;
  };

  await addOrRenew('checkups', await mapped(checkups, async (row) => ({
    ...(await owned(userId, idOf, row)),
    name: row.name,
    every_months: row.everyMonths,
    last_done: row.lastDone ?? null,
    appointment_id: await linkOf(row.appointmentId),
  })));
  return appointments.length + checkups.length + (await importVisits(userId, idOf, visits, linkOf));
}

async function importSettings(userId: string, idOf: IdOf, rows: DeviceRows): Promise<void> {
  await addOrRenew('doctor_contacts', await mapped(rows.doctorContacts, async (row) => ({
    ...(await owned(userId, idOf, row)),
    name: row.name,
    specialty: row.specialty,
    phone: row.phone,
    email: row.email ?? null,
    address: row.address ?? null,
    notes: row.notes ?? null,
  })));
  await addOrRenew('routines', await mapped(rows.routines, async (row) => ({
    ...(await owned(userId, idOf, row)),
    metric: row.metric,
    repeat: row.repeat,
    weekday: row.weekday ?? null,
    time: row.time,
    scheduled_from: row.scheduledFrom ?? null,
  })));
  await addMissing('targets', rows.targets.map((row) => ({
    user_id: userId,
    metric: row.id,
    min: row.min ?? null,
    max: row.max ?? null,
    secondary_max: row.secondaryMax ?? null,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  })), 'user_id,metric');

  const [card] = rows.emergencyCard;
  if (!card) return;
  const [stored] = await fetchEmergencyCard();
  const change = missingFrom(stored, card, ['conditions', 'allergies', 'bloodType', 'callName', 'callPhone']);
  if (Object.keys(change).length > 0) await saveEmergencyCard(userId, change);
}

/**
 * Adds what `owner` kept on this device to the account, and answers how many entries that were. After
 * a failure some rows may be there already; the next attempt adds the rest and repeats none.
 * What the account holds itself stays: its targets, and the fields filled in on its card and notes.
 */
export async function importDeviceRows(userId: string, owner: 'account' | 'guest', rows: DeviceRows): Promise<number> {
  const idOf: IdOf = (id) => derivedId(userId, owner, id);
  await importReadings(userId, idOf, rows);
  await importMedications(userId, idOf, rows.medications);
  await importSettings(userId, idOf, rows);
  const plans = await importPlans(userId, idOf, rows);
  const { healthRecords, symptoms, medications, doctorContacts, routines, targets, emergencyCard } = rows;
  return plans + [healthRecords, symptoms, medications, doctorContacts, routines, targets, emergencyCard].flat().length;
}
