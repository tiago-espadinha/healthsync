import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { SIGN_IN_STEPS, signIn, stubAccount } from './account.ts';
import { ACCOUNTS_URL, ANGULAR_OPEN, ANGULAR_SCREENS, ANGULAR_URL } from './app.ts';
import { seedGuestData, seedMeds, seedRoutines, seedTrends, seedVisits } from './sample-data.ts';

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

/** Screenshots at every width with a check for sideways scrolling, and axe on the narrowest and widest layout. */
async function checkWidths(page: Page, testInfo: TestInfo, screen: string, state: string, theme: string) {
  const found: string[] = [];
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect.soft(overflow, `sideways overflow with ${state} at ${width}px`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `screenshots/angular-${screen.toLowerCase()}-${state}-${theme}-${width}.png`, fullPage: true });
    if (width === 375 || width === 1280) found.push(...(await scan(page, testInfo, `${screen} ${state} at ${width}px`)));
  }
  return found;
}

const RUNS = [375, 1280].flatMap((width) => (['light', 'dark'] as const).map((theme) => ({ width, theme })));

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
    const check = async (state: string) => found.push(...(await checkWidths(page, testInfo, 'Plan', state, theme)));

    await page.getByRole('button', { name: 'Book on this day' }).click();
    await page.getByRole('button', { name: 'Book appointment' }).click();
    await expect(page.getByText('Enter a full time.')).toBeVisible();
    await page.getByRole('button', { name: /^Cancel General/ }).click();
    await check('errors');
    await page.getByRole('button', { name: /^Only this date: cancel/ }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByText('Date cancelled.')).toBeVisible();
    await check('date-cancelled');
    await page.getByRole('button', { name: /^Restore General/ }).click();
    await page.getByRole('button', { name: /^Edit General/ }).click();
    await expect(page.getByRole('radio', { name: 'Only this date' })).toBeChecked();
    await check('edit-one-date');
    await page.getByRole('radio', { name: 'Every date, past ones included' }).check();
    await check('edit-every-date');
    await page.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: /^Cancel General/ }).click();
    await page.getByRole('button', { name: /^Every date: cancel/ }).click();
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

