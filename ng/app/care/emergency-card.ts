import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { EmergencyCard } from '../../../src/types';
import { AccountData } from '../data/account-data';
import { laterFocus } from '../shell/focus';
import { Unread } from '../shell/unread';
import { CardForm } from './card-form';
import { telHref } from './phone';

/** What the form was opened with; a new object makes a new form. */
interface Draft {
  readonly card?: EmergencyCard;
}

/** The card, which is what this screen prints, and its form. */
@Component({
  selector: 'hs-emergency-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CardForm, Unread],
  template: `
    <section class="block block-inverse print-sheet" aria-labelledby="emergency-card">
      <div>
        <h2 id="emergency-card" class="block-label" tabindex="-1">Emergency card</h2>
        <p class="meta no-print">
          {{ cards.onServer ? 'Saved with your account.' : 'Saved in this browser.' }}
        </p>
      </div>
      @if (cards.error() || cards.loading()) {
        <hs-unread label="Emergency card" [bars]="[48, 48, 48, 48]" [source]="cards" (loaded)="focus('emergency-card')" />
      } @else {
        @if (empty()) {
          <p class="no-print">Add what someone should know in an emergency.</p>
        }
        <dl>
          @for (row of rows(); track row.label) {
            <div>
              <dt>{{ row.label }}</dt>
              <dd [class.missing]="!row.value && !row.phone" [class.allergy]="row.value && row.label === 'Allergies'">
                {{ row.value || row.missing }}
                @if (row.phone && tel(row.phone); as href) {
                  <a [href]="href">{{ row.phone }}</a>
                } @else {
                  {{ row.phone }}
                }
              </dd>
            </div>
          }
        </dl>
        <p class="status no-print" role="status">{{ status() }}</p>
        <div class="actions no-print">
          <button type="button" [attr.aria-disabled]="unready() || null" (click)="print()">Print card</button>
          <button type="button" id="edit-emergency-card" [class.pill-action]="empty()" (click)="edit()">
            Edit card
          </button>
        </div>
      }
    </section>

    @if (draft(); as open) {
      <section class="block block-yellow" aria-labelledby="edit-card">
        <h2 id="edit-card" tabindex="-1">Edit card</h2>
        @for (current of [open]; track current) {
          <hs-card-form [card]="current.card" [cards]="cards" (saved)="close('Card saved.')" (closed)="close('')" />
        }
      </section>
    }
  `,
  styles: `
    /* A column, so that a form opens under its own block and moves nothing beside it. */
    :host {
      display: flex;
      flex: 1 1 300px;
      flex-direction: column;
      gap: var(--gap-block);
      min-width: 0;
    }
    dl,
    dd {
      margin: 0;
    }
    dl {
      width: 100%;
    }
    dl div {
      display: flex;
      gap: 14px;
      padding: 9px 0;
      border-top: var(--border) solid var(--text);
    }
    dt {
      flex: none;
      width: 92px;
      color: var(--text-muted);
    }
    dd {
      flex: 1;
      min-width: 0;
      font-weight: 800;
      overflow-wrap: anywhere;
      white-space: pre-line;
    }
    /* Tall enough to tap. */
    dd a {
      display: flex;
      align-items: center;
      min-height: 44px;
    }
    .missing {
      font-weight: 400;
    }
    .allergy {
      color: var(--highlight-on-inverse);
    }
    .status {
      font-weight: 600;
    }
    .status:empty {
      margin-top: -16px;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    @media print {
      section {
        gap: 8px;
        padding: 14px;
        font-size: 10pt;
        line-height: 1.2;
      }
      dl div {
        padding: 4px 0;
      }
      dd a {
        min-height: 0;
      }
      .allergy {
        color: inherit;
        text-decoration: underline 2px;
      }
    }
  `,
})
export class EmergencyCardBlock {
  private readonly session = inject(AccountData).session();
  protected readonly cards = this.session.emergencyCard;
  private readonly medications = this.session.medications;
  protected readonly focus = laterFocus();
  protected readonly tel = telHref;

  /** A card without the medications would read as taking none. */
  protected readonly unready = computed(() => this.medications.loading() || this.medications.error() !== null);

  private readonly medicationText = computed(() => {
    if (this.medications.error()) return { value: '', missing: 'Could not be loaded. See Meds.' };
    if (this.medications.loading()) return { value: '', missing: 'Loading…' };
    const names = this.medications.items().map(({ name, dosage }) => [name, dosage].filter(Boolean).join(' '));
    return { value: names.join(', '), missing: 'None added in Meds' };
  });

  protected readonly rows = computed(() => {
    const card = this.cards.items()[0];
    const row = (label: string, value = '', missing = 'Not added', phone?: string) => ({ label, value, missing, phone });
    const { value, missing } = this.medicationText();
    return [
      row('Conditions', card?.conditions),
      row('Allergies', card?.allergies),
      row('Medication', value, missing),
      row('Blood type', card?.bloodType),
      row('Call first', card?.callName, card?.callPhone ? '' : 'Not added', card?.callPhone),
    ];
  });

  protected readonly empty = computed(() => {
    const card = this.cards.items()[0];
    return !card || ![card.conditions, card.allergies, card.bloodType, card.callName, card.callPhone].some(Boolean);
  });

  protected readonly draft = signal<Draft | null>(null);
  protected readonly status = signal('');

  protected edit(): void {
    this.draft.set({ card: this.cards.items()[0] });
    this.status.set('');
    this.focus('edit-card');
  }

  protected close(status: string): void {
    this.draft.set(null);
    this.status.set(status);
    this.focus('edit-emergency-card');
  }

  protected print(): void {
    if (!this.unready()) window.print();
  }
}
