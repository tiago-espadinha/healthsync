import { expect, test, type Locator, type Page } from '@playwright/test';
import { ACCOUNT, stubAccount, type Tables } from '../account.ts';
import { ACCOUNTS_URL, ANGULAR_URL } from '../app.ts';
import { seedVisits } from '../sample-data.ts';

// The journeys of PROJECT_DEFINITION.json with keys alone: no click, fill or focus(), so a control
// that Tab cannot reach, or that ignores its keys, fails here.

/** Presses Tab until `target` has the focus. `Shift+Tab` for what is behind. */
async function tabTo(page: Page, target: Locator, key: 'Tab' | 'Shift+Tab' = 'Tab') {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 150; presses++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press(key);
  }
  throw new Error(`${key} never reached ${target}`);
}

function keys(page: Page) {
  const tabAndPress = async (target: Locator, key = 'Enter', direction?: 'Shift+Tab') => {
    await tabTo(page, target, direction);
    await page.keyboard.press(key);
  };
  return {
    button: (name: string | RegExp) => tabAndPress(page.getByRole('button', { name, exact: typeof name === 'string' })),
    link: (name: string) => tabAndPress(page.getByRole('link', { name, exact: true })),
    tick: (name: RegExp) => tabAndPress(page.getByRole('checkbox', { name }), 'Space'),
    /** Into a field or a list, where a list takes the option that starts with the text. */
    async type(label: string, text: string) {
      await tabTo(page, page.getByLabel(label, { exact: true }));
      await page.keyboard.type(text);
    },
  };
}

const main = (page: Page) => page.getByRole('main');
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

async function enterAsGuest(page: Page, path = '/') {
  await page.goto(`${ANGULAR_URL}${path}`);
  await keys(page).button('Continue without account');
}

async function signInByKeys(page: Page) {
  const { type, button } = keys(page);
  await type('Email', ACCOUNT.email);
  await type('Password', ACCOUNT.password);
  await button('Sign in');
  await expect(heading(page, 'Home')).toBeFocused();
}

async function addMedication(page: Page) {
  const { link, button, type } = keys(page);
  await link('Add medication');
  await button('New medication');
  await type('Name', 'Vitamin D');
  await type('Time, every day', '0800a');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Medication added.')).toBeVisible();
}

test('guest start: log a reading and tick a dose by keyboard', async ({ page }) => {
  const { link, type, tick } = keys(page);
  await enterAsGuest(page);
  await link('New entry');
  await type('Metric', 'Heart');
  await type('Value in bpm', '72');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Reading saved.')).toBeVisible();

  await tabTo(page, page.getByRole('link', { name: 'Home', exact: true }), 'Shift+Tab');
  await page.keyboard.press('Enter');
  await addMedication(page);
  await tick(/^Vitamin D/);
  await expect(page.getByRole('checkbox', { name: /^Vitamin D/ })).toBeChecked();

  await page.reload();
  await keys(page).button('Continue without account');
  await expect(page.getByRole('checkbox', { name: /^Vitamin D/ })).toBeChecked();
});

test('account sync: sign up, import what a guest logged and see it on a second device by keyboard', async ({ page, browser }) => {
  const tables: Tables = new Map();
  await stubAccount(page, tables);
  await page.goto(`${ACCOUNTS_URL}/sign-in`);
  await page.evaluate(() =>
    localStorage.setItem(
      'healthsync_symptoms',
      JSON.stringify([{ id: 's', name: 'Cough', severity: 'mild', recordedAt: '2025-01-12T09:00:00.000Z' }]),
    ),
  );
  const { button, type } = keys(page);
  await button('Create an account');
  await type('Email', ACCOUNT.email);
  await type('Password', ACCOUNT.password);
  await button('Create account');
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeFocused();
  await button('Back to sign in');
  await signInByKeys(page);
  await button('Import 1 entry');
  await expect(page.getByText('1 entry moved to your account.')).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await stubAccount(other, tables);
  await other.goto(`${ACCOUNTS_URL}/sign-in`);
  await signInByKeys(other);
  await keys(other).link('Track');
  await expect(main(other)).toContainText('Cough');
  await other.context().close();
});

test('daily check-in: tick a dose and log from Home by keyboard', async ({ page }) => {
  await enterAsGuest(page);
  await addMedication(page);
  const { link, type, tick } = keys(page);
  await tabTo(page, page.getByRole('link', { name: 'Home', exact: true }), 'Shift+Tab');
  await page.keyboard.press('Enter');
  await tick(/^Vitamin D/);
  await expect(page.getByText('1 of 1 taken')).toBeAttached();
  await link('New entry');
  await type('Metric', 'Weight');
  await type('Value in kg', '72.4');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Reading saved.')).toBeVisible();
  await tabTo(page, page.getByRole('link', { name: 'Home', exact: true }), 'Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByText('72.4 kg', { exact: true })).toBeVisible();
});

test('visit prep: ask a question, download the summary and record the outcome by keyboard', async ({ page }) => {
  await seedVisits(page);
  await enterAsGuest(page);
  const { link, button, type } = keys(page);
  await link('Visits');
  await type('Add a question', 'Is the dose still right?');
  await page.keyboard.press('Enter');
  await expect(page.getByText('1 question saved for this visit.')).toBeVisible();

  const downloading = page.waitForEvent('download');
  await button('Download summary');
  await downloading;
  await expect(page.getByText('Summary downloaded.', { exact: true })).toBeVisible();

  await type('What the doctor said', 'All fine');
  await type('Follow-up date', '02202025');
  await button('Save visit notes');
  await expect(page.getByText('Follow-up booked for Thu 20 Feb, 14:00.')).toBeVisible();
});

test('plan and routines: book a repeating appointment and set a routine by keyboard', async ({ page }) => {
  // A Wednesday.
  await page.clock.setFixedTime(new Date('2025-01-15T10:00:00'));
  await enterAsGuest(page, '/plan');
  const { link, button, type } = keys(page);
  await tabTo(page, page.getByRole('button', { name: /^Wednesday 15 January 2025/ }));
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('button', { name: /^Thursday 16 January 2025/ })).toBeFocused();
  await button('Book on this day');
  await expect(page.getByRole('heading', { name: 'Book an appointment' })).toBeFocused();
  await type('Doctor', 'Dr. Example');
  await type('Repeats', 'Every month');
  await type('Time', '0930a');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Appointment booked.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Thursday 16 January 2025, .* at 09:30/ })).toBeVisible();

  await tabTo(page, page.getByRole('link', { name: 'Routines', exact: true }), 'Shift+Tab');
  await page.keyboard.press('Enter');
  await type('What to log', 'Weight');
  await button('Add routine');
  await expect(page.getByRole('region', { name: 'Routines today' })).toContainText('0 of 1');
  await link('Home');
  await expect(page.getByRole('region', { name: 'Routines due' })).toContainText('Weight');
});

test('own your data: download it, then delete the account by keyboard', async ({ page }) => {
  const tables: Tables = new Map();
  await stubAccount(page, tables);
  await page.goto(`${ACCOUNTS_URL}/sign-in`);
  await signInByKeys(page);
  const { link, button, type } = keys(page);
  await link('Account');

  const downloading = page.waitForEvent('download');
  await button('Download my data');
  await downloading;

  await type('Type DELETE to confirm', 'DELETE');
  await button('Delete account and data');
  await expect(page.getByRole('heading', { name: 'Your account was deleted' })).toBeFocused();
});
