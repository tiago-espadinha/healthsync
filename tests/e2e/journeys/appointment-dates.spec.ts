import { expect, test, type Page } from '@playwright/test';
import { signIn, stubAccount, type Tables } from '../account.ts';
import { ACCOUNTS_URL, ANGULAR_URL } from '../app.ts';

/** A visit every Thursday, from tomorrow on. */
const weekly = { id: 'w1', type: 'dental', date: '2025-01-16', time: '09:30', status: 'scheduled', recurrence: 'weekly' };

/** Moves one date and then cancels it, looking at Plan and Home after each. */
async function moveAndCancelOneDate(page: Page, open: (path: string) => Promise<void>) {
  const button = (name: string | RegExp) => page.getByRole('button', { name });
  const next = page.locator('hs-topic', { hasText: 'Next appointment' });
  const day = page.getByRole('region', { name: /^\d+/ });
  const othersAreUnchanged = async () => {
    await expect(button('Thursday 23 January 2025, Dental at 09:30')).toBeVisible();
    await expect(button('Thursday 30 January 2025, Dental at 09:30')).toBeVisible();
  };

  await open('/plan');
  await button(/^Thursday 16 January 2025/).click();
  await button(/^Edit Dental/).click();
  await page.getByLabel('Date', { exact: true }).fill('2025-01-18');
  await page.getByLabel('Time').fill('11:00');
  await button('Save changes').click();
  await expect(page.getByText('Changes saved.')).toBeVisible();

  await open('/plan');
  await expect(button('Saturday 18 January 2025, Dental at 11:00')).toBeVisible();
  await expect(button('Thursday 16 January 2025')).toBeVisible();
  await othersAreUnchanged();
  await open('/');
  await expect(next).toContainText('Sat 18 Jan, 11:00');

  await open('/plan');
  await button(/^Saturday 18 January 2025/).click();
  await button(/^Cancel Dental/).click();
  await button(/^Only this date: cancel Dental/).click();
  await expect(page.getByText('Date cancelled.')).toBeVisible();

  await open('/plan');
  await button(/^Saturday 18 January 2025/).click();
  await expect(day).toContainText('This date is cancelled. Moved from Thursday 16 January 2025.');
  await othersAreUnchanged();
  await open('/');
  await expect(next).toContainText('Thu 23 Jan, 09:30');
}

test.beforeEach(({ page }) => page.clock.setFixedTime(new Date('2025-01-15T10:00:00')));

test('a guest moves and cancels one date of a series, and Plan and Home show it', async ({ page }) => {
  const stamp = { createdAt: '2025-01-02T08:00:00Z', updatedAt: '2025-01-02T08:00:00Z' };
  await page.addInitScript((row) => {
    if (localStorage.getItem('healthsync_appointments') === null) localStorage.setItem('healthsync_appointments', row);
  }, JSON.stringify([{ ...weekly, doctorName: 'Dr. Example', ...stamp }]));

  await moveAndCancelOneDate(page, async (path) => {
    await page.goto(ANGULAR_URL + path);
    await page.getByRole('button', { name: 'Continue without account' }).click();
  });
});

test('an account keeps the moved and cancelled date of a series, and Plan and Home show it', async ({ page }) => {
  const stamp = { created_at: '2025-01-02T08:00:00Z', updated_at: '2025-01-02T08:00:00Z' };
  const tables: Tables = new Map([['appointments', [{ ...weekly, doctor_name: 'Dr. Example', exceptions: {}, ...stamp }]]]);
  await stubAccount(page, tables);
  await signIn(page);

  await moveAndCancelOneDate(page, async (path) => {
    await page.goto(ACCOUNTS_URL + path);
  });
  expect(tables.get('appointments')![0].exceptions).toEqual({
    '2025-01-16': { date: '2025-01-18', time: '11:00', cancelled: true },
  });
  expect(await page.evaluate(() => localStorage.getItem('healthsync_appointments'))).toBeNull();
});

/** The visit it follows, and the weekly follow-up linked to it. */
const earlier = { id: 'v1', type: 'dental', date: '2025-01-14', time: '09:30', status: 'scheduled', recurrence: 'none' };

/** Moves the booked date on the visit page, then looks at Plan. */
async function moveTheFollowUp(page: Page, open: (path: string) => Promise<void>) {
  const button = (name: string) => page.getByRole('button', { name });

  await open('/visits/v1/2025-01-14');
  await expect(page.getByLabel('Follow-up date')).toHaveValue('2025-01-16');
  await page.getByLabel('Follow-up date').fill('2025-01-18');
  await button('Save visit notes').click();
  await expect(page.getByText('Follow-up moved to Sat 18 Jan, 09:30.')).toBeVisible();

  await open('/plan');
  await expect(button('Saturday 18 January 2025, Dental at 09:30')).toBeVisible();
  await expect(button('Thursday 16 January 2025')).toBeVisible();
  await expect(button('Thursday 23 January 2025, Dental at 09:30')).toBeVisible();
  await expect(button('Thursday 30 January 2025, Dental at 09:30')).toBeVisible();
}

test('a guest moves the date of a repeating follow-up from the visit, and only that one', async ({ page }) => {
  const stamp = { createdAt: '2025-01-02T08:00:00Z', updatedAt: '2025-01-02T08:00:00Z' };
  await page.addInitScript(
    (rows) => {
      for (const [key, value] of rows) if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
    },
    [
      ['healthsync_appointments', JSON.stringify([earlier, weekly].map((row) => ({ ...row, doctorName: 'Dr. Example', ...stamp })))],
      ['healthsync_visits', JSON.stringify([{ id: 'n', appointmentId: 'v1', day: '2025-01-14', followUpId: 'w1', questions: [], ...stamp }])],
    ],
  );

  await moveTheFollowUp(page, async (path) => {
    await page.goto(ANGULAR_URL + path);
    await page.getByRole('button', { name: 'Continue without account' }).click();
  });
});

test('an account keeps the date of a repeating follow-up moved from the visit', async ({ page }) => {
  const stamp = { created_at: '2025-01-02T08:00:00Z', updated_at: '2025-01-02T08:00:00Z' };
  const tables: Tables = new Map<string, Record<string, unknown>[]>([
    ['appointments', [earlier, weekly].map((row) => ({ ...row, doctor_name: 'Dr. Example', exceptions: {}, ...stamp }))],
    ['visits', [{ id: 'n', appointment_id: 'v1', day: '2025-01-14', follow_up_id: 'w1', ...stamp }]],
  ]);
  await stubAccount(page, tables);
  await signIn(page);

  await moveTheFollowUp(page, async (path) => {
    await page.goto(ACCOUNTS_URL + path);
  });
  expect(tables.get('appointments')!.find((row) => row.id === 'w1')!.exceptions).toEqual({ '2025-01-16': { date: '2025-01-18' } });
});
