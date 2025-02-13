import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { THEME_CHOICES, Theme } from './theme';

const LABELS = { system: 'System', light: 'Light', dark: 'Dark' } as const;

@Component({
  selector: 'hs-theme-choice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset>
      <legend>Theme</legend>
      @for (choice of choices; track choice) {
        <label>
          <input
            type="radio"
            name="theme"
            [value]="choice"
            [checked]="choice === theme.choice()"
            (change)="theme.choose(choice)"
          />
          {{ labels[choice] }}
        </label>
      }
    </fieldset>
  `,
  styles: `
    fieldset {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      min-width: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }
    legend {
      float: left;
      margin-right: 4px;
      padding: 0;
      font-weight: 600;
    }
    label {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 44px;
      padding: 0 16px 0 12px;
      border: var(--border) solid var(--text);
      border-radius: var(--radius-pill);
      font-weight: 600;
      cursor: pointer;
    }
    label:has(:checked) {
      border-color: var(--inverse);
      background: var(--inverse);
      color: var(--on-inverse);
    }
    label:has(:focus-visible) {
      outline: 3px solid var(--focus);
      outline-offset: 2px;
    }
    input {
      width: 18px;
      height: 18px;
      margin: 0;
      outline: none;
      accent-color: currentColor;
    }
    /* All three choices fit in one row below the title. */
    @media (max-width: 767.98px) {
      legend {
        float: none;
        margin-bottom: 6px;
      }
      fieldset {
        gap: 6px;
      }
      label {
        gap: 6px;
        padding: 0 10px 0 8px;
      }
    }
  `,
})
export class ThemeChoice {
  protected readonly theme = inject(Theme);
  protected readonly choices = THEME_CHOICES;
  protected readonly labels = LABELS;
}
