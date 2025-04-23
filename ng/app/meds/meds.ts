import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { AccountData } from '../data/account-data';
import { Clock } from '../data/clock';
import { EARLY_MINUTES, currentDose, needsRefill } from '../data/doses';
import { Reminders } from '../data/reminders';
import { Doses } from '../home/doses';
import { capitalized, clockTime } from '../readings/format';
import { Skeleton } from '../shell/skeleton';
import { DoseWeek } from './dose-week';
import { MedicationForm, type Draft } from './medication-form';
import { ReminderSettings } from './reminder-settings';

/** Belongs to one session: `App` creates a new one when the session changes. */
@Component({
  selector: 'hs-meds',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DoseWeek, Doses, MedicationForm, ReminderSettings, Skeleton],
  template: `
    <div class="row">
      <section class="block block-blue today" aria-labelledby="doses-today">
        <h2 id="doses-today" class="block-label">Doses today</h2>
        @if (empty(); as text) {
          <p [class.visually-hidden]="loading()">{{ text }}</p>
          @if (loading()) {
            <hs-skeleton [bars]="[104, 56]" />
          }
        } @else {
          <p class="count" role="status">
            <span class="stat stat-l" [class.long]="count().length > 3" aria-hidden="true">{{ count() }}</span>
            <span class="visually-hidden">{{ taken() }} of {{ doses().length }}</span>&ngsp;
            <span class="so-far">taken so far</span>
          </p>
          <div class="next">
            @if (next(); as next) {
              <p class="title">Next: {{ next.name }}</p>
              <p>{{ next.when }}</p>
            } @else {
              <p class="title">All taken for today.</p>
            }
          </div>
        }
      </section>

      <hs-doses #checklist class="checklist" large [session]="session" [held]="saving()" />
    </div>

    <div class="row" [class.editing]="draft()">
      <hs-dose-week [medications]="sorted()" [now]="clock.now()" [empty]="weekEmpty()" />

      <section class="block block-subtle" aria-labelledby="schedule">
        <h2 id="schedule" class="block-label" tabindex="-1">Schedule and stock</h2>
        @if (empty(); as text) {
          <p [class.visually-hidden]="loading()">{{ text }}</p>
          @if (loading()) {
            <hs-skeleton [bars]="[56, 56, 56]" />
          }
        } @else {
          <ul class="rows">
            @for (medication of schedule(); track medication.id) {
              <li>
                <div class="row-main">
                  <p class="name">{{ medication.name }}</p>
                  <p class="meta" [class.refill]="medication.refill">{{ medication.about }}</p>
                </div>
                <button
                  type="button"
                  class="edit"
                  [id]="'edit-' + medication.id"
                  [disabled]="saving()"
                  [attr.aria-label]="'Edit ' + medication.label"
                  (click)="open({ medication: medication.source })"
                >
                  Edit
                </button>
              </li>
            }
          </ul>
        }
        @if (medications.onServer) {
          <p class="meta">Pill counts are not available with an account yet.</p>
        }
        <p class="status" role="status">{{ status() }}</p>
        @if (medications.canSave) {
          <button type="button" id="new-medication" class="pill-action" [disabled]="saving()" (click)="open({})">
            New medication
          </button>
        }
      </section>

      @if (draft(); as open) {
        <section class="block block-yellow" aria-labelledby="medication">
          <h2 id="medication" tabindex="-1">{{ open.medication ? 'Edit medication' : 'New medication' }}</h2>
          @for (current of [open]; track current) {
            <hs-medication-form
              [draft]="current"
              [session]="session"
              [held]="checklist.saving().size > 0"
              [(saving)]="saving"
              (saved)="afterSave()"
              (deleted)="finish('Medication deleted.', 'schedule')"
              (closed)="close()"
            />
          }
          <p class="status" role="status">{{ saving() ? 'Saving…' : '' }}</p>
        </section>
      }

      <hs-reminder-settings [onServer]="medications.onServer" />
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--gap-block);
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--gap-block);
    }
    .row > * {
      flex: 1 1 300px;
      min-width: 0;
    }
    .row > .checklist {
      flex: 2 1 420px;
    }
    /* The form is much taller than the blocks beside it. */
    .editing {
      align-items: flex-start;
    }
    .today:has(.next, hs-skeleton) {
      justify-content: space-between;
      min-height: 380px;
    }
    .count > :not(.visually-hidden) {
      display: block;
    }
    .stat {
      font-size: 150px;
      line-height: 0.85;
    }
    .stat.long {
      font-size: var(--text-display-s);
    }
    .so-far {
      margin-top: 4px;
      font-weight: 800;
      font-size: 28px;
      line-height: 1;
      letter-spacing: -0.02em;
    }
    .next {
      width: 100%;
      padding-top: 16px;
      border-top: var(--border) solid var(--text);
      overflow-wrap: anywhere;
    }
    .title {
      font-weight: 800;
      font-size: var(--text-label);
    }
    .block-subtle {
      gap: 10px;
    }
    .rows > li {
      padding: 10px 0;
      overflow-wrap: anywhere;
    }
    .rows > li:last-child {
      border-bottom: 0;
    }
    .name,
    .refill,
    .status {
      font-weight: 600;
    }
    .refill {
      color: inherit;
    }
    .edit {
      background: var(--surface);
    }
    /* Always there, so that screen readers notice its text, but without a gap of its own. */
    .status:empty {
      margin-top: -10px;
    }
    .block-yellow .status:empty {
      margin-top: -16px;
    }
    @media (max-width: 767.98px) {
      .row > *,
      .row > .checklist {
        flex-basis: 100%;
      }
      .today:has(.next, hs-skeleton) {
        gap: 14px;
        min-height: 0;
      }
      .count {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-end;
        gap: 8px 12px;
      }
      .stat {
        font-size: 120px;
        line-height: 0.85;
      }
      .stat.long {
        font-size: 84px;
      }
      .so-far {
        /* On two lines beside the numeral. */
        width: min-content;
        min-width: 80px;
        margin: 0;
        font-size: 22px;
        line-height: 1.05;
      }
      .next {
        padding-top: 14px;
      }
      .title {
        font-size: 17px;
      }
    }
  `,
})
export class Meds {
  protected readonly session = inject(AccountData).session();
  protected readonly medications = this.session.medications;
  protected readonly clock = inject(Clock);
  private readonly reminders = inject(Reminders);

