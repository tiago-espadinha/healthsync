import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ANGULAR_URL, watchOutsideRequests } from '../app.ts';

const NOW = new Date('2025-01-15T21:00:00');
const at = (daysAgo: number, hour = 8) => new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - daysAgo, hour).toISOString();
const stamp = { createdAt: at(1), updatedAt: at(1) };

const reading = (type: string, daysAgo: number, value: number, secondaryValue?: number) => ({
  id: `${type}-${daysAgo}`, type, value, secondaryValue, unit: '', recordedAt: at(daysAgo), ...stamp,
});
const visit = (id: string, type: string, doctorName: string, date: string, time: string) => ({
  id, type, doctorName, date, time, status: 'scheduled', recurrence: 'none', ...stamp,
});

/** Stored once, unlike `seedGuestData`, so that a reload shows what the visitor changed. */
async function storeOnce(page: Page, data: Record<string, object[]>) {
  await page.addInitScript((entries) => {
    if (localStorage.length > 0) return;
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(`healthsync_${key}`, JSON.stringify(value));
  }, data);
}

/** In both themes, whose colours differ. */
async function expectAccessible(page: Page) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0].target.join(' ')}`), colorScheme).toEqual([]);
  }
}

const start = (page: Page) => page.getByRole('button', { name: 'Continue without account' }).click();

test('a daily check-in: tick a dose, log a weight and find both on Home after a reload', async ({ page }) => {
  const outside = watchOutsideRequests(page, ANGULAR_URL);
  await page.clock.setFixedTime(NOW);
  await storeOnce(page, {
    health_records: [
      ...[74.8, 74.3, 74.5, 73.7, 73.9, 73.1, 72.8].map((value, index) => reading('weight', (7 - index) * 11, value)),
      ...[7.33, 8.3, 7.2, 7.9, 6.1, 7.4].map((value, index) => reading('sleep', index, value)),
      reading('blood_pressure', 0, 118, 76),
    ].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)),
    appointments: [
      visit('a1', 'dental', 'Dr. Example', '2025-01-17', '09:30'),
      visit('a2', 'general', 'Dr. Sample', '2025-01-23', '14:00'),
      visit('a3', 'cardiology', 'Dr. Placeholder', '2025-02-03', '08:15'),
    ],
    medications: [
      { id: 'm1', name: 'Vitamin D', dosage: '1000 IU', time: '08:00', takenToday: true, createdAt: at(1), updatedAt: at(0) },
      { id: 'm2', name: 'Magnesium', dosage: '200 mg', time: '21:30', takenToday: false, ...stamp },
    ],
  });
  await page.goto(ANGULAR_URL);
  await start(page);

  const dose = page.getByRole('checkbox', { name: /Magnesium/ });
  await expect(page.getByText('1 of 2 taken')).toBeAttached();
  await dose.focus();
  await page.keyboard.press('Space');
  await expect(page.getByText('2 of 2 taken')).toBeAttached();

  await page.getByRole('link', { name: 'New entry' }).click();
  await page.getByLabel('Value in kg').fill('72.4');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Reading saved.')).toBeVisible();

  await page.goto(ANGULAR_URL);
  await start(page);
  await expect(dose).toBeChecked();
  await expect(page.getByText('72.4 kg', { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Weight from 74.8 kg to 72.4 kg in 11 weeks' })).toBeVisible();
  await expect(page.getByRole('main').getByText('days to go')).toBeVisible();
  await expect(page.getByRole('img', { name: /^Normal/ })).toBeVisible();
  // Leaves one dose open for the screenshots.
  await dose.uncheck();

  await expectAccessible(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await expectAccessible(page);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const overflow = await page.evaluate(() =>
        [...document.querySelectorAll('main *')].filter((item) => item.scrollWidth > item.clientWidth + 1 && item.matches('hs-topic, p, div:not(.meter)')).length);
      expect(overflow, `content wider than its block at ${width}px`).toBe(0);
      await page.screenshot({ path: `screenshots/angular-daily-${colorScheme}-${width}.png`, fullPage: true });
    }
  }
  expect(outside).toEqual([]);
});

test('a guest without data, or with unreadable data, is told so in each block', async ({ page }) => {
  await page.goto(ANGULAR_URL);
  await start(page);
  await expect(page.getByText('No medication added yet.')).toBeVisible();
  await expectAccessible(page);
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.screenshot({ path: `screenshots/angular-daily-empty-${width}.png`, fullPage: true });
  }

  await page.evaluate(() => localStorage.setItem('healthsync_health_records', '{broken'));
  await page.reload();
  await start(page);
  await expect(page.getByRole('alert')).toHaveCount(3);
  await expectAccessible(page);
  await expect(page.getByText('No medication added yet.')).toBeVisible();
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: `screenshots/angular-daily-error-${colorScheme}.png`, fullPage: true });
  }
});
