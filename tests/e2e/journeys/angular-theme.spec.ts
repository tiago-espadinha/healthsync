import { expect, test, type Page } from '@playwright/test';
import { ANGULAR_URL } from '../app.ts';

const LIGHT = 'rgb(255, 255, 255)';
const DARK = 'rgb(17, 17, 17)';

const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const theme = (page: Page, name: string) => page.getByRole('group', { name: 'Theme' }).getByRole('radio', { name });

test('System follows a live change of the device setting', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(ANGULAR_URL);
  await expect(theme(page, 'System')).toBeChecked();
  expect(await background(page)).toBe(LIGHT);
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await background(page)).toBe(DARK);
});

test('the keyboard changes the theme, which overrides the device and survives a reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(ANGULAR_URL);
  await page.getByRole('navigation', { name: 'Account' }).getByRole('link', { name: 'Sign in' }).focus();
  await page.keyboard.press('Tab');
  await expect(theme(page, 'System')).toBeFocused();

  await page.keyboard.press('ArrowLeft');
  await expect(theme(page, 'Dark')).toBeFocused();
  await expect(theme(page, 'Dark')).toBeChecked();
  expect(await background(page)).toBe(DARK);
  await page.reload();
  await expect(theme(page, 'Dark')).toBeChecked();
  expect(await background(page)).toBe(DARK);

  await theme(page, 'Light').check();
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await background(page)).toBe(LIGHT);
  await theme(page, 'System').check();
  expect(await background(page)).toBe(DARK);
});

for (const [stored, device, expected] of [['dark', 'light', DARK], ['light', 'dark', LIGHT]] as const) {
  test(`a stored ${stored} theme is painted before the app arrives`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: device });
    await page.addInitScript((value) => localStorage.setItem('healthsync_color_scheme', value), stored);
    // The stylesheet blocks the first paint, so only the app's scripts are held back.
    await page.route(/(?<!theme-init)\.js$/, (route) => route.abort());
    await page.goto(ANGULAR_URL);
    await expect(page.locator('hs-root')).toBeEmpty();
    expect(await background(page)).toBe(expected);
  });
}
