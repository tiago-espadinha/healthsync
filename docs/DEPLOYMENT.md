# Deployment

A static build on Vercel, with a Supabase project for sign-in and sync. `vercel.json` holds the
build settings, the rewrite that serves `index.html` for every path, and the security headers.

## Supabase

1. Create a project.
2. In the SQL editor of the new, empty project, run `supabase/schema.sql`. It already holds
   everything in `supabase/migrations/`; an existing project needs those files instead, as the
   [README](../README.md#optional-supabase-setup) describes.
3. Under Authentication, set the Site URL to the production address and keep email
   confirmation on.
4. Copy the project URL and the anon (publishable) key. The service role key is never needed
   and must not reach the app or Vercel.

## Vercel

1. Import the GitHub repository. Leave the build settings to `vercel.json`.
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for production. Both are read at build
   time, so a change needs a new deployment. Leave them out of preview deployments, which then
   run guest-only and cannot touch production data.
3. Deploy, then set the Supabase Site URL to the address Vercel gives.

Pushes to `main` deploy to production. Vercel does not wait for CI, so push `main` only after
the checks pass locally.

## Check a deployment

```sh
npm run smoke -- https://your-address --accounts
```

It checks the headers and deep links, opens every screen as a guest, saves a reading in the
test browser and downloads a PDF. It writes nothing to Supabase.

Check accounts by hand, with a throwaway address:

1. Create an account, confirm the email and sign in.
2. Add a reading, then find it on a second browser after signing in.
3. On Account, download the data, then delete the account.
4. In the Supabase dashboard, check that the user and its rows are gone, and that signing in
   with that address fails.

## Rollback

- **App:** in Vercel's deployment list, promote the previous production deployment
  (Instant Rollback). Then revert the cause in Git, or the next push brings it back.
- **Database:** there are no down migrations. Take a backup or export before a migration, and
  undo a bad one with a new migration. An app rollback does not undo schema changes.
- **Keys:** if a key other than the anon key leaks, rotate it in Supabase.

## Operations

- A free Supabase project pauses after about a week without use. Sign-in and sync fail until
  it is resumed in the dashboard; guest mode keeps working.
- There is no error tracking or analytics. Vercel and Supabase dashboards hold the logs.
- Supabase's built-in email sender has a low hourly limit, enough to try the app, not for
  real traffic.
- The content security policy allows connections to any `*.supabase.co` host. Once the
  project exists, its own host can replace the wildcard in `vercel.json`.
- CI runs on pushes to `main` and on pull requests (`.github/workflows/ci.yml`).
