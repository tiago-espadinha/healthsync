import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import type { Medications } from '../data/collections';
import { Control, Field } from '../shell/field';
import { formSaving } from './saving';

const MOST_PILLS = 9999;

/** Asks how many doses of one medication are held after a refill. */
@Component({
  selector: 'hs-refill-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Control, Field],
  template: `
    <form novalidate [attr.aria-label]="'Refill ' + name()" [attr.aria-busy]="form.saving()" (submit)="submit($event)">
      <fieldset [disabled]="form.saving()">
        <hs-field [label]="'How many ' + name() + ' doses do you have now?'" [error]="error()">
          <input hsControl name="count" type="number" inputmode="numeric" min="0" [max]="most" required />
        </hs-field>
        @if (form.failed(); as message) {
          <p class="notice" role="alert">{{ message }}</p>
        }
        <div class="actions">
          <button class="pill-strong" type="submit">Save refill</button>
          <button type="button" (click)="closed.emit()">Close</button>
        </div>
      </fieldset>
    </form>
  `,
  styleUrl: './form.css',
})
export class RefillForm {
  readonly medication = input.required<string>();
  readonly name = input.required<string>();
  readonly medications = input.required<Medications>();
  readonly saved = output<number>();
  readonly closed = output();

  protected readonly most = MOST_PILLS;
  protected readonly error = signal('');
  protected readonly form = formSaving();

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.form.saving()) return;
    const typed = String(new FormData(event.target as HTMLFormElement).get('count') ?? '').trim();
    const count = Number(typed);
    if (!/^\d+$/.test(typed) || count > MOST_PILLS) {
      this.error.set(`Enter a whole number from 0 to ${MOST_PILLS}.`);
      this.form.focusInvalid();
      return;
    }
    this.error.set('');
    void this.form.save(
      () => this.medications().refill(this.medication(), count),
      () => this.saved.emit(count),
    );
  }
}
