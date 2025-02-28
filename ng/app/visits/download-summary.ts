import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { AccountSession } from '../data/account-data';
import { Clock } from '../data/clock';
import { notesOf } from '../data/collections';
import { printable, summaryOf } from './summary';
import type { Period, Visit } from './visit';

function save(file: Blob, name: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  // Not at once, because some browsers read the file only after the click.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** Turns what the visit page shows into a PDF for the doctor. */
@Component({
  selector: 'hs-download-summary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p id="summary-about">{{ about() }}</p>
    <!-- Not disabled, which would lose the focus and hide the reason from the keyboard. -->
    <button
      type="button"
      class="pill-action"
      aria-describedby="summary-about"
      [attr.aria-disabled]="!ready() || busy() || null"
      (click)="download()"
    >
      Download summary
    </button>
    @if (failed()) {
      <p class="notice" role="alert">Could not make the summary. Check your connection and try again.</p>
    }
    <p class="status" role="status">{{ busy() ? 'Making the summary…' : status() }}</p>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 12px;
    }
    .status {
      font-weight: 600;
    }
    /* Always there, so that screen readers notice its text, but without a gap of its own. */
    .status:empty {
      margin-top: -12px;
    }
  `,
})
export class DownloadSummary {
  readonly visit = input.required<Visit>();
  readonly period = input.required<Period>();
  readonly session = input.required<AccountSession>();
  private readonly clock = inject(Clock);

  private readonly sources = computed(() => {
    const { appointments, healthRecords, medications, symptoms, visits } = this.session();
    return [appointments, healthRecords, medications, symptoms, visits];
  });
  private readonly incomplete = computed(() => this.sources().some((source) => source.error() !== null));
  /** A page with a part missing would look as if nothing had been logged. */
  protected readonly ready = computed(() => !this.incomplete() && !this.sources().some((source) => source.loading()));
  protected readonly about = computed(() => {
    if (this.incomplete()) return 'The summary for the doctor needs all of your data, and some of it could not be loaded.';
    if (!this.ready()) return 'The summary for the doctor can be downloaded once your data has loaded.';
    return 'The readings, symptoms, medication and questions below go into a PDF for the doctor.';
  });

  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly status = signal('');

  protected async download(): Promise<void> {
    if (!this.ready() || this.busy()) return;
    this.busy.set(true);
    this.failed.set(false);
    this.status.set('');
    const session = this.session();
    const visit = this.visit();
    const { summary, replaced } = printable(
      summaryOf(
        {
          visit,
          period: this.period(),
          records: session.healthRecords.items(),
          symptoms: session.symptoms.items(),
          medications: session.medications.items(),
          questions: notesOf(session.visits.items(), visit)?.questions ?? [],
        },
        this.clock.now(),
      ),
    );
    try {
      const { summaryPdf } = await import('./summary-pdf');
      // Someone else may have signed in while the code was loading.
      if (!session.isCurrent()) return;
      save(summaryPdf(summary).output('blob'), `visit-summary-${visit.day}.pdf`);
      this.status.set(
        replaced ? 'Summary downloaded. Characters that the PDF cannot show were replaced with a question mark.' : 'Summary downloaded.',
      );
    } catch (error) {
      console.error(error);
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
