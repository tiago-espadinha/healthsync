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
import type { Routine, RoutineMetric, RoutineRepeat } from '../../../src/types';
import { DeletedElsewhereError } from '../data/collection';
import type { RoutineDetails, Routines } from '../data/collections';
import { ROUTINE_METRICS } from '../data/routines';
import { LABELS } from '../readings/format';
import { Control, Field } from '../shell/field';
import { WEEKDAYS } from './routine-text';

/** What the form is for: a new routine, or a change to `routine`. */
export interface Draft {
  readonly routine?: Routine;
}

const REPEATS: readonly { value: RoutineRepeat; label: string }[] = [
  { value: 'daily', label: 'Every day' },
  { value: 'weekdays', label: 'Weekdays' },
  { value: 'weekly', label: 'Once a week' },
];

const typedValues = ({ routine }: Draft) => ({
  metric: routine?.metric ?? ROUTINE_METRICS[0],
  repeat: routine?.repeat ?? ('daily' as RoutineRepeat),
  weekday: routine?.weekday ?? 0,
  time: routine?.time ?? '08:00',
});

type Values = ReturnType<typeof typedValues>;

/** One draft, start to finish. Its owner makes a new form for the next one, so nothing is reset here. */
@Component({
  selector: 'hs-routine-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Control, Field],
  template: `
    <form novalidate aria-labelledby="routine" [attr.aria-busy]="saving()" (submit)="submit($event)">
      <fieldset [disabled]="saving()">
        <hs-field label="What to log">
          <select hsControl #metric name="metric" (change)="change({ metric: asMetric(metric.value) })">
            @for (option of metrics; track option) {
              <option [value]="option" [selected]="option === first().metric">{{ labels[option] }}</option>
            }
          </select>
        </hs-field>
        <div class="pair">
          <hs-field label="How often">
            <select hsControl #repeat name="repeat" (change)="change({ repeat: asRepeat(repeat.value) })">
              @for (option of repeats; track option.value) {
                <option [value]="option.value" [selected]="option.value === first().repeat">{{ option.label }}</option>
              }
            </select>
          </hs-field>
          <hs-field label="Time" [error]="error()">
            <!-- Given the first value only. A half-typed time reads as empty, and writing that back would wipe it. -->
            <input hsControl #time type="time" name="time" required [value]="first().time" (input)="change({ time: time.value })" />
          </hs-field>
        </div>
        @if (values().repeat === 'weekly') {
          <hs-field label="Day">
            <select hsControl #weekday name="weekday" (change)="change({ weekday: +weekday.value })">
              @for (day of weekdays; track day; let index = $index) {
                <option [value]="index" [selected]="index === values().weekday">{{ day }}</option>
              }
            </select>
          </hs-field>
        }

        @if (failed(); as message) {
          <p class="notice" role="alert">{{ message }}</p>
        }
        <div class="actions">
          <button class="pill-strong" type="submit" (click)="ignoreDoubleClick($event)">
            {{ draft().routine ? 'Save changes' : 'Add routine' }}
          </button>
          @if (draft().routine) {
            <button type="button" (click)="closed.emit()">Close</button>
          }
        </div>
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
    .pair {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
    }
    .pair > :first-child {
      flex: 2 1 140px;
    }
    .pair > :last-child {
      flex: 1 1 100px;
    }
    /* Leaves room for a 12-hour time. */
    @media (max-width: 767.98px) {
      .pair > :last-child {
        flex-basis: 135px;
      }
      input {
        padding: 0 8px;
      }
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
  `,
})
export class RoutineForm {
  readonly draft = input.required<Draft>();
  readonly routines = input.required<Routines>();
  readonly saving = model(false);
  readonly saved = output();
  readonly closed = output();

  protected readonly metrics = ROUTINE_METRICS;
  protected readonly labels = LABELS;
  protected readonly repeats = REPEATS;
  protected readonly weekdays = WEEKDAYS;

  protected readonly first = computed(() => typedValues(this.draft()));
  protected readonly values = linkedSignal(() => this.first());
  protected readonly error = signal('');
  protected readonly failed = signal<string | null>(null);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  protected asMetric = (value: string) => value as RoutineMetric;
  protected asRepeat = (value: string) => value as RoutineRepeat;

  protected change(change: Partial<Values>): void {
    this.values.update((values) => ({ ...values, ...change }));
  }

  /** The second click of a double click would add the same routine again. */
  protected ignoreDoubleClick(event: MouseEvent): void {
    if (event.detail > 1) event.preventDefault();
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saving()) return;
    this.failed.set(null);
    const { metric, repeat, weekday, time } = this.values();
    this.error.set(time === '' ? 'Enter a full time.' : '');
    if (time === '') {
      this.focus('[aria-invalid]');
      return;
    }
    const details: RoutineDetails = { metric, repeat, time, weekday: repeat === 'weekly' ? weekday : undefined };
    const { routine } = this.draft();
    this.saving.set(true);
    let failed: unknown;
    try {
      await (routine ? this.routines().update(routine.id, details) : this.routines().add(details));
    } catch (error) {
      console.error(error);
      failed = error;
    }
    // Another screen or account has taken over, and outputs can no longer be used.
    if (this.destroyRef.destroyed) return;
    this.saving.set(false);
    if (!failed) {
      this.saved.emit();
      return;
    }
    this.failed.set(
      failed instanceof DeletedElsewhereError
        ? 'Not saved: this routine was deleted in another tab. Your values are kept until you close the form.'
        : 'Could not save. Your values are kept. Try again.',
    );
    // The disabled fieldset may have dropped the focus, which would send keyboard users back to the top.
    if (document.activeElement === document.body) this.focus('[type="submit"]');
  }

  private focus(selector: string): void {
    afterNextRender({ write: () => this.host.querySelector<HTMLElement>(selector)?.focus() }, { injector: this.injector });
  }
}
