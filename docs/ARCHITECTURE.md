# Architecture

HealthSync is a static single-page app. It runs on its own in guest mode, keeping data
in the browser, or talks directly to a Supabase project for sign-in and sync. There is
no application server.

```text
     screens
        |
   AccountData  ---- guest ---->  localStorage
        |
  supabaseService  ------------>  Supabase (Auth, Postgres with row level security)
```

## Stack and runtime

- Angular without zone.js and TypeScript, built with the Angular CLI. Charts are inline SVG;
  the PDF summary uses jsPDF.
- `ng/` holds the app: a folder per screen in `ng/app/`, the data services in `ng/app/data/`
  and the shell in `ng/app/shell/`. `src/` holds the Supabase client, the service and storage
  functions and the shared types; it does not depend on Angular.
- npm with a committed lockfile. Vite reads the Supabase settings and previews a build.
- Entry point: `ng/main.ts`.

## Data and state

One class per collection in `ng/app/data/collections.ts` chooses where its data lives.

| Data | Guest | Signed in |
| --- | --- | --- |
| Health records, appointments, medications | `localStorage` | Supabase |
| Symptoms, doctor contacts, visit notes, routines, targets, checkups, emergency card | `localStorage` | Supabase |
| Medication stock and the days doses were taken | `localStorage` | Supabase |

