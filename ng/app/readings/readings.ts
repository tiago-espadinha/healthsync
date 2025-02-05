import { ChangeDetectionStrategy, Component, ElementRef, computed, input, signal, viewChild } from '@angular/core';
import type { HealthRecord } from '../../../src/types';
import type { AccountSession } from '../data/account-data';
import { metricLabel, readingText } from './format';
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
      @if (records().items().length > 0) {
        <hs-reading-chart [records]="records().items()" />
      }
      <h2 #listTitle tabindex="-1">Your readings</h2>
      <p role="status">{{ records().loading() ? 'Loading your readings…' : deleted() }}</p>
      @if (records().items().length > 0) {
        <hs-reading-list [records]="records()" (deleted)="afterDelete($event)" />
      } @else if (!records().loading() && !records().error()) {
        <p>No readings yet. Log your first one to see it here.</p>
      }
    }
  `,
})
export class Readings {
  readonly session = input.required<AccountSession>();

  protected readonly records = computed(() => this.session().healthRecords);
  /** An error in rows kept on this device means they are unreadable, so nothing can be saved or retried. */
  protected readonly onServer = computed(() => this.session().accountId !== undefined);
  protected readonly deleted = signal('');

  private readonly listTitle = viewChild<ElementRef<HTMLElement>>('listTitle');

  protected afterDelete(record: HealthRecord): void {
    this.deleted.set(`Deleted ${metricLabel(record.type)} ${readingText(record)}.`);
    // The pressed button is gone, which would send keyboard users back to the top.
    this.listTitle()?.nativeElement.focus();
  }
}
