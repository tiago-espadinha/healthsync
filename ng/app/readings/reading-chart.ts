import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import type { HealthRecord, MetricType } from '../../../src/types';
import { METRICS, metricLabel, readingText, readingTime } from './format';
import { lastWeek, plot } from './week';

const WIDTH = 260;
const HEIGHT = 120;

@Component({
  selector: 'hs-reading-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>Last 7 days</h2>
    <label for="chart-type">Metric to chart</label>
    <select id="chart-type" #typeSelect (change)="changeType(typeSelect.value)">
      @for (metric of metrics; track metric) {
        <option [value]="metric" [selected]="metric === type()">{{ metricLabel(metric) }}</option>
      }
    </select>

    @if (week().length === 0) {
      <p>No {{ metricLabel(type()).toLowerCase() }} readings in the last 7 days.</p>
    } @else {
      <figure>
        <svg viewBox="0 0 320 160" role="img" aria-labelledby="chart-summary">
          <g transform="translate(48 12)">
            <line x1="0" [attr.x2]="width" [attr.y1]="height" [attr.y2]="height" class="axis" />
            @for (tick of ticks(); track tick.y) {
              <text x="-8" [attr.y]="tick.y" text-anchor="end" dominant-baseline="middle">{{ tick.label }}</text>
            }
            <text x="0" [attr.y]="height + 24">7 days ago</text>
            <text [attr.x]="width" [attr.y]="height + 24" text-anchor="end">Now</text>
            <polyline [attr.points]="line()" class="line" />
            @for (point of points(); track point.record.id) {
              <g>
                <title>{{ readingText(point.record) }}, {{ readingTime(point.record) }}</title>
                <circle [attr.cx]="point.x" [attr.cy]="point.y" r="12" class="target" />
                <circle [attr.cx]="point.x" [attr.cy]="point.y" r="4" class="dot" />
              </g>
            }
          </g>
        </svg>
        <figcaption id="chart-summary">{{ summary() }}</figcaption>
      </figure>
    }
  `,
  styles: `
    select {
      display: block;
      margin-top: 0.5rem;
    }
    figure {
      margin: 1rem 0;
    }
    svg {
      display: block;
      width: 100%;
      max-width: 26rem;
    }
    text {
      fill: currentColor;
      font-size: 12px;
    }
    .axis {
      stroke: currentColor;
      stroke-width: 1;
      opacity: 0.4;
    }
    .line {
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linejoin: round;
    }
    .dot {
      fill: currentColor;
    }
    .target {
      fill: transparent;
    }
  `,
})
export class ReadingChart {
  readonly records = input.required<readonly HealthRecord[]>();

  protected readonly width = WIDTH;
  protected readonly height = HEIGHT;
  protected readonly metrics = METRICS;
  protected readonly metricLabel = metricLabel;
  protected readonly readingText = readingText;
  protected readonly readingTime = readingTime;
  protected readonly type = signal<MetricType>('heart_rate');

  private readonly view = computed(() => {
    const now = Date.now();
    const week = lastWeek(this.records(), this.type(), now);
    return { week, points: plot(week, now, WIDTH, HEIGHT) };
  });
  protected readonly week = computed(() => this.view().week);
  protected readonly points = computed(() => this.view().points);
  protected readonly line = computed(() => this.points().map(({ x, y }) => `${x},${y}`).join(' '));

  private readonly bounds = computed(() => {
    const values = this.week().map((record) => record.value);
    return { low: Math.min(...values), high: Math.max(...values) };
  });
  protected readonly ticks = computed(() => {
    const { low, high } = this.bounds();
    if (low === high) return [{ y: HEIGHT / 2, label: low.toLocaleString() }];
    return [
      { y: 0, label: high.toLocaleString() },
      { y: HEIGHT, label: low.toLocaleString() },
    ];
  });
  protected readonly summary = computed(() => {
    const week = this.week();
    const { low, high } = this.bounds();
    // Only the first blood-pressure number is drawn.
    const subject = this.type() === 'blood_pressure' ? 'Systolic blood pressure' : metricLabel(this.type());
    const count = week.length === 1 ? '1 reading' : `${week.length} readings`;
    const range = low === high ? '' : ` Lowest ${low.toLocaleString()}, highest ${high.toLocaleString()}.`;
    return `${subject}: ${count} in the last 7 days.${range} Latest ${readingText(week[week.length - 1])}.`;
  });

  protected changeType(type: string): void {
    this.type.set(type as MetricType);
  }
}
