import { defineConfig, devices } from '@playwright/test';
import { ANGULAR_URL } from './tests/e2e/app.ts';

const PORT = 4173;

// Browser tests never talk to a real Supabase project, even with a local .env.
const guestOnly = { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' };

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
  // Separate output folders keep these guest-only builds out of dist/ and dist-ng/.
  webServer: [
    {
      command: `npx vite build --outDir dist-e2e && npx vite preview --outDir dist-e2e --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}`,
      env: guestOnly,
      reuseExistingServer: false,
    },
    {
      // Vite refuses a second preview of one project; these two share no folder or port.
      command: `node scripts/ng.mjs build --output-path dist-e2e-ng && npx vite preview --outDir dist-e2e-ng/browser --port ${new URL(ANGULAR_URL).port} --strictPort --bypass-lock`,
      url: ANGULAR_URL,
      env: guestOnly,
      reuseExistingServer: false,
    },
  ],
});
