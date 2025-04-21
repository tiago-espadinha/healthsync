import { expect, test } from '@playwright/test';
import { ANGULAR_URL, watchOutsideRequests } from '../app.ts';

test('a guest logs a reading and ticks a dose that stay in this browser', async ({ page }) => {
  const outside = watchOutsideRequests(page);
  const enter = page.getByRole('button', { name: 'Continue without account' });

  await page.goto(ANGULAR_URL);
  await enter.click();
  await page.getByRole('link', { name: 'New entry' }).click();
  await page.getByLabel('Metric', { exact: true }).selectOption('Heart rate');
  await page.getByLabel('Value in bpm').fill('72');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(page.getByText('Reading saved.')).toBeVisible();

  await page.getByRole('navigation').getByRole('link', { name: 'Home' }).first().click();
  await page.getByRole('link', { name: 'Add medication' }).click();
  await page.getByRole('button', { name: 'New medication' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Vitamin D');
  await page.getByLabel('Time, every day').fill('08:00');
  await page.getByRole('button', { name: 'Add medication' }).click();
  const dose = page.getByRole('checkbox', { name: /^Vitamin D/ });
  await dose.check();
  await expect(page.getByText('All taken for today.')).toBeVisible();

  await page.reload();
  await enter.click();
  await expect(dose).toBeChecked();
  await page.goto(`${ANGULAR_URL}/track`);
  await enter.click();
  await expect(page.getByRole('main').getByRole('listitem')).toContainText('72 bpm');

  expect(outside).toEqual([]);
});
