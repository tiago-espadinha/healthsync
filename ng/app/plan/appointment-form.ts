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
  viewChild,
} from '@angular/core';
import { APPOINTMENT_TYPES, type Appointment, type RecurrencePattern } from '../../../src/types';
import type { AccountSession } from '../data/account-data';
import { appointmentName } from '../data/appointment-name';
import { DeletedElsewhereError } from '../data/collection';
import { LAST_DAY } from '../data/days';
import { canMoveTo, occurrence, repeatOf } from '../data/recurrence';
import { capitalized } from '../readings/format';
import { Control, Field } from '../shell/field';
import { fullDay } from './month';
import { REPEATS } from './repeats';

/** What the form is for: a new appointment on `day`, or a change to `appointment`. */
export interface Draft {
  readonly day: string;
  readonly appointment?: Appointment;
  /** The date of `appointment` that was opened, as the series gives it. */
  readonly originalDay?: string;
  /** The checkup that a new appointment is for. */
  readonly checkup?: { readonly id: string; readonly name: string };
}

type Errors = Partial<Record<'doctorName' | 'date' | 'time', string>>;

/** What a change to a repeating appointment is made to. */
type Extent = 'date' | 'series';

function typedValues({ day, appointment }: Draft) {
  if (!appointment) return { type: APPOINTMENT_TYPES[0], title: '', notes: '', doctorName: '', date: day, time: '', recurrence: 'none' as RecurrencePattern };
  const { type, title = '', notes = '', doctorName, date, time, recurrence } = appointment;
  // Appointments saved before repeats existed have no `recurrence`.
  return { type, title, notes, doctorName, date, time: time.slice(0, 5), recurrence: recurrence ?? 'none' };
}

/** One draft, start to finish. Its owner makes a new form for the next one, so nothing is reset here. */
@Component({
  selector: 'hs-appointment-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Control, Field],
  template: `
    <!-- Inputs are given the first values only. A half-typed date reads as empty, and writing that back would wipe it. -->
    <form novalidate aria-labelledby="booking" [attr.aria-busy]="saving()" (submit)="submit($event)">
      <fieldset [disabled]="saving()">
        @if (repeating()) {
          <fieldset class="extent">
            <legend>Change</legend>
            <label>
              <input type="radio" name="extent" [checked]="extent() === 'date'" (change)="changeExtent('date')" />
              Only this date
            </label>
            <label>
              <input type="radio" name="extent" [checked]="extent() === 'series'" (change)="changeExtent('series')" />
              Every date, past ones included
            </label>
          </fieldset>
        }
        @if (extent() === 'date') {
          <p class="series">{{ opened() }}</p>
        }
        @if (draft().checkup; as checkup) {
          <p class="series">For your checkup: {{ checkup.name }}</p>
        }
        <!-- Hidden rather than removed, so that the fields keep what was typed in them. -->
        <div class="group" [hidden]="extent() === 'date'">
          <hs-field label="Type">
            <select hsControl #type name="type" (change)="changeType(type.value)">
              @for (option of types; track option) {
                <option [value]="option" [selected]="option === first().type">{{ capitalized(option) }}</option>
              }
            </select>
          </hs-field>
          <hs-field label="Title, optional">
            <input
              hsControl
              #title
              name="title"
              autocomplete="off"
              maxlength="80"
              placeholder="Eye test"
              [value]="first().title"
              (input)="change({ title: title.value })"
            />
          </hs-field>
          <hs-field label="Doctor" [error]="errors().doctorName ?? ''">
            <input
              hsControl
              #doctor
              name="doctor"
              autocomplete="off"
              required
              maxlength="80"
              [value]="first().doctorName"
              (input)="change({ doctorName: doctor.value })"
            />
          </hs-field>
        </div>
        <div class="pair">
          <hs-field class="date" [label]="extent() === 'date' || values().recurrence === 'none' ? 'Date' : 'First date'" [error]="errors().date ?? ''">
            <input
              hsControl
              #date
              type="date"
              name="date"
              required
              [max]="lastDay"
              [value]="first().date"
              (input)="change({ date: date.value })"
            />
          </hs-field>
          <hs-field class="time" label="Time" [error]="errors().time ?? ''">
            <input hsControl #time type="time" name="time" required [value]="first().time" (input)="change({ time: time.value })" />
          </hs-field>
        </div>
        <div class="group" [hidden]="extent() === 'date'">
          <hs-field label="Repeats">
            <select hsControl #recurrence name="recurrence" (change)="changeRecurrence(recurrence.value)">
              @for (option of patterns; track option) {
                <option [value]="option" [selected]="option === first().recurrence">{{ repeats[option] }}</option>
              }
            </select>
          </hs-field>

          <hs-field label="Note, optional">
            <textarea
              hsControl
              #note
              name="note"
              rows="3"
              maxlength="500"
              placeholder="Bring current glasses"
              [value]="first().notes"
              (input)="change({ notes: note.value })"
            ></textarea>
          </hs-field>
        </div>
        @if (dropsDates()) {
          <p class="series">Dates you moved or cancelled on their own will follow the series again.</p>
        }

        @if (failed(); as message) {
          <p class="notice" role="alert">{{ message }}</p>
        }
        <div class="actions">
          <button class="pill-strong" type="submit">{{ draft().appointment ? 'Save changes' : 'Book appointment' }}</button>
          <!-- Not "Cancel", which is what happens to appointments here. -->
          <button type="button" (click)="closed.emit()">Close</button>
        </div>
      </fieldset>
    </form>
  `,
  styles: `
    :host {
      width: 100%;
    }
    fieldset,
    .group {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }
    .group[hidden] {
      display: none;
    }
    .series,
    .extent {
      font-weight: 600;
    }
    .extent {
      gap: 0;
    }
    .extent label {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 44px;
    }
    .extent input {
      width: 20px;
      height: 20px;
      margin: 0;
      accent-color: var(--text);
    }
    .pair {
      container-type: inline-size;
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: 12px;
    }
    .pair .field {
      flex: 1 1 110px;
      width: auto;
      min-width: 0;
    }
    .pair .date {
      flex-basis: 140px;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .actions button {
      min-height: 52px;
      font-size: 16px;
    }
    .actions .pill-strong {
      flex: 1 1 140px;
    }
    /* Leaves room for a 12-hour time beside the date, or gives the time its own line.
       Sharing a row on a wider screen can leave this form as narrow as on a phone. */
    @container (max-width: 300px) {
      .pair .time {
        flex-basis: 128px;
      }
      .date input,
      .time input {
        padding: 0 8px;
      }
    }
    @media (max-width: 767.98px) {
      .pair .time {
        flex-basis: 135px;
      }
      .date input,
      .time input {
        padding: 0 8px;
      }
    }
  `,
})
export class AppointmentForm {
  readonly draft = input.required<Draft>();
  readonly session = input.required<AccountSession>();
  readonly saving = model(false);
  /** The day the appointment is now on, or first on. */
  readonly saved = output<string>();
  readonly closed = output();
  /** Booked, but the checkup it is for could not be told. */
  readonly unlinked = output();

