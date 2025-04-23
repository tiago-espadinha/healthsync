import { ChangeDetectionStrategy, Component, ElementRef, input, viewChild } from '@angular/core';
import { Skeleton } from '../shell/skeleton';

/** What a block needs to know about the rows it shows. */
interface Source {
  readonly error: () => string | null;
  readonly loading: () => boolean;
  readonly onServer: boolean;
  load(): Promise<void>;
}

/** The inside of a block on Home: its label, then the content once `source` could be read. */
@Component({
  selector: 'hs-topic',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Skeleton],
  template: `
    <div class="head">
      <h2 #heading class="block-label" tabindex="-1">{{ label() }}</h2>
      <ng-content select="[aside]" />
    </div>
    @if (source().error(); as error) {
      <p class="notice" role="alert">{{ label() }}: {{ source().loading() ? 'Loading…' : error }}</p>
      @if (source().onServer) {
        <!-- Not disabled while loading, which would lose the focus. -->
        <button
          type="button"
          [attr.aria-label]="'Retry ' + label()"
          [attr.aria-disabled]="source().loading() || null"
          (click)="retry()"
        >
          Retry
        </button>
      }
    } @else if (source().loading()) {
      <p [class.visually-hidden]="bars().length > 0">Loading…</p>
      @if (bars().length > 0) {
        <hs-skeleton [bars]="bars()" />
      }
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
  /** Heights of the parts of the content, to hold its place while loading. Without them only a line says so. */
  readonly bars = input<readonly number[]>([]);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected async retry(): Promise<void> {
    const source = this.source();
    if (source.loading()) return;
    await source.load();
    // The button is about to go, which would send keyboard users back to the top.
    if (!source.error()) this.heading().nativeElement.focus();
  }
}
