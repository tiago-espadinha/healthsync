import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { AccountData } from '../data/account-data';
import { Clock } from '../data/clock';
import { dateOf } from '../data/days';
import type { Source } from '../shell/unread';
import { entriesOf, matching, type Entry, type EntryType } from './entries';
import { EntryForm, type Draft } from './entry-form';
import { EntryList } from './entry-list';
import { LABELS, METRICS } from './format';

const PAGE = 20;

/** Track. Belongs to one session: `App` creates a new one when the session changes. */
@Component({
  selector: 'hs-readings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EntryForm, EntryList],
  template: `
    <div class="tools">
      <div class="filters" role="group" aria-label="Filter by metric">
        @for (option of filters; track option.type) {
          <button type="button" [attr.aria-pressed]="option.type === filter()" (click)="filter.set(option.type)">
            {{ option.label }}
          </button>
        }
      </div>
      <div class="search">
        <label for="search">Search</label>
        <input
          #searchInput
          id="search"
          type="search"
          placeholder="72 or 14 Nov"
          autocomplete="off"
          (input)="search.set(searchInput.value)"
        />
      </div>
    </div>

    @for (part of parts; track part.label) {
      @if (part.source.error(); as error) {
        <div class="notice" role="alert">
          <p>{{ part.label }}: {{ error }}</p>
          @if (part.source.onServer) {
            <!-- Not disabled while loading, which would lose the focus. -->
            <button
              type="button"
              [attr.aria-label]="'Retry ' + part.label"
              [attr.aria-disabled]="part.source.loading() || null"
              (click)="retry(part.source)"
            >
              Retry
            </button>
          }
        </div>
      }
    }

    <div class="columns">
      <section class="block list" id="entries" tabindex="-1" aria-labelledby="entries-title">
        <h2 id="entries-title" class="visually-hidden">Your entries</h2>
        <!-- Stays while nothing matches, because a delete may still be running. -->
        @if (entries().length > 0) {
          <hs-entry-list
            [entries]="shown()"
            [session]="session"
            [locked]="saving()"
            (edit)="startEdit($event)"
            (deleted)="afterDelete($event)"
          />
          @if (shown().length === 0 && !loading()) {
            <p class="none">
              {{ failed() ? 'There are no entries to show.' : 'Nothing matches. Clear the search or pick another metric.' }}
            </p>
          }
        } @else if (!loading()) {
          <p class="none">
            {{ failed() ? 'There are no entries to show.' : 'No entries yet. Log your first reading to see it here.' }}
          </p>
        }
        @if (found().length > shown().length) {
          <button type="button" class="more" (click)="showMore()">Show more</button>
        }
        <p class="meta" role="status">{{ loading() ? 'Loading your entries…' : listStatus() }}</p>
      </section>

      @if (types.length > 0) {
        <section class="block block-yellow form" aria-labelledby="log">
          <!-- "+ New entry" in the header links here. -->
          <h2 id="log" tabindex="-1">{{ title() }}</h2>
          <!-- By the title, which is what gets the focus when this is filled in. -->
          <p class="warning" role="status">{{ replacing() ? 'Not saved yet. Press Edit again to discard what you typed.' : '' }}</p>
          @for (current of [draft()]; track current) {
            <hs-entry-form
              [draft]="current"
              [session]="session"
              [types]="types"
              [(saving)]="saving"
              (input)="typedAgain()"
              (saved)="afterSave($event)"
              (dropped)="drop()"
            />
          }
          <p class="form-status" role="status">{{ saving() ? 'Saving…' : formStatus() }}</p>
        </section>
      }
    </div>
  `,
  styles: `
    :host {
      display: contents;
    }
    .tools,
    .columns,
    .notice {
      grid-column: 1 / -1;
    }
    .tools {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      gap: 12px;
      min-width: 0;
    }
    .filters {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .search {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .search label {
      font-weight: 600;
      font-size: var(--text-meta);
    }
    .search input {
      width: 200px;
      min-height: 44px;
      padding: 0 16px;
      border-radius: var(--radius-pill);
    }
    div.notice {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
    }
    .columns {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--gap-block);
    }
    .list {
      flex: 3 1 480px;
      gap: 0;
      padding: 12px 28px 20px;
    }
    .none {
      padding: 24px 0 8px;
      font-weight: 600;
    }
    .more {
      margin-top: 14px;
    }
    .list .meta {
      padding-top: 14px;
    }
    .form {
      flex: 2 1 300px;
    }
    .form-status,
    .warning {
      font-weight: 600;
    }
    .form-status:empty,
    .warning:empty {
      margin-top: -16px;
    }
    /* The title and the tools share a row once all of them fit. */
    @media (min-width: 1240px) {
      .tools {
        grid-column: 2;
        grid-row: 1;
        flex-wrap: nowrap;
        align-self: end;
        justify-self: end;
      }
    }
    @media (max-width: 767.98px) {
      .search {
        order: -1;
        width: 100%;
      }
      .search input {
        width: 100%;
        min-height: 48px;
      }
      .filters {
        gap: 6px;
      }
      .filters button {
        padding: 0 14px;
        font-size: 14px;
      }
      .list,
      .form {
        flex-basis: 100%;
      }
      .list {
        padding: 6px 18px 16px;
      }
    }
  `,
})
export class Readings {
  protected readonly session = inject(AccountData).session();
  private readonly records = this.session.healthRecords;
  private readonly symptoms = this.session.symptoms;
  protected readonly parts = [
    { label: 'Readings', source: this.records },
    { label: 'Symptoms', source: this.symptoms },
  ];
  protected readonly loading = computed(() => this.parts.some(({ source }) => source.loading()));
  protected readonly failed = computed(() => this.parts.some(({ source }) => source.error()));
  private readonly clock = inject(Clock);
  private readonly injector = inject(Injector);

