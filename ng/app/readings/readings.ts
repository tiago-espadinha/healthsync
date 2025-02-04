import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { AccountSession } from '../data/account-data';
import { ReadingChart } from './reading-chart';
import { ReadingForm } from './reading-form';
import { ReadingList } from './reading-list';

/** Belongs to one session. The parent creates a new one when the session changes. */
@Component({
  selector: 'hs-readings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReadingChart, ReadingForm, ReadingList],
  template: `
    @if (records().error(); as error) {
      <p role="alert">{{ error }}</p>
      @if (onServer()) {
        <button type="button" [disabled]="records().loading()" (click)="records().load()">Retry</button>
      }
    }
    @if (onServer() || !records().error()) {
      <hs-reading-form [records]="records()" />
    }
    @if (records().items().length > 0) {
      <hs-reading-chart [records]="records().items()" />
      <h2>Your readings</h2>
      <hs-reading-list [records]="records()" />
    } @else if (records().loading()) {
      <p role="status">Loading your readings…</p>
    } @else if (!records().error()) {
      <h2>Your readings</h2>
      <p>No readings yet. Log your first one to see it here.</p>
    }
  `,
})
export class Readings {
  readonly session = input.required<AccountSession>();

  protected readonly records = computed(() => this.session().healthRecords);
  /** An error in rows kept on this device means they are unreadable, so nothing can be saved or retried. */
  protected readonly onServer = computed(() => this.session().accountId !== undefined);
}
