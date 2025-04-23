import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import type { DoctorContact } from '../../../src/types';
import type { ContactChange, ContactDetails, Contacts } from '../data/collections';
import { Control, Field } from '../shell/field';
import { hasDigits } from './phone';
import { formSaving } from './saving';

type Values = Record<'name' | 'specialty' | 'phone' | 'email' | 'address' | 'notes', string>;

/** Only what differs from the doctor the form opened with. */
function edited(doctor: DoctorContact, details: ContactDetails): ContactChange {
  const fields = Object.keys(details) as (keyof ContactDetails)[];
  return Object.fromEntries(fields.filter((field) => details[field] !== doctor[field]).map((field) => [field, details[field]]));
}

/** One draft, start to finish: a new doctor, or a change to `doctor`. */
@Component({
  selector: 'hs-doctor-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Control, Field],
  template: `
    <form novalidate aria-labelledby="doctor" [attr.aria-busy]="form.saving()" (submit)="submit($event)">
      <fieldset [disabled]="form.saving()">
        <hs-field label="Name" [error]="errors().name ?? ''">
          <input hsControl name="name" autocomplete="off" required maxlength="80" [value]="doctor()?.name ?? ''" />
        </hs-field>
        <hs-field label="Specialty" [error]="errors().specialty ?? ''">
          <input hsControl name="specialty" autocomplete="off" required maxlength="80" [value]="doctor()?.specialty ?? ''" />
        </hs-field>
        <hs-field label="Phone" [error]="errors().phone ?? ''">
          <input hsControl type="tel" name="phone" autocomplete="off" required maxlength="30" [value]="doctor()?.phone ?? ''" />
        </hs-field>
        <hs-field label="Email, optional" [error]="errors().email ?? ''">
          <input hsControl type="email" name="email" autocomplete="off" maxlength="120" [value]="doctor()?.email ?? ''" />
        </hs-field>
        <hs-field label="Address, optional">
          <input hsControl name="address" autocomplete="off" maxlength="200" [value]="doctor()?.address ?? ''" />
        </hs-field>
        <hs-field label="Notes, optional">
          <textarea hsControl name="notes" rows="3" maxlength="300" [value]="doctor()?.notes ?? ''"></textarea>
        </hs-field>

        @if (form.failed(); as message) {
          <p class="notice" role="alert">{{ message }}</p>
        }
        <div class="actions">
          <button class="pill-strong" type="submit" (click)="ignoreDoubleClick($event)">
            {{ doctor() ? 'Save changes' : 'Add doctor' }}
          </button>
          <button type="button" (click)="closed.emit()">Close</button>
        </div>
      </fieldset>
    </form>
  `,
  styleUrl: './form.css',
})
export class DoctorForm {
  readonly doctor = input<DoctorContact>();
  readonly contacts = input.required<Contacts>();
  readonly saved = output();
  readonly closed = output();

  protected readonly errors = signal<Partial<Values>>({});
  protected readonly form = formSaving();

  /** The second click of a double click would add the same doctor again. */
  protected ignoreDoubleClick(event: MouseEvent): void {
    if (event.detail > 1) event.preventDefault();
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.form.saving()) return;
    const typed = new FormData(event.target as HTMLFormElement);
    const value = (field: keyof Values) => String(typed.get(field) ?? '').trim();
    const details: ContactDetails = {
      name: value('name'),
      specialty: value('specialty'),
      phone: value('phone'),
      email: value('email') || undefined,
      address: value('address') || undefined,
      notes: value('notes') || undefined,
    };

    const errors: Partial<Values> = {};
    if (!details.name) errors.name = 'Enter the name.';
    if (!details.specialty) errors.specialty = 'Enter the specialty.';
    if (!hasDigits(details.phone)) errors.phone = 'Enter a phone number.';
    if (details.email && !/^[^\s@]+@[^\s@]+$/.test(details.email)) {
      errors.email = 'Enter a full email address, or leave it empty.';
    }
    this.errors.set(errors);
    if (Object.keys(errors).length > 0) {
      this.form.focusInvalid();
      return;
    }

    const doctor = this.doctor();
    void this.form.save(
      () => (doctor ? this.contacts().update(doctor.id, edited(doctor, details)) : this.contacts().add(details)),
      () => this.saved.emit(),
    );
  }
}
