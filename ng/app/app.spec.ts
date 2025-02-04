import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from './app';

const medication = { id: 'm1', name: 'Synthetic', time: '08:00', takenToday: false };

async function open() {
  const fixture = TestBed.createComponent(App);
  await fixture.whenStable();
  const page = fixture.nativeElement as HTMLElement;
  return { fixture, page, enter: () => page.querySelector('button')!.click() };
}

describe('App', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('asks before opening guest mode, then shows the readings', async () => {
    const { fixture, page, enter } = await open();
    expect(page.querySelector('h1')?.textContent).toBe('HealthSync');
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(page.querySelector('form')).toBeNull();

    enter();
    await fixture.whenStable();
    expect(page.querySelector('form')).not.toBeNull();
    expect(page.textContent).toContain('No readings yet');
  });

  it('starts the medication reminders', async () => {
    const sent = vi.fn();
    vi.stubGlobal('Notification', Object.assign(function (title: string) { sent(title); }, { permission: 'granted' }));
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 0, 1, 8, 1) });
    localStorage.setItem('healthsync_reminders_enabled', 'true');
    localStorage.setItem('healthsync_medications', JSON.stringify([medication]));

    const { fixture, enter } = await open();
    expect(sent).not.toHaveBeenCalled();
    enter();
    await fixture.whenStable();
    expect(sent).toHaveBeenCalledTimes(1);
  });
});
