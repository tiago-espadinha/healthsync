import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { supabaseConfigurationError } from '../../src/lib/supabase';
import { AccountData } from './data/account-data';
import { Auth } from './data/auth';
import { Reminders } from './data/reminders';
import { Readings } from './readings/readings';

@Component({
  selector: 'hs-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Readings],
  template: `
    <main>
      <h1>HealthSync</h1>
      @if (configurationError) {
        <p role="alert">{{ configurationError }}</p>
      }
      @if (auth.error(); as error) {
        <p role="alert">{{ error }}</p>
      }
      @if (auth.loading()) {
        <p role="status">Loading…</p>
      } @else if (entered()) {
        <!-- Tracked by session, so a change of account starts with an empty form. -->
        @for (session of [data.session()]; track session) {
          <hs-readings [session]="session" />
        }
      } @else {
        <p>Your readings stay in this browser and are not encrypted.</p>
        <button type="button" (click)="auth.enterGuestMode()">Continue without account</button>
      }
    </main>
  `,
})
export class App {
  protected readonly auth = inject(Auth);
  protected readonly data = inject(AccountData);
  protected readonly configurationError = supabaseConfigurationError;
  protected readonly entered = computed(() => this.auth.identity().accountId !== undefined || this.auth.guestMode());

  constructor() {
    // Reminders run for as long as the app is open, whatever is on screen.
    inject(Reminders);
  }
}
