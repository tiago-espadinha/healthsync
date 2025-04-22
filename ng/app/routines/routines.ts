import { ChangeDetectionStrategy, Component, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AccountData } from '../data/account-data';
import { Clock } from '../data/clock';
import { byTime, routineWeek, routinesOn } from '../data/routines';
import { Topic } from '../home/topic';
import { clockTime, readingText } from '../readings/format';
import { Unread } from '../shell/unread';
import { RoutineForm, type Draft } from './routine-form';
import { repeatText, routineName } from './routine-text';
import { RoutineWeek } from './routine-week';

/** Belongs to one session: `App` creates a new one when the session changes. */
@Component({
  selector: 'hs-routines',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RoutineForm, RoutineWeek, Topic, Unread],
  templateUrl: './routines.html',
  styleUrl: './routines.css',
})
export class Routines {
  private readonly session = inject(AccountData).session();
  protected readonly records = this.session.healthRecords;
  protected readonly routines = this.session.routines;
  private readonly clock = inject(Clock);
  private readonly injector = inject(Injector);

  /** Without the readings, no routine can be called done, due or missed. */
  private readonly unknown = computed(() => {
    if (this.routines.error()) return 'Your routines could not be shown.';
    if (this.records.error()) return 'Your readings could not be shown, so neither can what is due.';
    if (this.routines.loading()) return 'Loading your routines…';
    return this.records.loading() ? 'Loading your readings…' : undefined;
  });

  protected readonly today = computed(() =>
    routinesOn(this.routines.items(), this.records.items(), this.clock.today()).map(({ routine, reading }) => ({
      id: routine.id,
      metric: routine.metric,
      name: routineName(routine),
      time: routine.time,
      done: reading !== undefined,
      note: reading
        ? `Logged, ${readingText(reading)}`
        : routine.time < clockTime(this.clock.now())
          ? 'Still due today'
          : 'Due today',
    })),
  );
  protected readonly done = computed(() => this.today().filter((item) => item.done).length);
  protected readonly next = computed(() => this.today().find((item) => !item.done));

  /** Said instead of the count. */
  protected readonly empty = computed(() => {
    const unknown = this.unknown();
    if (unknown) return unknown;
    if (this.routines.items().length === 0) return 'No routine added yet.';
    return this.today().length === 0 ? 'Nothing due today.' : undefined;
  });

  protected readonly unused = computed(
    () => !this.routines.error() && !this.routines.loading() && this.routines.items().length === 0,
  );

  protected readonly week = computed(() => routineWeek(this.routines.items(), this.records.items(), this.clock.today()));
  protected readonly weekEmpty = computed(
    () => this.unknown() ?? (this.routines.items().length === 0 ? 'Your week shows here once you add a routine.' : undefined),
  );

  protected readonly list = computed(() =>
    [...this.routines.items()]
      .sort(byTime)
      .map((source) => {
        const name = routineName(source);
        const about = `${repeatText(source)}, ${source.time}`;
        return { id: source.id, source, name, about, label: `${name}, ${about}` };
      }),
  );

  /** A new object makes a new form. */
  protected readonly draft = signal<Draft>({});
  protected readonly saving = signal(false);
  /** The routine whose deletion is being asked about. */
  protected readonly confirming = signal<string | null>(null);
  /** At most one. A new object makes a new node, so the same words are announced again. */
  protected readonly status = signal<readonly { readonly text: string }[]>([]);
  protected readonly failed = signal<string | null>(null);

  protected setSaving(saving: boolean): void {
    this.saving.set(saving);
    if (saving) this.status.set([]);
  }

  protected edit(draft: Draft): void {
    this.draft.set(draft);
    this.status.set([]);
    this.focus('routine');
  }

  protected afterSave(): void {
    const id = this.draft().routine?.id;
    this.draft.set({});
    const message = id === undefined ? 'Routine added.' : 'Changes saved.';
    this.status.set([{ text: message }]);
    this.focus(id === undefined ? 'your-routines' : `edit-${id}`);
  }

  protected close(): void {
    const id = this.draft().routine?.id;
    this.draft.set({});
    this.focus(`edit-${id}`);
  }

  /** "Keep" gets the focus, so pressing twice changes nothing. */
  protected ask(id: string): void {
    this.failed.set(null);
    this.status.set([]);
    this.confirming.set(id);
    this.focus('keep-routine');
  }

  protected keep(id: string): void {
    this.confirming.set(null);
    this.focus(`delete-${id}`);
  }

  protected async remove(id: string, { detail: clicks }: MouseEvent): Promise<void> {
    // "Yes" appears near the button that asks, where a double click would answer the question.
    if (clicks > 1) return;
    this.failed.set(null);
    try {
      await this.routines.remove(id);
    } catch (error) {
      console.error(error);
      this.failed.set('Could not delete this routine. Try again.');
      this.keep(id);
      return;
    }
    this.confirming.set(null);
    // Its form would only be able to say that it is gone.
    if (this.draft().routine?.id === id) this.draft.set({});
    this.status.set([{ text: 'Routine deleted.' }]);
    this.focus('your-routines');
  }

  /**
   * The pressed button may be gone, which would send keyboard users back to the top. Does
   * nothing when the visitor has gone on to type somewhere.
   */
  protected focus(id: string): void {
    afterNextRender(
      {
        write: () => {
          if (document.activeElement?.matches('input, select, textarea')) return;
          (document.getElementById(id) ?? document.getElementById('your-routines'))?.focus();
        },
      },
      { injector: this.injector },
    );
  }
}
