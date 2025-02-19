import type { Page } from '@playwright/test';

/** The Angular app, served next to the React one until it replaces it. */
export const ANGULAR_URL = 'http://localhost:4174';

/** The Angular app with accounts. Its server does not exist: `account.ts` answers for it. */
export const ACCOUNTS_URL = 'http://localhost:4175';
export const SUPABASE_URL = 'http://supabase.test';

/** Every address of the Angular app with the heading it shows. */
export const ANGULAR_SCREENS = [
  ['/', 'Home'],
  ['/track', 'Track'],
  ['/plan', 'Plan'],
  ['/meds', 'Meds'],
  ['/visits', 'Visits'],
  ['/routines', 'Routines'],
  ['/trends', 'Trends'],
  ['/care', 'Care'],
  ['/account', 'Account'],
  ['/sign-in', 'Sign in'],
  ['/nope', 'Page not found'],
] as const;

/** Shown without asking for guest mode. */
export const ANGULAR_OPEN: readonly string[] = ['/sign-in', '/nope'];

export const SCREENS = [
  'Dashboard',
  'Health Metrics',
  'Appointments',
  'Medication',
  'Symptoms',
  'Doctors',
  'Insights',
] as const;

export async function continueAsGuest(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue without account (local only)' }).click();
}

export async function openScreen(page: Page, screen: (typeof SCREENS)[number]) {
  // Sidebar names start with an icon; only one of the two navigations is visible.
  await page.getByRole('button', { name: new RegExp(`^(\\S+ )?${screen}$`) }).click();
}

/** Collects requests to other origins, which would mean guest data could be leaving the browser.
    Only the React app loads its font from Google. */
export function watchOutsideRequests(page: Page, appUrl: string): string[] {
  const outside: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!url.protocol.startsWith('http') || url.origin === new URL(appUrl).origin) return;
    if (appUrl === ANGULAR_URL || !/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) outside.push(url.href);
  });
  return outside;
}
