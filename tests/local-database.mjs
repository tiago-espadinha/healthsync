import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';

// The parts of Supabase that the SQL files rely on.
const SUPABASE = `
  CREATE ROLE anon; CREATE ROLE authenticated;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id UUID PRIMARY KEY);
  CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE
    AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA auth TO anon, authenticated;
`;

/** A file in `supabase/`. */
export const file = (path) => readFile(new URL(`../supabase/${path}`, import.meta.url), 'utf8');

/** A real Postgres after running the scripts. */
export async function database(...scripts) {
  const db = await PGlite.create({ extensions: { uuid_ossp } });
  for (const script of [SUPABASE, ...scripts]) await db.exec(script);
  return db;
}

/** Runs as a request with that person's token, or without one. */
export const asUser = (db, user, run) =>
  db.transaction(async (tx) => {
    await tx.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [user ?? '']);
    await tx.exec(`SET LOCAL ROLE ${user ? 'authenticated' : 'anon'}`);
    return run(tx);
  });
