import { expect, test } from '@playwright/test';
import { ANGULAR_URL, watchOutsideRequests } from '../app.ts';

test('a guest adds a routine, clears it by logging its reading, and deletes it by keyboard', async ({ page }) => {
  // A Wednesday.
  await page.clock.setFixedTime(new Date('2025-01-15T10:00:00'));
  const outside = watchOutsideRequests(page, ANGULAR_URL);
  const press = async (name: string | RegExp, role: 'button' | 'link' = 'button') => {
    await page.getByRole(role, { name }).focus();
    await page.keyboard.press('Enter');
  };
  const today = page.getByRole('region', { name: 'Routines today' });
  const week = page.getByRole('region', { name: 'This week' });
  const due = page.getByRole('region', { name: 'Routines due' });
  const home = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home', exact: true });

  await page.goto(`${ANGULAR_URL}/routines`);
  await press('Continue without account');
  await expect(today).toContainText('No routine added yet.');

  await page.getByLabel('What to log').selectOption('Weight');
  await press('Add routine');
  await expect(page.getByText('Routine added.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your routines' })).toBeFocused();
  await expect(today).toContainText('0 of 1');
  await expect(week.getByRole('img', { name: /^Weight: still due today/ })).toBeVisible();

  await home.click();
  await expect(due).toContainText('Weight');
  await press('Log reading: Weight, 08:00', 'link');
  await expect(page.getByLabel('Metric', { exact: true })).toHaveValue('weight');
  await page.getByLabel('Value in kg').fill('72.4');
  await press('Save reading');
  await expect(page.getByText('Reading saved.')).toBeVisible();
  await home.click();
  await expect(page.getByText('72.4')).toBeVisible();
  await expect(due).toHaveCount(0);

  await page.goto(`${ANGULAR_URL}/routines`);
  await press('Continue without account');
  await expect(today).toContainText('All done for today.');
  await press(/^Delete Weight/);
  await expect(page.getByRole('button', { name: 'Keep' })).toBeFocused();
  await press(/^Yes, delete/);
  await expect(page.getByText('Routine deleted.')).toBeVisible();
  await expect(today).toContainText('No routine added yet.');
  expect(outside).toEqual([]);
});
