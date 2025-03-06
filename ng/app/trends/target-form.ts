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
import type { RoutineMetric, Target } from '../../../src/types';
import type { TargetValues, Targets } from '../data/collections';
import { LABELS, hoursAndMinutes } from '../readings/format';
import { checkReading, type Typed } from '../readings/validate';
import { Control, Field } from '../shell/field';

const FIELDS: Record<RoutineMetric, Typed> = {
  blood_pressure: { first: 'Systolic below', second: 'Diastolic below' },
  weight: { first: 'Lowest, kg', second: 'Highest, kg' },
  sleep: { first: 'At least, hours', second: 'Minutes' },
  heart_rate: { first: 'Lowest, bpm', second: 'Highest, bpm' },
};

function typedOf(metric: RoutineMetric, target: Target | undefined): Typed {
  const text = (value: number | undefined) => (value === undefined ? '' : String(value));
  if (metric === 'blood_pressure') return { first: text(target?.max), second: text(target?.secondaryMax) };
  if (metric !== 'sleep') return { first: text(target?.min), second: text(target?.max) };
  if (target?.min === undefined) return { first: '', second: '' };
  const { hours, minutes } = hoursAndMinutes(target.min);
  return { first: String(hours), second: String(minutes) };
}

/** A target is held to the same limits as a reading. */
export function checkTarget(metric: RoutineMetric, typed: Typed): { values: TargetValues } | { errors: Partial<Typed> } {
  if (metric === 'blood_pressure' || metric === 'sleep') {
    const checked = checkReading(metric, typed);
    if (checked.errors) return { errors: checked.errors };
    return {
      values: metric === 'sleep' ? { min: checked.value } : { max: checked.value, secondaryMax: checked.secondaryValue },
    };
  }
  const low = checkReading(metric, { first: typed.first, second: '' });
  const high = checkReading(metric, { first: typed.second, second: '' });
  if (low.errors || high.errors) return { errors: { first: low.errors?.first, second: high.errors?.first } };
  if (low.value > high.value) return { errors: { second: 'The highest value must not be below the lowest.' } };
  return { values: { min: low.value, max: high.value } };
}

/** One edit, start to finish. */
@Component({
  selector: 'hs-target-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Control, Field],
  template: `
    <form novalidate [attr.aria-label]="name() + ' target'" [attr.aria-busy]="saving()" (submit)="submit($event)">
      <fieldset [disabled]="saving()">
        <div class="pair">
          <hs-field [label]="labels().first" [error]="errors().first ?? ''">
            <input hsControl #first name="first" inputmode="decimal" autocomplete="off" [value]="opened().first" (input)="change({ first: first.value })" />
          </hs-field>
          <hs-field [label]="labels().second" [error]="errors().second ?? ''">
            <input hsControl #second name="second" inputmode="decimal" autocomplete="off" [value]="opened().second" (input)="change({ second: second.value })" />
          </hs-field>
        </div>
        @if (failed(); as message) {
          <p class="notice" role="alert">{{ message }}</p>
        }
        <div class="actions">
          <button class="pill-strong" type="submit">Save</button>
          <button type="button" (click)="closed.emit()">Close</button>
          @if (target()) {
            <button type="button" (click)="remove($event)">Remove</button>
          }
        </div>
      </fieldset>
    </form>
  `,
  styles: `
    :host {
      width: 100%;
      padding-top: 8px;
    }
    fieldset {
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }
    .pair {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
    }
    .pair > * {
      flex: 1 1 110px;
      min-width: 0;
    }
    input {
      width: 100%;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    button {
      background: var(--surface);
    }
    .actions .pill-strong {
      flex: 1 1 100px;
      background: var(--inverse);
    }
  `,
})
export class TargetForm {
  readonly metric = input.required<RoutineMetric>();
  readonly target = input<Target>();
  readonly targets = input.required<Targets>();
  readonly saving = model(false);
  /** With what to announce. */
  readonly saved = output<string>();
  readonly closed = output();

  protected readonly name = computed(() => LABELS[this.metric()]);
  protected readonly labels = computed(() => FIELDS[this.metric()]);
  /** The first values only, so that a change from another tab does not overwrite what is being typed. */
  protected readonly opened = linkedSignal<RoutineMetric, Typed>({
    source: this.metric,
    computation: (metric, previous) => previous?.value ?? typedOf(metric, this.target()),
  });
  private readonly typed = linkedSignal(() => this.opened());
  protected readonly errors = signal<Partial<Typed>>({});
  protected readonly failed = signal('');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    this.focus('input');
  }

  protected change(change: Partial<Typed>): void {
    this.typed.update((typed) => ({ ...typed, ...change }));
  }

  protected submit(event: Event): Promise<void> | void {
    event.preventDefault();
    if (this.saving()) return;
    const checked = checkTarget(this.metric(), this.typed());
    if ('errors' in checked) {
      this.errors.set(checked.errors);
      this.focus('[aria-invalid]');
      return;
    }
    this.errors.set({});
    return this.write(() => this.targets().set(this.metric(), checked.values), 'Target saved.');
  }

  protected remove({ detail: clicks }: MouseEvent): Promise<void> | void {
    if (clicks > 1 || this.saving()) return;
    return this.write(() => this.targets().remove(this.metric()), 'Target removed.');
  }

  private async write(action: () => Promise<void>, done: string): Promise<void> {
    this.failed.set('');
    this.saving.set(true);
    let ok = true;
    try {
      await action();
    } catch (error) {
      console.error(error);
      ok = false;
    }
    // Another screen or account has taken over, and outputs can no longer be used.
    if (this.destroyRef.destroyed) return;
    this.saving.set(false);
    if (ok) {
      this.saved.emit(done);
      return;
    }
    this.failed.set('Could not save. Your values are kept. Try again.');
    if (document.activeElement === document.body) this.focus('[type="submit"]');
  }

  private focus(selector: string): void {
    afterNextRender({ write: () => this.host.querySelector<HTMLElement>(selector)?.focus() }, { injector: this.injector });
  }
}
