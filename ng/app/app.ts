import { ChangeDetectionStrategy, Component } from '@angular/core';
import { isSupabaseConfigured, supabaseConfigurationError } from '../../src/lib/supabase';

@Component({
  selector: 'hs-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main>
      <h1>HealthSync</h1>
      @if (configurationError) {
        <p role="alert">{{ configurationError }}</p>
      } @else {
        <p>{{ cloudSync ? 'Cloud sync is configured.' : 'Guest mode only.' }}</p>
      }
    </main>
  `,
})
export class App {
  protected readonly cloudSync = isSupabaseConfigured();
  protected readonly configurationError = supabaseConfigurationError;
}
