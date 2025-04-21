import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import type { Checkup } from '../../../src/types';
import { Clock } from '../data/clock';
import type { CheckupDetails, Checkups } from '../data/collections';
import { dayOf } from '../data/days';
import { Control, Field } from '../shell/field';
import { formSaving } from './saving';

const MOST_MONTHS = 60;

type Errors = Partial<Record<keyof CheckupDetails, string>>;

/** One draft, start to finish: a new checkup, or a change to `checkup`. */
@Component({
  selector: 'hs-checkup-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Control, Field],
  template: `
    <form novalidate aria-labelledby="checkup" [attr.aria-busy]="form.saving()" (submit)="submit($event)">
      <fieldset [disabled]="form.saving()">
        <hs-field label="Name" [error]="errors().name ?? ''">
          <input hsControl name="name" autocomplete="off" required maxlength="80" [value]="checkup()?.name ?? ''" />
        </hs-field>
        <hs-field label="Every how many months" [error]="errors().everyMonths ?? ''">
          <input
            hsControl
            name="months"
            type="number"
            inputmode="numeric"
            min="1"
            [max]="most"
            required
            [value]="checkup()?.everyMonths ?? ''"
          />
        </hs-field>
        <hs-field label="Last done, optional" [error]="errors().lastDone ?? ''">
          <input hsControl name="lastDone" type="date" [max]="today" [value]="checkup()?.lastDone ?? ''" />
        </hs-field>

        @if (form.failed(); as message) {
          <p class="notice" role="alert">{{ message }}</p>
        }
        <div class="actions">
          <button class="pill-strong" type="submit" (click)="ignoreDoubleClick($event)">
            {{ checkup() ? 'Save changes' : 'Add checkup' }}
          </button>
          <button type="button" (click)="closed.emit()">Close</button>
        </div>
      </fieldset>
    </form>
  `,
  styleUrl: './form.css',
})
export class CheckupForm {
  readonly checkup = input<Checkup>();
  readonly checkups = input.required<Checkups>();
  readonly saved = output();
  readonly closed = output();

  protected readonly most = MOST_MONTHS;
  protected readonly today = dayOf(inject(Clock).now());
  protected readonly errors = signal<Errors>({});
  protected readonly form = formSaving();

  /** The second click of a double click would add the same checkup again. */
  protected ignoreDoubleClick(event: MouseEvent): void {
    if (event.detail > 1) event.preventDefault();
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.form.saving()) return;
    const fields = event.target as HTMLFormElement;
    const typed = new FormData(fields);
    const value = (field: string) => String(typed.get(field) ?? '').trim();
    const details: CheckupDetails = {
      name: value('name'),
      everyMonths: Number(value('months')),
      lastDone: value('lastDone') || undefined,
    };

    const errors: Errors = {};
    if (!details.name) errors.name = 'Enter the name.';
    if (!/^\d+$/.test(value('months')) || details.everyMonths < 1 || details.everyMonths > MOST_MONTHS) {
      errors.everyMonths = `Enter a whole number from 1 to ${MOST_MONTHS}.`;
    }
    // A half-typed date reads as empty, which would clear the one that is stored.
    const half = (fields.elements.namedItem('lastDone') as HTMLInputElement).validity.badInput;
    const day = details.lastDone;
    if (half || (day && (day.length !== 10 || day < '1900'))) errors.lastDone = 'Enter a full date, or leave it empty.';
    else if (day && day > this.today) errors.lastDone = 'Enter today or an earlier day.';
    this.errors.set(errors);
    if (Object.keys(errors).length > 0) {
      this.form.focusInvalid();
      return;
    }

    const checkup = this.checkup();
    void this.form.save(
      () => (checkup ? this.checkups().update(checkup.id, details) : this.checkups().add(details)),
      () => this.saved.emit(),
    );
  }
}
