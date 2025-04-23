import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Stands in for content that is loading, one bar of the given height for each part. */
@Component({
  selector: 'hs-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    @for (height of bars(); track $index) {
      <span [style.height.px]="height"></span>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: inherit;
      width: 100%;
    }
    span {
      /* Seen only in forced colours, which drop the fill. */
      border: var(--border) solid transparent;
      border-radius: var(--radius-row);
      background: color-mix(in srgb, currentColor 16%, transparent);
    }
  `,
})
export class Skeleton {
  readonly bars = input.required<readonly number[]>();
}