  protected readonly lastDay = LAST_DAY;
  protected readonly types = APPOINTMENT_TYPES;
  protected readonly repeats = REPEATS;
  protected readonly patterns = Object.keys(REPEATS) as RecurrencePattern[];
  protected readonly capitalized = capitalized;

  protected readonly repeating = computed(() => {
    const { appointment } = this.draft();
    return appointment !== undefined && repeatOf(appointment) !== undefined;
  });
  /** One date is the smaller change, so it is the one offered first. */
  protected readonly extent = linkedSignal<Extent>(() => (this.repeating() ? 'date' : 'series'));
  /** The date being changed on its own. */
  private readonly single = computed(() => {
    const { appointment, originalDay } = this.draft();
    return appointment && originalDay ? occurrence(appointment, originalDay) : undefined;
  });
  /** Which date "Only this date" is about, as the fields alone do not say. */
  protected readonly opened = computed(() => {
    const { appointment, originalDay } = this.draft();
    return appointment && originalDay ? `${appointmentName(appointment)}, ${appointment.doctorName}, ${fullDay(originalDay)}` : '';
  });
  /** The appointment as stored now: a date can have been changed since the form opened. */
  private readonly current = computed(() => {
    const id = this.draft().appointment?.id;
    return this.session().appointments.items().find((row) => row.id === id);
  });
  protected readonly first = computed(() => {
    const values = typedValues(this.draft());
    const single = this.single();
    return this.extent() === 'date' && single ? { ...values, date: single.day, time: single.time.slice(0, 5) } : values;
  });
  protected readonly values = linkedSignal(() => this.first());
  /** A new first date or repeat leaves the changed dates without a place in the series. */
  private readonly newSeries = computed(() => {
    const { appointment } = this.draft();
    if (this.extent() !== 'series' || !appointment) return false;
    const { date, recurrence } = this.values();
    return date !== appointment.date || recurrence !== (appointment.recurrence ?? 'none');
  });
  protected readonly dropsDates = computed(() => this.newSeries() && Object.keys(this.current()?.exceptions ?? {}).length > 0);
  protected readonly errors = signal<Errors>({});
  protected readonly failed = signal<string | null>(null);

  private readonly dateInput = viewChild.required<ElementRef<HTMLInputElement>>('date');
  private readonly timeInput = viewChild.required<ElementRef<HTMLInputElement>>('time');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  /** Moves a booking that is being typed to another day and keeps the rest. */
  moveTo(day: string): void {
    this.dateInput().nativeElement.value = day;
    this.change({ date: day });
    this.errors.update((errors) => ({ ...errors, date: undefined }));
  }

