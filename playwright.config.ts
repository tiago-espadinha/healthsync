import { defineConfig, devices } from '@playwright/test';
import { ACCOUNTS_URL, ANGULAR_URL, SUPABASE_URL } from './tests/e2e/app.ts';

// Browser tests never talk to a real Supabase project, even with a local .env.
const guestOnly = { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' };
const fakeAccounts = { VITE_SUPABASE_URL: SUPABASE_URL, VITE_SUPABASE_ANON_KEY: 'not-a-real-key' };

/** Vite refuses a second preview of one project; these share no folder or port. */
const angular = (folder: string, url: string, env: Record<string, string>) => ({
  command: `node scripts/ng.mjs build --output-path ${folder} && npx vite preview --outDir ${folder}/browser --port ${new URL(url).port} --strictPort --bypass-lock`,
  url,
  env,
  reuseExistingServer: false,
  // Each server builds the app first, which takes over the default 60 s on a busy machine.
  timeout: 300_000,
});

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    trace: 'retain-on-failure',
  },
  projects: [
    // One test scans and captures up to six states at four widths, so it needs more than 30 s when busy.
    { name: 'a11y', testMatch: 'a11y.spec.ts', timeout: 90_000 },
    { name: 'e2e', testMatch: 'layout.spec.ts' },
    { name: 'journeys', testDir: 'tests/e2e/journeys' },
  ],
  // Separate output folders keep these builds out of dist-ng/.
  webServer: [
    angular('dist-e2e-ng', ANGULAR_URL, guestOnly),
    angular('dist-e2e-ng-accounts', ACCOUNTS_URL, fakeAccounts),
  ],
});
