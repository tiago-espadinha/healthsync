import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { ANGULAR_URL, watchOutsideRequests } from '../app.ts';
import { seedVisits } from '../sample-data.ts';

test('a guest prepares for a visit, downloads the summary and books the follow-up by keyboard', async ({ page }) => {
  await seedVisits(page);
  const outside = watchOutsideRequests(page, ANGULAR_URL);
  const button = (name: string | RegExp) => page.getByRole('button', { name });
  const press = async (name: string | RegExp) => {
    await button(name).focus();
    await page.keyboard.press('Enter');
  };
  const region = (name: string) => page.locator('hs-topic').filter({ has: page.getByRole('heading', { name, exact: true }) });

  await page.goto(`${ANGULAR_URL}/plan`);
  await press('Continue without account');
  await press('Thursday 23 January 2025, General at 14:00');
  await page.getByRole('link', { name: /^Open visit/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`${ANGULAR_URL}/visits/next/2025-01-23`);
  await expect(page.getByRole('heading', { level: 1, name: 'Visits' })).toBeFocused();
  await expect(page.getByRole('main')).toContainText('days to go');
  await expect(region('Since your last visit')).toContainText('125/80');
  await expect(region('Symptoms you logged')).toContainText('Up to moderate, last on 11 Jan');

  await page.getByLabel('Add a question').focus();
  await page.keyboard.type('Is the dose still right, João?');
  await page.keyboard.press('Enter');
  await expect(page.getByText('1 question saved for this visit.')).toBeVisible();

  const downloading = page.waitForEvent('download');
  await press('Download summary');
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('visit-summary-2025-01-23.pdf');
  await expect(page.getByText('Summary downloaded.', { exact: true })).toBeVisible();
  await expect(button('Download summary')).toBeFocused();
  // The file is not compressed, so its text can be read as it is.
  const file = 'screenshots/visit-summary.pdf';
  await download.saveAs(file);
  const pdf = new TextDecoder('windows-1252').decode(await readFile(file));
  expect(pdf).toMatch(/^%PDF-/);
  for (const text of [
    'General, Dr. Conceição', 'Covers 3 Jan 2025 to 15 Jan 2025', '125/80', '118/76', '132/84', '73.3 kg', '7 h 12 m',
    'Headache', 'Moderate', 'Magnesium', '200 mg', '1. Is the dose still right, João?',
  ]) expect(pdf).toContain(text);

  await page.getByLabel('What the doctor said').fill('All fine');
  await page.getByLabel('Follow-up date').fill('2025-02-20');
  await press('Save visit notes');
  await expect(page.getByText('Follow-up booked for Thu 20 Feb, 14:00.')).toBeVisible();

  await page.reload();
  await press('Continue without account');
  await expect(page.getByRole('main')).toContainText('Is the dose still right, João?');
  await expect(page.getByLabel('What the doctor said')).toHaveValue('All fine');
  await expect(page.getByLabel('Follow-up date')).toHaveValue('2025-02-20');
  await page.goto(`${ANGULAR_URL}/plan`);
  await press('Continue without account');
  await press(/^Next month/);
  await expect(button('Thursday 20 February 2025, General at 14:00')).toBeVisible();
  expect(outside).toEqual([]);
});
