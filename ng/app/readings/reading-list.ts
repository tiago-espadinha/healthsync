import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import type { HealthRecord } from '../../../src/types';
import type { HealthRecords } from '../data/collections';
import { metricLabel, readingText, readingTime } from './format';

const SHOWN = 20;

@Component({
  selector: 'hs-reading-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (error()) {
      <p role="alert">{{ error() }}</p>
    }
    @if (records().items().length > shown().length) {
      <p>Showing the latest {{ shown().length }} of {{ records().items().length }} readings.</p>
    }
    <ul>
      @for (record of shown(); track record.id) {
        <li>
          <span>
            {{ metricLabel(record.type) }}: <strong>{{ readingText(record) }}</strong>
            <br />
            <time [attr.datetime]="record.recordedAt">{{ readingTime(record) }}</time>
          </span>
          <button
            type="button"
            [disabled]="deleting().has(record.id)"
            [attr.aria-label]="'Delete ' + metricLabel(record.type) + ' ' + readingText(record) + ', ' + readingTime(record)"
            (click)="remove(record)"
          >
            Delete
          </button>
        </li>
      }
    </ul>
  `,
  styles: `
    ul {
      list-style: none;
      padding: 0;
    }
    li {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
      padding: 0.5rem 0;
      border-bottom: 1px solid;
    }
  `,
})
export class ReadingList {
  readonly records = input.required<HealthRecords>();
  readonly deleted = output<HealthRecord>();

  protected readonly metricLabel = metricLabel;
  protected readonly readingText = readingText;
  protected readonly readingTime = readingTime;
  protected readonly shown = computed(() => this.records().items().slice(0, SHOWN));
  protected readonly deleting = signal<ReadonlySet<string>>(new Set());
  protected readonly error = signal('');

  protected async remove(record: HealthRecord): Promise<void> {
    const { id } = record;
    if (this.deleting().has(id)) return;
    this.error.set('');
    this.deleting.update((ids) => new Set(ids).add(id));
    try {
      await this.records().remove(id);
      this.deleted.emit(record);
    } catch (error) {
      console.error(error);
      this.error.set('Could not delete that reading. Try again.');
    } finally {
      this.deleting.update((ids) => new Set([...ids].filter((other) => other !== id)));
    }
  }
}
