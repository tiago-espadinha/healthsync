import { expect, test } from '@playwright/test';
import { ANGULAR_URL, watchOutsideRequests } from '../app.ts';

test('a guest logs, corrects and deletes entries, and finds them after a reload', async ({ page }) => {
  const outside = watchOutsideRequests(page, ANGULAR_URL);
  const main = page.getByRole('main');
  const entries = main.getByRole('listitem');
  const reopen = async () => {
    await page.reload();
    await page.getByRole('button', { name: 'Continue without account' }).click();
  };

  await page.goto(`${ANGULAR_URL}/track`);
  await page.getByRole('button', { name: 'Continue without account' }).click();
  await expect(main.getByText('No entries yet.')).toBeVisible();
  await page.getByLabel('Value in kg').fill('720');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Enter a value between 20 and 300 kg.')).toBeVisible();
  await expect(page.getByLabel('Value in kg')).toBeFocused();
  await page.getByLabel('Value in kg').fill('72,4');
  await page.getByLabel('Date').fill('2025-02-03');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Reading saved.')).toBeVisible();

  await page.getByLabel('Metric', { exact: true }).selectOption('Symptom');
  await page.getByLabel('Symptom', { exact: true }).selectOption('Headache');
  await page.getByRole('button', { name: 'Save symptom' }).click();
  await expect(page.getByText('Symptom saved.')).toBeVisible();

  await reopen();
  await expect(entries).toHaveCount(2);
  await expect(entries.nth(1)).toContainText('72.4 kg');
  await expect(entries.nth(1)).toContainText('Mon 3 Feb 2025');

  await entries.nth(1).getByRole('button', { name: /^Edit/ }).click();
  await page.getByLabel('Value in kg').fill('71.9');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(entries.nth(1).getByRole('button', { name: /^Edit/ })).toBeFocused();

  // The first press only asks, whether the second one lands before or after the row changes.
  await entries.nth(0).getByRole('button', { name: /^Delete/ }).dblclick();
  await reopen();
  await expect(entries).toHaveCount(2);
  await entries.nth(0).getByRole('button', { name: /^Delete/ }).click();
  await entries.nth(0).getByRole('button', { name: /^Yes, delete/ }).click();
  await expect(entries).toHaveCount(1);

  await reopen();
  await expect(entries).toHaveCount(1);
  await expect(entries).toContainText('71.9 kg');

  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `sideways overflow at ${width}px`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `screenshots/angular-readings-${width}.png`, fullPage: true });
  }

  expect(outside).toEqual([]);
});
