import { expect, type Page } from '@playwright/test';
import { ACCOUNTS_URL, SUPABASE_URL } from './app.ts';

export const ACCOUNT = { email: 'person@example.test', password: 'correct-password' };

/** Answers for the Supabase project that `ACCOUNTS_URL` is built with. Every table is empty. */
export async function stubAccount(page: Page) {
  const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', email: ACCOUNT.email };
  await page.route(`${SUPABASE_URL}/**`, async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const answer = (status: number, json: unknown) =>
      route.fulfill({
        status,
        json,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': request.headers()['access-control-request-headers'] ?? '*',
          'access-control-allow-methods': '*',
          'access-control-expose-headers': 'content-range',
          'content-range': '*/0',
        },
      });
    if (request.method() === 'OPTIONS' || pathname.startsWith('/rest/')) return answer(200, []);
    if (pathname === '/auth/v1/signup') return answer(200, user);
    if (pathname === '/auth/v1/logout') return answer(200, {});
    if (pathname !== '/auth/v1/token') return answer(404, {});
    if (request.postDataJSON().password !== ACCOUNT.password) {
      return answer(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
    }
    return answer(200, {
      access_token: 'not-a-real-token',
      refresh_token: 'not-a-real-token',
      token_type: 'bearer',
      expires_in: 3600,
      user,
    });
  });
}

export async function sendForm(page: Page, button: string, password = ACCOUNT.password) {
  await page.getByRole('textbox', { name: 'Email' }).fill(ACCOUNT.email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: button, exact: true }).click();
}

export async function signIn(page: Page) {
  await page.goto(`${ACCOUNTS_URL}/sign-in`);
  await sendForm(page, 'Sign in');
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
}

/** What `/sign-in` shows, in an order in which each step can follow the one before. */
export const SIGN_IN_STEPS: { name: string; open(page: Page): Promise<void> }[] = [
  {
    name: 'form',
    async open(page) {
      await page.goto(`${ACCOUNTS_URL}/sign-in`);
      await expect(page.getByLabel('Password')).toBeVisible();
    },
  },
  {
    name: 'refused',
    async open(page) {
      await sendForm(page, 'Sign in', 'wrong');
      await expect(page.getByRole('alert')).toHaveText('Invalid login credentials');
    },
  },
  {
    name: 'field messages',
    async open(page) {
      await page.getByRole('button', { name: 'Create an account' }).click();
      await sendForm(page, 'Create account', 'short');
      await expect(page.getByText('Use at least 6 characters.')).toBeVisible();
    },
  },
  {
    name: 'check email',
    async open(page) {
      await sendForm(page, 'Create account');
      await expect(page.getByRole('heading', { name: 'Check your email' })).toBeFocused();
    },
  },
  {
    name: 'signed in',
    async open(page) {
      await page.getByRole('button', { name: 'Back to sign in' }).click();
      await sendForm(page, 'Sign in');
      await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeFocused();
      await page.goto(`${ACCOUNTS_URL}/sign-in`);
      await expect(page.getByText(ACCOUNT.email)).toBeVisible();
    },
  },
];
