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
- The app is moving to Angular. `ng/` holds a zoneless app, built with the Angular
  CLI: the data services in `ng/app/data/`, a URL for every screen and five finished
  screens: Home in `ng/app/home/`, Track in `ng/app/readings/`, Plan in `ng/app/plan/`,
  Meds in `ng/app/meds/` and sign-in in `ng/app/sign-in/`. It shares
  `src/lib/`, `src/services/`, `src/utils/` and `src/types.ts`. Apart from
  [Angular data services](#angular-data-services), [Angular routes](#angular-routes),
  [Angular look and themes](#angular-look-and-themes),
  [Angular home](#angular-home), [Angular readings](#angular-readings),
  [Angular plan](#angular-plan), [Angular meds](#angular-meds),
  [Angular visits](#angular-visits) and [Angular sign-in](#angular-sign-in),
  this document describes the React app.
- npm with a committed lockfile.
- Entry point: `src/main.tsx` mounts the theme and auth providers around `src/App.tsx`.
- React screens are switched by state in `App.tsx`; they have no URLs.

## Data and state

One hook per collection in `src/hooks/` chooses where its data lives.

| Data | Guest | Signed in |
| --- | --- | --- |
| Health records, appointments, medications | `localStorage` | Supabase |
| Symptoms, doctor contacts | `localStorage` | `localStorage`, keyed by account |
| Routines, visit notes, targets, checkups, emergency card (Angular only) | `localStorage` | `localStorage`, keyed by account |

- Browser storage is not encrypted.
- Guest records are not imported into an account.
- Rows from Supabase are not written to browser storage. `src/services/databaseMappers.ts`
  turns them into the app types in `src/types.ts`.
- Readings load in as many requests as the server's row limit needs. If one fails, the whole
  load fails and none of its readings are shown. Appointments and medications load in one
  request.
- Theme and reminder preferences are stored per browser, not per account.

When the signed-in user changes, `App` remounts and `useAccountCollection` drops the
previous rows before rendering. Responses that arrive for an earlier session are ignored.

## Angular data services

- `Auth` holds the user and an identity object that is replaced on every account change.
- `AccountData.session` is derived from that identity and holds the nine collections. An
  old session ignores late responses and rejects further changes.
- A change is saved before it is shown, and a failed save rejects. Unreadable local data is
  left in place, and that collection reports an error and refuses changes.
- `Reminders` follows the current session. Guest reminders start once guest mode is chosen.

The storage keys are the ones the React app uses. Several Angular tabs can be open at once:

- A local change is applied to what is stored at that moment, not to what the tab last showed,
  and the other tabs follow through the browser's `storage` event.
- When two tabs edit the same row, the last save wins for the fields it sets. Editing a row
  that another tab deleted fails, and the open form keeps the typed values.
- Reading and saving are not locked, so two saves at the same instant can still collide. An
  open React tab still overwrites local changes. The theme and the reminder setting do not
  follow other tabs.

## Angular routes

`ng/app/app.routes.ts` lists every address, and each screen's code loads on demand. Only
Home, `/track`, `/plan`, `/meds`, `/visits`, `/routines`, `/trends`, `/care` and `/sign-in` have content; the others
are placeholders.

- `App` shows the heading of the current route. Without an account it asks for guest mode
  at the requested address, then opens that screen. The choice is not stored, so a reload
  asks again. Routes marked `open` skip the question because they hold no personal data.
- `App` creates the screen again for every `AccountData.session`, so typed values and
  messages never carry over to another account. It also starts `Reminders`.
- After a navigation, focus moves to the new heading. The first load leaves focus alone.
- If a screen's code cannot be downloaded, the address is kept or offered as a retry link.
- A host must serve `index.html` for unknown paths. No hosting is configured yet.

## Angular look and themes

- `ng/styles/tokens.css` is the only file with colours and fonts. Each colour is a
  `light-dark()` pair, so the theme is whatever `color-scheme` is on the root element.
  The React app keeps its own `src/styles/tokens.css`.
- System is the default and follows the device. `Theme` stores Light or Dark under
  `healthsync_color_scheme` and sets it on the root element. An inline script in
  `ng/index.html` does the same before first paint; a content security policy has to allow it.
- `ng/styles/components.css` holds the shared looks (`.block`, `.pill`, `.stat`, `.rows`).
  `hs-field` ties a label, hint and error message to the control marked `hsControl`.
- Below 768 px the main links are fixed to the bottom of the screen and "More" opens the
  screens that do not fit. On low screens they stay in the page.
- The Archivo font is served with the app, so opening it contacts no font service.

## Angular home

- Six blocks: latest weight with its trend, next appointment, sleep, blood pressure, today's
  doses and coming up. `ng/app/home/summary.ts` works out what they show.
- Each block loads, fails and retries with the collection it reads, so one failure leaves
  the others usable. Everything follows `Clock`, so an open tab moves on at midnight.
- The weight trend covers the last 12 weeks and needs two weights. Sleep is added up by the
  local day it was logged, and the average counts only nights with an entry.
- Blood pressure bands follow ACC/AHA: normal below 120 and 80, elevated at 120 to 129 with
  below 80, high above that. The app gives no advice.
- Ticks follow the dose day described under [Angular meds](#angular-meds). A failed save
  resets the box.
- A repeating appointment is shown once, at its next date.

## Angular readings

- Track lists readings and symptoms together, newest first, with a metric filter and a
  search over every entry. It shows 20 at a time.
- `ng/app/readings/validate.ts` holds the accepted range of each metric. Times in the
  future are rejected. The database only checks that a value is positive.
- One form logs and edits. It keeps its values when a save fails. An edit sends a time only
  when the time was changed. Rows cannot be edited or deleted while the form saves.
- Deleting asks for confirmation in the row. A failed delete keeps the entry, and a
  successful one is announced and moves focus to the list.
- Symptoms stay on the device, also for an account. Readings and symptoms fail apart: the
  form offers only the types that can be saved, and is hidden when there are none.

## Angular plan

- A repeating appointment is one row. `ng/app/data/recurrence.ts` works out its dates within
  a range, because a series has no end. Each date is counted from the first one: the 31st
  falls on the last day of a shorter month, and 29 February on the 28th in other years.
- Editing, cancelling and deleting apply to the whole series, past dates included.
- Cancelling keeps the row with the status `cancelled`. It leaves the calendar and the
  coming-up list but stays in the day panel, where it can be restored or deleted.
- Appointments can be booked on past days. A failed save keeps the values in the form.
- The calendar is one tab stop. Arrow keys move by day and week, Page Up and Page Down by month.

## Angular meds

- `ng/app/data/doses.ts` decides which day a tick is for. For 4 hours after its time, a dose
  that crossed midnight belongs to the day before. A dose due within 10 minutes after
  midnight can be ticked for the next day. Home and the reminders use the same rule.
- Guest medications also hold the days taken and an optional pill count. A tick and its pill
  are one save, and unticking gives a pill back only if that tick took one. A new count
  settles earlier ticks.
- `takenToday` is kept in step for the React app. An edit never makes an old tick look current.
- The server has no columns for days taken or pill counts, so neither is sent there. With an
  account the week, the pill count and the refill warning say they are not available yet.
- The week is the last 7 days. Doses due before a medication was added are not counted, and
  today's open doses are due, not missed.
- Reminders arrive only while the app is open: on time or 10 minutes early, and once more
  after 30 minutes if the dose is not ticked. "Refill soon", at 10 pills or fewer, is shown
  on the screen only. All four switches belong to the browser, not the account.

## Angular visits

- `/visits` opens today's visit or else the next one. `/visits/:id/:day` opens one date of an
  appointment, past dates too, and Plan links to it. `ng/app/visits/visit.ts` decides both.
- The page looks back to the latest earlier visit to the same doctor name that was not
  cancelled, or 3 months without one. A past visit looks back from its own start.
- Questions and notes belong to one date of an appointment. They stay in the browser, also
  for an account, and are deleted with the appointment.
- A follow-up date books an appointment in Plan, and changing the date moves it. The notes are
  saved first, so they survive a failed booking.
- The PDF holds the readings, symptoms, current medication and questions, but not the notes
  made after the visit. `summary.ts` works out the text, and `summary-pdf.ts` draws it with
  jsPDF, which loads on the first download. Nothing is sent anywhere.
- No PDF is made while data is loading or could not be loaded. Its fonts cover Western
  European letters; anything else becomes `?`, and the page says so.

## Angular routines

- A routine asks for one reading of weight, blood pressure, sleep or heart rate on a local
  day: every day, weekdays or once a week. `ng/app/data/routines.ts` works out what is due.
- One reading clears one routine of its metric for that day, whatever its time.
- The week runs from Monday to Sunday. Days before a routine was made, or before its metric
  or days last changed, are not counted as missed.
- Home shows the routines still due, and nothing while the readings load or have failed.

## Angular sign-in

- `/sign-in` signs in, creates an account and signs out. It opens Home afterwards, unless
  the visitor has gone to another screen meanwhile.
- The account changes before the request itself ends, and `App` then creates the screen
  again. Code that runs after the request must not rely on the form still being there.
- A new account needs its email confirmed only when Supabase answers without a session. The
  message is then the same for an address that already has an account. With confirmation
  turned off in Supabase, a known address is refused openly.
- `Auth` turns outages and unexpected failures into plain messages. Other messages, such as
  a wrong password, come from Supabase unchanged.
- Without Supabase settings the page explains that and offers guest entry. Guest entries
  are not moved to an account.
- Browser tests use a separate build with an invented Supabase address and answer its
  requests themselves. Nothing here has run against a real project yet.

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

`npm test` covers the Angular routes, Home, readings, Plan, Meds, Visits, Routines and data services, mapping, record submission, account isolation and the lint toolchain.
Playwright covers guest journeys and axe scans in guest-only builds of both apps, navigation and themes in the Angular app, and the layout of both apps. The
[README](../README.md#checks) lists the commands and their limits. Live authentication,
row level security and deployment are not tested.
