import { ChangeDetectionStrategy, Component, DestroyRef, Injector, afterNextRender, inject, input, output, signal } from '@angular/core';
import type { AccountSession } from '../data/account-data';
import type { Entry } from './entries';

@Component({
  selector: 'hs-entry-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (failed()) {
      <p class="notice" role="alert">Could not delete that entry. Try again.</p>
    }
    <ul class="rows">
      @for (entry of entries(); track entry.key) {
        <li>
          <div class="what">
            <p class="row-value">{{ entry.value }}</p>
            <p class="about">
              <span class="label">{{ entry.label }}<span class="comma">, </span></span>
              <!-- Phones have no room for the weekday, which is always three letters. -->
              <time [attr.datetime]="entry.recordedAt"
                ><span class="weekday">{{ entry.when.slice(0, 4) }}</span
                >{{ entry.when.slice(4) }}</time
              >
            </p>
            @if (entry.notes) {
              <p class="notes meta">{{ entry.notes }}</p>
            }
          </div>
          <div class="actions">
            @if (confirming() === entry.key) {
              <button
                class="dark"
                type="button"
                [disabled]="locked() || deleting().has(entry.key)"
                [attr.aria-label]="'Yes, delete ' + name(entry)"
                (click)="remove(entry)"
              >
                Yes, delete
              </button>
              <button
                type="button"
                [id]="'keep-' + entry.key"
                [disabled]="deleting().has(entry.key)"
                [attr.aria-label]="'Keep ' + name(entry)"
                (click)="keep(entry)"
              >
                Keep
              </button>
            } @else {
              <button
                type="button"
                [id]="'edit-' + entry.key"
                [disabled]="locked()"
                [attr.aria-label]="'Edit ' + name(entry)"
                (click)="edit.emit(entry)"
              >
                Edit
              </button>
              <button
                class="dark"
                type="button"
                [id]="'delete-' + entry.key"
                [disabled]="locked()"
                [attr.aria-label]="'Delete ' + name(entry)"
                (click)="ask(entry)"
              >
                Delete
              </button>
            }
          </div>
        </li>
      }
    </ul>
  `,
  styles: `
    :host {
      width: 100%;
    }
    .notice {
      margin: 12px 0;
    }
    li {
      flex-wrap: nowrap;
    }
    .what {
      flex: 1;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0 16px;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .row-value {
      flex: 1 1 130px;
      min-width: 0;
    }
    .about {
      display: contents;
    }
    .label {
      flex: 1 1 110px;
      font-weight: 600;
    }
    .comma {
      display: none;
    }
    time {
      flex: 0 0 170px;
      color: var(--text-muted);
    }
    .notes {
      flex-basis: 100%;
    }
    .actions {
      display: flex;
      flex: none;
      gap: 6px;
    }
    button {
      padding: 0 14px;
      font-size: 14px;
    }
    .dark {
      border-color: var(--inverse);
      background: var(--inverse);
      color: var(--on-inverse);
    }
    @media (max-width: 767.98px) {
      li {
        gap: 8px;
      }
      .what {
        display: block;
      }
      .row-value {
        font-size: 24px;
      }
      .about {
        display: block;
        color: var(--text-muted);
        font-size: var(--text-meta);
      }
      .label {
        font-weight: 400;
      }
      .weekday {
        display: none;
      }
      .comma {
        display: inline;
      }
      button {
        padding: 0 12px;
        font-size: 13px;
      }
    }
  `,
})
export class EntryList {
  readonly entries = input.required<readonly Entry[]>();
  readonly session = input.required<AccountSession>();
  /** While the form saves, so an edit that fails is still there to try again. */
  readonly locked = input(false);
  readonly edit = output<Entry>();
  readonly deleted = output<Entry>();

  protected readonly confirming = signal<string | null>(null);
  protected readonly deleting = signal<ReadonlySet<string>>(new Set());
  protected readonly failed = signal(false);

  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  protected name(entry: Entry): string {
    return `${entry.label} ${entry.value} from ${entry.when}`;
  }

  /** "Keep" takes the place of "Delete" and the focus, so pressing twice deletes nothing. */
  protected ask(entry: Entry): void {
    this.failed.set(false);
    this.confirming.set(entry.key);
    this.focus(`keep-${entry.key}`);
  }

  protected keep(entry: Entry): void {
    this.confirming.set(null);
    this.focus(`delete-${entry.key}`);
  }

  protected async remove(entry: Entry): Promise<void> {
    const { key, reading, symptom } = entry;
    if (this.deleting().has(key)) return;
    this.failed.set(false);
    this.deleting.update((keys) => new Set(keys).add(key));
    const { healthRecords, symptoms } = this.session();
    let failed = false;
    try {
      await (reading ? healthRecords.remove(reading.id) : symptoms.remove(symptom.id));
    } catch (error) {
      console.error(error);
      failed = true;
    }
    this.deleting.update((keys) => new Set([...keys].filter((other) => other !== key)));
    // Another screen or account has taken over; outputs can no longer be used.
    if (this.destroyRef.destroyed || !this.session().isCurrent()) return;
    // The question may have moved to another row meanwhile.
    const asking = this.confirming() === key;
    if (asking) this.confirming.set(null);
    this.failed.set(failed);
    if (!failed) this.deleted.emit(entry);
    else if (asking) this.focus(`delete-${key}`);
  }

  private focus(id: string): void {
    afterNextRender({ write: () => document.getElementById(id)?.focus() }, { injector: this.injector });
  }
}
