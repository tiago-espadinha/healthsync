import { ChangeDetectionStrategy, Component, booleanAttribute, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { AccountSession } from '../data/account-data';
import { Clock } from '../data/clock';
import { currentDose } from '../data/doses';
import { Topic } from './topic';

/** Today's medication as a checklist. `large` is its look on Meds, where another block has the count. */
@Component({
  selector: 'hs-doses',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Topic],
  host: { '[class.large]': 'large()' },
  template: `
    <hs-topic class="block" [label]="label()" [source]="medications()" [bars]="bars()">
      @if (doses().length > 0 && !large()) {
        <p aside class="count" role="status">
          <span aria-hidden="true">{{ taken() }} / {{ doses().length }}</span>
          <span class="visually-hidden">{{ taken() }} of {{ doses().length }} taken</span>
        </p>
      }
      @if (failed(); as name) {
        <p class="notice" role="alert">Could not save {{ name }}. Try again.</p>
      }
      @for (dose of doses(); track dose.id) {
        <label [class.taken]="dose.taken">
          <input
            #box
            type="checkbox"
            [checked]="dose.taken"
            [attr.aria-disabled]="held() || saving().has(dose.id) || null"
            (click)="holdWhileSaving(dose.id, $event)"
            (change)="mark(dose, box)"
          />
          <span class="what">
            <span class="name">{{ dose.name }}</span>
            @if (large()) {
              &ngsp;<span class="meta">{{ dose.taken ? 'Taken' : (dose.late ? 'Was due ' : 'Due ') + dose.word }}</span>
            }
          </span>&ngsp;
          <span class="time">{{ dose.time }}</span>
        </label>
      } @empty {
        <p>No medication added yet.</p>
        @if (!large()) {
          <a class="pill" routerLink="/meds">Add medication</a>
        }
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
    :host(.large) {
      --topic-label: var(--text-label);
    }
    :host(.large) label {
      gap: 16px;
      min-height: 76px;
      padding: 6px 20px;
    }
    :host(.large) input {
      width: 26px;
      height: 26px;
    }
    :host(.large) .what > * {
      display: block;
    }
    :host(.large) .name,
    :host(.large) .time {
      color: inherit;
      font-weight: 800;
      font-size: 20px;
      letter-spacing: -0.01em;
    }
    :host(.large) label:not(.taken) {
      border-color: var(--yellow);
      background: var(--yellow);
      color: var(--on-yellow);
      color-scheme: light;
      --focus: var(--on-yellow);
    }
    :host(.large) .meta {
      font-weight: 400;
    }
    :host(.large) label:not(.taken) .meta {
      color: inherit;
    }
    @media (max-width: 767.98px) {
      :host(.large) label {
        gap: 14px;
        min-height: 68px;
        padding: 6px 16px;
      }
      :host(.large) .name,
      :host(.large) .time {
        font-size: 17px;
      }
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
      :host(:not(.large)) label:not(.taken) .time {
        color: inherit;
        font-weight: 600;
      }
    }
    @media (max-width: 359.98px) {
      :host(.large) label {
        gap: 10px;
        padding: 6px 12px;
      }
    }
  `,
})
export class Doses {
  readonly session = input.required<AccountSession>();
  readonly large = input(false, { transform: booleanAttribute });
  /** No ticks for now, because something else is changing the medications. */
  readonly held = input(false);
  protected readonly label = computed(() => (this.large() ? "Today's checklist" : "Today's meds"));
  protected readonly medications = computed(() => this.session().medications);
  /** Three rows, as the number is not known yet. */
  protected readonly bars = computed(() => (this.large() ? [76, 76, 76] : [56, 56, 56]));
  private readonly clock = inject(Clock);

  protected readonly doses = computed(() => {
    const now = this.clock.now();
    return this.medications()
      .items()
      .map((medication) => currentDose(medication, now))
      .sort((a, b) => a.time.localeCompare(b.time));
  });
  protected readonly taken = computed(() => this.doses().filter((dose) => dose.taken).length);

  readonly saving = signal<ReadonlySet<string>>(new Set());
  protected readonly failed = signal<string | null>(null);

  protected holdWhileSaving(id: string, click: Event): void {
    if (this.held() || this.saving().has(id)) click.preventDefault();
  }

  protected async mark({ id, name, day }: ReturnType<typeof currentDose>, box: HTMLInputElement): Promise<void> {
    const taken = box.checked;
    this.failed.set(null);
    this.saving.update((ids) => new Set(ids).add(id));
    try {
      await this.medications().setTaken(id, taken, day);
    } catch (error) {
      console.error(error);
      // The stored value did not change, so nothing else would reset the box.
      box.checked = !taken;
      this.failed.set(name);
    }
    this.saving.update((ids) => new Set([...ids].filter((other) => other !== id)));
  }
}
