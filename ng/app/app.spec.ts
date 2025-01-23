import { TestBed } from '@angular/core/testing';
import { App } from './app';

describe('App', () => {
  it('runs guest-only when no Supabase settings are compiled in', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('h1')?.textContent).toBe('HealthSync');
    expect(page.querySelector('p')?.textContent).toBe('Guest mode only.');
    expect(page.querySelector('[role="alert"]')).toBeNull();
  });
});