- Browser storage is not encrypted.
- Guest records, and what an earlier version kept in this browser for an account, are shown to
  that account only after it [imports](#import) them.
- Rows from Supabase are not written to browser storage. `src/services/databaseMappers.ts`
  turns them into the app types in `src/types.ts`.
- Readings, appointments, medications, symptoms, visit notes and the days doses were taken load
  in as many requests as the server's row limit needs. If one fails, the whole load fails and
  none of those rows are shown. The other lists load in one request each.
- Theme and reminder preferences are stored per browser, not per account.

## Import

`ng/app/data/device-import.ts` moves what this browser holds for guests and for the account itself
to the account, when the visitor accepts the offer on Home. `src/services/importService.ts` sends it.

- An id in the account is a hash of the account, the owner on the device and the id there, so
  another attempt finds the rows of the one before. A row changed on the device since then
  replaces its copy, unless that was changed later in the account. An entry deleted in the account
  between two attempts comes back.
- The account's targets, and the fields filled in on its card and visit notes, win. Of two
  sources on the device, what was kept for the account goes first.
- Notes for an appointment that does not repeat join the ones the account shows for it, even on
  another day, because only one row of them is shown.
- A link to an appointment that no longer exists is dropped, and so are notes for one. That lookup
  sends the session's token itself: without a session every appointment would seem to be gone.
- The upload is many requests, not one transaction. The browser's copy is removed only when all
  of them succeeded, the account is still the same and no other tab changed an entry meanwhile.
  Otherwise all of it stays, and Home offers another try, also after a reload.
- Unreadable data stops the import before anything is sent.
- "Not now" lasts until the app is opened again or the account changes.

## Data services

- `Auth` holds the user and an identity object that is replaced on every account change.
- `AccountData.session` is derived from that identity and holds the collections. An
  old session ignores late responses and rejects further changes.
- A change is saved before it is shown, and a failed save rejects. Unreadable local data is
  left in place, and that collection reports an error and refuses changes.
- `Reminders` follows the current session. Guest reminders start once guest mode is chosen.

Readings, appointments, medications, contacts, symptoms and the reminder switch keep the storage
keys of the first version of the app, so its data still loads. Its theme choice does not carry over.

Several tabs can be open at once:

- A local change is applied to what is stored at that moment, not to what the tab last showed,
  and the other tabs follow through the browser's `storage` event.
- When two tabs edit the same row, the last save wins for the fields it sets. Editing a row
  that another tab deleted fails, and the open form keeps the typed values.
- Reading and saving are not locked, so two saves at the same instant can still collide.
  The theme and the reminder setting do not follow other tabs.

## Routes

`ng/app/app.routes.ts` lists every address, and each screen's code loads on demand. Only
`/account` is still a placeholder.

- `App` shows the heading of the current route. Without an account it asks for guest mode
  at the requested address, then opens that screen. The choice is not stored, so a reload
  asks again. Routes marked `open` skip the question because they hold no personal data.
- `App` creates the screen again for every `AccountData.session`, so typed values and
  messages never carry over to another account. It also starts `Reminders`.
- After a navigation, focus moves to the new heading. The first load leaves focus alone.
- If a screen's code cannot be downloaded, the address is kept or offered as a retry link.
- The host serves `index.html` for unknown paths; see [Hosting](#hosting).

## Look and themes

- `ng/styles/tokens.css` is the only file with colours and fonts. Each colour is a
  `light-dark()` pair, so the theme is whatever `color-scheme` is on the root element.
- System is the default and follows the device. `Theme` stores Light or Dark under
  `healthsync_color_scheme` and sets it on the root element. `public/theme-init.js`
  does the same before first paint; it is a file so that no inline script is needed.
- `ng/styles/components.css` holds the shared looks (`.block`, `.pill`, `.stat`, `.rows`).
  `hs-field` ties a label, hint and error message to the control marked `hsControl`.
- Below 768 px the main links are fixed to the bottom of the screen and "More" opens the
  screens that do not fit. On low screens they stay in the page.
- The Archivo font is served with the app, so opening it contacts no font service.

## Home

- Six blocks: latest weight with its trend, next appointment, sleep, blood pressure, today's
  doses and coming up. `ng/app/home/summary.ts` works out what they show.
- Each block loads, fails and retries with the collection it reads, so one failure leaves
  the others usable. Everything follows `Clock`, so an open tab moves on at midnight.
- The weight trend covers the last 12 weeks and needs two weights. Sleep is added up by the
  local day it was logged, and the average counts only nights with an entry.
- Blood pressure bands follow ACC/AHA: normal below 120 and 80, elevated at 120 to 129 with
  below 80, high above that. The app gives no advice.
- Ticks follow the dose day described under [Meds](#meds). A failed save
  resets the box.
- A repeating appointment is shown once, at its next date.

## Readings

- Track lists readings and symptoms together, newest first, with a metric filter and a
  search over every entry. It shows 20 at a time.
- A reading takes an optional note (`health_records.notes`), shown in its row and searched.
  Apply `202612290002_add_reading_notes.sql` to an existing database before deploying.
- `ng/app/readings/validate.ts` holds the accepted range of each metric. Times in the
  future are rejected. The database only checks that a value is positive.
- One form logs and edits. It keeps its values when a save fails. An edit sends a time only
  when the time was changed. Rows cannot be edited or deleted while the form saves.
- Deleting asks for confirmation in the row. A failed delete keeps the entry, and a
  successful one is announced and moves focus to the list.
- Readings and symptoms fail apart, each with its own retry. For a guest the form offers only
  the types that can be saved, and is hidden when there are none.

## Plan

- An appointment takes an optional title and note (`appointments.title` and `notes`), shared by
  every date of a series. `ng/app/data/appointment-name.ts` names it by the title, or else the
  type. The note shows only in the day panel, and the PDF for a visit leaves out both. Apply
  `202505140001_add_appointment_title.sql` to an existing database before deploying.
- A repeating appointment is one row. `ng/app/data/recurrence.ts` works out its dates within
  a range, because a series has no end. Each date is counted from the first one: the 31st
  falls on the last day of a shorter month, and 29 February on the 28th in other years.
- Editing and cancelling a repeating appointment ask whether only one date is meant. Deleting,
  and every other change, apply to the whole series, past dates included.
- One date can be moved to another day or time, or cancelled. `appointments.exceptions` holds
  these changes under the day the series gives the date, which also keeps addressing its visit
  notes. A date cannot move onto another date of the series, and a new first date or repeat
  drops the changes. Apply `202505160001_add_appointment_exceptions.sql` to an existing database
  before deploying.
- Cancelling keeps the row, with the status `cancelled` or the date marked as cancelled. It
  leaves the calendar and the coming-up list but stays in the day panel, where it can be
  restored; a cancelled series can be deleted there.
- Appointments can be booked on past days. A failed save keeps the values in the form.
- The calendar is one tab stop. Arrow keys move by day and week, Page Up and Page Down by month.

## Meds

- `ng/app/data/doses.ts` decides which day a tick is for. For 4 hours after its time, a dose
  that crossed midnight belongs to the day before. A dose due within 10 minutes after
  midnight can be ticked for the next day. Home and the reminders use the same rule.
- Medications also hold the days taken and an optional pill count. A tick and its pill
  are one save, and unticking gives a pill back only if that tick took one. A new count
  settles earlier ticks.
- With an account the days are rows of `dose_days`. A tick and an edit are database functions,
  `set_dose_taken` and `edit_medication`, so that a tick and its pill are saved together and two
  devices ticking the same dose take one pill. They answer with the medication alone, and the
  collection works out the days.
- `takenToday` is what versions before the days taken stored. For a guest it is kept in step with
  the days, and an edit never makes an old tick look current. For an account it only marks a tick
  from before `dose_days`, which the next tick or edit moves to that table.
- For a week after that table is added, days before it show as missed for a medication that
  existed already, because nothing was recorded.
- The week is the last 7 days. Doses due before a medication was added are not counted, and
  today's open doses are due, not missed.
- Reminders arrive only while the app is open: on time or 10 minutes early, and once more
  after 30 minutes if the dose is not ticked. "Refill soon", at 10 pills or fewer, is shown
  on the screen only. All four switches belong to the browser, not the account.

## Visits

- `/visits` opens today's visit or else the next one. `/visits/:id/:day` opens one date of an
  appointment, past dates too, and Plan links to it. `ng/app/visits/visit.ts` decides both.
- The page looks back to the latest earlier visit to the same doctor name that was not
  cancelled, or 3 months without one. A past visit looks back from its own start.
- Questions and notes belong to one date of an appointment, and are deleted with it.
- The notes of a single appointment follow it to another day. An account can therefore change
  notes only once they have loaded, or it could start a second row for the same visit.
- A follow-up date books an appointment in Plan, and changing the date moves it. If that
  appointment has since been made to repeat, only its first date moves; a cancelled first date is
  left to Plan. The notes are saved first, so they survive a failed booking.
- The PDF holds the readings, symptoms, current medication and questions, but not the notes on
  readings or those made after the visit. `summary.ts` works out the text, and `summary-pdf.ts` draws it with
  jsPDF, which loads on the first download. Nothing is sent anywhere.
- No PDF is made while data is loading or could not be loaded. Its fonts cover Western
  European letters; anything else becomes `?`, and the page says so.

## Routines

- A routine asks for one reading of weight, blood pressure, sleep or heart rate on a local
  day: every day, weekdays or once a week. `ng/app/data/routines.ts` works out what is due.
- One reading clears one routine of its metric for that day, whatever its time.
- The week runs from Monday to Sunday. Days before a routine was made, or before its metric
  or days last changed, are not counted as missed.
- Home shows the routines still due, and nothing while the readings load or have failed. When
  the routines themselves could not be read, it says so.

## Sign-in

- `/sign-in` signs in, creates an account and signs out. It opens Home afterwards, unless
  the visitor has gone to another screen meanwhile.
- The account changes before the request itself ends, and `App` then creates the screen
  again. Code that runs after the request must not rely on the form still being there.
- A new account needs its email confirmed only when Supabase answers without a session. The
  message is then the same for an address that already has an account. With confirmation
  turned off in Supabase, a known address is refused openly.
- `Auth` turns outages and unexpected failures into plain messages. Other messages, such as
  a wrong password, come from Supabase unchanged.
- Without Supabase settings the page explains that and offers guest entry.
- Browser tests use a separate build with an invented Supabase address and answer its
  requests themselves. Nothing here has run against a real project yet.

## Export and account deletion

- The export reads all tables page by page and filters by the account. One failed read
  means no file, and no file is saved if the session changed meanwhile. It also holds what
  this browser still keeps for the account, which a deletion removes.
- The browser cannot delete from `auth.users`, so `delete_account` runs with its owner's
  rights. It takes no argument and removes only the caller, and every table cascades.
- After a deletion the browser removes what it keeps for that account, keeps guest
  entries and signs out.

## Database

`supabase/schema.sql` creates the tables for a new project;
`supabase/migrations/` holds changes for an existing one. Both are applied by hand.
It ends with the statements of the later migrations. Tables refer to an appointment or a visit
together with its owner, because a foreign key alone skips row level security.
`src/lib/database.types.ts` types the queries, and compile-only contract tests in
`tests/` check them.

## Trust boundaries

- **Authorization** is row level security: every table limits reads and writes to
  `auth.uid() = user_id`. The client's own checks are not a security control. `npm run test:integration`
  tries every table as another user and signed out, with and without the default grants a
  Supabase project can have. It runs on a local Postgres (PGlite), not on a Supabase project.
- **Configuration:** only the browser-safe anon key belongs in the client. Missing or
  malformed settings in `src/lib/supabase.ts` disable sign-in and leave guest mode working.
- **Input:** the forms check their values, and the database constrains types,
  statuses and positive readings. Data read back from `localStorage` is only checked to be a list.

## Failure behaviour

- A failed save keeps the form values and says so, and it can be tried again.
- A failed load is reported on the screens that need the data, with a retry for server data.
- Medication reminders are browser notifications and fire only while the app is open.

## Configuration

`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, both optional and read at build time.
See `.env.example`.
The build gets them from `scripts/ng.mjs`, which reads them the way Vite does.

## Hosting

The build is static and served by Vercel; [Deployment](DEPLOYMENT.md) has the steps.
`vercel.json` sets a content security policy: scripts come only from the app, connections go
only to the app and Supabase, and no site may frame it. Styles also allow `'unsafe-inline'`,
because Angular adds component styles while it runs. Critical CSS inlining is off, since it
needs an inline script.

## Testing

`npm run smoke` serves the build with those headers, or takes a deployed address, and fails on
anything the browser console reports.

`npm test` covers the screens, routes and data services, database mapping, the Supabase service and the lint toolchain.
Playwright covers guest journeys, axe scans, themes and layout in a guest-only build, and signing in and importing against an invented server. The
[README](../README.md#checks) lists the commands and their limits. Live authentication,
a real Supabase project and a deployment are not covered by these tests.
