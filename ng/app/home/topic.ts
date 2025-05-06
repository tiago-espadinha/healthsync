import { ChangeDetectionStrategy, Component, ElementRef, input, viewChild } from '@angular/core';
import { Unread, type Source } from '../shell/unread';

/** The inside of a block on Home: its label, then the content once `source` could be read. */
@Component({
  selector: 'hs-topic',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Unread],
  template: `
    <div class="head">
      <h2 #heading class="block-label" tabindex="-1">{{ label() }}</h2>
      <ng-content select="[aside]" />
    </div>
    @if (source().error() || source().loading()) {
      <hs-unread [label]="label()" [source]="source()" [bars]="bars()" (loaded)="focus()" />
    } @else {
      <ng-content />
    }
  `,
  styles: `
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 12px;
      width: 100%;
    }
    @media (max-width: 767.98px) {
      h2 {
        font-size: var(--topic-label, var(--text-body));
      }
    }
  `,
})
export class Topic {
  readonly label = input.required<string>();
  readonly source = input.required<Source>();
  /** See `Unread`. */
  readonly bars = input<readonly number[]>([64, 64]);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  /** For content that was read again, whose Retry is gone. Does nothing when the visitor has gone on to type somewhere. */
  focus(): void {
    if (document.activeElement?.matches('input, select, textarea')) return;
    this.heading().nativeElement.focus();
  }
}
