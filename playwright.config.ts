import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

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
  webServer: {
    // A separate output folder keeps this guest-only build out of dist/.
    command: `npx vite build --outDir dist-e2e && npx vite preview --outDir dist-e2e --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    // Browser tests never talk to a real Supabase project, even with a local .env.
    env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' },
    reuseExistingServer: false,
  },
});
