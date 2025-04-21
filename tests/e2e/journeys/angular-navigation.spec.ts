import { expect, test, type Page } from '@playwright/test';
import { ANGULAR_OPEN, ANGULAR_SCREENS, ANGULAR_URL } from '../app.ts';

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const enter = (page: Page) => page.getByRole('button', { name: 'Continue without account' });
const link = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true });

const CONTENT: Record<string, string> = {
  '/': 'No weight logged yet.',
  '/track': 'Log a reading',
  '/plan': 'Nothing booked. A free day.',
  '/meds': 'Schedule and stock',
  '/visits': 'No visit coming up. Book an appointment in Plan to prepare for it here.',
  '/routines': 'Nothing yet. Add a reading you want to log regularly.',
  '/trends': 'No blood pressure logged in the last 7 days.',
  '/care': 'Add what someone should know in an emergency.',
  '/sign-in': 'Sign-in is not available',
  '/nope': 'There is no page at this address.',
};
const content = (path: string) => CONTENT[path] ?? 'This screen is not ready yet.';

for (const [path, name] of ANGULAR_SCREENS) {
  test(`${path} opens on a direct load and on reload`, async ({ page }) => {
    await page.goto(ANGULAR_URL + path);
    for (const load of ['direct', 'reload']) {
      if (load === 'reload') await page.reload();
      await expect(heading(page, name)).toBeVisible();
      await expect(heading(page, name)).not.toBeFocused();
      await expect(page).toHaveTitle(`${name} · HealthSync`);
      if (!ANGULAR_OPEN.includes(path)) await enter(page).click();
      await expect(page.getByRole('main').getByText(content(path), { exact: true })).toBeVisible();
      await expect(page).toHaveURL(ANGULAR_URL + path);
    }
  });
}

test('links, back and forward change the screen and focus its heading', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(ANGULAR_URL);
  await enter(page).click();
  await expect(heading(page, 'Home')).toBeFocused();

  const arrived = async (path: string, name: string) => {
    await expect(page).toHaveURL(ANGULAR_URL + path);
    await expect(heading(page, name)).toBeFocused();
    await expect(link(page, name)).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('nav [aria-current]')).toHaveCount(1);
  };

  await link(page, 'Track').click();
  await arrived('/track', 'Track');
  await expect(page.getByLabel('Value in kg')).toBeVisible();
  await link(page, 'Plan').click();
  await arrived('/plan', 'Plan');
  await expect(page.getByLabel('Value in kg')).toHaveCount(0);

  await page.goBack();
  await arrived('/track', 'Track');
  await expect(page.getByLabel('Value in kg')).toBeVisible();
  await page.goBack();
  await arrived('/', 'Home');
  await page.goForward();
  await arrived('/track', 'Track');
});

for (const width of [375, 768, 1280]) {
  test(`every screen can be reached and is marked in the navigation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(ANGULAR_URL);
    await enter(page).click();
    const [home, ...others] = ANGULAR_SCREENS.filter(([path]) => path !== '/nope');
    for (const [, name] of [...others, home]) {
      const target = page.getByRole('navigation').getByRole('link', { name, exact: true });
      if (!(await target.isVisible())) {
        await link(page, 'More').click();
        await expect(target).toBeVisible();
      }
      // More opens the first of its screens.
      if ((await target.getAttribute('aria-current')) === null) await target.click();
      await expect(heading(page, name)).toBeFocused();
      await expect(target).toHaveAttribute('aria-current', 'page');
      await expect(page.locator('nav [aria-current="page"]:visible')).toHaveCount(1);
    }
  });
}

test('New entry opens the form from any screen, and again from further down Track', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 600 });
  await page.goto(`${ANGULAR_URL}/plan`);
  await enter(page).click();
  const form = page.getByRole('heading', { name: 'Log a reading' });
  const newEntry = page.getByRole('link', { name: 'New entry' });
  await newEntry.click();
  await expect(form).toBeFocused();
  await expect(form).toBeInViewport();

  await page.getByLabel('Metric', { exact: true }).focus();
  await newEntry.click();
  await expect(form).toBeFocused();
});

test('controls focused by keyboard are not covered by the phone navigation', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 600 });
  await page.goto(`${ANGULAR_URL}/track`);
  await enter(page).click();
  const bar = page.getByRole('navigation', { name: 'Main' });
  const outsideBar = page.locator('main button, main input, main select, footer a, footer input');
  await expect(page.getByLabel('Metric', { exact: true })).toBeVisible();
  await page.getByLabel('Metric', { exact: true }).focus();
  for (let step = 0; step < 6; step++) {
    // Not `:focus`, which misses the picker button inside a date input.
    const focused = outsideBar.and(page.locator(':focus-within'));
    await expect(focused).toHaveCount(1);
    const control = (await focused.boundingBox())!;
    expect(control.y + control.height).toBeLessThanOrEqual((await bar.boundingBox())!.y);
    await page.keyboard.press('Tab');
  }
});

/** Blocks the code of single screens, which index.html does not list. */
async function blockScreens(page: Page) {
  const index = await (await page.request.get(ANGULAR_URL)).text();
  await page.route('**/*.js', (route) => {
    const file = new URL(route.request().url()).pathname.slice(1);
    return index.includes(file) ? route.continue() : route.abort();
  });
}

test('a first screen that cannot be downloaded keeps its address and can be retried', async ({ page }) => {
  await blockScreens(page);
  await page.goto(`${ANGULAR_URL}/track`);
  await expect(page.getByRole('alert')).toContainText('could not be loaded');
  await expect(page).toHaveURL(`${ANGULAR_URL}/track`);

  await page.unroute('**/*.js');
  await page.getByRole('link', { name: 'try again' }).click();
  await expect(heading(page, 'Track')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a later screen that cannot be downloaded offers its own address', async ({ page }) => {
  await page.goto(ANGULAR_URL);
  await enter(page).click();
  await expect(heading(page, 'Home')).toBeFocused();
  await blockScreens(page);

  await link(page, 'Plan').click();
  await expect(page.getByRole('link', { name: 'try again' })).toHaveAttribute('href', '/plan');
  await link(page, 'Home').click();
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.unroute('**/*.js');
  await link(page, 'Plan').click();
  await expect(heading(page, 'Plan')).toBeFocused();
});
