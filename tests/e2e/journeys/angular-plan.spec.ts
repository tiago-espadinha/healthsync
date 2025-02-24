import { expect, test } from '@playwright/test';
import { ANGULAR_URL, watchOutsideRequests } from '../app.ts';

test('a guest books, changes, cancels and deletes a repeating appointment by keyboard', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2025-01-31T08:00:00'));
  const outside = watchOutsideRequests(page, ANGULAR_URL);
  const button = (name: string | RegExp) => page.getByRole('button', { name });
  const day = page.getByRole('region', { name: /^\d+/ });
  const comingUp = page.getByRole('region', { name: 'Coming up' });
  const press = async (name: string | RegExp) => {
    await button(name).focus();
    await page.keyboard.press('Enter');
  };
  const reopen = async () => {
    await page.reload();
    await press('Continue without account');
  };

  await page.goto(`${ANGULAR_URL}/plan`);
  await press('Continue without account');
  await expect(day).toContainText('Nothing booked. A free day.');

  await press('Book on this day');
  await expect(page.getByRole('heading', { name: 'Book an appointment' })).toBeFocused();
  await press('Book appointment');
  await expect(page.getByText('Enter the name of the doctor.')).toBeVisible();
  await expect(page.getByLabel('Doctor')).toBeFocused();
  await page.keyboard.type('Dr. Example');
  await page.getByLabel('Type').selectOption('Dental');
  await page.getByLabel('Repeats').selectOption('Every month');
  await expect(page.getByLabel('First date')).toHaveValue('2025-01-31');
  await page.getByLabel('Time').fill('09:30');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Appointment booked.')).toBeVisible();

  await reopen();
  await expect(comingUp.getByRole('listitem')).toHaveCount(1);
  await button(/^Friday 31 January 2025/).focus();
  await page.keyboard.press('PageDown');
  await expect(button('Friday 28 February 2025, Dental at 09:30')).toBeFocused();

  await press(/^Edit Dental/);
  await page.getByLabel('Time').fill('10:15');
  await page.keyboard.press('Enter');
  await expect(button(/^Edit Dental at 10:15/)).toBeFocused();
  await expect(button('Friday 28 February 2025, Dental at 10:15')).toBeVisible();

  await press(/^Cancel Dental/);
  await expect(button(/^Keep Dental/)).toBeFocused();
  await press(/^Yes, cancel Dental/);
  await expect(page.getByText('Appointment cancelled.')).toBeVisible();
  await expect(button('Friday 28 February 2025, Dental at 10:15')).toHaveCount(0);
  await expect(comingUp).toContainText('Nothing planned.');

  await reopen();
  await press(/^Restore Dental/);
  await expect(comingUp).toContainText('10:15');
  // Neither half of a double click on "Yes, cancel" restores it.
  await button(/^Cancel Dental/).click();
  await button(/^Yes, cancel Dental/).dblclick();
  await expect(day).toContainText('Cancelled.');
  await press(/^Delete Dental/);
  await press(/^Yes, delete Dental/);
  await expect(day).toContainText('Nothing booked. A free day.');

  await reopen();
  await expect(day).toContainText('Nothing booked. A free day.');
  expect(outside).toEqual([]);
});
