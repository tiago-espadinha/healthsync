import { expect, test, type Page } from '@playwright/test';
import { ACCOUNT, signIn, stubAccount, type Tables } from '../account.ts';
import { ACCOUNTS_URL, SUPABASE_URL } from '../app.ts';

const OWN = ':account:00000000-0000-4000-8000-000000000001';
const OTHER = 'healthsync_symptoms:account:someone-else';

const stamp = { createdAt: '2025-01-02T08:00:00.000Z', updatedAt: '2025-01-02T08:00:00.000Z' };
const symptom = (id: string, name: string) => ({ id, name, severity: 'mild', recordedAt: '2025-01-12T09:00:00.000Z', ...stamp });
const booking = (id: string, date: string, status: string) =>
  ({ id, doctorName: `Dr. ${id}`, type: 'general', date, time: '14:00', status, recurrence: 'none', ...stamp });

/** One entry of every kind as a guest, with links between them, and one kept under the account itself. */
const DEVICE = {
  healthsync_health_records: [{ id: 'r', type: 'weight', value: 72.4, unit: 'kg', recordedAt: '2025-01-14T09:00:00.000Z', ...stamp }],
  healthsync_appointments: [booking('next', '2025-01-23', 'scheduled'), booking('past', '2025-01-03', 'completed')],
  healthsync_medications: [
    {
      id: 'm', name: 'Iron', time: '08:00', pillCount: 12, fullCount: 30, takenToday: true, createdAt: '2025-01-02T08:00:00.000Z',
      updatedAt: '2025-01-15T13:30:00.000Z', takenDays: [{ day: '2025-01-14', pill: true }, { day: '2025-01-15', pill: true }],
    },
  ],
  healthsync_doctor_contacts: [{ id: 'd', name: 'Dr. Synthetic', specialty: 'General', phone: '000', ...stamp }],
  healthsync_symptoms: [symptom('s', 'Cough')],
  healthsync_visits: [{ id: 'v', appointmentId: 'next', day: '2025-01-23', questions: [{ id: 'q', text: 'Is the dose right?' }], ...stamp }],
  healthsync_routines: [{ id: 'o', metric: 'weight', repeat: 'daily', time: '08:00', ...stamp }],
  healthsync_targets: [{ id: 'weight', min: 70, max: 75, ...stamp }],
  healthsync_emergency_card: [{ id: 'card', allergies: 'Penicillin', ...stamp }],
  healthsync_checkups: [{ id: 'c', name: 'Flu jab', everyMonths: 12, appointmentId: 'next', ...stamp }],
  [`healthsync_symptoms${OWN}`]: [symptom('s', 'Dizziness')],
};
const ENTRIES = 12;

const stored = (page: Page) =>
  page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([key]) => key.startsWith('healthsync_'))));

async function start(page: Page, tables: Tables, device: Record<string, unknown> = {}) {
  await page.clock.setFixedTime(new Date('2025-01-15T10:00:00'));
  await stubAccount(page, tables);
  await page.goto(`${ACCOUNTS_URL}/sign-in`);
  await page.evaluate((entries) => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, JSON.stringify(value));
  }, device);
  await signIn(page);
}

test('what was logged on a device moves to the account, once, after a refused attempt and a reload', async ({ page, browser }) => {
  const tables: Tables = new Map();
  await start(page, tables, { ...DEVICE, [OTHER]: [symptom('x', 'Not yours')], healthsync_theme: 'light' });
  const before = await stored(page);
  const offer = page.getByRole('region', { name: `Move ${ENTRIES} entries to your account?` });
  await expect(offer).toContainText(ACCOUNT.email);

  // One of the last tables, so that much has arrived by then.
  await page.route(`${SUPABASE_URL}/rest/v1/visits*`, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    // A status that the client does not try again by itself.
    await route.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, json: { message: 'refused' } });
  });
  await offer.getByRole('button', { name: `Import ${ENTRIES} entries` }).click();
  await expect(offer.getByRole('alert')).toContainText('The import did not finish.');
  await expect(offer.getByRole('button', { name: 'Try again' })).toBeFocused();
  expect(tables.get('health_records')).toHaveLength(1);
  expect(await stored(page)).toEqual(before);

  await page.unroute(`${SUPABASE_URL}/rest/v1/visits*`);
  await page.reload();
  await offer.getByRole('button', { name: `Import ${ENTRIES} entries` }).click();
  await expect(page.getByText(`${ENTRIES} entries moved to your account.`)).toBeVisible();
  await expect(offer).toHaveCount(0);
  expect(Object.keys(await stored(page)).sort()).toEqual([OTHER, 'healthsync_theme'].sort());

  const sizes = Object.fromEntries([...tables].map(([name, rows]) => [name, rows.length]));
  expect(sizes).toMatchObject({
    health_records: 1, appointments: 2, medications: 1, dose_days: 2, symptoms: 2, doctor_contacts: 1,
    visits: 1, visit_questions: 1, routines: 1, targets: 1, emergency_card: 1, checkups: 1,
  });
  expect(tables.get('appointments')!.map(({ date, status }) => [date, status]).sort()).toEqual([
    ['2025-01-03', 'completed'], ['2025-01-23', 'scheduled'],
  ]);
  expect(tables.get('checkups')![0].appointment_id).toBe(tables.get('visits')![0].appointment_id);

  const other = await (await browser.newContext()).newPage();
  await start(other, tables);
  const main = other.getByRole('main');
  await expect(main).toContainText('72.4');
  await expect(main).toContainText('Dr. next');
  await expect(other.getByRole('button', { name: /^Import/ })).toHaveCount(0);
  await other.goto(`${ACCOUNTS_URL}/track`);
  for (const text of ['Cough', 'Dizziness']) await expect(main).toContainText(text);
  await other.goto(`${ACCOUNTS_URL}/plan`);
  await expect(main).toContainText('Friday 3 January 2025, General at 14:00');
  await other.goto(`${ACCOUNTS_URL}/meds`);
  await expect(other.getByRole('region', { name: 'Schedule and stock' })).toContainText('12 left');
  await expect(other.locator('hs-doses').getByRole('checkbox')).toBeChecked();
  await other.goto(`${ACCOUNTS_URL}/care`);
  for (const text of ['Dr. Synthetic', 'Penicillin', 'Flu jab']) await expect(main).toContainText(text);
  await other.goto(`${ACCOUNTS_URL}/visits`);
  await expect(main).toContainText('Is the dose right?');
  await other.goto(`${ACCOUNTS_URL}/routines`);
  await expect(main).toContainText('Every day, 08:00');
  await other.context().close();
});

test('an import that was put off is offered again when the app is next opened', async ({ page }) => {
  await start(page, new Map(), { healthsync_symptoms: DEVICE.healthsync_symptoms });
  const offer = page.getByRole('region', { name: 'Move 1 entry to your account?' });
  await offer.getByRole('button', { name: 'Not now' }).click();
  await expect(offer).toHaveCount(0);
  await page.getByRole('link', { name: 'Track', exact: true }).click();
  // Track is downloaded first. Leaving before it shows abandons it, and Home never changes.
  await expect(page.getByRole('heading', { level: 1, name: 'Track' })).toBeFocused();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeFocused();
  await expect(offer).toHaveCount(0);
  await page.reload();
  await expect(offer).toBeVisible();
});
