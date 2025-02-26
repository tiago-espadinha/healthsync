import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
} from '@angular/core';
import type { Medication } from '../../../src/types';
import type { AccountSession } from '../data/account-data';
import { DeletedElsewhereError } from '../data/collection';
import { Control, Field } from '../shell/field';

/** What the form is for: a new medication, or a change to `medication`. */
export interface Draft {
  readonly medication?: Medication;
}

const MOST_PILLS = 9999;

type Values = Record<'name' | 'dosage' | 'time' | 'pillCount', string>;

const typedValues = ({ medication }: Draft): Values => ({
  name: medication?.name ?? '',
  dosage: medication?.dosage ?? '',
  time: medication?.time.slice(0, 5) ?? '',
  pillCount: medication?.pillCount?.toString() ?? '',
});

/** One draft, start to finish. Its owner makes a new form for the next one, so nothing is reset here. */
@Component({
  selector: 'hs-medication-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Control, Field],
  template: `
    <!-- Inputs are given the first values only. A half-typed time reads as empty, and writing that back would wipe it. -->
    <form novalidate aria-labelledby="medication" [attr.aria-busy]="saving()" (submit)="submit($event)">
      <fieldset [disabled]="saving()">
        <hs-field label="Name" [error]="errors().name ?? ''">
          <input
            hsControl
            #name
            name="name"
            autocomplete="off"
            required
            maxlength="80"
            [value]="first().name"
            (input)="change({ name: name.value })"
          />
        </hs-field>
        <hs-field label="Dosage, optional" hint="Such as 200 mg or 1 tablet.">
          <input
            hsControl
            #dosage
            name="dosage"
            autocomplete="off"
            maxlength="80"
            [value]="first().dosage"
            (input)="change({ dosage: dosage.value })"
          />
        </hs-field>
        <hs-field label="Time, every day" [error]="errors().time ?? ''">
          <input hsControl #time type="time" name="time" required [value]="first().time" (input)="change({ time: time.value })" />
        </hs-field>
        @if (!session().medications.onServer) {
          <hs-field
            label="Pills left, optional"
            hint="Each dose you tick takes one off. Leave empty to not count."
            [error]="errors().pillCount ?? ''"
          >
            <input
              hsControl
              #pillCount
              name="pillCount"
              inputmode="numeric"
              autocomplete="off"
              [value]="first().pillCount"
              (input)="change({ pillCount: pillCount.value })"
            />
          </hs-field>
        }

        @if (failed(); as message) {
          <p class="notice" role="alert">{{ message }}</p>
        }
        <div class="actions">
          <button class="pill-strong" type="submit" [attr.aria-disabled]="held() || null">
            {{ draft().medication ? 'Save changes' : 'Add medication' }}
          </button>
          <button type="button" (click)="closed.emit()">Close</button>
        </div>

        @if (draft().medication; as medication) {
          <div class="delete">
            @if (confirming()) {
              <p id="delete-question">Delete {{ medication.name }} and its history? This cannot be undone.</p>
              <div class="actions">
                <button type="button" [attr.aria-disabled]="held() || null" (click)="confirmDelete(medication.id, $event)">
                  Yes, delete
                </button>
                <button type="button" id="keep-medication" aria-describedby="delete-question" (click)="keep()">Keep</button>
              </div>
            } @else {
              <button type="button" id="delete-medication" (click)="askDelete()">Delete medication</button>
            }
          </div>
        }
      </fieldset>
    </form>
  `,
  styles: `
    :host {
      width: 100%;
    }
    fieldset {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .actions button {
      min-height: 52px;
      font-size: 16px;
      white-space: nowrap;
    }
    .actions .pill-strong {
      flex: 1 1 140px;
    }
    .delete {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 10px;
      padding-top: 16px;
      border-top: var(--border) solid var(--text);
      font-weight: 600;
      overflow-wrap: anywhere;
    }
  `,
})
export class MedicationForm {
  readonly draft = input.required<Draft>();
  readonly session = input.required<AccountSession>();
  /** No saves for now: the answer to an edit could undo a tick that is still being saved. */
  readonly held = input(false);
  readonly saving = model(false);
  readonly saved = output();
  readonly deleted = output();
  readonly closed = output();

