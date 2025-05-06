import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AccountData } from '../data/account-data';
import { laterFocus } from '../shell/focus';
import { Unread } from '../shell/unread';
import { RefillForm } from './refill-form';
import { careStock } from './stock';

/** The medication that runs out first, and the recording of its refill. */
@Component({
  selector: 'hs-refill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RefillForm, RouterLink, Unread],
  template: `
    <section class="block block-yellow" aria-labelledby="refill">
      <h2 id="refill" class="block-label" tabindex="-1">Refill coming up</h2>
      @if (medications.error() || medications.loading()) {
        <hs-unread label="Medications" [bars]="[64, 24, 48]" [source]="medications" (loaded)="focus('refill')" />
      } @else {
        @if (first(); as next) {
          <p class="stat stat-l">{{ next.left }}</p>
          <p class="what">{{ next.name }} {{ next.left === 1 ? 'dose' : 'doses' }} left</p>
          <div class="foot">
            <p class="until">{{ next.until }}</p>
            @if (!draft()) {
              <button type="button" id="mark-refilled" class="pill-strong" (click)="open(next)">Mark as refilled</button>
            }
          </div>
        } @else {
          <p>No doses are being counted.</p>
          <a class="pill" routerLink="/meds">Add a count in Meds</a>
        }
        @if (draft(); as open) {
          @for (current of [open]; track current) {
            <hs-refill-form
              [medication]="current.id"
              [name]="current.name"
              [medications]="medications"
              (saved)="close(current.name + ' refilled.')"
              (closed)="close('')"
            />
          }
        }
        <p class="status" role="status">{{ status() }}</p>
      }
    </section>
  `,
  styleUrl: './part.css',
  styles: `
    .what {
      font-weight: 800;
      font-size: 28px;
      line-height: 1.1;
      letter-spacing: -0.02em;
      overflow-wrap: anywhere;
    }
    .foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      width: 100%;
      padding-top: 16px;
      border-top: var(--border) solid var(--text);
    }
    .until {
      font-weight: 800;
      font-size: var(--text-label);
    }
  `,
})
export class Refill {
  protected readonly medications = inject(AccountData).session().medications;
  private readonly stock = careStock(this.medications);
  protected readonly focus = laterFocus();

  protected readonly first = computed(() => this.stock()[0]);
  /** The medication being refilled, which another tab may move from the top meanwhile. */
  protected readonly draft = signal<{ id: string; name: string } | null>(null);
  protected readonly status = signal('');

  protected open({ id, name }: { id: string; name: string }): void {
    this.draft.set({ id, name });
    this.status.set('');
    this.focus('refill');
  }

  protected close(status: string): void {
    this.draft.set(null);
    this.status.set(status);
    this.focus('mark-refilled', 'refill');
  }
}
