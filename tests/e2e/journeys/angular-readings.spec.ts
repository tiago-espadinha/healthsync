import { expect, test } from '@playwright/test';
import { ANGULAR_URL, watchOutsideRequests } from '../app.ts';

test('a guest logs a reading in the Angular app and finds it after a reload', async ({ page }) => {
  const outside = watchOutsideRequests(page, ANGULAR_URL);
  const enter = page.getByRole('button', { name: 'Continue without account' });
  const readings = page.getByRole('main').getByRole('listitem');

  await page.goto(`${ANGULAR_URL}/track`);
  await enter.click();
  await page.getByLabel('Heart Rate (BPM)').fill('72');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(page.getByText('Reading saved.')).toBeVisible();

  await page.reload();
  await enter.click();
  await expect(readings).toHaveCount(1);
  await expect(readings).toContainText('72 BPM');
  await expect(page.getByRole('img', { name: /1 reading in the last 7 days\. Latest 72 BPM/ })).toBeVisible();

  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `sideways overflow at ${width}px`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `screenshots/angular-readings-${width}.png`, fullPage: true });
  }

  expect(outside).toEqual([]);
});
