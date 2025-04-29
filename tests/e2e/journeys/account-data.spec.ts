import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { signIn, stubAccount, type Tables } from '../account.ts';
import { ACCOUNTS_URL } from '../app.ts';

const USER = '00000000-0000-4000-8000-000000000001';
const OWN = `healthsync_symptoms:account:${USER}`;

// The server is invented; `tests/database.test.mjs` checks what a deletion removes.
test('a person downloads their data, then deletes the account', async ({ page }) => {
  const stamps = { created_at: '2026-01-01T12:00:00+00:00', updated_at: '2026-01-01T12:00:00+00:00' };
  const tables: Tables = new Map([
    ['symptoms', [{ id: 's1', user_id: USER, name: 'Cough', severity: 'mild', recorded_at: stamps.created_at, ...stamps }]],
    ['targets', [{ user_id: USER, metric: 'weight', max: 80, ...stamps }]],
  ]);
  await stubAccount(page, tables);
  await signIn(page);
  await page.evaluate((own) => {
    localStorage.setItem(own, '[{"name":"Older"}]');
    localStorage.setItem('healthsync_symptoms', '[]');
  }, OWN);
  await page.getByRole('link', { name: 'Account', exact: true }).click();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download my data' }).click();
  const file = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  expect(file.symptoms).toMatchObject([{ name: 'Cough' }]);
  expect(file.thisBrowser.symptoms).toEqual([{ name: 'Older' }]);
  expect(file.targets).toMatchObject([{ metric: 'weight' }]);

  await page.getByLabel('Type DELETE to confirm').fill('DELETE');
  await page.getByRole('button', { name: 'Delete account and data' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Your account was deleted' })).toBeFocused();
  expect(tables.size).toBe(0);

  await page.goto(`${ACCOUNTS_URL}/account`);
  await expect(page.getByRole('heading', { name: 'You are not signed in' })).toBeVisible();
  expect(await page.evaluate((own) => [localStorage.getItem(own), localStorage.getItem('healthsync_symptoms')], OWN)).toEqual([
    null,
    '[]',
  ]);
});
