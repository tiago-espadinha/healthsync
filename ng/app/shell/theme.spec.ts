import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Theme } from './theme';
import { ThemeChoice } from './theme-choice';

const KEY = 'healthsync_color_scheme';
const scheme = () => document.documentElement.style.colorScheme;

async function render() {
  const fixture = TestBed.createComponent(ThemeChoice);
  await fixture.whenStable();
  const radios = [...(fixture.nativeElement as HTMLElement).querySelectorAll('input')];
  return { radios, checked: () => radios.filter((radio) => radio.checked).map((radio) => radio.value) };
}

describe('ThemeChoice', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.style.colorScheme = '';
  });
  afterEach(() => vi.restoreAllMocks());

  it('follows the device until a theme is chosen, whatever the first version of the app stored', async () => {
    localStorage.setItem('healthsync_theme', 'dark');
    const { checked } = await render();
    expect(checked()).toEqual(['system']);
  });

  it('applies and remembers a choice, and forgets it for System', async () => {
    const { radios, checked } = await render();
    radios[2].click();
    expect(scheme()).toBe('dark');
    expect(localStorage.getItem(KEY)).toBe('dark');
    expect(checked()).toEqual(['dark']);

    radios[0].click();
    expect(scheme()).toBe('');
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('starts from the stored choice and ignores an unknown one', async () => {
    localStorage.setItem(KEY, 'light');
    expect(TestBed.inject(Theme).choice()).toBe('light');
    TestBed.resetTestingModule();
    localStorage.setItem(KEY, 'purple');
    expect(TestBed.inject(Theme).choice()).toBe('system');
  });

  it('still applies a choice that cannot be stored', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { radios } = await render();
    radios[1].click();
    expect(scheme()).toBe('light');
  });
});
