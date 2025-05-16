import { expect, type Page, type Request } from '@playwright/test';
import { ACCOUNTS_URL, SUPABASE_URL } from './app.ts';

export const ACCOUNT = { email: 'person@example.test', password: 'correct-password' };

type Row = Record<string, unknown>;
/** The rows of each table, which two devices can share. */
export type Tables = Map<string, Row[]>;

/**
 * Answers a request to one table and remembers what it changed. Knows only what the app sends:
 * `eq`, `gt` and `in` filters, one row or a list per write, and the questions inside a visit.
 * A deletion leaves the rows of other tables alone, unlike in the database.
 */
function answerRest(request: Request, tables: Tables): { rows: Row[]; count: number } {
  const url = new URL(request.url());
  const table = url.pathname.split('/').at(-1)!;
  const rows = tables.get(table) ?? [];
  const filters = [...url.searchParams].flatMap(([column, value]) => {
    const [, operator, operand] = /^(eq|gt|in)\.(.*)$/.exec(value) ?? [];
    if (!operator) return [];
    const listed = operand.replace(/^\(|\)$/g, '').split(',').map((item) => item.replace(/^"|"$/g, ''));
    return [(row: Row) => {
      const stored = String(row[column]);
      return operator === 'gt' ? stored > operand : operator === 'in' ? listed.includes(stored) : stored === operand;
    }];
  });
  const matches = (row: Row) => filters.every((filter) => filter(row));
  const now = new Date().toISOString();
  let found = rows.filter(matches);

  if (request.method() === 'POST') {
    const prefer = request.headers()['prefer'] ?? '';
    // An upsert that names no columns goes by the id.
    const conflict = url.searchParams.get('on_conflict')?.split(',') ?? (prefer.includes('resolution=') ? ['id'] : undefined);
    found = ([request.postDataJSON()].flat() as Row[]).flatMap((sent) => {
      const old = conflict && rows.find((row) => conflict.every((column) => row[column] === sent[column]));
      if (!old) rows.push({ id: crypto.randomUUID(), created_at: now, recorded_at: now, updated_at: now, ...sent });
      else if (prefer.includes('resolution=ignore-duplicates')) return [];
      else Object.assign(old, sent, { updated_at: now });
      return [old ?? rows.at(-1)!];
    });
  } else if (request.method() === 'PATCH') {
    for (const row of found) Object.assign(row, request.postDataJSON(), { updated_at: now });
  }
  tables.set(table, request.method() === 'DELETE' ? rows.filter((row) => !matches(row)) : rows);

  if (table === 'visits') {
    const questions = tables.get('visit_questions') ?? [];
    found = found.map((row) => ({ ...row, visit_questions: questions.filter(({ visit_id }) => visit_id === row.id) }));
  }
  return { rows: found.toSorted((a, b) => String(a.id).localeCompare(String(b.id))), count: found.length };
}

/** Changes one date of a series like the function of the database. */
function changeDate(sent: Row, tables: Tables): Row {
  const appointment = tables.get('appointments')!.find(({ id }) => id === sent.appointment)!;
  const exceptions = { ...(appointment.exceptions as Row | undefined) };
  if (sent.change) exceptions[sent.day as string] = sent.change;
  else delete exceptions[sent.day as string];
  return Object.assign(appointment, { exceptions });
}

/** Changes a medication like the two functions of the database, without the ticks from before `dose_days`. */
function answerFunction(name: string, sent: Row, tables: Tables): Row {
  if (name === 'change_appointment_date') return changeDate(sent, tables);
  const medication = tables.get('medications')!.find(({ id }) => id === sent.medication)!;
  const days = tables.get('dose_days') ?? [];
  if (name === 'edit_medication') {
    const changes = sent.changes as Row;
    // A new count already includes the earlier ticks.
    if ('pill_count' in changes) for (const day of days) if (day.medication_id === medication.id) day.pill = false;
    return Object.assign(medication, changes);
  }

  const isDose = (row: Row) => row.medication_id === medication.id && row.day === sent.dose_day;
  const old = days.find(isDose);
  const count = medication.pill_count as number | null;
  if (sent.taken && !old) {
    const pill = (count ?? 0) > 0;
    days.push({ id: crypto.randomUUID(), medication_id: medication.id, day: sent.dose_day, pill });
    if (pill) medication.pill_count = count! - 1;
  } else if (!sent.taken && old?.pill) medication.pill_count = count! + 1;
  tables.set('dose_days', sent.taken ? days : days.filter((row) => !isDose(row)));
  return medication;
}