for (const theme of ['light', 'dark'] as const) {
  test(`axe reports no violations in the states of Meds for a guest in ${theme} mode`, async ({ page }, testInfo) => {
    // Headless Chromium blocks notifications even when a test grants them.
    await page.addInitScript(() => { window.Notification = class { static permission = 'granted'; } as unknown as typeof Notification; });
    await page.emulateMedia({ colorScheme: theme });
    await seedMeds(page);
    const found: string[] = [];
    const check = async (state: string) => found.push(...(await checkWidths(page, testInfo, 'Meds', state, theme)));
    const button = (name: string | RegExp) => page.getByRole('button', { name });

    await page.goto(`${ANGULAR_URL}/meds`);
    await button('Continue without account').click();
    await page.getByRole('checkbox', { name: /notifications/i }).check();
    await expect(page.getByText('Tonight at 21:00, reminder at 21:00')).toBeVisible();
    await expect(page.getByText('10 left, refill soon')).toBeVisible();
    await check('reminders');

    await button(/^Edit Magnesium/).click();
    await page.getByLabel('Name', { exact: true }).fill('');
    await page.getByLabel('Pills left, optional').fill('some');
    await button('Save changes').click();
    await expect(page.getByText('Enter the name of the medication.')).toBeVisible();
    await button('Delete medication').click();
    await check('errors');

    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; });
    await page.getByLabel('Name', { exact: true }).fill('Magnesium');
    await page.getByLabel('Pills left, optional').fill('30');
    await button('Save changes').click();
    await expect(page.getByRole('alert')).toContainText('Could not save.');
    await page.getByRole('checkbox', { name: /Magnesium/ }).click();
    await expect(page.getByRole('alert')).toHaveCount(2);
    await expect(page.getByRole('checkbox', { name: /Magnesium/ })).not.toBeChecked();
    await check('failed');
    expect(found).toEqual([]);
  });

  test(`axe reports no violations in Meds without medications in ${theme} mode`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    const found: string[] = [];
    const check = async (state: string) => found.push(...(await checkWidths(page, testInfo, 'Meds', state, theme)));
    const enter = page.getByRole('button', { name: 'Continue without account' });

    await page.goto(`${ANGULAR_URL}/meds`);
    await enter.click();
    await expect(page.getByText('No medication added yet.')).toHaveCount(3);
    await check('empty');

    await page.evaluate(() => localStorage.setItem('healthsync_medications', '{broken'));
    await page.reload();
    await enter.click();
    await expect(page.getByRole('alert')).toContainText('could not be read');
    await expect(page.getByRole('button', { name: 'New medication' })).toHaveCount(0);
    await check('unreadable');
    expect(found).toEqual([]);
  });

  test(`axe reports no violations while Home loads for an account in ${theme} mode`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await stubAccount(page);
    // Never answered, so that Home stays loading.
    await page.route('**/rest/v1/**', () => {});

    await signIn(page);
    await expect(page.getByText('Loading…')).toHaveCount(6);
    expect(await checkWidths(page, testInfo, 'Home', 'loading', theme)).toEqual([]);
  });

  test(`axe reports no violations while entries move to an account in ${theme} mode`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await stubAccount(page);
    await seedGuestData(page);
    await signIn(page);
    const offer = page.locator('hs-device-import');
    await expect(offer.getByRole('heading')).toHaveText('Move 7 entries to your account?');
    const found = await checkWidths(page, testInfo, 'Home', 'import', theme);

    const uploads = '**/rest/v1/health_records*';
    await page.route(uploads, (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, json: { message: 'refused' } })
        : route.fallback());
    await offer.getByRole('button', { name: 'Import 7 entries' }).click();
    await expect(offer.getByRole('alert')).toBeVisible();
    found.push(...(await checkWidths(page, testInfo, 'Home', 'import-failed', theme)));

    await page.unroute(uploads);
    await offer.getByRole('button', { name: 'Try again' }).click();
    await expect(offer.getByRole('status')).toHaveText('7 entries moved to your account.');
    found.push(...(await checkWidths(page, testInfo, 'Home', 'import-done', theme)));

    await page.addInitScript(() => localStorage.setItem('healthsync_symptoms', '{'));
    await page.reload();
    await expect(offer.getByRole('heading')).toHaveText("These entries can't be imported");
    found.push(...(await checkWidths(page, testInfo, 'Home', 'import-unreadable', theme)));
    expect(found).toEqual([]);
  });

  test(`axe reports no violations in the states of Meds for an account in ${theme} mode`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.clock.setFixedTime(new Date('2025-01-15T10:00:00'));
    await stubAccount(page);
    const found: string[] = [];
    const check = async (state: string) => found.push(...(await checkWidths(page, testInfo, 'Meds', state, theme)));

    let answer = () => {};
    const waiting = new Promise<void>((done) => { answer = done; });
    let failing = true;
    const stamp = { created_at: '2025-01-10T08:00:00Z', updated_at: '2025-01-15T08:05:00Z' };
    const rows = [
      { id: 'm1', name: 'Vitamin D', dosage: '1000 IU', time: '08:00:00', taken_today: true, pill_count: 9, full_count: 60, ...stamp },
      { id: 'm2', name: 'Magnesium', dosage: null, time: '21:00:00', taken_today: false, pill_count: null, full_count: null, ...stamp },
    ];
    await page.route(/\/rest\/v1\/(medications|rpc)\b/, async (route) => {
      await waiting;
      // Long enough for the browser to render the disabled form.
      await new Promise((done) => setTimeout(done, 200));
      const headers = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*',
        'access-control-expose-headers': 'content-range',
        // The list is loaded with a count of its rows.
        'content-range': `0-${rows.length - 1}/${rows.length}`,
      };
      // A status that the client does not try again by itself.
      if (failing) await route.fulfill({ status: 400, headers, json: { message: 'refused' } });
      else await route.fulfill({ status: 200, headers, json: rows });
    });

    await signIn(page);
    await page.goto(`${ACCOUNTS_URL}/meds`);
    await expect(page.getByText('Loading your medications…')).toHaveCount(3);
    await check('loading');

    answer();
    await expect(page.getByRole('button', { name: /^Retry/ })).toBeVisible();
    await check('not-loaded');

    failing = false;
    await page.getByRole('button', { name: /^Retry/ }).click();
    await expect(page.getByRole('img', { name: /^Vitamin D: / })).toBeVisible();
    await expect(page.getByText('9 left, refill soon')).toBeVisible();
    await page.getByRole('button', { name: /^Edit Vitamin D/ }).click();
    await expect(page.getByLabel('Pills left, optional')).toHaveValue('9');
    await check('account');

    failing = true;
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('alert')).toContainText('Could not save.');
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeFocused();
    expect(found).toEqual([]);
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`axe reports no violations in the states of Visits for a guest in ${theme} mode`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await seedVisits(page);
    const found: string[] = [];
    const check = async (state: string) => found.push(...(await checkWidths(page, testInfo, 'Visits', state, theme)));
    const button = (name: string) => page.getByRole('button', { name });
    const open = async (path: string) => {
      await page.goto(ANGULAR_URL + path);
      await button('Continue without account').click();
    };

    await open('/visits');
    await page.getByLabel('Add a question').fill('日 still fine?');
    await button('Add').click();
    await button('Download summary').click();
    await expect(page.getByText('replaced with a question mark')).toBeVisible();
    await page.getByLabel('Follow-up date').fill('2025-02-20');
    await button('Save visit notes').click();
    await expect(page.getByText('Follow-up booked for')).toBeVisible();
    await check('prepared');

    await button('Add').click();
    await page.getByLabel('Follow-up date').fill('2025-01-20');
    await button('Save visit notes').click();
    await expect(page.getByText('Choose a day after the visit.')).toBeVisible();
    await check('errors');

    await page.evaluate(() => {
      Storage.prototype.setItem = () => { throw new Error('full'); };
      URL.createObjectURL = () => { throw new Error('refused'); };
    });
    await page.getByLabel('Add a question').fill('Lost?');
    await button('Add').click();
    await page.getByLabel('Follow-up date').fill('2025-02-21');
    await button('Save visit notes').click();
    await button('Download summary').click();
    await expect(page.getByRole('alert')).toHaveCount(3);
    await check('failed');

    await open('/visits/off/2025-01-24');
    await expect(page.getByText('This visit was cancelled.')).toBeVisible();
    await check('cancelled');

    await open('/visits/next/2025-01-22');
    await expect(page.getByText('There is no visit at this address.')).toBeVisible();
    await check('not-found');

    await page.evaluate(() => {
      for (const key of ['health_records', 'medications', 'symptoms', 'visits']) localStorage.setItem(`healthsync_${key}`, '{broken');
    });
    await open('/visits');
    await expect(page.getByText('some of it could not be loaded')).toBeVisible();
    await check('unreadable');
    expect(found).toEqual([]);
  });

  test(`axe reports no violations in Visits without data in ${theme} mode`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.clock.setFixedTime(new Date('2025-01-15T10:00:00'));
    const found: string[] = [];
    const check = async (state: string) => found.push(...(await checkWidths(page, testInfo, 'Visits', state, theme)));
    const enter = page.getByRole('button', { name: 'Continue without account' });

    await page.goto(`${ANGULAR_URL}/visits`);
    await enter.click();
    await expect(page.getByText('No visit coming up.')).toBeVisible();
    await check('none');

    const stamp = { createdAt: '2025-01-02T09:00:00Z', updatedAt: '2025-01-02T09:00:00Z' };
    const only = { id: 'only', doctorName: 'Dr. Example', type: 'dental', date: '2025-01-15', time: '14:00', status: 'scheduled', recurrence: 'none', ...stamp };
    await page.evaluate((row) => localStorage.setItem('healthsync_appointments', row), JSON.stringify([only]));
    await page.reload();
    await enter.click();
    await expect(page.getByText('No earlier visit to Dr. Example was found in Plan.')).toBeVisible();
    await check('empty');
    expect(found).toEqual([]);
  });

  for (const [path, screen, retries] of [['/care', 'Care', 4], ['/routines', 'Routines', 1], ['/trends', 'Trends', 4]] as const) {
    test(`axe reports no violations while ${screen} loads for an account, and when that fails, in ${theme} mode`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: theme });
      await stubAccount(page);
      let answer = () => {};
      const waiting = new Promise<void>((done) => { answer = done; });
      const synced = /\/rest\/v1\/(symptoms|doctor_contacts|visits|routines|targets|emergency_card|checkups|medications)\b/;
      await page.route(synced, async (route) => {
        await waiting;
        // A status that the client does not try again by itself.
        await route.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, json: { message: 'refused' } });
      });

      await signIn(page);
      await page.goto(`${ACCOUNTS_URL}${path}`);
      await expect(page.getByText('Loading…').first()).toBeVisible();
      const found = await checkWidths(page, testInfo, screen, 'loading', theme);
      answer();
      await expect(page.getByRole('button', { name: /^Retry/ })).toHaveCount(retries);
      found.push(...(await checkWidths(page, testInfo, screen, 'not-loaded', theme)));
      expect(found).toEqual([]);
    });
  }

  test(`axe reports no violations in the states of Visits for an account in ${theme} mode`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.clock.setFixedTime(new Date('2025-01-15T10:00:00'));
    await stubAccount(page);
    const found: string[] = [];
    const check = async (state: string) => found.push(...(await checkWidths(page, testInfo, 'Visits', state, theme)));
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-expose-headers': 'content-range',
      'content-range': '*/0',
    };
    const stamp = { created_at: '2025-01-02T08:00:00Z', updated_at: '2025-01-02T08:00:00Z' };
    const row = { id: 'a1', doctor_name: 'Dr. Example', type: 'general', date: '2025-01-23', time: '14:00:00', status: 'scheduled', recurrence: 'none', ...stamp };
    await page.route('**/rest/v1/appointments*', (route) => route.fulfill({ status: 200, headers, json: [row] }));
    let failing = true;
    // A status that the client does not try again by itself.
    await page.route(/\/rest\/v1\/(health_records|medications)\b/, (route) =>
      failing ? route.fulfill({ status: 400, headers, json: { message: 'refused' } }) : route.fulfill({ status: 200, headers, json: [] }));

    await signIn(page);
    await page.goto(`${ACCOUNTS_URL}/visits`);
    await expect(page.getByRole('button', { name: /^Retry/ })).toHaveCount(2);
    await expect(page.getByRole('button', { name: 'Download summary' })).toHaveAttribute('aria-disabled', 'true');
    await check('not-loaded');

    failing = false;
    await page.getByRole('button', { name: /^Retry (Since|The)/ }).click();
    // The doses are in the same block, with their own retry.
    await check('doses-not-loaded');
    await page.getByRole('button', { name: 'Retry Doses' }).click();
    await expect(page.getByText('None recorded.')).toBeVisible();
    await expect(page.getByText('kept in this browser')).toHaveCount(0);
    await check('account');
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

