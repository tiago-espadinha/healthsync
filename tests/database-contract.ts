import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/lib/database.types';

// Compile-only contracts: constructing query builders makes no network request.
const client = createClient<Database>('https://example.invalid', 'synthetic-key');
client.from('health_records').insert({ user_id: 'fixture', type: 'weight', value: 70, unit: 'kg' });
client.from('appointments').insert({ user_id: 'fixture', doctor_name: 'Fixture', type: 'general', date: '2026-01-01', time: '09:00', recurrence: 'weekly' });
client.from('medications').update({ pill_count: 30, full_count: null });
// @ts-expect-error Unknown tables must stay rejected; never replace the schema with any.
client.from('unknown_table');
// @ts-expect-error Inserts must require their owning user ID.
client.from('health_records').insert({ type: 'weight', value: 70, unit: 'kg' });
// @ts-expect-error Recurrence must match the database constraint.
client.from('appointments').update({ recurrence: 'daily' });

const user_id = 'fixture';
client.from('symptoms').insert({ user_id, name: 'Headache', severity: 'mild' });
client.from('doctor_contacts').insert({ user_id, name: 'Fixture', specialty: 'Dentist', phone: '1' });
client.from('routines').insert({ user_id, metric: 'weight', repeat: 'daily', time: '08:00' });
client.from('targets').upsert({ user_id, metric: 'weight', max: 80 }, { onConflict: 'user_id,metric' });
client.from('emergency_card').upsert({ user_id, allergies: null });
client.from('checkups').insert({ user_id, name: 'Dentist', every_months: 6 });
client.from('visits').upsert({ user_id, appointment_id: 'a1', day: '2026-01-01' }, { onConflict: 'appointment_id,day' });
client.from('visit_questions').insert({ user_id, visit_id: 'v1', text: 'Fixture' });
client.from('dose_days').insert({ user_id, medication_id: 'm1', day: '2026-01-01' });
client.rpc('set_dose_taken', { medication: 'm1', dose_day: '2026-01-01', taken: true });
client.rpc('edit_medication', { medication: 'm1', changes: { pill_count: 30, full_count: 30 }, old_day: '2026-01-01' });
client.from('appointments').update({ exceptions: { '2026-01-08': { date: '2026-01-09', time: '10:00' } } });
client.rpc('change_appointment_date', { appointment: 'a1', day: '2026-01-08', change: { cancelled: true } });
// @ts-expect-error A change belongs to one date.
client.rpc('change_appointment_date', { appointment: 'a1', change: { cancelled: true } });
// @ts-expect-error A dose belongs to a day.
client.from('dose_days').insert({ user_id, medication_id: 'm1' });
// @ts-expect-error A tick is for one day.
client.rpc('set_dose_taken', { medication: 'm1', taken: true });
// @ts-expect-error Only the columns the function changes can be named.
client.rpc('edit_medication', { medication: 'm1', changes: { taken_today: true } });
// @ts-expect-error Severity must match the database constraint.
client.from('symptoms').insert({ user_id, name: 'Headache', severity: 'extreme' });
// @ts-expect-error A contact needs a phone number.
client.from('doctor_contacts').insert({ user_id, name: 'Fixture', specialty: 'Dentist' });
// @ts-expect-error There is no routine for steps.
client.from('routines').insert({ user_id, metric: 'steps', repeat: 'daily', time: '08:00' });
// @ts-expect-error A target belongs to a metric.
client.from('targets').upsert({ user_id, max: 80 });
// @ts-expect-error The card belongs to a person.
client.from('emergency_card').upsert({ allergies: null });
// @ts-expect-error A checkup needs its interval.
client.from('checkups').insert({ user_id, name: 'Dentist' });
// @ts-expect-error Notes belong to one day of an appointment.
client.from('visits').insert({ user_id, appointment_id: 'a1' });
// @ts-expect-error A question belongs to a visit.
client.from('visit_questions').insert({ user_id, text: 'Fixture' });
