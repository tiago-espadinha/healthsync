# HealthSync

An Angular and TypeScript health-tracking prototype, with a guest mode backed by browser
local storage and an optional Supabase connection.

**Live app:** https://healthsync-lyart.vercel.app

Every screen has its own URL, in light and dark themes:

- Home sums up the day.
- Track logs, edits and lists readings and symptoms.
- Plan books appointments on a calendar; one date of a repeating one can be moved or cancelled.
- Meds keeps doses and pill counts.
- Visits prepares for an appointment, with a PDF summary for the doctor.
- Routines says which readings are due.
- Trends charts readings against targets.
- Care keeps doctors, checkups, refills and an emergency card.

Account downloads or deletes what an account holds. The automated tests run sign-in and sync
against an invented server; the hosted Supabase project is checked by hand.

![Home with today's readings, doses and next appointment](docs/screenshots/home.png)

## Local setup

Needs Node 22.22.3+, 24.15+ or 26+; verified locally with Node 26.7.0 only. The
service tests use experimental Node module mocking.

```sh
npm ci
npm run dev
```

Install from the checked-in lockfile on the current OS. Do not copy node_modules
between Windows and Linux; native optional dependencies are platform-specific.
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
npm run smoke          # the build, served with the production security headers
npm run preview
```

Browser tests run in Chromium against a guest-only build and one with an
invented account server. Install the browser once with
`npx playwright install chromium`.

```sh
npm run test:journeys  # log a reading, tick a dose, manage appointments and medications, prepare for a visit, open every URL, switch theme
npm run test:a11y      # axe on every screen, light and dark, phone and desktop
npm run test:e2e       # screenshots at 320, 375, 768 and 1280 px, controls kept on screen
```

A passing axe scan is not a full accessibility audit.

`build` writes the app to `dist-ng/browser/`, and `preview` serves it.

`typecheck` checks application code and compile-only Supabase query contracts,
including expected rejection of unknown tables, invalid inserts and recurrence values.
`test` additionally runs the Angular unit tests, database mapping, service and
lint-toolchain regressions using synthetic fixtures, and `test:integration`, which runs the
SQL files on a local Postgres (PGlite) and checks, for every table, that one user or a
signed-out visitor cannot reach another user's rows. None of these checks prove live
authentication, a real Supabase project or deployment readiness.

Each screen's code and the PDF library load on demand.

## Optional Supabase setup

Use variable names from .env.example: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.
Keep actual local values out of Git. Configure only the browser-safe project key.

For a fresh test database, review supabase/schema.sql before applying it. For an
existing schema, review and apply the files in supabase/migrations/ that it lacks, in the
order of their names, before using the app with it. They need Postgres 15 or later.
Applying them to a live database is a manual step. Regenerate database types
from the actual schema after deployment or future schema changes.

## Development troubleshooting

If the dev server reports ENOSPC for file watchers, the machine's watcher quota is exhausted.
A temporary Linux/macOS workaround is `npm run dev -- --poll 2000`; polling
uses more resources. This does not require changing system-wide kernel settings.
The built application can also be inspected with `npm run preview`.

## Account and browser-local data

Switching accounts resets visible data and forms. Local storage is not encrypted.

After you sign in, Home offers to move what this browser holds to the account: entries made as a
guest and what an earlier version kept here for that account. They leave the browser only once
all of them have arrived, and trying again after a failure adds nothing twice. Notes for deleted
appointments are not imported, and are removed as well.

With an account, everything is stored in Supabase, including the emergency card (conditions,
allergies, a contact's phone number), pill counts and the days doses were taken. An existing
Supabase project needs the files in `supabase/migrations/` applied first.

The Account screen downloads every entry of the account as one JSON file, and deletes the account
with its entries after DELETE is typed.

## Documentation

- [Architecture](docs/ARCHITECTURE.md): data flow, storage, trust boundaries and failure behaviour.
- [Deployment](docs/DEPLOYMENT.md): Vercel and Supabase setup, checks and rollback.

## License

[MIT](LICENSE). Third-party terms are in [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).