  protected readonly sorted = computed(() => [...this.medications.items()].sort((a, b) => a.time.localeCompare(b.time)));
  protected readonly doses = computed(() => this.sorted().map((medication) => currentDose(medication, this.clock.now())));
  protected readonly taken = computed(() => this.doses().filter((dose) => dose.taken).length);
  protected readonly count = computed(() => `${this.taken()}/${this.doses().length}`);

  protected readonly next = computed(() => {
    const [next] = this.doses()
      .filter((dose) => !dose.taken)
      .sort((a, b) => a.due - b.due);
    if (!next) return null;
    const { name, time, word, late } = next;
    return { name, when: late ? `Was due ${word} at ${time}` : `${capitalized(word)} at ${time}${this.reminderText(next.due)}` };
  });

  protected readonly schedule = computed(() =>
    this.sorted().map((source) => {
      const { id, name, dosage, pillCount } = source;
      const time = source.time.slice(0, 5);
      const refill = this.reminders.refillWarning.on() && needsRefill(source);
      const about = [`Daily ${time}`, pillCount !== undefined && `${pillCount} left`, refill && 'refill soon'];
      return {
        id,
        source,
        name,
        refill,
        about: about.filter(Boolean).join(', '),
        label: [name, dosage, time].filter(Boolean).join(', '),
      };
    }),
  );

  /** Whether the rows are on their way, rather than failed. */
  protected readonly loading = computed(() => !this.medications.error() && this.medications.loading());

  /** Said instead of the doses when there are none to show. The checklist has the details of an error, and Retry. */
  protected readonly empty = computed(() => {
    if (this.medications.error()) return 'Your medications could not be shown.';
    if (this.loading()) return 'Loading your medications…';
    return this.medications.items().length === 0 ? 'No medication added yet.' : undefined;
  });
  protected readonly weekEmpty = computed(() => {
    if (this.medications.onServer) return 'The week is not available with an account yet.';
    const nothingYet = this.medications.canSave && this.medications.items().length === 0;
    return nothingYet ? 'Your week shows here once you add a medication.' : this.empty();
  });

  /** The medication in the form, if it is open. */
  protected readonly draft = signal<Draft | null>(null);
  protected readonly saving = signal(false);
  /** What was just done. */
  protected readonly status = signal('');
  private readonly injector = inject(Injector);

  protected open(draft: Draft): void {
    this.draft.set(draft);
    this.status.set('');
    this.focus('medication');
  }

  protected afterSave(): void {
    const id = this.draft()?.medication?.id;
    if (id === undefined) this.finish('Medication added.', 'schedule');
    else this.finish('Changes saved.', `edit-${id}`);
  }

  protected finish(status: string, focusId: string): void {
    this.draft.set(null);
    this.status.set(status);
    this.focus(focusId);
  }

  protected close(): void {
    const id = this.draft()?.medication?.id;
    this.finish('', id === undefined ? 'new-medication' : `edit-${id}`);
  }

  /** Empty once the time of the reminder has passed. */
  private reminderText(due: number): string {
    const at = this.reminders.early.on() ? due - EARLY_MINUTES * 60_000 : due;
    if (!this.reminders.active() || at <= this.clock.now().getTime()) return '';
    return `, reminder at ${clockTime(new Date(at))}`;
  }

  /**
   * The pressed button may be gone, which would send keyboard users back to the top. Does
   * nothing when the visitor has gone on to type somewhere.
   */
  private focus(id: string): void {
    afterNextRender(
      {
        write: () => {
          if (document.activeElement?.matches('input, select, textarea')) return;
          (document.getElementById(id) ?? document.getElementById('schedule'))?.focus();
        },
      },
      { injector: this.injector },
    );
  }
}