  protected change(change: Partial<ReturnType<typeof typedValues>>): void {
    this.values.update((values) => ({ ...values, ...change }));
  }

  /** The date and time shown are those of the new extent; what was typed for the series is kept. */
  protected changeExtent(extent: Extent): void {
    const typed = this.values();
    this.extent.set(extent);
    const { date, time } = this.first();
    this.values.set({ ...typed, date, time });
    this.dateInput().nativeElement.value = date;
    this.timeInput().nativeElement.value = time;
    this.errors.set({});
  }

  protected changeType(type: string): void {
    this.change({ type: type as Appointment['type'] });
  }

  protected changeRecurrence(recurrence: string): void {
    this.change({ recurrence: recurrence as RecurrencePattern });
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    // The disabled button does not stop a second submit event before the next render.
    if (this.saving()) return;
    this.failed.set(null);
    if (!this.check()) {
      afterNextRender({ write: () => this.host.querySelector<HTMLElement>('[aria-invalid]')?.focus() }, { injector: this.injector });
      return;
    }

    this.saving.set(true);
    const { date } = this.values();
    let failed: string | null = null;
    let linked = true;
    try {
      linked = await this.save();
    } catch (error) {
      console.error(error);
      failed =
        error instanceof DeletedElsewhereError
          ? 'Not saved: this appointment was deleted in another tab. Your values are kept until you close the form.'
          : 'Could not save. Your values are kept. Try again.';
    }
    // Another screen or account has taken over; outputs can no longer be used.
    if (this.destroyRef.destroyed) return;
    this.saving.set(false);
    this.failed.set(failed);
    if (failed) return;
    this.saved.emit(date);
    if (!linked) this.unlinked.emit();
  }

  /** Answers whether the checkup, if there is one, knows of its booking. */
  private async save(): Promise<boolean> {
    const { appointments, checkups } = this.session();
    const { type, date, time, recurrence, ...typed } = this.values();
    const doctorName = typed.doctorName.trim();
    // Both keys are always sent, so that emptying a field clears it.
    const details = { title: typed.title.trim() || undefined, notes: typed.notes.trim() || undefined };
    const { appointment, checkup } = this.draft();
    if (appointment && this.extent() === 'date') {
      await this.saveDate(appointment);
      return true;
    }
    if (appointment) {
      const dropped = this.newSeries() ? { exceptions: {} } : {};
      await appointments.update(appointment.id, { doctorName, type, date, time, recurrence, ...details, ...dropped });
      return true;
    }
    const booked = await appointments.add(doctorName, type, date, time, recurrence, details);
    if (!checkup) return true;
    try {
      await checkups.link(checkup.id, booked.id);
      return true;
    } catch (error) {
      // Not rethrown: the form would stay, and saving it again would book twice.
      console.error(error);
      return false;
    }
  }

  /** Keeps only what differs from the series, so that the rest of a date follows later changes to it. */
  private async saveDate(appointment: Appointment): Promise<void> {
    const originalDay = this.draft().originalDay!;
    const { date, time } = this.values();
    const { appointments } = this.session();
    // The date may have been cancelled from the day panel while the form was open.
    const stored = this.current()?.exceptions?.[originalDay];
    const change = {
      ...(stored?.cancelled && { cancelled: true }),
      ...(date !== originalDay && { date }),
      ...(time !== appointment.time.slice(0, 5) && { time }),
    };
    await appointments.changeDate(appointment.id, originalDay, Object.keys(change).length > 0 ? change : undefined);
  }

  /** Whether another date of the series, as it is now stored, is on that day. */
  private taken(date: string): boolean {
    const { appointment, originalDay } = this.draft();
    if (this.extent() !== 'date' || !appointment || !originalDay) return false;
    return !canMoveTo(this.current() ?? appointment, originalDay, date);
  }

  /** Shows what is wrong. Past days are fine, to keep a record of earlier visits. */
  private check(): boolean {
    const { doctorName, date, time } = this.values();
    const errors: Errors = {};
    if (this.extent() === 'series' && doctorName.trim() === '') errors.doctorName = 'Enter the name of the doctor.';
    if (date === '') errors.date = 'Enter a full date.';
    // Two digits typed as the year arrive as the year 26.
    else if (date.length !== 10 || date < '1900') errors.date = 'Enter all four digits of the year.';
    else if (date > LAST_DAY) errors.date = 'Choose a day before 2101.';
    else if (this.taken(date)) errors.date = 'This appointment already has a date on that day.';
    if (time === '') errors.time = 'Enter a full time.';
    this.errors.set(errors);
    return Object.keys(errors).length === 0;
  }
}
