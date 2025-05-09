// Smoke test of a built or deployed app: node scripts/smoke.mjs [url] [--accounts]
// Without a URL it serves dist-ng/ with the headers from vercel.json. It works as a
// guest, so it writes nothing to a server. --accounts requires the sign-in form.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const args = process.argv.slice(2);
const accounts = args.includes('--accounts');
const target = args.find((arg) => !arg.startsWith('--'));
const hosting = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const headers = Object.fromEntries(hosting.headers[0].headers.map(({ key, value }) => [key, value]));

const server = target
  ? null
  : await preview({ configFile: false, build: { outDir: 'dist-ng/browser' }, preview: { port: 0, headers } });
const base = new URL(target ?? server.resolvedUrls.local[0]).origin;
const browser = await chromium.launch();

try {
  const deep = await fetch(`${base}/track`);
  assert.equal(deep.status, 200, 'a deep link must serve the app');
  for (const [key, value] of Object.entries(headers)) {
    // A host may set its own, stricter transport security.
    if (key === 'Strict-Transport-Security') assert.ok(deep.headers.get(key), `missing ${key}`);
    else assert.equal(deep.headers.get(key), value, `header ${key}`);
  }

  const page = await browser.newPage({ colorScheme: 'light' });
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  await page.addInitScript((date) => {
    const stamp = { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    const appointment = { id: 'smoke', doctorName: 'Dr. Smoke', type: 'general', date, time: '12:00', status: 'scheduled', recurrence: 'none', ...stamp };
    localStorage.setItem('healthsync_appointments', JSON.stringify([appointment]));
    localStorage.setItem('healthsync_color_scheme', 'dark');
  }, tomorrow);

  const open = async (path, heading) => {
    await page.goto(`${base}${path}`);
    const guest = page.getByRole('button', { name: 'Continue without account' });
    const title = page.getByRole('heading', { level: 1, name: heading });
    await title.waitFor();
    if (!['/account', '/sign-in'].includes(path)) await guest.click();
    await page.waitForLoadState('networkidle');
  };
  const screens = [['/', 'Home'], ['/track', 'Track'], ['/plan', 'Plan'], ['/meds', 'Meds'], ['/visits', 'Visits'],
    ['/routines', 'Routines'], ['/trends', 'Trends'], ['/care', 'Care'], ['/account', 'Account'], ['/sign-in', 'Sign in']];
  for (const [path, heading] of screens) await open(path, heading);

  if (accounts) await page.getByLabel('Email').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.style.colorScheme), 'dark', 'stored theme');

  await open('/track', 'Track');
  await page.getByLabel('Metric', { exact: true }).selectOption('Heart rate');
  await page.getByLabel('Value in bpm').fill('72');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await page.getByText('Reading saved.').waitFor();

  // The PDF library loads on demand, so this covers it under the content security policy.
  await open('/visits', 'Visits');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download summary' }).click();
  await download;

  assert.deepEqual(problems, [], 'errors in the browser console');
  console.log(`Smoke test: PASS (${target ? base : 'local build'}${accounts ? ', accounts' : ''})`);
} finally {
  await browser.close();
  await server?.close();
}
