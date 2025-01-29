import { Injectable, InjectionToken, computed, effect, inject, untracked } from '@angular/core';
import * as supabaseService from '../../../src/services/supabaseService';
import { Auth, type Identity } from './auth';
import type { Scope } from './collection';
import { Appointments, Contacts, HealthRecords, Medications, Symptoms, type DataApi } from './collections';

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
  }

  isCurrent(): boolean {
    return untracked(this.currentIdentity) === this.identity;
  }

  load(): void {
    void this.healthRecords.load();
    void this.appointments.load();
    void this.medications.load();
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
  }
}
