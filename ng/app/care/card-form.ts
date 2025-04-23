import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import type { EmergencyCard } from '../../../src/types';
import type { CardDetails, EmergencyCards } from '../data/collections';
import { Control, Field } from '../shell/field';
import { hasDigits } from './phone';
import { formSaving } from './saving';

const BLOOD_TYPES = ['A', 'B', 'AB', 'O'].flatMap((group) => [`${group} positive`, `${group} negative`]);

const FIELDS = ['conditions', 'allergies', 'bloodType', 'callName', 'callPhone'] as const;

/** One draft of the card as it was when the form opened. */
@Component({
  selector: 'hs-card-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Control, Field],
  template: `
    <form novalidate aria-labelledby="edit-card" [attr.aria-busy]="form.saving()" (submit)="submit($event)">
      <fieldset [disabled]="form.saving()">
        <hs-field label="Conditions, optional">
          <textarea hsControl name="conditions" rows="3" maxlength="200" [value]="card()?.conditions ?? ''"></textarea>
        </hs-field>
        <hs-field label="Allergies, optional">
          <textarea hsControl name="allergies" rows="3" maxlength="200" [value]="card()?.allergies ?? ''"></textarea>
        </hs-field>
        <hs-field label="Blood type, optional">
          <select hsControl name="bloodType">
            <option value="">Not added</option>
            @for (type of bloodTypes; track type) {
              <option [value]="type" [selected]="type === card()?.bloodType">{{ type }}</option>
            }
          </select>
        </hs-field>
        <hs-field label="Call first, optional" hint="Who to ring, such as Ana, partner.">
          <input hsControl name="callName" autocomplete="off" maxlength="60" [value]="card()?.callName ?? ''" />
        </hs-field>
        <hs-field label="Their phone number, optional" [error]="phoneError()">
          <input hsControl type="tel" name="callPhone" autocomplete="off" maxlength="30" [value]="card()?.callPhone ?? ''" />
        </hs-field>

        @if (form.failed(); as message) {
          <p class="notice" role="alert">{{ message }}</p>
        }
        <div class="actions">
          <button class="pill-strong" type="submit">Save card</button>
          <button type="button" (click)="closed.emit()">Close</button>
        </div>
      </fieldset>
    </form>
  `,
  styleUrl: './form.css',
})
export class CardForm {
  readonly card = input<EmergencyCard>();
  readonly cards = input.required<EmergencyCards>();
  readonly saved = output();
  readonly closed = output();

  protected readonly bloodTypes = BLOOD_TYPES;
  protected readonly form = formSaving();
  protected readonly phoneError = signal('');

  protected submit(event: Event): void {
    event.preventDefault();
    const typed = new FormData(event.target as HTMLFormElement);
    const change: CardDetails = {};
    for (const field of FIELDS) {
      const value = String(typed.get(field) ?? '').trim() || undefined;
      // Only what was edited, so that a change from another tab is not undone.
      if (value !== this.card()?.[field]) change[field] = value;
    }
    // Only a new number is checked, so that an old one does not block the other fields.
    const invalid = change.callPhone !== undefined && !hasDigits(change.callPhone);
    this.phoneError.set(invalid ? 'Enter a phone number, or leave it empty.' : '');
    if (invalid) {
      this.form.focusInvalid();
      return;
    }
    void this.form.save(
      () => this.cards().set(change),
      () => this.saved.emit(),
    );
  }
}
