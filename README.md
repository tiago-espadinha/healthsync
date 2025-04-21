# HealthSync

A React and TypeScript health-tracking prototype, moving to Angular, with a guest mode backed by browser
local storage and an optional Supabase connection. The interface covers metrics,
appointments, medications, symptoms, contacts, insights and PDF report preparation.
The Angular app in `ng/` has a URL for every screen; so far Home, `/track`, `/plan`, `/meds`, `/visits` and `/sign-in` have content. Home sums up
the day, Track logs, edits and lists readings and symptoms, Plan books appointments on a calendar, Meds keeps
doses and pill counts, and Visits prepares for an appointment with a PDF summary for the doctor. It has light and dark themes and shares the data code in `src/`.
Authenticated end-to-end behavior and production deployment are not yet verified.

## Local setup

Needs Node 22.22.3+, 24.15+ or 26+; verified locally with Node 26.7.0 only. The DOM
tests use experimental Node module mocking.

```sh
npm ci
npm run dev      # React app
npm run dev:ng   # Angular app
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

Browser tests run in Chromium against guest-only builds of both apps. Install the browser once with
`npx playwright install chromium`.

```sh
npm run test:journeys  # log a reading and tick a dose in each app, manage appointments and medications, prepare for a visit, open every Angular URL, switch theme
npm run test:a11y      # axe on every screen, light and dark, phone and desktop
npm run test:e2e       # screenshots at 375, 768 and 1280 px, controls kept on screen
```

axe cannot judge contrast for text over gradients or translucent cards, which is most
of the React interface, so a passing scan is not a contrast audit.

`build` writes the React app to `dist/` and the Angular app to `dist-ng/`.

`typecheck` checks application code and compile-only Supabase query contracts,
including expected rejection of unknown tables, invalid inserts and recurrence values.
`test` additionally runs the Angular unit tests, database mapping, record submission, account isolation and
lint-toolchain regressions using synthetic fixtures. None of these checks prove live
authentication, RLS isolation or deployment readiness. Some Dashboard and Appointments
controls are still cut off at 375 px; the layout test lists both screens as known defects.

The production build currently emits a bundle-size warning. It builds successfully;
PDF generation already loads on demand; further route splitting remains follow-up work.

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

## Account and browser-local data

Switching accounts resets visible data and forms. Guest records stay guest-only and are
not imported into accounts. Symptoms, doctor contacts and, in the Angular app, routines,
visit notes, targets, checkups and the emergency card (conditions, allergies, a contact's
phone number) are stored in the browser, separately per account, and are not synchronized to
Supabase. Local storage is not encrypted.

## Documentation

- [Architecture](docs/ARCHITECTURE.md): data flow, storage, trust boundaries and failure behaviour.

## License

[MIT](LICENSE). Third-party terms are in [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).
