import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { AccountSession } from '../data/account-data';
import { Clock } from '../data/clock';
import { DeletedElsewhereError } from '../data/collection';
import { notesOf, type VisitChange } from '../data/collections';
import { LAST_DAY, addDays, dateOf } from '../data/days';
import { canMoveTo, occurrence, repeatOf } from '../data/recurrence';
import { dayText } from '../readings/format';
import { Control, Field } from '../shell/field';
import type { Visit } from './visit';

/** What was said at one visit, and the appointment booked to follow it. */
@Component({
  selector: 'hs-after-visit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Control, Field, RouterLink],
  template: `
    <p class="meta">
      Fill this in on the day. A follow-up date goes into Plan. Change your medication in <a routerLink="/meds">Meds</a>; here it is
      only a note.
    </p>
    <!-- Inputs are given the first values only. A half-typed date reads as empty, and writing that back would wipe it. -->
    <form novalidate [attr.aria-busy]="saving()" (submit)="submit($event)">
      <hs-field label="What the doctor said">
        <textarea
          hsControl
          #said
          name="said"
          rows="3"
          maxlength="5000"
          placeholder="Results, advice, next steps…"
          [value]="opened().said"
          (input)="change({ said: said.value })"
        ></textarea>
      </hs-field>
      <hs-field label="Medication changes">
        <input
          hsControl
          #medication
          name="medicationChanges"
          autocomplete="off"
          maxlength="500"
          placeholder="None"
          [value]="opened().medicationChanges"
          (input)="change({ medicationChanges: medication.value })"
        />
      </hs-field>
      @if (canFollowUp()) {
        <hs-field label="Follow-up date" [hint]="repeats() ? 'The follow-up repeats. Only this date moves.' : ''" [error]="error()">
          <input
            hsControl
            #date
            type="date"
            name="followUp"
            [min]="firstDay()"
            [max]="lastDay"
            [value]="opened().followUp"
            (input)="change({ followUp: date.value })"
          />
        </hs-field>
      } @else if (visit().cancelled) {
        <p class="meta">A cancelled visit has no follow-up.</p>
      } @else {
        <p class="meta">This follow-up date is cancelled. Change it in Plan.</p>
      }
      @if (failed()) {
        <p class="notice" role="alert">{{ failed() }}</p>
      }
      <!-- Not disabled while saving, which would lose the focus. -->
      <button type="submit" class="pill-strong" [attr.aria-disabled]="saving() || null">Save visit notes</button>
    </form>
    <p class="status" role="status">{{ saving() ? 'Saving…' : status() }}</p>
  `,
  styles: `
    :host,
    form {
      display: flex;
      flex-direction: column;
      gap: 12px;
      width: 100%;
    }
    .pill-strong {
      min-height: 48px;
    }
    .status {
      font-weight: 600;
    }
    /* Always there, so that screen readers notice its text, but without a gap of its own. */
    .status:empty {
      margin-top: -12px;
    }
    @media (max-width: 767.98px) {
      .pill-strong {
        min-height: 52px;
        font-size: 16px;
      }
    }
  `,
})
export class AfterVisit {
  readonly visit = input.required<Visit>();
  readonly session = input.required<AccountSession>();

  protected readonly lastDay = LAST_DAY;
  protected readonly firstDay = computed(() => addDays(this.visit().date, 1));
  /** Not when this date of a series was cancelled in Plan, where it can be restored. */
  protected readonly canFollowUp = computed(() => !this.visit().cancelled && !this.booked()?.cancelled);
  protected readonly repeats = computed(() => {
    const followUp = this.followUp();
    return followUp !== undefined && repeatOf(followUp) !== undefined;
  });

  private readonly notes = computed(() => notesOf(this.session().visits.items(), this.visit()));
  /** The follow-up in Plan, unless it was deleted or cancelled there. */
  private readonly followUp = computed(() => {
    const id = this.bookedId() ?? this.notes()?.followUpId;
    return this.session().appointments.items().find((item) => item.id === id && item.status !== 'cancelled');
  });

  /** The date that was booked: the first one, if the follow-up has been made to repeat. */
  private readonly booked = computed(() => {
    const followUp = this.followUp();
    return followUp && occurrence(followUp, followUp.date);
  });

  /**
   * Read once: a change from another tab must not replace what is being typed. Not before the
   * notes have loaded, as this form exists, though hidden, while they do.
   */
  protected readonly opened = computed(() => {
    this.session().visits.loaded();
    return untracked(() => ({
      said: this.notes()?.said ?? '',
      medicationChanges: this.notes()?.medicationChanges ?? '',
      followUp: this.booked()?.day ?? '',
    }));
  });
  private readonly values = linkedSignal(() => this.opened());
  /** Only what differs from this is saved. */
  private readonly saved = linkedSignal(() => this.opened());
  /** Booked, but possibly not noted yet: a retry must not book a second one. */
  private readonly bookedId = signal<string | undefined>(undefined);

  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly failed = signal('');
  protected readonly status = signal('');

