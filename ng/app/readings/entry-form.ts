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
} from '@angular/core';
import { SYMPTOM_CATEGORIES, type MetricType, type SymptomSeverity } from '../../../src/types';
import type { AccountSession } from '../data/account-data';
import { Clock } from '../data/clock';
import { DeletedElsewhereError } from '../data/collection';
import { dayOf } from '../data/days';
import { Control, Field } from '../shell/field';
import type { Entry, EntryType } from './entries';
import { LABELS, SEVERITIES, capitalized, clockTime, hoursAndMinutes, readingText } from './format';
import { RANGES, between, checkReading, checkTime, type When } from './validate';

/** What the form is for: a new entry of some type, or a change to `entry`. */
export interface Draft {
  readonly type: EntryType;
  readonly entry?: Entry;
}

const OTHER = 'Other';

type Errors = Partial<Record<'first' | 'second' | 'category' | 'name' | 'date' | 'time', string>>;

const whenOf = (date: Date): When => ({ date: dayOf(date), time: clockTime(date) });

function typedValues({ type, reading }: Partial<Entry>) {
  if (!reading) return { first: '', second: '' };
  if (type !== 'sleep') return { first: String(reading.value), second: String(reading.secondaryValue ?? '') };
  const { hours, minutes } = hoursAndMinutes(reading.value);
  return { first: String(hours), second: String(minutes) };
}

function typedSymptom(entry?: Entry) {
  const { name = '', severity = 'mild', notes = '' } = entry?.symptom ?? {};
  const listed = name === '' || SYMPTOM_CATEGORIES.some((category) => category === name && category !== OTHER);
  return { category: listed ? name : OTHER, name: listed ? '' : name, severity, notes };
}