  protected readonly filters: readonly { type: EntryType | 'all'; label: string }[] = [
    { type: 'all', label: 'All' },
    ...METRICS.map((type) => ({ type, label: LABELS[type] })),
    { type: 'symptom', label: 'Symptoms' },
  ];
  /** Readings and symptoms are stored apart, so one can still be saved when the other cannot. */
  protected readonly types: readonly EntryType[] = [
    ...(this.records.canSave ? METRICS : []),
    ...(this.symptoms.canSave ? (['symptom'] as const) : []),
  ];

  protected readonly filter = signal<EntryType | 'all'>('all');
  protected readonly search = signal('');
  protected readonly entries = computed(() =>
    entriesOf(this.records.items(), this.symptoms.items(), dateOf(this.clock.today()).getFullYear()),
  );
  protected readonly found = computed(() => matching(this.entries(), this.filter(), this.search()));
  /** Starts over with every filter and search. */
  private readonly limit = linkedSignal({ source: () => [this.filter(), this.search()], computation: () => PAGE });
  protected readonly shown = computed(() => this.found().slice(0, this.limit()));

  /** Home names the metric of the block that led here. */
  private readonly asked = inject(Router).currentNavigation()?.extras.state?.['metric'];
  protected readonly draft = signal<Draft>({ type: this.types.find((type) => type === this.asked) ?? this.types[0] });
  protected readonly saving = signal(false);
  protected readonly formStatus = signal('');
  private readonly form = viewChild(EntryForm);
  /** The entry whose Edit was held back once, so that a second press goes through. */
  protected readonly replacing = signal<string | null>(null);
  protected readonly title = computed(() => {
    const { type, entry } = this.draft();
    if (!entry) return 'Log a reading';
    return `Edit ${type === 'symptom' ? 'symptom' : LABELS[type].toLowerCase()}`;
  });

  /** Announced once, not again with every later count. */
  private readonly deleted = linkedSignal({ source: () => [this.filter(), this.search()], computation: () => '' });
  protected readonly listStatus = computed(() => {
    const total = this.entries().length;
    const found = this.found().length;
    const count = `${found}${found === total ? '' : ' matching'} ${found === 1 ? 'entry' : 'entries'}`;
    return [this.deleted(), found > 0 && `Showing ${this.shown().length} of ${count}.`].filter(Boolean).join(' ');
  });

  protected showMore(): void {
    const next = this.found()[this.limit()];
    this.limit.update((limit) => limit + PAGE);
    this.focus(`edit-${next.key}`);
  }

  protected startEdit(entry: Entry): void {
    if (this.form()?.dirty() && this.replacing() !== entry.key) {
      this.formStatus.set('');
      this.replacing.set(entry.key);
    } else {
      this.startDraft({ type: entry.type, entry });
    }
    this.focus('log');
  }

  /** New typing takes back what the last message said. */
  protected typedAgain(): void {
    this.formStatus.set('');
    this.replacing.set(null);
  }

  protected afterSave(type: EntryType): void {
    const { entry } = this.draft();
    this.startDraft({ type });
    this.formStatus.set(entry ? 'Changes saved.' : type === 'symptom' ? 'Symptom saved.' : 'Reading saved.');
    this.focus(entry ? `edit-${entry.key}` : 'log');
  }

  protected drop(): void {
    const { type, entry } = this.draft();
    this.startDraft({ type });
    this.focus(entry ? `edit-${entry.key}` : 'log');
  }

  protected afterDelete(entry: Entry): void {
    if (this.draft().entry?.key === entry.key) {
      this.startDraft({ type: entry.type });
      // A save of the deleted entry has nobody left to report to.
      this.saving.set(false);
    }
    this.deleted.set(`Deleted ${entry.label.toLowerCase()} ${entry.value}.`);
    // The pressed button is gone, which would send keyboard users back to the top.
    this.focus('entries');
  }

  private startDraft(draft: Draft): void {
    this.draft.set(draft);
    this.formStatus.set('');
    this.replacing.set(null);
    this.deleted.set('');
  }

  protected async retry(source: Source): Promise<void> {
    if (source.loading()) return;
    await source.load();
    if (!source.error()) this.focus('entries');
  }

  /**
   * Falls back to the form when the entry is filtered out or further down the list. Does
   * nothing when the visitor has gone on to type somewhere else.
   */
  private focus(id: string): void {
    afterNextRender(
      {
        write: () => {
          if (document.activeElement?.matches('input, select, textarea')) return;
          (document.getElementById(id) ?? document.getElementById('log'))?.focus();
        },
      },
      { injector: this.injector },
    );
  }
}
