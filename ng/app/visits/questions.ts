import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, input, signal, viewChild } from '@angular/core';
import type { VisitQuestion } from '../../../src/types';
import type { AccountSession } from '../data/account-data';
import { notesOf } from '../data/collections';
import { Control, Field } from '../shell/field';
import type { Visit } from './visit';

/** The questions for one visit. */
@Component({
  selector: 'hs-questions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Control, Field],
  template: `
    @if (questions().length > 0) {
      <ul class="rows">
        @for (question of questions(); track question.id) {
          <li>
            <span class="text">{{ question.text }}</span>
            <button
              type="button"
              class="remove"
              [id]="'remove-' + question.id"
              [attr.aria-label]="'Remove question: ' + question.text"
              (click)="remove(question, $event)"
            >
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8" /></svg>
            </button>
          </li>
        }
      </ul>
    }
    <form novalidate (submit)="add($event)">
      <hs-field label="Add a question" [error]="error()">
        <div class="entry">
          <input
            hsControl
            #text
            name="question"
            autocomplete="off"
            maxlength="300"
            placeholder="Anything to remember"
            (input)="error.set('')"
          />
          <button type="submit" class="pill-action">Add</button>
        </div>
      </hs-field>
    </form>
    @if (failed()) {
      <p class="notice" role="alert">{{ failed() }}</p>
    }
    <p class="meta" role="status">{{ count() }}</p>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 12px;
      width: 100%;
    }
    .rows > li {
      flex-wrap: nowrap;
      gap: 8px;
      padding: 4px 0;
    }
    .text {
      flex: 1;
      min-width: 0;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .remove {
      flex: none;
      width: 44px;
      padding: 0;
      border-color: transparent;
    }
    path {
      fill: none;
      stroke: currentColor;
      stroke-width: 2.4;
      stroke-linecap: round;
    }
    .entry {
      display: flex;
      gap: 8px;
    }
    input {
      flex: 1;
      min-width: 0;
    }
    .entry button {
      flex: none;
      min-height: 48px;
    }
  `,
})
export class Questions {
  readonly visit = input.required<Visit>();
  readonly session = input.required<AccountSession>();

  protected readonly questions = computed(() => notesOf(this.session().visits.items(), this.visit())?.questions ?? []);
  protected readonly count = computed(() => {
    const count = this.questions().length;
    if (count === 0) return 'No questions saved for this visit yet.';
    return `${count} ${count === 1 ? 'question' : 'questions'} saved for this visit.`;
  });
  protected readonly error = signal('');
  protected readonly failed = signal('');

  private readonly input = viewChild.required<ElementRef<HTMLInputElement>>('text');
  private readonly injector = inject(Injector);

  protected async add(event: Event): Promise<void> {
    event.preventDefault();
    const input = this.input().nativeElement;
    const text = input.value.trim();
    this.failed.set('');
    if (text === '') {
      this.error.set('Type a question first.');
      input.focus();
      return;
    }
    // Emptied at once, so a second submit cannot add it twice.
    input.value = '';
    input.focus();
    try {
      await this.session().visits.addQuestion(this.visit(), text);
    } catch (error) {
      console.error(error);
      // The next question may be half typed by now.
      const isFree = input.value === '';
      if (isFree) input.value = text;
      this.failed.set(isFree ? 'Could not save the question. Try again.' : `Could not save this question: ${text}`);
    }
  }

  protected async remove({ id }: VisitQuestion, { detail: clicks }: MouseEvent): Promise<void> {
    // The next question moves up, where a double click would remove that one too.
    if (clicks > 1) return;
    const index = this.questions().findIndex((question) => question.id === id);
    this.failed.set('');
    try {
      await this.session().visits.removeQuestion(id);
    } catch (error) {
      console.error(error);
      this.failed.set('Could not remove the question. Try again.');
      return;
    }
    const next = this.questions()[index] ?? this.questions()[index - 1];
    // The pressed button is gone, which would send keyboard users back to the top.
    afterNextRender(
      { write: () => (next ? document.getElementById(`remove-${next.id}`) : this.input().nativeElement)?.focus() },
      { injector: this.injector },
    );
  }
}