for (const theme of ['light', 'dark'] as const) {
  test(`axe reports no violations in the states of Routines in ${theme} mode`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await seedRoutines(page);
    const found: string[] = [];
    const check = async (screen: string, state: string) => found.push(...(await checkWidths(page, testInfo, screen, state, theme)));
    const enter = page.getByRole('button', { name: 'Continue without account' });

    await page.goto(ANGULAR_URL);
    await enter.click();
    await expect(page.getByRole('region', { name: 'Routines due' })).toBeVisible();
    await check('Home', 'routines-due');

    await page.goto(`${ANGULAR_URL}/routines`);
    await enter.click();
    await expect(page.getByText('done so far')).toBeVisible();
    await check('Routines', 'filled');
    await page.getByRole('button', { name: /^Edit Sleep/ }).click();
    await expect(page.getByRole('heading', { name: 'Edit routine' })).toBeFocused();
    await page.getByLabel('Time', { exact: true }).fill('');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Enter a full time.')).toBeVisible();
    await page.getByRole('button', { name: /^Delete Weight/ }).click();
    await check('Routines', 'errors');
    expect(found).toEqual([]);
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`axe reports no violations in the states of Trends in ${theme} mode`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await seedTrends(page);
    const found: string[] = [];
    const check = async (state: string) => found.push(...(await checkWidths(page, testInfo, 'Trends', state, theme)));
    const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });

    await page.goto(`${ANGULAR_URL}/trends`);
    await button('Continue without account').click();
    await expect(page.getByRole('img', { name: /^Systolic/ })).toBeVisible();
    await check('pressure');
    for (const metric of ['Weight', 'Sleep', 'Heart rate']) {
      await button(metric).click();
      await expect(button(metric)).toHaveAttribute('aria-pressed', 'true');
      await check(metric.toLowerCase().replace(' ', '-'));
    }
    await button(/^Add to questions/).click();
    await button('Edit sleep target').click();
    await page.getByLabel('Minutes').fill('99');
    await button('Save').click();
    await expect(page.getByText('Enter whole minutes from 0 to 59.')).toBeVisible();
    await check('errors');
    expect(found).toEqual([]);
  });

  test(`axe reports no violations in Trends without entries in ${theme} mode`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(`${ANGULAR_URL}/trends`);
    await page.getByRole('button', { name: 'Continue without account' }).click();
    await expect(page.getByText('No blood pressure logged in the last 7 days.')).toBeVisible();
    expect(await checkWidths(page, testInfo, 'Trends', 'unused', theme)).toEqual([]);
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`axe reports no violations in Trends with unreadable entries in ${theme} mode`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await seedTrends(page);
    // Readings stay readable, so that the blocks show what else is missing.
    await page.addInitScript(() => {
      for (const key of ['healthsync_symptoms', 'healthsync_targets']) localStorage.setItem(key, '{');
    });
    await page.goto(`${ANGULAR_URL}/trends`);
    await page.getByRole('button', { name: 'Continue without account' }).click();
    await expect(page.getByText('Your target could not be read')).toBeVisible();
    expect(await checkWidths(page, testInfo, 'Trends', 'unreadable', theme)).toEqual([]);
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`axe reports no violations in the states of Care in ${theme} mode`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    const found: string[] = [];
    const check = async (state: string) => found.push(...(await checkWidths(page, testInfo, 'Care', state, theme)));
    const button = (name: string | RegExp) => page.getByRole('button', { name });
    const enter = button('Continue without account');

    await page.goto(`${ANGULAR_URL}/care`);
    await enter.click();
    await expect(page.getByText('No doctor added yet.')).toBeVisible();
    await check('empty');

    await button('New doctor').click();
    await button('Add doctor').click();
    await expect(page.getByText('Enter the name.')).toBeVisible();
    await button('Edit card').click();
    await check('forms');

    await page.getByLabel('Allergies, optional').fill('Penicillin');
    await button('Save card').click();
    await page.getByLabel('Name', { exact: true }).fill('Dr. Example');
    await page.getByLabel('Specialty').fill('Cardiology');
    await page.getByLabel('Phone', { exact: true }).fill('210 000 000');
    await button('Add doctor').click();
    await button('Delete Dr. Example').click();
    await check('filled');

    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; });
    await button(/^Yes, delete/).click();
    await button('Edit card').click();
    await button('Save card').click();
    await expect(page.getByRole('alert')).toHaveCount(2);
    await check('failed');

    // Gives back the storage that refused to write.
    await page.reload();
    await page.evaluate(() => {
      for (const key of ['emergency_card', 'doctor_contacts', 'medications', 'checkups']) localStorage.setItem(`healthsync_${key}`, '{broken');
    });
    await page.reload();
    await enter.click();
    await expect(page.getByRole('alert')).toHaveCount(4);
    await check('unreadable');
    expect(found).toEqual([]);
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`axe reports no violations in stock and checkups on Care in ${theme} mode`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    const found: string[] = [];
    const check = async (state: string) => found.push(...(await checkWidths(page, testInfo, 'Care', state, theme)));
    const button = (name: string | RegExp) => page.getByRole('button', { name });
    const stamp = { createdAt: '2025-01-02T09:00:00Z', updatedAt: '2025-01-02T09:00:00Z' };
    const day = (ahead: number) => new Date(Date.now() + ahead * 86_400_000).toISOString().slice(0, 10);
    const medication = (name: string, pillCount: number) =>
      ({ id: name, name, dosage: '10 mg', time: '08:00', takenToday: false, pillCount, fullCount: 90, ...stamp });
    const checkup = (name: string, everyMonths: number, change = {}) => ({ id: name, name, everyMonths, ...change, ...stamp });
    const data = {
      healthsync_medications: [medication('Lisinopril', 9), medication('Magnesium', 26), medication('Vitamin D', 42)],
      healthsync_appointments: [{
        id: 'a', doctorName: 'Dr. Example', type: 'dental', date: day(20), time: '09:00', status: 'scheduled',
        recurrence: 'none', ...stamp,
      }],
      healthsync_checkups: [
        checkup('Flu vaccine', 12, { lastDone: day(-400) }),
        checkup('Dentist', 6, { appointmentId: 'a' }),
        checkup('Eye test', 24, { lastDone: day(-30) }),
        checkup('Blood test', 12),
      ],
    };
    await page.addInitScript((entries) => {
      for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, JSON.stringify(value));
    }, data);

    await page.goto(`${ANGULAR_URL}/care`);
    await button('Continue without account').click();
    await expect(page.getByText('Overdue')).toBeVisible();
    await check('stocked');

    await button('Mark as refilled').click();
    await button('Save refill').click();
    await button('New checkup').click();
    await button('Add checkup').click();
    await button('Delete Flu vaccine').click();
    await expect(page.getByText('Enter the name.')).toBeVisible();
    await check('stock-forms');

    await page.getByRole('link', { name: 'Book Blood test' }).click();
    await expect(page.getByText('For your checkup: Blood test')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Book an appointment' })).toBeFocused();
    found.push(...(await checkWidths(page, testInfo, 'Plan', 'checkup', theme)));
    expect(found).toEqual([]);
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`axe reports no violations in the states of Account in ${theme} mode`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await stubAccount(page);
    await signIn(page);
    await page.goto(`${ACCOUNTS_URL}/account`);
    const found: string[] = [];
    const check = async (state: string) => found.push(...(await checkWidths(page, testInfo, 'Account', state, theme)));

    await expect(page.getByRole('button', { name: 'Download my data' })).toBeVisible();
    await check('account');
    await page.getByLabel('Type DELETE to confirm').fill('no');
    await page.getByLabel('Type DELETE to confirm').press('Enter');
    await expect(page.getByText('Type DELETE in capital letters.')).toBeVisible();
    await check('confirmation-refused');
    await page.getByLabel('Type DELETE to confirm').fill('DELETE');
    await page.getByRole('button', { name: 'Delete account and data' }).click();
    await expect(page.getByRole('heading', { name: 'Your account was deleted' })).toBeVisible();
    await check('deleted');
    expect(found).toEqual([]);
  });
}
