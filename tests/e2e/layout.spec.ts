import { expect, test, type Page } from '@playwright/test';
import { continueAsGuest, openScreen, SCREENS } from './app.ts';
import { seedGuestData } from './sample-data.ts';

/** Controls still cut off, by screen; every other screen must fit. */
const KNOWN_CLIPPED: Record<string, number> = {
  'Dashboard at 375px': 1,
  'Appointments at 375px': 12,
};

/** Screenshots for design review; the folder is not committed. */
async function capture(page: Page, width: number, name: string) {
  const file = `${name.toLowerCase().replaceAll(' ', '-')}-${width}.png`;
  await page.screenshot({ path: `screenshots/${file}`, fullPage: true, animations: 'disabled' });
  // The page hides sideways overflow, so look for controls pushed out of view.
  // The mobile navigation scrolls sideways on purpose.
  const clipped = await page.evaluate(() =>
    [...document.querySelectorAll('input, select, textarea, button')]
      .filter((el) => !el.closest('.mobile-nav') && el.getClientRects().length > 0)
      .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1).length);
  const where = `${name} at ${width}px`;
  expect.soft(clipped, `controls cut off on ${where}`).toBe(KNOWN_CLIPPED[where] ?? 0);
}

for (const width of [375, 768, 1280]) {
  test(`every screen is captured and checked at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await seedGuestData(page);
    await page.goto('/');
    await capture(page, width, 'Sign in');

    await continueAsGuest(page);
    for (const screen of SCREENS) {
      await openScreen(page, screen);
      await capture(page, width, screen);
    }
  });
}
