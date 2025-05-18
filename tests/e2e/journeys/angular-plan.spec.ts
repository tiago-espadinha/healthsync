import { expect, test } from '@playwright/test';
import { ANGULAR_URL, watchOutsideRequests } from '../app.ts';

test('a guest books, changes, cancels and deletes a repeating appointment by keyboard', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2025-01-31T08:00:00'));
  const outside = watchOutsideRequests(page);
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
  await page.getByRole('radio', { name: 'Every date, past ones included' }).check();
  await page.getByLabel('Time').fill('10:15');
  await page.keyboard.press('Enter');
  await expect(button(/^Edit Dental at 10:15/)).toBeFocused();
  await expect(button('Friday 28 February 2025, Dental at 10:15')).toBeVisible();

  await press(/^Cancel Dental/);
  await expect(button(/^Keep Dental/)).toBeFocused();
  await press(/^Every date: cancel Dental/);
  await expect(page.getByText('Appointment cancelled.')).toBeVisible();
  await expect(button('Friday 28 February 2025, Dental at 10:15')).toHaveCount(0);
  await expect(comingUp).toContainText('Nothing planned.');

  await reopen();
  await press(/^Restore Dental/);
  await expect(comingUp).toContainText('10:15');
  // Neither half of a double click on "Every date" restores it.
  await button(/^Cancel Dental/).click();
  await button(/^Every date: cancel Dental/).dblclick();
  await expect(day).toContainText('Cancelled.');
  await press(/^Delete Dental/);
  await press(/^Yes, delete Dental/);
  await expect(day).toContainText('Nothing booked. A free day.');

  await reopen();
  await expect(day).toContainText('Nothing booked. A free day.');
  expect(outside).toEqual([]);
});

test('a guest names an appointment, notes what to bring and takes both away again', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2025-01-31T08:00:00'));
  const day = page.getByRole('region', { name: /^\d+/ });
  const comingUp = page.getByRole('region', { name: 'Coming up' });
  const reopen = async () => {
    await page.reload();
    await page.getByRole('button', { name: 'Continue without account' }).click();
  };

  await page.goto(`${ANGULAR_URL}/plan`);
  await page.getByRole('button', { name: 'Continue without account' }).click();
  await page.getByRole('button', { name: 'Book on this day' }).click();
  await page.getByLabel('Title, optional').fill('Eye test');
  await page.getByLabel('Doctor').fill('Dr. Example');
  await page.getByLabel('Time').fill('09:30');
  await page.getByLabel('Note, optional').fill('Bring current glasses');
  await page.getByRole('button', { name: 'Book appointment' }).click();
  await expect(page.getByText('Appointment booked.')).toBeVisible();

  await reopen();
  await expect(day).toContainText('09:30 Eye test');
  await expect(day).toContainText('Bring current glasses');
  await expect(comingUp).toContainText('Eye test, Dr. Example');
  await page.getByRole('button', { name: /^Edit Eye test/ }).click();
  await page.getByLabel('Title, optional').fill('Sight test');
  await page.getByRole('button', { name: 'Save changes' }).click();

  await reopen();
  await expect(day).toContainText('09:30 Sight test');
  await expect(day).toContainText('Bring current glasses');
  await page.getByRole('button', { name: /^Edit Sight test/ }).click();
  await page.getByLabel('Title, optional').fill('');
  await page.getByLabel('Note, optional').fill('');
  await page.getByRole('button', { name: 'Save changes' }).click();

  await reopen();
  await expect(day).toContainText('09:30 General');
  await expect(day).not.toContainText('Bring current glasses');
});

test.describe('with a 12-hour clock', () => {
  test.use({ locale: 'en-US' });

  // At these widths the form shares a row with the day panel, so it is as narrow as on a phone.
  for (const width of [768, 800]) {
    test(`the time is not cut off in the edit form at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${ANGULAR_URL}/plan`);
      await page.getByRole('button', { name: 'Continue without account' }).click();
      await page.getByRole('button', { name: 'Book on this day' }).click();
      await page.getByLabel('Doctor').fill('Dr. Example');
      await page.getByLabel('Time').fill('22:48');
      await page.getByRole('button', { name: 'Book appointment' }).click();
      await page.getByRole('button', { name: /^Edit / }).click();
      const missing = await page.getByLabel('Time').evaluate((field) => {
        const copy = field.cloneNode() as HTMLInputElement;
        // The page's `max-width: 100%` would cap the copy at the column it is measured against.
        Object.assign(copy.style, { width: 'max-content', maxWidth: 'none' });
        field.after(copy);
        const needed = copy.getBoundingClientRect().width;
        copy.remove();
        return needed - field.getBoundingClientRect().width;
      });
      expect(missing).toBeLessThanOrEqual(0);
    });
  }
});
