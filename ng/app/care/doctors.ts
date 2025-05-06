import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { DoctorContact } from '../../../src/types';
import { AccountData } from '../data/account-data';
import { laterFocus } from '../shell/focus';
import { Unread } from '../shell/unread';
import { DoctorForm } from './doctor-form';
import { telHref } from './phone';

/** What the form is for: a new doctor, or a change to `doctor`. */
interface Draft {
  readonly doctor?: DoctorContact;
}

/** The list of doctors, and the form that adds or changes one. */
@Component({
  selector: 'hs-doctors',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DoctorForm, Unread],
  template: `
    <section class="block" aria-labelledby="doctors">
      <h2 id="doctors" class="block-label" tabindex="-1">Doctors</h2>
      @if (contacts.error() || contacts.loading()) {
        <hs-unread label="Doctors" [bars]="[72, 72]" [source]="contacts" (loaded)="focus('doctors')" />
      } @else {
        <ul class="rows">
          @for (doctor of list(); track doctor.id) {
            <li>
              <div class="row-main">
                <p class="name">{{ doctor.name }}</p>
                <p class="meta">{{ doctor.specialty }}</p>
                @if (tel(doctor.phone); as href) {
                  <a [href]="href" [attr.aria-label]="'Call ' + doctor.name + ', ' + doctor.phone">{{ doctor.phone }}</a>
                } @else {
                  <p class="meta">{{ doctor.phone }}</p>
                }
                @if (doctor.email) {
                  <a [href]="'mailto:' + doctor.email">{{ doctor.email }}</a>
                }
                @if (doctor.address) {
                  <p class="meta">{{ doctor.address }}</p>
                }
                @if (doctor.notes) {
                  <p class="meta notes">{{ doctor.notes }}</p>
                }
              </div>
              @if (confirming() === doctor.id) {
                <p class="question" id="delete-doctor-question">Delete {{ doctor.name }}? This cannot be undone.</p>
              }
              <div class="actions">
                @if (confirming() === doctor.id) {
                  <button type="button" [attr.aria-label]="'Yes, delete ' + doctor.name" (click)="remove(doctor.id, $event)">
                    Yes, delete
                  </button>
                  <button type="button" id="keep-doctor" aria-describedby="delete-doctor-question" (click)="keep(doctor.id)">
                    Keep
                  </button>
                } @else {
                  <button
                    type="button"
                    [id]="'edit-' + doctor.id"
                    [attr.aria-label]="'Edit ' + doctor.name"
                    (click)="open({ doctor })"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    [id]="'delete-' + doctor.id"
                    [attr.aria-label]="'Delete ' + doctor.name"
                    (click)="ask(doctor.id)"
                  >
                    Delete
                  </button>
                }
              </div>
            </li>
          } @empty {
            <li class="none">No doctor added yet.</li>
          }
        </ul>
        @if (failed(); as message) {
          <p class="notice" role="alert">{{ message }}</p>
        }
        <p class="status" role="status">{{ status() }}</p>
        <button type="button" id="new-doctor" class="pill-action" (click)="open({})">New doctor</button>
      }
    </section>

    @if (draft(); as current) {
      <section class="block block-yellow" aria-labelledby="doctor">
        <h2 id="doctor" tabindex="-1">{{ current.doctor ? 'Edit doctor' : 'New doctor' }}</h2>
        @for (each of [current]; track each) {
          <hs-doctor-form [doctor]="each.doctor" [contacts]="contacts" (saved)="afterSave()" (closed)="close()" />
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
    .rows > li {
      padding: 10px 0;
      overflow-wrap: anywhere;
    }
    .rows > li:last-child {
      border-bottom: 0;
    }
    .row-main {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
    }
    /* Tall enough to tap. */
    .row-main a {
      display: flex;
      align-items: center;
      min-height: 44px;
      font-weight: 600;
    }
    .name {
      font-weight: 800;
      font-size: var(--text-label);
    }
    .notes {
      white-space: pre-line;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .question,
    .status {
      font-weight: 600;
    }
    .question {
      width: 100%;
    }
    .status:empty {
      margin-top: -16px;
    }
  `,
})
export class Doctors {
  private readonly session = inject(AccountData).session();
  protected readonly contacts = this.session.contacts;
  protected readonly focus = laterFocus();
  protected readonly tel = telHref;

  protected readonly list = computed(() => [...this.contacts.items()].sort((a, b) => a.name.localeCompare(b.name)));

  protected readonly draft = signal<Draft | null>(null);
  /** The doctor whose deletion is being asked about. */
  protected readonly confirming = signal<string | null>(null);
  protected readonly status = signal('');
  protected readonly failed = signal<string | null>(null);

  protected open(draft: Draft): void {
    this.draft.set(draft);
    this.status.set('');
    this.failed.set(null);
    this.focus('doctor');
  }

  protected afterSave(): void {
    const id = this.draft()?.doctor?.id;
    this.draft.set(null);
    this.status.set(id === undefined ? 'Doctor added.' : 'Changes saved.');
    this.focus(id === undefined ? 'doctors' : `edit-${id}`);
  }

  protected close(): void {
    const id = this.draft()?.doctor?.id;
    this.draft.set(null);
    this.focus(id === undefined ? 'new-doctor' : `edit-${id}`, 'doctors');
  }

  /** "Keep" gets the focus, so pressing twice changes nothing. */
  protected ask(id: string): void {
    this.failed.set(null);
    this.status.set('');
    this.confirming.set(id);
    this.focus('keep-doctor');
  }

  protected keep(id: string): void {
    this.confirming.set(null);
    this.focus(`delete-${id}`);
  }

  protected async remove(id: string, { detail: clicks }: MouseEvent): Promise<void> {
    // "Yes" appears near the button that asks, where a double click would answer the question.
    if (clicks > 1) return;
    this.failed.set(null);
    try {
      await this.contacts.remove(id);
    } catch (error) {
      console.error(error);
      this.failed.set('Could not delete this doctor. Try again.');
      this.keep(id);
      return;
    }
    this.confirming.set(null);
    // Its form would only be able to say that it is gone.
    if (this.draft()?.doctor?.id === id) this.draft.set(null);
    this.status.set('Doctor deleted.');
    this.focus('doctors');
  }
}
