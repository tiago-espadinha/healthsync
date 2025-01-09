# HealthSync

A React and TypeScript health-tracking prototype with a guest mode backed by browser
local storage and an optional Supabase connection. The interface covers metrics,
appointments, medications, symptoms, contacts, insights and PDF report preparation.
Authenticated end-to-end behavior and production deployment are not yet verified.

## Local setup

Use Node.js 22.18 or newer for the TypeScript test runner.

```sh
npm ci
npm run dev
```

Install from the checked-in lockfile on the current OS. Do not copy node_modules
between Windows and Linux; Vite's native optional dependencies are platform-specific.
The project also installs with `npm ci --ignore-scripts`; review any lifecycle-script needs
when updating dependencies. Do not delete the lockfile to bypass dependency errors.

Without Supabase configuration, use the guest option. Guest records are stored in
this browser's local storage; no real account or server is needed for that mode.

## Checks

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run preview
```

`typecheck` checks application code and compile-only Supabase query contracts,
including expected rejection of unknown tables, invalid inserts and recurrence values.
`test` additionally runs four database-to-application mapping regressions using
synthetic fixtures. These checks do not prove live authentication, RLS isolation,
browser journeys or deployment readiness.

The production build currently emits a bundle-size warning. It builds successfully;
route/report code splitting and performance measurements remain follow-up work.

## Optional Supabase setup

Use variable names from .env.example: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.
Keep actual local values out of Git. Configure only the browser-safe project key.

For a fresh test database, review supabase/schema.sql before applying it. For an
existing schema, review and apply
supabase/migrations/202501080001_add_appointment_recurrence.sql before using connected
appointment creation. It adds a recurrence column/default and permitted-value check.
Applying it to a live database is a manual step. Regenerate database types
from the actual schema after deployment or future schema changes.

## Development troubleshooting

If Vite reports ENOSPC for file watchers, the machine's watcher quota is exhausted.
A temporary Linux/macOS workaround is `CHOKIDAR_USEPOLLING=1 npm run dev`; polling
uses more resources. This does not require changing system-wide kernel settings.
The built application can also be inspected with `npm run preview`.
