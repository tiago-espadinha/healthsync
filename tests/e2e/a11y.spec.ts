import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { ANGULAR_SCREENS, ANGULAR_URL, continueAsGuest, openScreen, SCREENS } from './app.ts';
import { seedGuestData } from './sample-data.ts';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function scan(page: Page, testInfo: TestInfo, name: string) {
  // Colors read during the page fade-in are blends, not what the user sees.
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
    .map((animation) => animation.finished)));
  const { violations, incomplete } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  await testInfo.attach(name, { body: JSON.stringify(violations, null, 2), contentType: 'application/json' });
  // axe cannot judge text over gradients or translucent layers; keep the count visible.
  const unchecked = incomplete.find((result) => result.id === 'color-contrast')?.nodes.length ?? 0;
  testInfo.annotations.push({ type: 'contrast not checked', description: `${name}: ${unchecked}` });
  return violations.map((v) => `${name}: ${v.impact} ${v.id} (${v.nodes.length}) ${v.nodes[0].target.join(' ')}`);
}

const RUNS = [375, 1280].flatMap((width) => (['light', 'dark'] as const).map((theme) => ({ width, theme })));

for (const { width, theme } of RUNS) {
  test(`axe reports no violations in ${theme} mode at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 800 });
    await page.addInitScript((value) => localStorage.setItem('healthsync_theme', value), theme);
    await seedGuestData(page);
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const found = await scan(page, testInfo, 'Sign in');

    await continueAsGuest(page);
    for (const screen of SCREENS) {
      await openScreen(page, screen);
      found.push(...(await scan(page, testInfo, screen)));
    }

    expect(found).toEqual([]);
  });
}

for (const { width, theme } of RUNS) {
  test(`axe reports no violations in the Angular app in ${theme} mode at ${width}px`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.setViewportSize({ width, height: 800 });
    await seedGuestData(page);
    await page.goto(`${ANGULAR_URL}/track`);
    const found = await scan(page, testInfo, 'Angular start');

    await page.getByRole('button', { name: 'Continue without account' }).click();
    await expect(page.getByRole('img', { name: /^Heart Rate: 1 reading/ })).toBeVisible();
    found.push(...(await scan(page, testInfo, 'Angular readings')));

    for (const [path, heading] of ANGULAR_SCREENS) {
      if (path === '/track') continue;
      await page.goto(ANGULAR_URL + path);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      const enter = page.getByRole('button', { name: 'Continue without account' });
      if (await enter.isVisible()) await enter.click();
      found.push(...(await scan(page, testInfo, `Angular ${path}`)));
    }
    expect(found).toEqual([]);
  });
}
