import { expect, test, type Page } from '@playwright/test';
import { signIn, stubAccount, type Tables } from '../account.ts';
import { ACCOUNTS_URL, SUPABASE_URL } from '../app.ts';

const stamp = { created_at: '2025-01-02T08:00:00Z', updated_at: '2025-01-02T08:00:00Z' };
const appointment = {
  id: 'a1', doctor_name: 'Dr. Example', type: 'general', date: '2025-01-23', time: '14:00:00', status: 'scheduled', recurrence: 'none', ...stamp,
};

async function start(page: Page, tables: Tables) {
  await page.clock.setFixedTime(new Date('2025-01-15T10:00:00'));
  await stubAccount(page, tables);
  await signIn(page);
}

/** Fills the fields by name and sends the form they are in. */
async function send(page: Page, form: string, values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) {
    const field = page.locator(`${form} [name="${name}"]`);
    if (await field.evaluate((element) => element.tagName === 'SELECT')) await field.selectOption(value);
    else await field.fill(value);
  }
  await page.locator(`${form} [type="submit"]`).click();
}

/** Everything in browser storage except the session and the choices of this device. */
const kept = (page: Page) =>
  page.evaluate(() => Object.keys({ ...localStorage, ...sessionStorage }).filter((key) => /account:|symptom|contact|visit|routine|target|card|checkup/.test(key)));

test('what an account adds is on its other device, and not in the browser', async ({ page, browser }) => {
  const tables: Tables = new Map([['appointments', [appointment]]]);
  const button = (name: string | RegExp) => page.getByRole('button', { name });
  await start(page, tables);

  await page.goto(`${ACCOUNTS_URL}/track`);
  await page.locator('hs-entry-form [name="type"]').selectOption('symptom');
  await send(page, 'hs-entry-form', { category: 'Cough' });
  await expect(page.getByText('Symptom saved.')).toBeVisible();

  await page.goto(`${ACCOUNTS_URL}/care`);
  await button('New doctor').click();
  await send(page, 'hs-doctor-form', { name: 'Dr. Synthetic', specialty: 'General', phone: '000' });
  await expect(page.getByText('Doctor added.')).toBeVisible();
  await button('New checkup').click();
  await send(page, 'hs-checkup-form', { name: 'Flu jab', months: '12' });
  await expect(page.getByText('Checkup added.')).toBeVisible();
  await button('Edit card').click();
  await send(page, 'hs-card-form', { allergies: 'Penicillin' });
  await expect(page.getByText('Card saved.')).toBeVisible();

  await page.goto(`${ACCOUNTS_URL}/routines`);
  await send(page, 'hs-routine-form', { metric: 'weight', time: '08:00' });
  await expect(page.getByText('Routine added.')).toBeVisible();

  await page.goto(`${ACCOUNTS_URL}/trends`);
  await button('Set weight target').click();
  await send(page, 'hs-target-form', { first: '70', second: '75' });
  await expect(page.getByText('Target saved.')).toBeVisible();

  await page.goto(`${ACCOUNTS_URL}/visits`);
  await send(page, 'hs-questions', { question: 'Is the dose right?' });
  await expect(page.getByText('1 question saved for this visit.')).toBeVisible();
  await send(page, 'hs-after-visit', { said: 'Rest' });
  await expect(page.getByText('Visit notes saved.')).toBeVisible();
  expect(await kept(page)).toEqual([]);

  const other = await (await browser.newContext()).newPage();
  await start(other, tables);
  const main = other.getByRole('main');
  await other.goto(`${ACCOUNTS_URL}/routines`);
  await expect(main).toContainText('Every day, 08:00');
  await other.goto(`${ACCOUNTS_URL}/track`);
  await expect(main).toContainText('Cough');
  await other.goto(`${ACCOUNTS_URL}/care`);
  for (const text of ['Dr. Synthetic', 'Flu jab', 'Penicillin']) await expect(main).toContainText(text);
  await expect(main).not.toContainText('in this browser');
  await other.goto(`${ACCOUNTS_URL}/trends`);
  await expect(other.getByRole('button', { name: 'Edit weight target' })).toBeVisible();
  await other.goto(`${ACCOUNTS_URL}/visits`);
  await expect(main).toContainText('Is the dose right?');
  await expect(other.locator('hs-after-visit [name="said"]')).toHaveValue('Rest');
  await other.context().close();
});

test('an edit and a deletion last after a reload, and a refused save changes nothing', async ({ page }) => {
  const contact = { id: 'd1', name: 'Dr. Before', specialty: 'General', phone: '000', email: null, address: null, notes: null, ...stamp };
  const tables: Tables = new Map([['doctor_contacts', [contact]]]);
  const doctors = page.getByRole('region', { name: 'Doctors' });
  await start(page, tables);
  await page.goto(`${ACCOUNTS_URL}/care`);

  await page.getByRole('button', { name: 'Edit Dr. Before' }).click();
  await send(page, 'hs-doctor-form', { name: 'Dr. After' });
  await expect(doctors).toContainText('Dr. After');
  await page.reload();
  await expect(doctors).toContainText('Dr. After');

  await page.route(`${SUPABASE_URL}/rest/v1/doctor_contacts*`, async (route) => {
    if (route.request().method() !== 'DELETE') return route.fallback();
    // A status that the client does not try again by itself.
    await route.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, json: { message: 'refused' } });
  });
  const remove = async () => {
    await page.getByRole('button', { name: 'Delete Dr. After', exact: true }).click();
    await page.getByRole('button', { name: 'Yes, delete Dr. After' }).click();
  };
  await remove();
  await expect(doctors.getByRole('alert')).toContainText('Could not delete');
  await expect(doctors).toContainText('Dr. After');

  await page.unroute(`${SUPABASE_URL}/rest/v1/doctor_contacts*`);
  await remove();
  await expect(doctors).toContainText('No doctor added yet.');
  await page.reload();
  await expect(doctors).toContainText('No doctor added yet.');
  expect(await kept(page)).toEqual([]);
});
