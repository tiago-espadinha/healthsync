import { expect, test } from '@playwright/test';
import { ANGULAR_URL, watchOutsideRequests } from '../app.ts';

test('a guest adds, ticks, restocks, edits and deletes a medication by keyboard', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2025-01-15T21:00:00'));
  const outside = watchOutsideRequests(page, ANGULAR_URL);
  const button = (name: string | RegExp) => page.getByRole('button', { name });
  const press = async (name: string | RegExp) => {
    await button(name).focus();
    await page.keyboard.press('Enter');
  };
  const reopen = async () => {
    await page.reload();
    await press('Continue without account');
  };
  const today = page.getByRole('region', { name: 'Doses today' });
  const week = page.getByRole('region', { name: 'This week' });
  const stock = page.getByRole('region', { name: 'Schedule and stock' });
  const dose = page.getByRole('checkbox', { name: /^Magnesium/ });

  await page.goto(`${ANGULAR_URL}/meds`);
  await press('Continue without account');
  await expect(stock).toContainText('No medication added yet.');

  await press('New medication');
  await expect(page.getByRole('heading', { name: 'New medication' })).toBeFocused();
  await press('Add medication');
  await expect(page.getByText('Enter a full time.')).toBeVisible();
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
  await page.keyboard.type('Magnesium');
  await page.getByLabel('Dosage, optional').fill('200 mg');
  await page.getByLabel('Time, every day').fill('21:30');
  await page.getByLabel('Pills left, optional').fill('11');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Medication added.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Schedule and stock' })).toBeFocused();
  await expect(today).toContainText('Tonight at 21:30');
  await expect(week.getByRole('img', { name: 'Magnesium: still due today' })).toBeVisible();

  // The tick takes the 11th pill, and unticking gives it back.
  await dose.focus();
  await page.keyboard.press('Space');
  await expect(stock).toContainText('Daily 21:30, 10 left, refill soon');
  await expect(today).toContainText('All taken for today.');
  await page.keyboard.press('Space');
  await expect(stock).toContainText('11 left');
  await expect(stock).not.toContainText('refill soon');
  await page.keyboard.press('Space');
  await expect(stock).toContainText('10 left');

  await reopen();
  await expect(dose).toBeChecked();
  await expect(week.getByRole('img', { name: 'Magnesium: taken on 1 day' })).toBeVisible();

  await press(/^Edit Magnesium/);
  await page.getByLabel('Time, every day').fill('22:00');
  await page.getByLabel('Pills left, optional').fill('60');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Changes saved.')).toBeVisible();
  await expect(button(/^Edit Magnesium/)).toBeFocused();
  await expect(stock).toContainText('Daily 22:00, 60 left');
  // The new count already leaves out the pill of today.
  await dose.focus();
  await page.keyboard.press('Space');
  await expect(dose).not.toBeChecked();
  await expect(stock).toContainText('60 left');

  await press(/^Edit Magnesium/);
  await press('Delete medication');
  await expect(button('Keep')).toBeFocused();
  await press('Yes, delete');
  await expect(page.getByText('Medication deleted.')).toBeVisible();

  await reopen();
  await expect(stock).toContainText('No medication added yet.');
  expect(outside).toEqual([]);
});
