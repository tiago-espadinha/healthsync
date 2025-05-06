import { ChangeDetectionStrategy, Component, Injector, afterNextRender, computed, inject, input, signal } from '@angular/core';
import type { HealthRecord, RoutineMetric } from '../../../src/types';
import type { Targets } from '../data/collections';
import { ROUTINE_METRICS } from '../data/routines';
import { LABELS } from '../readings/format';
import { Unread } from '../shell/unread';
import { TargetForm } from './target-form';
import { targetNote, targetText } from './trend';

/** The person's targets, each with how the recent days compare. */
@Component({
  selector: 'hs-targets',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TargetForm, Unread],
  template: `
    @if (targets().error() || targets().loading()) {
      <hs-unread label="Your targets" [bars]="[64, 64, 64]" [source]="targets()" (loaded)="focus('target-' + rows()[0].metric)" />
    } @else {
      <ul class="rows">
        @for (row of rows(); track row.metric) {
          <li>
            <div class="row-main">
              <p class="name">{{ row.name }}</p>
              <p class="meta">{{ row.note }}</p>
            </div>
            @if (editing() === row.metric) {
              <hs-target-form
                [metric]="row.metric"
                [target]="row.target"
                [targets]="targets()"
                [(saving)]="saving"
                (saved)="close(row.metric, $event)"
                (closed)="close(row.metric)"
              />
            } @else if (targets().canSave) {
              <button
                type="button"
                [id]="'target-' + row.metric"
                [disabled]="saving()"
                [attr.aria-label]="(row.target ? 'Edit ' : 'Set ') + row.label + ' target'"
                (click)="edit(row.metric)"
              >
                {{ row.target ? 'Edit' : 'Set' }}
              </button>
            }
          </li>
        }
      </ul>
    }
    <p class="status" role="status">
      @for (message of status(); track message) {
        <span>{{ message.text }}</span>
      }
    </p>
    @if (records().length === 0) {
      <p class="meta">Log readings to compare them with a target.</p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: 100%;
    }
    .rows > li:last-child {
      border-bottom: 0;
    }
    .name,
    .status {
      font-weight: 600;
    }
    button {
      background: var(--surface);
    }
    .status:empty {
      margin-top: -10px;
    }
  `,
})
export class TargetList {
  readonly targets = input.required<Targets>();
  readonly records = input.required<readonly HealthRecord[]>();
  readonly today = input.required<string>();

  protected readonly rows = computed(() =>
    ROUTINE_METRICS.map((metric) => {
      const target = this.targets().items().find((item) => item.id === metric);
      const label = LABELS[metric].toLowerCase();
      return {
        metric,
        target,
        label,
        name: `${LABELS[metric]}, ${target ? targetText(target) : 'no target'}`,
        note: target ? targetNote(this.records(), target, this.today()) : 'No target set.',
      };
    }),
  );

  /** One form at a time. */
  protected readonly editing = signal<RoutineMetric | null>(null);
  protected readonly saving = signal(false);
  /** At most one. A new object makes a new node, so the same words are announced again. */
  protected readonly status = signal<readonly { readonly text: string }[]>([]);
  private readonly injector = inject(Injector);

  protected edit(metric: RoutineMetric): void {
    this.status.set([]);
    this.editing.set(metric);
  }

  protected close(metric: RoutineMetric, message?: string): void {
    this.editing.set(null);
    this.status.set(message ? [{ text: message }] : []);
    this.focus(`target-${metric}`);
  }

  protected focus(id: string): void {
    afterNextRender({ write: () => document.getElementById(id)?.focus() }, { injector: this.injector });
  }
}
