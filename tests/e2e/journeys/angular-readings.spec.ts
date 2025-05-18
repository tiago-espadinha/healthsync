import { expect, test, type Page } from '@playwright/test';
import { ANGULAR_URL, watchOutsideRequests } from '../app.ts';

test('a guest logs, corrects and deletes entries, and finds them after a reload', async ({ page }) => {
  const outside = watchOutsideRequests(page);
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

test('a note on a reading is kept, searched, changed and cleared', async ({ page }) => {
  const main = page.getByRole('main');
  const entry = main.getByRole('listitem');
  const reopen = async () => {
    await page.reload();
    await page.getByRole('button', { name: 'Continue without account' }).click();
  };
  const change = async (note: string) => {
    await entry.getByRole('button', { name: /^Edit/ }).click();
    await page.getByLabel('Note, optional').fill(note);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('button', { name: 'Save reading' })).toBeVisible();
    await reopen();
  };

  await page.goto(`${ANGULAR_URL}/track`);
  await page.getByRole('button', { name: 'Continue without account' }).click();
  await page.getByLabel('Value in kg').fill('72');
  await page.getByLabel('Note, optional').fill('After\nbreakfast');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(page.getByText('Reading saved.')).toBeVisible();

  await reopen();
  await page.getByLabel('Search').fill('after breakfast');
  await expect(entry).toContainText('After breakfast');
  await change('New scale');
  await expect(entry).toContainText('New scale');
  await change('');
  await expect(entry).toContainText('72 kg');
  await expect(entry).not.toContainText('New scale');
});

test('two open tabs keep and show each other\'s entries', async ({ context }) => {
  const open = async () => {
    const page = await context.newPage();
    await page.goto(`${ANGULAR_URL}/track`);
    await page.getByRole('button', { name: 'Continue without account' }).click();
    return page;
  };
  const log = async (page: Page, value: string) => {
    await page.getByLabel('Value in kg').fill(value);
    await page.keyboard.press('Enter');
    await expect(page.getByText('Reading saved.')).toBeVisible();
  };
  const first = await open();
  const second = await open();
  const entries = (page: Page) => page.getByRole('main').getByRole('listitem');

  await log(second, '71');
  await expect(entries(first)).toContainText(['71 kg']);
  await log(first, '72');
  await expect(entries(second)).toContainText(['72 kg', '71 kg']);

  await entries(first).nth(1).getByRole('button', { name: /^Edit/ }).click();
  await entries(second).nth(1).getByRole('button', { name: /^Delete/ }).click();
  await entries(second).nth(1).getByRole('button', { name: /^Yes, delete/ }).click();
  await expect(entries(first)).toHaveCount(1);
  await first.getByLabel('Value in kg').fill('70');
  await first.getByRole('button', { name: 'Save changes' }).click();
  await expect(first.getByText('this entry was deleted in another tab')).toBeVisible();
  await expect(first.getByLabel('Value in kg')).toHaveValue('70');
  for (const width of [375, 768, 1280]) {
    await first.setViewportSize({ width, height: 800 });
    await first.screenshot({ path: `screenshots/angular-deleted-elsewhere-${width}.png`, fullPage: true });
  }

  await first.reload();
  await first.getByRole('button', { name: 'Continue without account' }).click();
  await expect(entries(first)).toContainText(['72 kg']);
  await expect(entries(first)).toHaveCount(1);
});

test.describe('with a 12-hour clock', () => {
  test.use({ locale: 'en-US' });

  // At these widths the form shares a row with the list, so it is as narrow as on a phone.
  for (const width of [920, 960, 1008]) {
    test(`the time is not cut off in the reading form at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${ANGULAR_URL}/track`);
      await page.getByRole('button', { name: 'Continue without account' }).click();
      await page.getByLabel('Time').fill('22:48');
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
