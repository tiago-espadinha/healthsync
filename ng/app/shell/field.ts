import { ChangeDetectionStrategy, Component, Directive, computed, inject, input } from '@angular/core';

let created = 0;

/** Labels the one `hsControl` inside it and ties the hint and error message to that control. */
@Component({
  selector: 'hs-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'field' },
  template: `
    <label [attr.for]="id">{{ label() }}</label>
    <ng-content />
    @if (hint()) {
      <p class="field-hint" [id]="hintId">{{ hint() }}</p>
    }
    @if (error()) {
      <p class="field-error" [id]="errorId">{{ error() }}</p>
    }
  `,
})
export class Field {
  readonly label = input.required<string>();
  readonly hint = input('');
  readonly error = input('');

  readonly id = `field-${++created}`;
  protected readonly hintId = `${this.id}-hint`;
  protected readonly errorId = `${this.id}-error`;
  readonly describedBy = computed(
    () => [this.error() && this.errorId, this.hint() && this.hintId].filter(Boolean).join(' ') || null,
  );
}

@Directive({
  selector: '[hsControl]',
  host: {
    '[id]': 'field.id',
    '[attr.aria-describedby]': 'field.describedBy()',
    '[attr.aria-invalid]': 'field.error() ? true : null',
  },
})
export class Control {
  protected readonly field = inject(Field);
}
