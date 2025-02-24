import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { AccountSession } from '../data/account-data';
import { Clock } from '../data/clock';
import { doseDay, isTaken } from '../data/doses';
import { Topic } from './topic';

/** Today's medication as a checklist. */
@Component({
  selector: 'hs-doses',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Topic],
  template: `
    <hs-topic class="block" label="Today's meds" [source]="medications()">
      @if (doses().length > 0) {
        <p aside class="count" role="status">
          <span aria-hidden="true">{{ taken() }} / {{ doses().length }}</span>
          <span class="visually-hidden">{{ taken() }} of {{ doses().length }} taken</span>
        </p>
      }
      @if (failed(); as name) {
        <p role="alert">Could not save {{ name }}. Try again.</p>
      }
      @for (dose of doses(); track dose.id) {
        <label [class.taken]="dose.taken">
          <input
            #box
            type="checkbox"
            [checked]="dose.taken"
            [attr.aria-disabled]="saving().has(dose.id) || null"
            (click)="holdWhileSaving(dose.id, $event)"
            (change)="mark(dose.id, dose.name, box)"
          />
          <span class="what">{{ dose.name }}</span>&ngsp;
          <span class="time">{{ dose.time }}</span>
        </label>
      } @empty {
        <p>No medication added yet.</p>
      }
    </hs-topic>
  `,
  styles: `
    :host {
      display: flex;
    }
    hs-topic {
      flex: 1;
      gap: 12px;
    }
    .count {
      font-weight: 800;
    }
    label {
      display: flex;
      align-items: center;
      gap: 14px;
      width: 100%;
      min-height: 56px;
      padding: 6px 16px;
      border: var(--border) solid var(--text);
      border-radius: var(--radius-row);
      cursor: pointer;
    }
    .taken {
      border-color: var(--surface-subtle);
      background: var(--surface-subtle);
    }
    input {
      flex: none;
      width: 22px;
      height: 22px;
    }
    input[aria-disabled='true'] {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .what {
      flex: 1;
      min-width: 0;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .time {
      color: var(--text-muted);
      font-size: var(--text-meta);
    }
    @media (max-width: 767.98px) {
      hs-topic {
        gap: 10px;
      }
      label:not(.taken) {
        border-color: var(--yellow);
        background: var(--yellow);
        color: var(--on-yellow);
        color-scheme: light;
        --focus: var(--on-yellow);
      }
      label:not(.taken) .time {
        color: inherit;
        font-weight: 600;
      }
    }
  `,
})
export class Doses {
  readonly session = input.required<AccountSession>();
  protected readonly medications = computed(() => this.session().medications);
  private readonly clock = inject(Clock);

  protected readonly doses = computed(() => {
    const now = this.clock.now();
    return this.medications()
      .items()
      .map((medication) => ({
        id: medication.id,
        name: [medication.name, medication.dosage].filter(Boolean).join(', '),
        time: medication.time.slice(0, 5),
        taken: isTaken(medication, doseDay(medication.time, now)),
      }))
      .sort((a, b) => a.time.localeCompare(b.time));
  });
  protected readonly taken = computed(() => this.doses().filter((dose) => dose.taken).length);

  protected readonly saving = signal<ReadonlySet<string>>(new Set());
  protected readonly failed = signal<string | null>(null);

  protected holdWhileSaving(id: string, click: Event): void {
    if (this.saving().has(id)) click.preventDefault();
  }

  protected async mark(id: string, name: string, box: HTMLInputElement): Promise<void> {
    const taken = box.checked;
    this.failed.set(null);
    this.saving.update((ids) => new Set(ids).add(id));
    try {
      await this.medications().setTaken(id, taken);
    } catch (error) {
      console.error(error);
      // The stored value did not change, so nothing else would reset the box.
      box.checked = !taken;
      this.failed.set(name);
    }
    this.saving.update((ids) => new Set([...ids].filter((other) => other !== id)));
  }
}
