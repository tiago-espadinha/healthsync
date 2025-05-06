import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Skeleton } from './skeleton';

/** What a block needs to know about the rows it shows. */
export interface Source {
  readonly error: () => string | null;
  readonly loading: () => boolean;
  readonly onServer: boolean;
  load(): Promise<void>;
}

/** Shown in place of rows that are still loading or could not be read. */
@Component({
  selector: 'hs-unread',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Skeleton],
  template: `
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
    } @else {
      <p [class.visually-hidden]="bars().length > 0">Loading…</p>
      @if (bars().length > 0) {
        <hs-skeleton [bars]="bars()" />
      }
    }
  `,
  styles: `
    /* The parts are laid out by the block they are in. */
    :host {
      display: contents;
      /* No box, but the skeleton inside still inherits the gap of the block from here. */
      gap: inherit;
    }
    button {
      align-self: flex-start;
    }
  `,
})
export class Unread {
  readonly label = input.required<string>();
  readonly source = input.required<Source>();
  /** Heights of the parts of the content, to hold its place while loading. Without them only a line says so. */
  readonly bars = input<readonly number[]>([]);
  /** A retry worked. The button is about to go, which would send keyboard users back to the top. */
  readonly loaded = output();

  protected async retry(): Promise<void> {
    const source = this.source();
    if (source.loading()) return;
    await source.load();
    if (!source.error()) this.loaded.emit();
  }
}
