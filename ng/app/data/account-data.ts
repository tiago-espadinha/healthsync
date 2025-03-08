import { DestroyRef, Injectable, InjectionToken, computed, effect, inject, untracked } from '@angular/core';
import * as supabaseService from '../../../src/services/supabaseService';
import { Auth, type Identity } from './auth';
import type { Scope } from './collection';
import { Appointments, Checkups, Contacts, EmergencyCards, HealthRecords, Medications, Routines, Symptoms, Targets, Visits, type DataApi } from './collections';

export const DATA_API = new InjectionToken<DataApi>('DATA_API', {
  providedIn: 'root',
  factory: () => supabaseService,
});

/** Everything one identity can see. A change of identity replaces the whole object. */
export class AccountSession implements Scope {
  readonly accountId?: string;
  readonly ready: boolean;
  readonly healthRecords: HealthRecords;
  readonly appointments: Appointments;
  readonly medications: Medications;
  readonly symptoms: Symptoms;
  readonly contacts: Contacts;
  readonly visits: Visits;
  readonly routines: Routines;
  readonly targets: Targets;
  readonly emergencyCard: EmergencyCards;
  readonly checkups: Checkups;

  constructor(
    readonly identity: Identity,
    private readonly currentIdentity: () => Identity,
    api: DataApi,
  ) {
    this.accountId = identity.accountId;
    this.ready = identity.owner !== 'loading';
    const server = this.accountId !== undefined;
    this.healthRecords = new HealthRecords(this, api, server);
    this.appointments = new Appointments(this, api, server);
    this.medications = new Medications(this, api, server);
    this.symptoms = new Symptoms(this);
    this.contacts = new Contacts(this);
    this.visits = new Visits(this);
    this.routines = new Routines(this);
    this.targets = new Targets(this);
    this.emergencyCard = new EmergencyCards(this);
    this.checkups = new Checkups(this);
  }

  isCurrent(): boolean {
    return untracked(this.currentIdentity) === this.identity;
  }

  load(): void {
    void this.healthRecords.load();
    void this.appointments.load();
    void this.medications.load();
  }

  /** Deletes an appointment on every date, with the notes for its visits. */
  async deleteAppointment(id: string): Promise<void> {
    await this.appointments.remove(id);
    try {
      await this.visits.removeAppointment(id);
    } catch (error) {
      // The appointment is gone, and notes without one are never shown.
      console.error(error);
    }
  }

  /** Follows a change another tab made to local storage. */
  refresh(changedKey: string | null): void {
    const { healthRecords, appointments, medications, symptoms, contacts, visits, routines, targets, emergencyCard, checkups } = this;
    const all = [healthRecords, appointments, medications, symptoms, contacts, visits, routines, targets, emergencyCard, checkups];
    for (const collection of all) collection.refresh(changedKey);
  }
}

@Injectable({ providedIn: 'root' })
export class AccountData {
  private readonly auth = inject(Auth);
  private readonly api = inject(DATA_API);

  /** Derived, not copied by an effect, so no read ever returns the previous owner's rows. */
  readonly session = computed(() => {
    const identity = this.auth.identity();
    return untracked(() => new AccountSession(identity, this.auth.identity, this.api));
  });

  constructor() {
    effect(() => {
      const session = this.session();
      untracked(() => session.load());
    });

    // Browsers send this event only to the other tabs.
    const follow = (event: StorageEvent) => {
      if (event.storageArea === localStorage) this.session().refresh(event.key);
    };
    window.addEventListener('storage', follow);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('storage', follow));
  }
}
