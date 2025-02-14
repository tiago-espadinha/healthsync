import { Directive, inject, type EnvironmentInjector } from '@angular/core';
import { RouterOutlet, type ActivatedRoute } from '@angular/router';
import type { ScreenData } from '../app.routes';
import { Auth } from '../data/auth';

/**
 * Creates no personal screen before the visitor has entered. `App` replaces this outlet with
 * its guest prompt only after a navigation ends, when the screen would already have run. The
 * router keeps the skipped route, so the outlet made after entry shows it at the same address.
 */
@Directive({ selector: 'hs-screen-outlet' })
export class ScreenOutlet extends RouterOutlet {
  private readonly auth = inject(Auth);

  override activateWith(route: ActivatedRoute, injector: EnvironmentInjector): void {
    if (this.auth.entered() || (route.snapshot.data as ScreenData).open) super.activateWith(route, injector);
  }
}
