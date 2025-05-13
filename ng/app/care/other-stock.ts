import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { AccountData } from '../data/account-data';
import { REFILL_AT } from '../data/doses';
import { Reminders } from '../data/reminders';
import { Skeleton } from '../shell/skeleton';
import { careStock } from './stock';

/** The other counted medications, and the switch of the refill warning. */
@Component({
  selector: 'hs-other-stock',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Skeleton],
  template: `
    <section class="block block-subtle" aria-labelledby="other-stock">
      <h2 id="other-stock" class="block-label">Other stock</h2>
      <!-- The refill block has the details of an error, and Retry. -->
      @if (medications.error()) {
        <p class="notice">Your medications could not be shown.</p>
      } @else if (medications.loading()) {
        <p class="visually-hidden">Loading…</p>
        <hs-skeleton [bars]="[64, 64]" />
      } @else {
        <ul class="rows">
          @for (item of others(); track item.id) {
            <li>
              <p class="line">
                <span class="name">{{ item.name }}{{ item.dosage ? ', ' + item.dosage : '' }}</span>
                <span class="row-value">{{ item.left }} <span class="visually-hidden">doses left</span></span>
              </p>
              @if (item.full; as full) {
                <div class="bar" role="img" [attr.aria-label]="item.left + ' of ' + full + ' doses left'">
                  <div [style.width.%]="(item.left / full) * 100"></div>
                </div>
              }
              <p class="meta">{{ item.until }}</p>
            </li>
          } @empty {
            <li><p>No other medication has a count.</p></li>
          }
        </ul>
        <label>
          <span>Warn me at {{ refillAt }} doses left</span>
          <input
            #box
            type="checkbox"
            name="refillWarning"
            [checked]="reminders.refillWarning.on()"
            (change)="reminders.refillWarning.set(box.checked)"
          />
        </label>
      }
    </section>
  `,
  styleUrl: './part.css',
  styles: `
    .block {
      gap: 8px;
    }
    .rows > li {
      flex-direction: column;
      align-items: stretch;
      gap: 8px;
      padding: 10px 0 14px;
    }
    .rows > li:last-child {
      border-bottom: 0;
    }
    .line {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
    }
    .name {
      min-width: 0;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .bar {
      height: 12px;
      overflow: hidden;
      border-radius: 6px;
      background: var(--surface);
    }
    .bar div {
      height: 100%;
      background: var(--text);
    }
    label {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      width: 100%;
      min-height: 52px;
      border-top: var(--border) solid var(--text);
      font-weight: 600;
      cursor: pointer;
    }
    input {
      flex: none;
      width: 24px;
      height: 24px;
    }
    /* Forced colours drop the fill, which is all the bar is. */
    @media (forced-colors: active) {
      .bar {
        border: 1px solid CanvasText;
      }
      .bar div {
        forced-color-adjust: none;
        background: CanvasText;
      }
    }
  `,
})
export class OtherStock {
  protected readonly medications = inject(AccountData).session().medications;
  protected readonly reminders = inject(Reminders);
  protected readonly refillAt = REFILL_AT;
  private readonly stock = careStock(this.medications);

  protected readonly others = computed(() => this.stock().slice(1));
}
