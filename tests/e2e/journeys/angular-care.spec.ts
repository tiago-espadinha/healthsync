import { expect, test, type Page } from '@playwright/test';
import { ANGULAR_URL, watchOutsideRequests } from '../app.ts';

/** Words and spaces cut to exactly the length a field accepts. */
const filled = (word: string, length: number) => `${word} `.repeat(length).slice(0, length - 1) + 'x';

/** A card with every field full and twenty medications with full names and doses. */
async function seedFullCard(page: Page) {
  const stamp = { createdAt: '2025-01-02T09:00:00Z', updatedAt: '2025-01-02T09:00:00Z' };
  const data = {
    healthsync_emergency_card: [{
      id: 'card', conditions: filled('Hypertension', 200), allergies: filled('Penicillin', 200), bloodType: 'AB negative',
      callName: filled('Alexandra', 60), callPhone: '+351 210 000 000 ext. 123456', ...stamp,
    }],
    healthsync_medications: Array.from({ length: 20 }, (_, index) => (
      { id: `m${index}`, name: filled('Metformin', 80), dosage: filled('tablet', 80), time: '08:00', takenToday: false, ...stamp }
    )),
  };
  await page.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, JSON.stringify(value));
  }, data);
}

test('a full emergency card prints alone on one page', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await seedFullCard(page);
  await page.goto(`${ANGULAR_URL}/care`);
  await page.getByRole('button', { name: 'Continue without account' }).click();
  const card = page.getByRole('region', { name: 'Emergency card' });
  await expect(card).toContainText('AB negative');

  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  await expect(card).toBeVisible();
  await expect(card.getByRole('button')).toHaveCount(0);
  await expect(card.getByText('Saved in this browser.')).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeHidden();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
  await expect(page.getByRole('region', { name: 'Doctors' })).toBeHidden();
  await expect(card).toHaveCSS('color', 'rgb(17, 17, 17)');
  await page.screenshot({ path: 'screenshots/angular-care-print.png', fullPage: true });

  for (const format of ['A4', 'Letter']) {
    // The margin that the print styles set, in case the browser does not take it from them.
    const margin = { top: '12mm', right: '12mm', bottom: '12mm', left: '12mm' };
    const pdf = await page.pdf({ format, margin });
    expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g), format).toHaveLength(1);
  }
});

test('a guest adds a doctor and a card, and keeps a doctor by keyboard', async ({ page }) => {
  const outside = watchOutsideRequests(page, ANGULAR_URL);
  const press = async (name: string | RegExp) => {
    await page.getByRole('button', { name }).focus();
    await page.keyboard.press('Enter');
  };

  await page.goto(`${ANGULAR_URL}/care`);
  await press('Continue without account');

  await press('New doctor');
  await page.getByLabel('Name', { exact: true }).fill('Dr. Example');
  await page.getByLabel('Specialty').fill('Cardiology');
  await page.getByLabel('Phone', { exact: true }).fill('210 000 000');
  await press('Add doctor');
  await expect(page.getByRole('link', { name: 'Call Dr. Example, 210 000 000' })).toBeVisible();

  await press('Delete Dr. Example');
  await expect(page.getByRole('button', { name: 'Keep' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Delete Dr. Example' })).toBeFocused();

  await press('Edit card');
  await page.getByLabel('Allergies, optional').fill('Penicillin');
  await press('Save card');
  await expect(page.getByRole('button', { name: 'Edit card' })).toBeFocused();
  await page.reload();
  await press('Continue without account');
  await expect(page.getByRole('region', { name: 'Emergency card' })).toContainText('Penicillin');
  expect(outside).toEqual([]);
});

test('a guest books a checkup that came round and marks it done', async ({ page }) => {
  const outside = watchOutsideRequests(page, ANGULAR_URL);
  const button = (name: string | RegExp) => page.getByRole('button', { name });
  const checkups = page.getByRole('region', { name: 'Checkups that come round' });

  await page.goto(`${ANGULAR_URL}/care`);
  await button('Continue without account').click();
  await button('New checkup').click();
  await page.getByLabel('Name', { exact: true }).fill('Dentist');
  await page.getByLabel('Every how many months').fill('6');
  await button('Add checkup').click();
  await expect(checkups).toContainText('Not done yet');

  await page.getByRole('link', { name: 'Book Dentist' }).click();
  await expect(page.getByRole('heading', { name: 'Book an appointment' })).toBeFocused();
  await page.getByLabel('Doctor').fill('Dr. Example');
  await page.getByLabel('Date').fill(`${new Date().getFullYear() + 1}-03-10`);
  await page.getByLabel('Time').fill('10:30');
  await button('Book appointment').click();
  await expect(page.getByText('Appointment booked.')).toBeVisible();

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Care' }).click();
  await expect(checkups).toContainText('Booked,');
  await expect(page.getByRole('link', { name: 'Book Dentist' })).toHaveCount(0);

  await button('Mark done Dentist').click();
  await expect(checkups).toContainText('Next due');
  await page.reload();
  await button('Continue without account').click();
  await expect(checkups).toContainText('Next due');
  expect(outside).toEqual([]);
});