/** One draft, start to finish. Its owner makes a new form for the next one, so nothing is reset here. */
@Component({
  selector: 'hs-entry-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Control, Field],
  template: `
    <form novalidate aria-labelledby="log" [attr.aria-busy]="saving()" (submit)="submit($event)">
      <fieldset [disabled]="saving()">
        @if (!draft().entry) {
          <hs-field label="Metric">
            <select hsControl #typeSelect name="type" (change)="changeType(typeSelect.value)">
              @for (option of types(); track option) {
                <option [value]="option" [selected]="option === type()">{{ typeLabel(option) }}</option>
              }
            </select>
          </hs-field>
        }

        @switch (type()) {
          @case ('symptom') {
            <hs-field label="Symptom" [hint]="session().symptoms.onServer ? '' : 'Saved on this device.'" [error]="errors().category ?? ''">
              <select hsControl #category name="category" required (change)="changeCategory(category.value)">
                <option value="" [selected]="symptom().category === ''">Choose one</option>
                @for (option of categories; track option) {
                  <option [value]="option" [selected]="option === symptom().category">{{ option }}</option>
                }
              </select>
            </hs-field>
            @if (symptom().category === other) {
              <hs-field label="Which symptom" [error]="errors().name ?? ''">
                <input
                  hsControl
                  #name
                  name="name"
                  required
                  maxlength="80"
                  [value]="symptom().name"
                  (input)="changeSymptom({ name: name.value })"
                />
              </hs-field>
            }
            <hs-field label="Severity">
              <select hsControl #severity name="severity" (change)="changeSeverity(severity.value)">
                @for (option of severities; track option) {
                  <option [value]="option" [selected]="option === symptom().severity">{{ capitalized(option) }}</option>
                }
              </select>
            </hs-field>
            <hs-field label="Notes, optional">
              <textarea
                hsControl
                #notes
                name="notes"
                rows="3"
                maxlength="500"
                [value]="symptom().notes"
                (input)="changeSymptom({ notes: notes.value })"
              ></textarea>
            </hs-field>
          }
          @default {
            <div class="pair">
              <hs-field [label]="fields().first.label" [hint]="fields().first.hint" [error]="errors().first ?? ''">
                <input
                  hsControl
                  #first
                  class="number"
                  name="first"
                  [attr.inputmode]="fields().inputmode"
                  autocomplete="off"
                  required
                  [value]="values().first"
                  (input)="changeValue({ first: first.value })"
                />
              </hs-field>
              @if (fields().second; as field) {
                <hs-field [label]="field.label" [hint]="field.hint" [error]="errors().second ?? ''">
                  <input
                    hsControl
                    #second
                    class="number"
                    name="second"
                    [attr.inputmode]="fields().inputmode"
                    autocomplete="off"
                    [required]="type() === 'blood_pressure'"
                    [value]="values().second"
                    (input)="changeValue({ second: second.value })"
                  />
                </hs-field>
              }
            </div>
            @if (last(); as text) {
              <p class="last">Last reading {{ text }}.</p>
            }
          }
        }

        <div class="pair">
          <hs-field class="date" label="Date" [error]="errors().date ?? ''">
            <input
              hsControl
              #date
              type="date"
              name="date"
              required
              [max]="today()"
              [value]="shownWhen().date"
              (input)="changeWhen({ date: date.value })"
            />
          </hs-field>
          <hs-field class="time" label="Time" [error]="errors().time ?? ''">
            <input
              hsControl
              #time
              type="time"
              name="time"
              required
              [value]="shownWhen().time"
              (input)="changeWhen({ time: time.value })"
            />
          </hs-field>
        </div>

        @if (type() !== 'symptom') {
          <hs-field label="Note, optional">
            <textarea
              hsControl
              #note
              name="note"
              rows="3"
              maxlength="500"
              placeholder="After breakfast, new scale…"
              [value]="readingNote()"
              (input)="readingNote.set(note.value)"
            ></textarea>
          </hs-field>
        }

        @if (failed(); as message) {
          <p class="notice" role="alert">{{ message }}</p>
        }
        <div class="actions">
          <button class="pill-strong" type="submit">{{ submitLabel() }}</button>
          <button class="second" type="button" (click)="dropped.emit()">{{ draft().entry ? 'Cancel' : 'Clear' }}</button>
        </div>
      </fieldset>
    </form>
  `,
  styles: `
    :host {
      width: 100%;
    }
    fieldset {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
      margin: 0;
      padding: 0;
      border: 0;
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
    .number {
      width: 100%;
      min-height: 72px;
      padding: 0 16px;
      font-weight: 800;
      font-size: 40px;
      letter-spacing: -0.03em;
    }
    .last {
      margin-top: -10px;
      font-size: var(--text-meta);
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
export class EntryForm {
  readonly draft = input.required<Draft>();
  readonly session = input.required<AccountSession>();
  /** The types that can be saved now. */
  readonly types = input.required<readonly EntryType[]>();
  readonly saving = model(false);
  readonly saved = output<Entry['type']>();
  readonly dropped = output();

  protected readonly categories = SYMPTOM_CATEGORIES;
  protected readonly severities = SEVERITIES;
  protected readonly other = OTHER;
  protected readonly capitalized = capitalized;

  protected readonly type = linkedSignal(() => this.draft().type);
  protected readonly values = linkedSignal(() => typedValues(this.draft().entry ?? {}));
  protected readonly symptom = linkedSignal(() => typedSymptom(this.draft().entry));
  /** Kept when the metric changes, unlike the values: it describes the moment. */
  protected readonly readingNote = linkedSignal(() => this.draft().entry?.reading?.notes ?? '');
  protected readonly errors = signal<Errors>({});
  protected readonly failed = signal<string | null>(null);

  private readonly clock = inject(Clock);
  protected readonly today = this.clock.today;
  /** Set once the date or time is touched. Until then a new entry follows the clock. */
  private readonly typedWhen = signal<When | null>(null);
  private readonly heldWhen = signal<When | null>(null);
  /**
   * What the inputs are given, which stays the same from the first touch on. A half-typed
   * date reads as empty, and writing that back would wipe what was typed.
   */
  protected readonly shownWhen = computed(() => {
    const { entry } = this.draft();
    return this.heldWhen() ?? whenOf(entry ? new Date(entry.recordedAt) : this.clock.now());
  });

  protected readonly fields = computed(() => {
    const type = this.type();
    switch (type) {
      case 'blood_pressure':
        return {
          inputmode: 'decimal',
          first: { label: 'Systolic in mmHg', hint: `${capitalized(between({ ...RANGES.systolic, unit: '' }))}.` },
          second: { label: 'Diastolic in mmHg', hint: `${capitalized(between({ ...RANGES.diastolic, unit: '' }))}.` },
        };
      case 'sleep':
        return { inputmode: 'numeric', first: { label: 'Hours', hint: '' }, second: { label: 'Minutes', hint: '' } };
      case 'steps':
        return { inputmode: 'numeric', first: { label: 'Steps', hint: `${capitalized(between(RANGES.steps))}.` } };
      case 'symptom':
        return { inputmode: 'text', first: { label: '', hint: '' } };
      default:
        return {
          inputmode: 'decimal',
          first: { label: `Value in${RANGES[type].unit}`, hint: `${capitalized(between(RANGES[type]))}.` },
        };
    }
  });
  protected readonly last = computed(() => {
    const edited = this.draft().entry?.reading?.id;
    const last = this.session().healthRecords.items().find(({ id, type }) => type === this.type() && id !== edited);
    return last && readingText(last);
  });
  protected readonly submitLabel = computed(() => {
    if (this.draft().entry) return 'Save changes';
    return this.type() === 'symptom' ? 'Save symptom' : 'Save reading';
  });

  /** Something typed or chosen here would be lost with this form. A metric alone is not. */
  readonly dirty = computed(() => {
    const { entry } = this.draft();
    const differs = <T extends object>(now: T, start: T) => Object.entries(now).some(([key, value]) => value !== start[key as keyof T]);
    const typed = this.typedWhen();
    return (
      differs(this.values(), typedValues(entry ?? {})) ||
      differs(this.symptom(), typedSymptom(entry)) ||
      (typed !== null && differs(typed, this.shownWhen()))
    );
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  protected typeLabel(type: EntryType): string {
    return type === 'symptom' ? 'Symptom' : LABELS[type];
  }

  protected changeType(type: string): void {
    this.type.set(type as EntryType);
    this.values.set({ first: '', second: '' });
    this.errors.set({});
    this.failed.set(null);
  }

  protected changeValue(change: { first?: string; second?: string }): void {
    this.values.update((values) => ({ ...values, ...change }));
  }

  protected changeCategory(category: string): void {
    this.changeSymptom({ category });
    this.errors.update(({ date, time }) => ({ date, time }));
  }

  protected changeSeverity(severity: string): void {
    this.changeSymptom({ severity: severity as SymptomSeverity });
  }

  protected changeSymptom(change: Partial<ReturnType<typeof typedSymptom>>): void {
    this.symptom.update((symptom) => ({ ...symptom, ...change }));
  }

  protected changeWhen(change: Partial<When>): void {
    const shown = this.shownWhen();
    this.heldWhen.set(shown);
    this.typedWhen.update((typed) => ({ ...(typed ?? shown), ...change }));
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    // The disabled button does not stop a second submit event before the next render.
    if (this.saving()) return;
    this.failed.set(null);
    const type = this.type();
    const save = type === 'symptom' ? this.checkedSymptom() : this.checkedReading(type);
    if (!save) {
      afterNextRender({ write: () => this.host.querySelector<HTMLElement>('[aria-invalid]')?.focus() }, { injector: this.injector });
      return;
    }

    this.saving.set(true);
    let failed: string | null = null;
    try {
      await save();
    } catch (error) {
      console.error(error);
      failed =
        error instanceof DeletedElsewhereError
          ? 'Not saved: this entry was deleted in another tab. Your values are kept until you cancel.'
          : 'Could not save. Your values are kept. Try again.';
    }
    // Another account's screen has taken over; outputs can no longer be used.
    if (this.destroyRef.destroyed) return;
    this.saving.set(false);
    this.failed.set(failed);
    if (!failed) this.saved.emit(type);
  }

  /** The save to run, or `null` after showing what is wrong. */
  private checkedReading(type: MetricType): (() => Promise<void>) | null {
    const checked = checkReading(type, this.values());
    const time = this.checkedTime();
    this.errors.set({ ...checked.errors, ...time.errors });
    if (checked.errors || time.errors) return null;
    const { value, secondaryValue } = checked;
    const { recordedAt } = time;
    const notes = this.readingNote().trim() || undefined;
    const records = this.session().healthRecords;
    const id = this.draft().entry?.reading?.id;
    if (id === undefined) return () => records.add(type, value, secondaryValue, recordedAt, notes);
    return () => records.update(id, { value, secondaryValue, notes, ...(recordedAt !== undefined && { recordedAt }) });
  }

  private checkedSymptom(): (() => Promise<void>) | null {
    const { category, name: typed, severity, notes: typedNotes } = this.symptom();
    const name = category === OTHER ? typed.trim() : category;
    const notes = typedNotes.trim() || undefined;
    const time = this.checkedTime();
    const errors: Errors = { ...time.errors };
    if (category === '') errors.category = 'Choose a symptom.';
    else if (name === '') errors.name = 'Enter the symptom.';
    this.errors.set(errors);
    if (Object.keys(errors).length > 0) return null;
    const { recordedAt } = time;
    const symptoms = this.session().symptoms;
    const id = this.draft().entry?.symptom?.id;
    if (id === undefined) return () => symptoms.add(name, severity, notes, recordedAt);
    return () => symptoms.update(id, { name, severity, notes, ...(recordedAt !== undefined && { recordedAt }) });
  }

  /** No `recordedAt` when the time was left alone: a save then uses its own, and an edit keeps the seconds. */
  private checkedTime(): { recordedAt?: string; errors?: Errors } {
    const typed = this.typedWhen();
    const shown = this.shownWhen();
    if (!typed || (this.draft().entry && typed.date === shown.date && typed.time === shown.time)) return {};
    return checkTime(typed, new Date());
  }
}
