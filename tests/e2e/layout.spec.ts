import { expect, test, type Page } from '@playwright/test';
import { SIGN_IN_STEPS, stubAccount } from './account.ts';
import { ANGULAR_OPEN, ANGULAR_SCREENS, ANGULAR_URL, continueAsGuest, openScreen, SCREENS } from './app.ts';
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
    [...document.querySelectorAll('input, select, textarea, button, a')]
      .filter((el) => !el.closest('.mobile-nav') && el.getClientRects().length > 0)
      .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1).length);
  const where = `${name} at ${width}px`;
  expect.soft(clipped, `controls cut off on ${where}`).toBe(KNOWN_CLIPPED[where] ?? 0);
}

/** Also checks for sideways scrolling and small targets. */
async function captureAngular(page: Page, width: number, name: string) {
  await capture(page, width, name);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect.soft(overflow, `sideways overflow on ${name}`).toBeLessThanOrEqual(0);
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('nav a, header a, .pill, button, label:has(input)')]
      .filter((el) => el.getClientRects().length > 0 && !el.classList.contains('skip'))
      .filter((el) => el.getBoundingClientRect().height < 44 || el.getBoundingClientRect().width < 44)
      .map((el) => el.textContent));
  expect.soft(small, `targets under 44px on ${name}`).toEqual([]);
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

for (const width of [320, 375, 768, 1280]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`the Angular shell is captured and checked in ${theme} mode at ${width}px`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.setViewportSize({ width, height: 800 });
      await seedGuestData(page);
      for (const [path, name] of ANGULAR_SCREENS) {
        await page.goto(ANGULAR_URL + path);
        await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
        if (path === '/') await capture(page, width, `Angular start ${theme}`);
        const enter = page.getByRole('button', { name: 'Continue without account' });
        if (!ANGULAR_OPEN.includes(path)) {
          await enter.click();
          await expect(enter).toHaveCount(0);
        }
        await captureAngular(page, width, `Angular ${name} ${theme}`);
      }
    });

    test(`every step of signing in is captured and checked in ${theme} mode at ${width}px`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.setViewportSize({ width, height: 800 });
      await stubAccount(page);
      for (const step of SIGN_IN_STEPS) {
        await step.open(page);
        await captureAngular(page, width, `Account ${step.name} ${theme}`);
      }
    });
  }
}
