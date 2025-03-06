import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { HEIGHT, WIDTH, type chartOf } from './chart';

/** The drawing and its key. Words stay in HTML, where they keep their size on a phone. */
@Component({
  selector: 'hs-trend-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let shown = chart();
    <div class="plot">
      <div class="ticks" aria-hidden="true">
        @for (tick of shown.ticks; track tick.label) {
          <span [style.top.%]="(tick.y / height) * 100">{{ tick.label }}</span>
        }
      </div>
      <svg role="img" [attr.aria-label]="shown.text" [attr.viewBox]="'0 0 ' + width + ' ' + height" preserveAspectRatio="none">
        @if (shown.band; as band) {
          <rect class="band" x="0" [attr.y]="band.y" [attr.width]="width" [attr.height]="band.height" />
        }
        <path class="axis" [attr.d]="'M0 ' + height + 'H' + width" />
        @if (shown.changeX !== undefined) {
          <path class="change" [attr.d]="'M' + shown.changeX + ' 0V' + height" />
        }
        <path class="line" [attr.d]="shown.line" />
        @if (shown.dots) {
          <path class="dots" [attr.d]="shown.dots" />
        }
      </svg>
    </div>
    <p class="days meta" aria-hidden="true">
      <span>{{ shown.start }}</span>
      <span>{{ shown.end }}</span>
    </p>
    <ul class="key">
      <li><span class="swatch reading" aria-hidden="true"></span>Reading</li>
      @if (shown.band) {
        <li><span class="swatch range" aria-hidden="true"></span>Target range</li>
      }
      @if (shown.symptom) {
        <li><span class="swatch symptom" aria-hidden="true"></span>{{ shown.symptom }} logged that day</li>
      }
      @if (shown.change) {
        <li><span class="swatch changed" aria-hidden="true"></span>Medication change, {{ shown.change }}</li>
      }
    </ul>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: 100%;
    }
    .plot {
      display: grid;
      grid-template-columns: 36px minmax(0, 1fr);
      /* Room for the dots and the labels at both ends. */
      padding: 10px 8px 4px 0;
    }
    .ticks {
      position: relative;
      font-weight: 600;
      font-size: 12px;
      color: var(--text-muted);
    }
    .ticks span {
      position: absolute;
      left: 0;
      transform: translateY(-50%);
    }
    svg {
      width: 100%;
      height: 220px;
      overflow: visible;
    }
    path {
      fill: none;
      vector-effect: non-scaling-stroke;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .band {
      fill: var(--surface-subtle);
      stroke: var(--chart-neutral);
      vector-effect: non-scaling-stroke;
    }
    .axis {
      stroke: var(--text);
      stroke-width: 2;
    }
    .line {
      stroke: var(--text);
      stroke-width: 4;
    }
    .change {
      stroke: var(--blue-text);
      stroke-width: 3;
      stroke-dasharray: 6 6;
      stroke-linecap: butt;
    }
    .dots {
      stroke: var(--blue-text);
      stroke-width: 14;
    }
    .days {
      display: flex;
      justify-content: space-between;
      padding-left: 36px;
      font-weight: 600;
    }
    .key {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 20px;
      margin: 0;
      padding: 0;
      list-style: none;
      font-weight: 600;
      font-size: 14px;
    }
    .key li {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .swatch {
      flex: none;
      /* The key loses its fills in forced colours. */
      forced-color-adjust: none;
    }
    .reading {
      width: 20px;
      height: 4px;
      border-radius: 2px;
      background: var(--text);
    }
    .range {
      width: 16px;
      height: 16px;
      border: 1px solid var(--chart-neutral);
      background: var(--surface-subtle);
    }
    .symptom {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: var(--blue-text);
    }
    .changed {
      height: 16px;
      border-left: 3px dashed var(--blue-text);
    }
    @media (max-width: 767.98px) {
      svg {
        height: 180px;
      }
    }
  `,
})
export class TrendChart {
  readonly chart = input.required<ReturnType<typeof chartOf>>();

  protected readonly width = WIDTH;
  protected readonly height = HEIGHT;
}
