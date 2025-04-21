import type { Page } from '@playwright/test';

/** The guest-only build. */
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

/** Collects requests to other origins, which would mean guest data could be leaving the browser. */
export function watchOutsideRequests(page: Page): string[] {
  const outside: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== new URL(ANGULAR_URL).origin) outside.push(url.href);
  });
  return outside;
}
