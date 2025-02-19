import { expect, test } from '@playwright/test';
import { ACCOUNT, stubAccount } from '../account.ts';
import { ACCOUNTS_URL, ANGULAR_URL } from '../app.ts';
import { seedGuestData } from '../sample-data.ts';

test('signing in by keyboard hides guest entries, survives a reload and ends with signing out', async ({ page }) => {
  await stubAccount(page);
  await seedGuestData(page);
  await page.goto(`${ACCOUNTS_URL}/track`);
  await page.getByRole('button', { name: 'Continue without account' }).click();
  const entries = page.getByRole('main').getByRole('listitem');
  await expect(entries).toHaveCount(3);

  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Email').focus();
  await page.keyboard.type(ACCOUNT.email);
  await page.keyboard.press('Tab');
  await page.keyboard.type('wrong');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Invalid login credentials');
  await expect(page.getByLabel('Email')).toHaveValue(ACCOUNT.email);

  await page.getByLabel('Password').fill(ACCOUNT.password);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeFocused();
  await expect(page).toHaveURL(`${ACCOUNTS_URL}/`);

  await page.getByRole('link', { name: 'Track', exact: true }).click();
  await expect(page.getByText('No entries yet.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('No entries yet.')).toBeVisible();

  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to your account' })).toBeFocused();
  await page.getByRole('link', { name: 'Track', exact: true }).click();
  await page.getByRole('button', { name: 'Continue without account' }).click();
  await expect(entries).toHaveCount(3);
});

test('a guest-only build explains itself and leads to Home', async ({ page }) => {
  await page.goto(`${ANGULAR_URL}/sign-in`);
  await expect(page.getByRole('heading', { name: 'Sign-in is not available' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue without account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeFocused();
});
