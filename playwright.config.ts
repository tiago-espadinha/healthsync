import { defineConfig, devices } from '@playwright/test';
import { ACCOUNTS_URL, ANGULAR_URL, SUPABASE_URL } from './tests/e2e/app.ts';

const PORT = 4173;

// Browser tests never talk to a real Supabase project, even with a local .env.
const guestOnly = { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' };
const fakeAccounts = { VITE_SUPABASE_URL: SUPABASE_URL, VITE_SUPABASE_ANON_KEY: 'not-a-real-key' };

/** Vite refuses a second preview of one project; these share no folder or port. */
const angular = (folder: string, url: string, env: Record<string, string>) => ({
  command: `node scripts/ng.mjs build --output-path ${folder} && npx vite preview --outDir ${folder}/browser --port ${new URL(url).port} --strictPort --bypass-lock`,
  url,
  env,
  reuseExistingServer: false,
});

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'a11y', testMatch: 'a11y.spec.ts' },
    { name: 'e2e', testMatch: 'layout.spec.ts' },
    { name: 'journeys', testDir: 'tests/e2e/journeys' },
  ],
  // Separate output folders keep these builds out of dist/ and dist-ng/.
  webServer: [
    {
      command: `npx vite build --outDir dist-e2e && npx vite preview --outDir dist-e2e --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}`,
      env: guestOnly,
      reuseExistingServer: false,
    },
    angular('dist-e2e-ng', ANGULAR_URL, guestOnly),
    angular('dist-e2e-ng-accounts', ACCOUNTS_URL, fakeAccounts),
  ],
});
