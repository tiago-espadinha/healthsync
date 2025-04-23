import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, viewChild } from '@angular/core';
import { Auth } from '../data/auth';
import type { DeviceImport as Entries } from '../data/device-import';
import { laterFocus } from '../shell/focus';

const entriesText = (count: number) => `${count} ${count === 1 ? 'entry' : 'entries'}`;

/** Offers to move what was logged on this device to the account. Shows nothing when there is none. */
@Component({
  selector: 'hs-device-import',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (offered()) {
      <!-- Yellow asks for action, which unreadable entries do not. -->
      <section class="block" [class.block-yellow]="source().entries()" aria-labelledby="device-import">
        @if (source().entries(); as count) {
          <h2 id="device-import" tabindex="-1">Move {{ entriesText(count) }} to your account?</h2>
          <p>
            These were logged in this browser, not in your account@if (auth.user()?.email; as address) {&ngsp;(<strong
              class="address"
              >{{ address }}</strong
            >)}. Import them only if they are yours. Once imported, they are removed from this browser.
          </p>
          <p>
            Your account keeps its own targets, emergency card details and visit notes. Only empty fields are filled in.
            Notes for deleted appointments are not imported, and are removed from this browser too.
          </p>
          @if (source().failed()) {
            <p class="notice" role="alert">
              The import did not finish. Some entries may already be in your account, but all of them are still in this
              browser. Trying again adds nothing twice.
            </p>
          }
          <div class="actions">
            <!-- Not disabled while running, which would lose the focus. -->
            <button #start class="pill-strong" type="button" [attr.aria-disabled]="source().running() || null" (click)="source().run()">
              {{ source().running() ? 'Importing…' : source().failed() ? 'Try again' : 'Import ' + entriesText(count) }}
            </button>
            <button type="button" [attr.aria-disabled]="source().running() || null" (click)="dismiss()">Not now</button>
          </div>
        } @else {
          <h2 id="device-import" tabindex="-1">These entries can't be imported</h2>
          <p>Some of the data saved in this browser could not be read. All of it has been left unchanged.</p>
          <button type="button" (click)="dismiss()">Hide for now</button>
        }
      </section>
    }
    <!-- Always there, so that a change is announced. -->
    <p role="status" [class]="source().moved() === null ? 'visually-hidden' : 'notice'">{{ status() }}</p>
  `,
  styles: `
    /* Takes no space on Home when it is empty. */
    :host {
      display: contents;
    }
    section > p {
      max-width: 640px;
    }
    .address {
      overflow-wrap: anywhere;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
    }
    .actions > * {
      min-height: 52px;
    }
  `,
})
export class DeviceImport {
  readonly source = input.required<Entries>();
  protected readonly auth = inject(Auth);
  protected readonly entriesText = entriesText;
  protected readonly offered = computed(() => this.source().entries() !== 0 && !this.source().dismissed());
  protected readonly status = computed(() => {
    if (this.source().running()) return 'Importing…';
    const moved = this.source().moved();
    return moved === null ? '' : `${entriesText(moved)} moved to your account.`;
  });
  private readonly start = viewChild<ElementRef<HTMLElement>>('start');
  private readonly focusLater = laterFocus();

  constructor() {
    // An import that ends while another screen is open is still reported on the way back, once.
    inject(DestroyRef).onDestroy(() => this.source().forgetMoved());
    // The import button is about to go, which would send keyboard users back to the top.
    effect(() => {
      if (this.source().entries()) return;
      const button = this.start()?.nativeElement;
      if (button && button === document.activeElement) this.focusLater('device-import', 'main');
    });
  }

  protected dismiss(): void {
    if (this.source().running()) return;
    this.source().dismiss();
    this.focusLater('main');
  }
}
