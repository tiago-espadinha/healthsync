import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, input, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { AccountSession } from '../data/account-data';
import { notesOf } from '../data/collections';
import { dateOf } from '../data/days';
import { dayText } from '../readings/format';
import { nextVisit } from '../visits/visit';

/** What the entries show together, with a way to take it to the next visit. */
@Component({
  selector: 'hs-lines-up',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    @if (unknown(); as text) {
      <p>{{ text }}</p>
    } @else if (finding(); as text) {
      <p class="finding">{{ text }}</p>
      <p>A pattern in your own entries, not a diagnosis.</p>
      @if (session().appointments.error()) {
        <p class="notice" role="alert">Your appointments could not be shown.</p>
      }
      @if (visitsKnown()) {
        @if (visit(); as visit) {
          @if (added()) {
            <p class="name" #done tabindex="-1">Added to your questions for {{ doctor() }}.</p>
            <a class="pill" [routerLink]="['/visits', visit.appointment.id, visit.day]">Open the visit</a>
          } @else if (session().visits.canSave) {
            <button type="button" class="pill-strong" [attr.aria-disabled]="saving() || null" (click)="add(text)">
              Add to questions for {{ visit.appointment.doctorName }}
            </button>
          }
        } @else {
          <a class="pill" routerLink="/plan">Book a visit to ask about it</a>
        }
      }
      @if (failed()) {
        <p class="notice" role="alert">Could not save the question. Try again.</p>
      }
    } @else {
      <p>Nothing yet. A pattern takes 3 entries of one symptom in 30 days.</p>
      <a class="pill" routerLink="/track">Log a symptom</a>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 12px;
      width: 100%;
    }
    .finding {
      font-weight: 800;
      font-size: 26px;
      line-height: 1.1;
      letter-spacing: -0.02em;
      overflow-wrap: anywhere;
    }
    .name {
      font-weight: 600;
    }
    @media (max-width: 767.98px) {
      .finding {
        font-size: 22px;
      }
    }
  `,
})
export class LinesUp {
  readonly session = input.required<AccountSession>();
  readonly finding = input<string>();
  /** Said instead of the finding. */
  readonly unknown = input<string>();
  readonly now = input.required<Date>();

  protected readonly visitsKnown = computed(() => {
    const { appointments, visits } = this.session();
    return ![appointments, visits].some((source) => source.error() || source.loading());
  });
  protected readonly visit = computed(() => nextVisit(this.session().appointments.items(), this.now()));
  protected readonly doctor = computed(() => {
    const visit = this.visit();
    if (!visit) return '';
    const date = dateOf(visit.day);
    return `${visit.appointment.doctorName}, ${dayText(date, this.now().getFullYear())}`;
  });
  protected readonly added = computed(() => {
    const visit = this.visit();
    if (!visit) return false;
    // Its counts change from day to day, so only the symptom it opens with is compared.
    const finding = this.finding() ?? '';
    const opening = finding.slice(0, finding.lastIndexOf(' logged ') + ' logged '.length);
    const notes = notesOf(this.session().visits.items(), visit);
    return notes?.questions.some(({ text }) => text.startsWith(opening)) ?? false;
  });
  protected readonly saving = signal(false);
  protected readonly failed = signal(false);

  private readonly done = viewChild<ElementRef<HTMLElement>>('done');
  private readonly injector = inject(Injector);

  protected async add(question: string): Promise<void> {
    const visit = this.visit();
    if (!visit || this.saving()) return;
    this.failed.set(false);
    this.saving.set(true);
    try {
      await this.session().visits.addQuestion(visit, question);
    } catch (error) {
      console.error(error);
      this.failed.set(true);
      return;
    } finally {
      this.saving.set(false);
    }
    // The pressed button is gone, which would send keyboard users back to the top.
    afterNextRender({ write: () => this.done()?.nativeElement.focus() }, { injector: this.injector });
  }
}
