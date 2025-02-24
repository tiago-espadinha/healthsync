import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { SIGN_IN_STEPS, stubAccount } from './account.ts';
import { ANGULAR_OPEN, ANGULAR_SCREENS, ANGULAR_URL, continueAsGuest, openScreen, SCREENS } from './app.ts';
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
    await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(3);
    found.push(...(await scan(page, testInfo, 'Angular readings')));
    await page.getByRole('button', { name: 'Weight', exact: true }).click();
    await page.getByRole('button', { name: 'Save reading' }).click();
    await expect(page.getByText('Nothing matches.')).toBeVisible();
    await expect(page.getByText('Enter a value between')).toBeVisible();
    found.push(...(await scan(page, testInfo, 'Angular readings with errors')));
    await page.getByRole('button', { name: 'All', exact: true }).click();
    await page.getByRole('button', { name: /^Delete Symptom/ }).click();
    await page.getByLabel('Metric', { exact: true }).selectOption('Symptom');
    found.push(...(await scan(page, testInfo, 'Angular symptoms')));

    for (const [path, heading] of ANGULAR_SCREENS) {
      if (path === '/track') continue;
      await page.goto(ANGULAR_URL + path);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      if (!ANGULAR_OPEN.includes(path)) await page.getByRole('button', { name: 'Continue without account' }).click();
      found.push(...(await scan(page, testInfo, `Angular ${path}`)));
    }
    expect(found).toEqual([]);
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`axe reports no violations while booking and cancelling in ${theme} mode`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await seedGuestData(page);
    await page.goto(`${ANGULAR_URL}/plan`);
    await page.getByRole('button', { name: 'Continue without account' }).click();
    const found: string[] = [];
    const check = async (state: string) => {
      for (const width of [320, 375, 768, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect.soft(overflow, `sideways overflow with ${state} at ${width}px`).toBeLessThanOrEqual(0);
        await page.screenshot({ path: `screenshots/angular-plan-${state}-${theme}-${width}.png`, fullPage: true });
        if (width === 375 || width === 1280) found.push(...(await scan(page, testInfo, `Plan ${state} at ${width}px`)));
      }
    };

    await page.getByRole('button', { name: 'Book on this day' }).click();
    await page.getByRole('button', { name: 'Book appointment' }).click();
    await expect(page.getByText('Enter a full time.')).toBeVisible();
    await page.getByRole('button', { name: /^Cancel General/ }).click();
    await check('errors');
    await page.getByRole('button', { name: /^Yes, cancel/ }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByText('Appointment cancelled.')).toBeVisible();
    await check('cancelled');
    await page.getByRole('button', { name: 'Thursday 16 January 2025' }).click();
    await check('empty');
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; });
    await page.getByRole('button', { name: 'Book on this day' }).click();
    await page.getByLabel('Doctor').fill('Dr. Example');
    await page.getByLabel('Time').fill('09:30');
    await page.getByRole('button', { name: 'Book appointment' }).click();
    await expect(page.getByRole('alert')).toContainText('Could not save.');
    await check('failed');
    expect(found).toEqual([]);
  });
}

for (const { width, theme } of RUNS) {
  test(`axe reports no violations while signing in, in ${theme} mode at ${width}px`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.setViewportSize({ width, height: 800 });
    await stubAccount(page);
    const found: string[] = [];
    for (const step of SIGN_IN_STEPS) {
      await step.open(page);
      found.push(...(await scan(page, testInfo, step.name)));
    }
    expect(found).toEqual([]);
  });
}

/** No screen uses every shared style yet, so this fills an empty one with a sample of each. */
const SAMPLE = ['', 'block-subtle', 'block-blue', 'block-yellow', 'block-inverse'].map((variant) => `
  <section class="block ${variant}">
    <h2 class="block-label">Weight</h2>
    <p class="stat stat-l">72.4 <small>kg</small></p>
    <p class="stat stat-m">7<small>h</small></p>
    <p class="stat">20<small>m</small></p>
    <ul class="rows"><li>
      <div class="row-main"><p class="row-value">72.4 kg</p><p class="meta">Today, 08:00</p></div>
      <button type="button">Edit</button>
    </li></ul>
    <div class="field">
      <label for="f${variant}">Value</label><input id="f${variant}" aria-invalid="true" value="1">
      <p class="field-hint">Between 20 and 300 kg.</p><p class="field-error">Enter a weight.</p>
    </div>
    <a class="pill" href="/">Outline</a><a class="pill pill-action" href="/">Action</a>
    <button class="pill-strong" type="button">Strong</button><p><a class="plain" href="/">Plain link</a></p>
  </section>`).join('') + `
  <p class="notice">Could not load. <a href="/">Try again</a></p>
  <button class="pill-strong" type="button">Save</button><button type="button" disabled>Disabled</button>`;

for (const theme of ['light', 'dark'] as const) {
  test(`axe reports no violations in the shared Angular styles in ${theme} mode`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${ANGULAR_URL}/nope`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.locator('main').evaluate((main, html) => { main.innerHTML = `<h1>Samples</h1>${html}`; }, SAMPLE);
    await page.screenshot({ path: `screenshots/angular-components-${theme}.png`, fullPage: true });
    expect(await scan(page, testInfo, 'Samples')).toEqual([]);
    expect(testInfo.annotations).toContainEqual({ type: 'contrast not checked', description: 'Samples: 0' });
    for (const link of await page.locator('.plain').all()) {
      await link.hover();
      expect(await scan(page, testInfo, 'Hovered link')).toEqual([]);
    }
  });
}
