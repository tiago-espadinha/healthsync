import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { App } from './app';
import { routes } from './app.routes';
import { AUTH_CLIENT } from './data/auth';
import { DATA_API } from './data/account-data';
import type { DataApi } from './data/collections';
import { fakeAuth } from './data/fake-auth';

const medication = { id: 'm1', name: 'Synthetic', time: '08:00', takenToday: false };

const now = new Date().toISOString();
const reading = (value: number) => ({ id: `r${value}`, type: 'heart_rate', value, unit: 'BPM', recordedAt: now });
/** What the server returns, which depends on who is signed in. */
let serverReadings: unknown[] = [];

async function open(path = '/', client: unknown = null) {
  const none = async () => [];
  const api = { fetchHealthRecords: async () => serverReadings, fetchAppointments: none, fetchMedications: none };
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      { provide: AUTH_CLIENT, useValue: client },
      { provide: DATA_API, useValue: api as unknown as DataApi },
    ],
  });
  const fixture = TestBed.createComponent(App);
  const router = TestBed.inject(Router);
  const page = fixture.nativeElement as HTMLElement;
  // Focus only works on elements in the document.
  document.body.append(page);
  const go = async (url: string) => {
    await router.navigateByUrl(url);
    await fixture.whenStable();
  };
  await go(path);
  return {
    fixture,
    router,
    page,
    go,
    heading: () => page.querySelector('h1'),
    gate: () => page.querySelector<HTMLButtonElement>('main button'),
  };
}

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
    serverReadings = [];
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('asks before opening guest mode, then shows the readings at the same address', async () => {
    const { fixture, router, page, heading, gate } = await open('/track');
    expect(heading()?.textContent).toBe('Track');
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(page.querySelector('form')).toBeNull();

    gate()!.click();
    await fixture.whenStable();
    expect(page.querySelector('form')).not.toBeNull();
    expect(page.textContent).toContain('No entries yet');
    expect(router.url).toBe('/track');
    expect(document.activeElement).toBe(heading());
  });

  it('starts the medication reminders', async () => {
    const sent = vi.fn();
    vi.stubGlobal('Notification', Object.assign(function (title: string) { sent(title); }, { permission: 'granted' }));
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 0, 1, 8, 1) });
    localStorage.setItem('healthsync_reminders_enabled', 'true');
    localStorage.setItem('healthsync_medications', JSON.stringify([medication]));

    const { fixture, gate } = await open();
    expect(sent).not.toHaveBeenCalled();
    gate()!.click();
    await fixture.whenStable();
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('links to every screen that has an address', async () => {
    const { page } = await open();
    const linked = new Set([...page.querySelectorAll('nav a')].map((link) => link.getAttribute('href')));
    expect([...linked]).toEqual(routes.filter(({ path }) => path !== '**' && !path!.includes(':')).map((route) => `/${route.path}`));
  });

  it('marks More and its own row of links on the screens behind it', async () => {
    const { page, go } = await open('/plan');
    const more = () => [...page.querySelectorAll('header nav a')].find((link) => link.textContent === 'More')!;
    const row = () => page.querySelector('[aria-label="More sections"]');
    expect(more().hasAttribute('aria-current')).toBe(false);
    expect(row()).toBeNull();

    await go('/care');
    expect(more().getAttribute('aria-current')).toBe('true');
    expect(row()!.querySelector('[aria-current="page"]')!.textContent!.trim()).toBe('Care');

    await go('/visits/a/2026-01-31');
    expect(more().getAttribute('aria-current')).toBe('true');
    expect(row()!.querySelector('[aria-current="page"]')!.textContent!.trim()).toBe('Visits');
  });

  it('skips to the content without changing the address', async () => {
    const { page, router } = await open('/plan');
    page.querySelector<HTMLAnchorElement>('.skip')!.click();
    expect(document.activeElement).toBe(page.querySelector('main'));
    expect(router.url).toBe('/plan');
  });

  it('focuses a new heading after navigation, but not on the first load', async () => {
    const { go, heading } = await open('/nope');
    expect(heading()?.textContent).toBe('Page not found');
    expect(document.activeElement).toBe(document.body);
    const first = heading();
    await go('/nope/again');
    expect(document.activeElement).toBe(heading());
    expect(heading()).not.toBe(first);
  });

  it.each([
    ['/sign-in', 'hs-sign-in'],
    ['/nope', 'hs-not-found'],
    ['/track/nope', 'hs-not-found'],
  ])('opens %s without entering guest mode', async (path, screen) => {
    const { page } = await open(path);
    expect(page.querySelector(screen)).not.toBeNull();
  });

  it('creates no personal screen before entry, whichever way it is reached', async () => {
    const created = vi.fn();
    @Component({ template: 'Personal' })
    class Personal {
      constructor() {
        created();
      }
    }
    const { router, fixture, page, go, gate } = await open('/sign-in');
    router.resetConfig(
      routes.map((route) => (route.path === 'track' ? { ...route, loadComponent: () => Personal } : route)),
    );
    await go('/track');
    expect(gate()).not.toBeNull();
    await go('/nope');
    await go('/track');
    expect(created).not.toHaveBeenCalled();

    gate()!.click();
    await fixture.whenStable();
    expect(created).toHaveBeenCalledTimes(1);
    expect(page.textContent).toContain('Personal');
    expect(router.url).toBe('/track');
    await go('/plan');
    await go('/track');
    expect(created).toHaveBeenCalledTimes(2);
  });

  it('shows a large title on Track only', async () => {
    const { go, heading } = await open('/');
    const large = [];
    for (const path of routes.map((route) => `/${route.path === '**' ? 'nope' : route.path}`)) {
      await go(path);
      if (!heading()!.classList.contains('visually-hidden')) large.push(path);
    }
    expect(large).toEqual(['/track']);
  });

  it('keeps the address while a session is restored, and after it ends', async () => {
    const fake = fakeAuth();
    const { fixture, router, page, gate } = await open('/track', fake.asClient);
    expect(page.textContent).toContain('Loading…');
    expect(page.querySelector('form')).toBeNull();

    fake.emit('a');
    await fixture.whenStable();
    expect(page.querySelector('form')).not.toBeNull();

    fake.emit(null);
    await fixture.whenStable();
    expect(page.querySelector('form')).toBeNull();
    expect(gate()).not.toBeNull();
    expect(router.url).toBe('/track');
  });

  it('creates the screen again for another account after navigating', async () => {
    const fake = fakeAuth();
    const { fixture, page, go } = await open('/plan', fake.asClient);
    serverReadings = [reading(61)];
    fake.emit('a');
    await go('/track');
    const input = () => page.querySelector<HTMLInputElement>('form [name="first"]')!;
    const rows = () => [...page.querySelectorAll('main li')].map((row) => row.textContent);
    await vi.waitFor(() => expect(rows()).toEqual([expect.stringContaining('61 bpm')]));
    const before = input();
    before.value = '72';
    before.dispatchEvent(new Event('input'));

    serverReadings = [reading(82)];
    fake.emit('b');
    await fixture.whenStable();
    expect(input()).not.toBe(before);
    expect(input().value).toBe('');
    expect(page.querySelectorAll('form')).toHaveLength(1);
    await vi.waitFor(() => expect(rows()).toEqual([expect.stringContaining('82 bpm')]));
  });
});
