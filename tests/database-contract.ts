import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/lib/database.types';

// Compile-only contracts: constructing query builders makes no network request.
const client = createClient<Database>('https://example.invalid', 'synthetic-key');
client.from('health_records').insert({ user_id: 'fixture', type: 'weight', value: 70, unit: 'kg' });
client.from('appointments').insert({ user_id: 'fixture', doctor_name: 'Fixture', type: 'general', date: '2026-01-01', time: '09:00', recurrence: 'weekly' });
client.from('medications').update({ taken_today: true });
// @ts-expect-error Unknown tables must stay rejected; never replace the schema with any.
client.from('unknown_table');
// @ts-expect-error Inserts must require their owning user ID.
client.from('health_records').insert({ type: 'weight', value: 70, unit: 'kg' });
// @ts-expect-error Recurrence must match the database constraint.
client.from('appointments').update({ recurrence: 'daily' });
