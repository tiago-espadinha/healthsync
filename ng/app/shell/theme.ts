import { DOCUMENT, Injectable, inject, signal } from '@angular/core';

export const THEME_CHOICES = ['system', 'light', 'dark'] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];

/** Not the React app's `healthsync_theme`, which holds "dark" even for people who never chose. */
const STORAGE_KEY = 'healthsync_color_scheme';

/** Overrides the device's colour scheme; the script in `index.html` does the same before first paint. */
@Injectable({ providedIn: 'root' })
export class Theme {
  private readonly document = inject(DOCUMENT);
  private readonly current = signal<ThemeChoice>(stored());
  readonly choice = this.current.asReadonly();

  choose(choice: ThemeChoice): void {
    this.current.set(choice);
    this.document.documentElement.style.colorScheme = choice === 'system' ? '' : choice;
    try {
      if (choice === 'system') localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, choice);
    } catch (error) {
      // Blocked or full storage: the choice still holds until the page closes.
      console.error(error);
    }
  }
}

function stored(): ThemeChoice {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}
