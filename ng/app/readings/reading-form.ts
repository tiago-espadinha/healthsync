import { ChangeDetectionStrategy, Component, ElementRef, computed, input, signal, viewChild } from '@angular/core';
import { METRIC_CONFIG, type MetricType } from '../../../src/types';
import type { HealthRecords } from '../data/collections';
import { METRICS, metricLabel } from './format';

type Field = 'value' | 'secondary';

/** `null` unless the text is a finite number above zero. */
export function positiveNumber(text: string): number | null {
  const value = Number(text);
  return Number.isFinite(value) && value > 0 ? value : null;
}

@Component({
  selector: 'hs-reading-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form novalidate aria-labelledby="log" [attr.aria-busy]="saving()" (submit)="submit($event)">
      <!-- "+ New entry" in the header links here. -->
      <h2 id="log" tabindex="-1">Log a reading</h2>

      <label for="reading-type">Metric</label>
      <select id="reading-type" #typeSelect [disabled]="saving()" (change)="changeType(typeSelect.value)">
        @for (metric of metrics; track metric) {
          <option [value]="metric" [selected]="metric === type()">{{ metricLabel(metric) }}</option>
        }
      </select>

      <label for="reading-value">{{ valueLabel() }}</label>
      <input
        #valueInput
        id="reading-value"
        name="value"
        type="number"
        step="any"
        min="0"
        required
        [value]="value()"
        [disabled]="saving()"
        [attr.aria-invalid]="invalid() === 'value'"
        [attr.aria-describedby]="invalid() === 'value' ? 'reading-error' : null"
        (input)="value.set(valueInput.value); saved.set(false)"
      />

      @if (type() === 'blood_pressure') {
        <label for="reading-secondary">Diastolic (mmHg)</label>
        <input
          #secondaryInput
          id="reading-secondary"
          name="secondaryValue"
          type="number"
          step="any"
          min="0"
          required
          [value]="secondary()"
          [disabled]="saving()"
          [attr.aria-invalid]="invalid() === 'secondary'"
          [attr.aria-describedby]="invalid() === 'secondary' ? 'reading-error' : null"
          (input)="secondary.set(secondaryInput.value); saved.set(false)"
        />
      }

      @if (error()) {
        <p id="reading-error" role="alert">{{ error() }}</p>
      }
      <p role="status" aria-live="polite">{{ saving() ? 'Saving reading…' : saved() ? 'Reading saved.' : '' }}</p>
      <button type="submit" [disabled]="saving()">Save reading</button>
    </form>
  `,
  styles: `
    form {
      display: grid;
      gap: 0.5rem;
    }
  `,
})
export class ReadingForm {
  readonly records = input.required<HealthRecords>();

  protected readonly metrics = METRICS;
  protected readonly metricLabel = metricLabel;
  protected readonly type = signal<MetricType>('heart_rate');
  protected readonly value = signal('');
  protected readonly secondary = signal('');
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  protected readonly error = signal('');
  protected readonly invalid = signal<Field | null>(null);
  protected readonly valueLabel = computed(() => {
    const type = this.type();
    const label = type === 'blood_pressure' ? 'Systolic' : metricLabel(type);
    return `${label} (${METRIC_CONFIG[type].unit})`;
  });

  private readonly valueInput = viewChild.required<ElementRef<HTMLInputElement>>('valueInput');
  private readonly secondaryInput = viewChild<ElementRef<HTMLInputElement>>('secondaryInput');

  protected changeType(type: string): void {
    this.type.set(type as MetricType);
    this.secondary.set('');
    this.clearFeedback();
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    // The disabled button does not stop a second submit event before the next render.
    if (this.saving()) return;
    this.clearFeedback();

    const type = this.type();
    const value = positiveNumber(this.value());
    if (value === null) {
      this.reject('value', 'Enter a value greater than zero.');
      return;
    }
    let secondary: number | undefined;
    if (type === 'blood_pressure') {
      const diastolic = positiveNumber(this.secondary());
      if (diastolic === null) {
        this.reject('secondary', 'Enter a diastolic value greater than zero.');
        return;
      }
      secondary = diastolic;
    }

    this.saving.set(true);
    try {
      await this.records().add(type, value, secondary);
      this.value.set('');
      this.secondary.set('');
      this.saved.set(true);
    } catch (error) {
      console.error(error);
      this.error.set('Could not save your reading. Your values are kept. Try again.');
    } finally {
      this.saving.set(false);
    }
  }

  private clearFeedback(): void {
    this.saved.set(false);
    this.error.set('');
    this.invalid.set(null);
  }

  private reject(field: Field, message: string): void {
    this.invalid.set(field);
    this.error.set(message);
    (field === 'value' ? this.valueInput() : this.secondaryInput())?.nativeElement.focus();
  }
}
