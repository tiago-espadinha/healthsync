# Architecture

HealthSync is a static single-page app. It runs on its own in guest mode, keeping data
in the browser, or talks directly to a Supabase project for sign-in and sync. There is
no application server.

```text
pages and components
        |
      hooks  ---- guest ---->  localStorage
        |
  supabaseService  ---------->  Supabase (Auth, Postgres with row level security)
```

## Stack and runtime

- React and TypeScript, built with Vite. Charts use Recharts; the PDF report uses jsPDF.
- The app is moving to Angular. `ng/` holds a zoneless placeholder shell, built with the
  Angular CLI. It uses `src/lib/supabase.ts` and type-checks the rest of `src/lib/`,
  `src/services/`, `src/utils/` and `src/types.ts` unchanged. The rest of this document describes the React app.
- npm with a committed lockfile.
- Entry point: `src/main.tsx` mounts the theme and auth providers around `src/App.tsx`.
- Screens are switched by state in `App.tsx`; they have no URLs.

## Data and state

One hook per collection in `src/hooks/` chooses where its data lives.

| Data | Guest | Signed in |
| --- | --- | --- |
| Health records, appointments, medications | `localStorage` | Supabase |
| Symptoms, doctor contacts | `localStorage` | `localStorage`, keyed by account |

- Browser storage is not encrypted.
- Guest records are not imported into an account.
- Rows from Supabase are not written to browser storage. `src/services/databaseMappers.ts`
  turns them into the app types in `src/types.ts`.
- Theme and reminder preferences are stored per browser, not per account.

When the signed-in user changes, `App` remounts and `useAccountCollection` drops the
previous rows before rendering. Responses that arrive for an earlier session are ignored.

## Database

`supabase/schema.sql` creates the tables for a new project;
`supabase/migrations/` holds changes for an existing one. Both are applied by hand.
`src/lib/database.types.ts` types the queries, and compile-only contract tests in
`tests/` check them.

## Trust boundaries

- **Authorization** is row level security: every table limits reads and writes to
  `auth.uid() = user_id`. The client's own checks are not a security control. No test
  runs these policies against a database.
- **Configuration:** only the browser-safe anon key belongs in the client. Missing or
  malformed settings in `src/lib/supabase.ts` disable sign-in and leave guest mode working.
- **Input:** the health record form checks its values, and the database constrains types,
  statuses and positive readings. Data read back from `localStorage` is not validated.

## Failure behaviour

- A failed health record save keeps the form values and offers a retry.
- Other failed reads and writes are only logged to the console; the screen keeps what
  it had.
- Medication reminders are browser notifications and fire only while the app is open.
  "Taken today" is cleared by hand, not at midnight.

## Configuration

`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, both optional and read at build time.
See `.env.example`.
The Angular build gets them from `scripts/ng.mjs`, which reads them the way Vite does.

## Testing

`npm test` covers the Angular shell, mapping, record submission, account isolation and the lint toolchain.
Playwright covers the guest journey, axe scans and layout in a guest-only build. The
[README](../README.md#checks) lists the commands and their limits. Live authentication,
row level security and deployment are not tested.