  private readonly clock = inject(Clock);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  protected change(change: Partial<ReturnType<typeof this.values>>): void {
    this.values.update((values) => ({ ...values, ...change }));
    this.status.set('');
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saving()) return;
    this.failed.set('');
    this.status.set('');
    this.error.set(this.dateError());
    if (this.error()) {
      afterNextRender({ write: () => this.dateInput()?.focus() }, { injector: this.injector });
      return;
    }

    this.saving.set(true);
    const submitted = this.values();
    const { followUp } = submitted;
    let failed = 'Could not save. Your text is kept until you leave this page. Try again.';
    let done = 'Visit notes saved.';
    try {
      await this.saveText();
      // Booked by an earlier try that could not note it.
      const isLoose = this.bookedId() !== undefined && this.saved().followUp === '';
      if (this.canFollowUp() && (followUp !== this.saved().followUp || isLoose)) {
        failed = 'Your notes are saved, but the follow-up date is not. Try again.';
        done += ` ${await this.saveFollowUp(followUp)}`;
      }
      failed = '';
    } catch (error) {
      console.error(error);
      if (error instanceof DeletedElsewhereError) failed = 'The follow-up was deleted in another tab. Save again to book a new one.';
    }
    // Another screen or account has taken over.
    if (this.destroyRef.destroyed) return;
    this.saving.set(false);
    this.failed.set(failed);
    if (failed) return;
    this.status.set(this.values() === submitted ? done : `${done} What you changed since is not saved yet.`);
  }

  /** First, so that a follow-up that cannot be booked does not hold it back. */
  private async saveText(): Promise<void> {
    const said = this.values().said.trim();
    const medicationChanges = this.values().medicationChanges.trim();
    const saved = this.saved();
    const change: VisitChange = {
      ...(said !== saved.said && { said }),
      ...(medicationChanges !== saved.medicationChanges && { medicationChanges }),
    };
    if (Object.keys(change).length === 0) return;
    await this.session().visits.update(this.visit(), change);
    this.saved.update((values) => ({ ...values, ...change }));
  }

  /** Books, moves or lets go of the follow-up, and says which. */
  private async saveFollowUp(date: string): Promise<string> {
    const { appointments, visits } = this.session();
    const linked = this.followUp();
    if (date === '') {
      await visits.update(this.visit(), { followUpId: undefined });
      this.bookedId.set(undefined);
      this.saved.update((values) => ({ ...values, followUp: '' }));
      return linked ? 'The follow-up is no longer linked to this visit, but stays in Plan.' : '';
    }

    const isNew = !linked || this.saved().followUp === '';
    const booked = this.booked();
    const { doctorName, type } = linked ?? this.visit().appointment;
    const time = (booked ?? this.visit().appointment).time.slice(0, 5);
    if (!linked) this.bookedId.set((await appointments.add(doctorName, type, date, time)).id);
    else if (booked?.day !== date) {
      if (this.repeats()) {
        // Only what differs from the series is kept, so that the rest of the date follows later changes to it.
        const change = {
          ...(date !== linked.date && { date }),
          ...(time !== linked.time.slice(0, 5) && { time }),
        };
        await appointments.changeDate(linked.id, linked.date, Object.keys(change).length > 0 ? change : undefined);
      } else await appointments.update(linked.id, { doctorName, type, date, time, recurrence: 'none' });
    }
    await visits.update(this.visit(), { followUpId: linked?.id ?? this.bookedId() });
    this.saved.update((values) => ({ ...values, followUp: date }));
    const when = `${dayText(dateOf(date), dateOf(this.clock.today()).getFullYear())}, ${time}`;
    return `Follow-up ${isNew ? 'booked for' : 'moved to'} ${when}.`;
  }

  private dateInput(): HTMLInputElement | null {
    return this.host.querySelector('[name="followUp"]');
  }

  private dateError(): string {
    // A half-typed date reads as empty, which would let go of the follow-up.
    if (this.dateInput()?.validity.badInput) return 'Enter a full date, or clear it.';
    const { followUp } = this.values();
    if (!this.canFollowUp() || followUp === '' || followUp === this.saved().followUp) return '';
    // Two digits typed as the year arrive as the year 26.
    if (followUp.length !== 10 || followUp < '1900') return 'Enter all four digits of the year.';
    if (followUp > LAST_DAY) return 'Choose a day before 2101.';
    if (followUp <= this.visit().date) return 'Choose a day after the visit.';
    const series = this.followUp();
    return series && !canMoveTo(series, series.date, followUp) ? 'This appointment already has a date on that day.' : '';
  }
}
