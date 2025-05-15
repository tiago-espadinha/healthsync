# Changelog

## Unreleased

- An appointment can carry an optional title, shown in place of its type, and a note shown under
  its day in Plan. An existing database needs `202505140001_add_appointment_title.sql` before
  this version is deployed.
- A reading can carry an optional note, shown in its row and found by the search. An existing
  database needs `202612290002_add_reading_notes.sql` before this version is deployed.
- The app can be hosted on Vercel, with security headers, and CI runs the checks on GitHub.
- After signing in, Home offers to move entries made in the browser to the account. A failed
  import keeps them all and can be tried again without adding anything twice.
- With an account, symptoms, doctors, visit notes, routines, targets, checkups and the emergency
  card are now stored in Supabase and follow you to other devices. What was kept in the browser
  for an account is no longer shown until it is imported.
- Pill counts, refills, the dose week and the share of doses taken now work with an account.
- Removed the React app; `npm run dev` and `npm run build` now run the Angular app. Data saved
  in the browser still loads. The general PDF report is replaced by the summary for a visit.
- Accounts with a long history now load every reading; the server's row limit could cut off
  the oldest ones.
- Long appointment and medication lists of an account now load in full, for the same reason.
- Two open tabs of the Angular app no longer overwrite each other's entries on the device,
  and each shows what the other saved.
- Added sign-in, sign-up and sign-out to the Angular app, with a check-your-email step and
  an explanation when the app is built without accounts.
- Medication reminders now show the app icon; they pointed at a missing file.
- Gave the Angular app its new look: bold colour blocks, pill navigation with a bottom bar
  on phones, a "New entry" link, and light and dark themes that follow the device or a
  choice remembered in the browser.
- Added the Home, Plan, Meds, Visits, Routines, Trends and Care screens to the Angular app.
- Gave every screen of the Angular app its own URL, with links, working back and forward,
  and a not-found page. The account page is a placeholder.
- Added the first Angular screen: a guest can log, list and delete readings and see a
  7-day chart with a text summary.
- Added an Angular workspace next to the React app, sharing its data code; the minimum
  Node version is now 22.22.3.
- Added browser tests: a guest journey, axe scans in both themes and layout screenshots.
- Named the appointment and medication date, time, type and status controls for screen
  readers, and raised the contrast of the calendar's current day, the active mobile
  navigation item and the skip link.
- Fixed the unreadable active and hovered sidebar items in light mode.
- Isolated data and forms between guest and signed-in accounts; late responses from a
  previous account are ignored.
- Health records are saved before the form clears, with retry feedback, duplicate
  submission protection and validation of both blood-pressure values.
- PDF generation loads on demand with pending and error states.
- Incomplete or malformed Supabase settings disable sign-in but keep guest access.
- Updated vulnerable dependencies, with scoped minimatch overrides for the lint tools.
- Added record submission, account isolation and lint-toolchain tests.
- Added the MIT license and third-party notices; replaced the starter SVGs.
- Restored lint and TypeScript validation without weakening their rules.
- Split context providers from reusable hooks; initialized offline authentication
  loading correctly and ignored obsolete health-record sync responses.
- Fixed symptom selection state typing and removed unused declarations/imports.
- Completed Supabase schema metadata while retaining strict query validation.
- Preserved appointment recurrence through service/database mapping and added an
  unapplied migration for existing databases.
- Repaired inconsistent optional-dependency lock entries for clean installation.
- Added typecheck/test commands, four mapping regressions and compile-only query contracts.