/** Answers for the Supabase project that `ACCOUNTS_URL` is built with. Every table starts empty, unless `tables` is given. */
export async function stubAccount(page: Page, tables: Tables = new Map()) {
  const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', email: ACCOUNT.email };
  await page.route(`${SUPABASE_URL}/**`, async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const answer = (status: number, json: unknown, count = 0) =>
      route.fulfill({
        status,
        json,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': request.headers()['access-control-request-headers'] ?? '*',
          'access-control-allow-methods': '*',
          'access-control-expose-headers': 'content-range',
          'content-range': `*/${count}`,
        },
      });
    if (request.method() === 'OPTIONS') return answer(200, []);
    if (pathname === '/rest/v1/rpc/delete_account') {
      tables.clear();
      return answer(200, null);
    }
    if (pathname.startsWith('/rest/v1/rpc/')) {
      return answer(200, answerFunction(pathname.split('/').at(-1)!, request.postDataJSON() as Row, tables));
    }
    if (pathname.startsWith('/rest/')) {
      const { rows, count } = answerRest(request, tables);
      const single = request.headers()['accept']?.includes('vnd.pgrst.object');
      return answer(200, single ? rows[0] : rows, count);
    }
    if (pathname === '/auth/v1/signup') return answer(200, user);
    if (pathname === '/auth/v1/logout') return answer(200, {});
    if (pathname !== '/auth/v1/token') return answer(404, {});
    if (request.postDataJSON().password !== ACCOUNT.password) {
      return answer(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
    }
    return answer(200, {
      access_token: 'not-a-real-token',
      refresh_token: 'not-a-real-token',
      token_type: 'bearer',
      expires_in: 3600,
      user,
    });
  });
}

async function sendForm(page: Page, button: string, password = ACCOUNT.password) {
  await page.getByRole('textbox', { name: 'Email' }).fill(ACCOUNT.email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: button, exact: true }).click();
}

export async function signIn(page: Page) {
  await page.goto(`${ACCOUNTS_URL}/sign-in`);
  await sendForm(page, 'Sign in');
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
}

/** What `/sign-in` shows, in an order in which each step can follow the one before. */
export const SIGN_IN_STEPS: { name: string; open(page: Page): Promise<void> }[] = [
  {
    name: 'form',
    async open(page) {
      await page.goto(`${ACCOUNTS_URL}/sign-in`);
      await expect(page.getByLabel('Password')).toBeVisible();
    },
  },
  {
    name: 'refused',
    async open(page) {
      await sendForm(page, 'Sign in', 'wrong');
      await expect(page.getByRole('alert')).toHaveText('Invalid login credentials');
    },
  },
  {
    name: 'field messages',
    async open(page) {
      await page.getByRole('button', { name: 'Create an account' }).click();
      await sendForm(page, 'Create account', 'short');
      await expect(page.getByText('Use at least 6 characters.')).toBeVisible();
    },
  },
  {
    name: 'check email',
    async open(page) {
      await sendForm(page, 'Create account');
      await expect(page.getByRole('heading', { name: 'Check your email' })).toBeFocused();
    },
  },
  {
    name: 'signed in',
    async open(page) {
      await page.getByRole('button', { name: 'Back to sign in' }).click();
      await sendForm(page, 'Sign in');
      await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeFocused();
      await page.goto(`${ACCOUNTS_URL}/sign-in`);
      await expect(page.getByText(ACCOUNT.email)).toBeVisible();
    },
  },
];
