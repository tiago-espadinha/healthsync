import { expect, test, type Page } from '@playwright/test';
import { ANGULAR_SCREENS, ANGULAR_URL } from '../app.ts';

const OPEN = ['/sign-in', '/nope'];

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const enter = (page: Page) => page.getByRole('button', { name: 'Continue without account' });
const link = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true });

const content = (path: string) =>
  path === '/track' ? 'Log a reading' : path === '/nope' ? 'There is no page at this address.' : 'This screen is not ready yet.';

for (const [path, name] of ANGULAR_SCREENS) {
  test(`${path} opens on a direct load and on reload`, async ({ page }) => {
    await page.goto(ANGULAR_URL + path);
    for (const load of ['direct', 'reload']) {
      if (load === 'reload') await page.reload();
      await expect(heading(page, name)).toBeVisible();
      await expect(heading(page, name)).not.toBeFocused();
      await expect(page).toHaveTitle(`${name} · HealthSync`);
      if (OPEN.includes(path)) await expect(enter(page)).toHaveCount(0);
      else await enter(page).click();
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
  await expect(page.getByLabel('Heart Rate (BPM)')).toBeVisible();
  await link(page, 'Plan').click();
  await arrived('/plan', 'Plan');
  await expect(page.getByLabel('Heart Rate (BPM)')).toHaveCount(0);

  await page.goBack();
  await arrived('/track', 'Track');
  await expect(page.getByLabel('Heart Rate (BPM)')).toBeVisible();
  await page.goBack();
  await arrived('/', 'Home');
  await page.goForward();
  await arrived('/track', 'Track');
});

test('a screen that cannot be downloaded says so', async ({ page }) => {
  await page.goto(ANGULAR_URL);
  await enter(page).click();
  await expect(heading(page, 'Home')).toBeFocused();
  await page.route('**/*.js', (route) => route.abort());
  await link(page, 'Plan').click();
  await expect(page.getByRole('alert')).toContainText('could not be loaded');
});
