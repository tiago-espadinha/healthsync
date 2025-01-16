import { createClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

function configureClient() {
  const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
  const key = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  if ((!url && !key) || (url === 'your-supabase-project-url' && key === 'your-supabase-anon-key')) {
    return { client: null, error: null };
  }
  if (!url || !key || url === 'your-supabase-project-url' || key === 'your-supabase-anon-key') {
    return { client: null, error: 'Cloud sync settings are incomplete. Continue locally or ask the app maintainer to update them.' };
  }
  try {
    const endpoint = new URL(url);
    if (!['https:', 'http:'].includes(endpoint.protocol)) throw new Error('Unsupported endpoint protocol');
    return { client: createClient<Database>(url, key), error: null };
  } catch {
    // Do not expose configuration values or SDK diagnostics in the interface.
    return { client: null, error: 'Cloud sync settings are invalid. Continue locally or ask the app maintainer to update them.' };
  }
}

const configuration = configureClient();
export const supabase = configuration.client;
export const supabaseConfigurationError = configuration.error;
export const isSupabaseConfigured = (): boolean => supabase !== null;
