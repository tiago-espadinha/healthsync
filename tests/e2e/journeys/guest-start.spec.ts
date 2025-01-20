import { expect, test } from '@playwright/test';
import { continueAsGuest, openScreen } from '../app.ts';

test('a guest logs a reading and ticks a dose that stay in this browser', async ({ page, baseURL }) => {
  const outside: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== new URL(baseURL!).origin) outside.push(url.href);
  });

  await continueAsGuest(page);

  await openScreen(page, 'Health Metrics');
  await page.getByLabel(/^Heart Rate \(/).fill('72');
  await page.getByRole('button', { name: 'Add Record' }).click();
  await expect(page.getByRole('status')).toHaveText('Record saved.');

  await openScreen(page, 'Medication');
  await page.getByPlaceholder('Medication Name').fill('Vitamin D');
  await page.getByLabel('Time to take').fill('08:00');
  await page.getByRole('button', { name: 'Add Medication' }).click();
  await page.getByRole('button', { name: 'Mark Vitamin D as taken' }).click();
  await expect(page.getByText('1 of 1 taken')).toBeVisible();

  await page.reload();
  await continueAsGuest(page);

  await openScreen(page, 'Medication');
  await expect(page.getByRole('button', { name: 'Mark Vitamin D as not taken' })).toBeVisible();
  await openScreen(page, 'Health Metrics');
  await expect(page.getByRole('button', { name: 'Add Record' })).toBeVisible();
  await expect(page.getByText('72 bpm')).toBeVisible();

  // Outside requests would mean guest data could be leaving the browser.
  expect(outside.filter((url) => !/fonts\.(googleapis|gstatic)\.com/.test(url))).toEqual([]);
});