  protected readonly first = computed(() => typedValues(this.draft()));
  protected readonly values = linkedSignal(() => this.first());
  protected readonly errors = signal<Partial<Values>>({});
  protected readonly failed = signal<string | null>(null);
  protected readonly confirming = signal(false);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  protected change(change: Partial<Values>): void {
    this.values.update((values) => ({ ...values, ...change }));
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    // The disabled button does not stop a second submit event before the next render.
    if (this.saving() || this.held()) return;
    this.failed.set(null);
    if (!this.check()) {
      this.focus('[aria-invalid]');
      return;
    }
    const failed = await this.run(() => this.save());
    if (this.destroyRef.destroyed) return;
    if (failed instanceof DeletedElsewhereError) {
      this.failed.set('Not saved: this medication was deleted in another tab. Your values are kept until you close the form.');
    } else if (failed) this.failed.set('Could not save. Your values are kept. Try again.');
    else this.saved.emit();
  }

  /** "Keep" gets the focus, so pressing twice changes nothing. */
  protected askDelete(): void {
    this.failed.set(null);
    this.confirming.set(true);
    this.focus('#keep-medication');
  }

  protected keep(): void {
    this.confirming.set(false);
    this.focus('#delete-medication');
  }

  protected async confirmDelete(id: string, { detail: clicks }: MouseEvent): Promise<void> {
    // "Yes" appears under the button that asks, where a double click would answer the question.
    if (clicks > 1 || this.saving() || this.held()) return;
    this.failed.set(null);
    const failed = await this.run(() => this.session().medications.remove(id));
    if (this.destroyRef.destroyed) return;
    if (failed) {
      this.failed.set('Could not delete this medication. Try again.');
      this.keep();
    } else this.deleted.emit();
  }

  /** Returns the error, if any. */
  private async run(change: () => Promise<void>): Promise<unknown> {
    this.saving.set(true);
    let failed: unknown;
    try {
      await change();
    } catch (error) {
      console.error(error);
      failed = error;
    }
    // Unless another screen or account has taken over, when outputs can no longer be used.
    if (!this.destroyRef.destroyed) {
      this.saving.set(false);
      // The disabled fieldset may have dropped the focus, which would send keyboard users back to the top.
      if (failed && document.activeElement === document.body) this.focus('[type="submit"]');
    }
    return failed;
  }

  private save(): Promise<void> {
    const { medications } = this.session();
    const { time, pillCount } = this.values();
    const name = this.values().name.trim();
    const dosage = this.values().dosage.trim() || undefined;
    const count = pillCount.trim() === '' ? undefined : Number(pillCount);
    const { medication } = this.draft();
    if (!medication) return medications.add(name, time, dosage, count);
    // Ticks may have changed the count since the form opened, so it is only sent when edited.
    const edited = count !== medication.pillCount;
    return medications.update(medication.id, { name, time, dosage, ...(edited && { pillCount: count ?? null }) });
  }

  /** Shows what is wrong. */
  private check(): boolean {
    const { name, time, pillCount } = this.values();
    const errors: Partial<Values> = {};
    if (name.trim() === '') errors.name = 'Enter the name of the medication.';
    if (time === '') errors.time = 'Enter a full time.';
    if (!/^\d*$/.test(pillCount.trim()) || Number(pillCount) > MOST_PILLS) {
      errors.pillCount = `Enter a whole number from 0 to ${MOST_PILLS}, or leave it empty.`;
    }
    this.errors.set(errors);
    return Object.keys(errors).length === 0;
  }

  private focus(selector: string): void {
    afterNextRender({ write: () => this.host.querySelector<HTMLElement>(selector)?.focus() }, { injector: this.injector });
  }
}
