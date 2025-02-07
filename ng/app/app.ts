import { Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  NavigationStart,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { supabaseConfigurationError } from '../../src/lib/supabase';
import type { ScreenData } from './app.routes';
import { AccountData } from './data/account-data';
import { Auth } from './data/auth';
import { Reminders } from './data/reminders';

@Component({
  selector: 'hs-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <header>
      <p>HealthSync</p>
      <nav aria-label="Main">
        <ul>
          @for (link of links; track link.path) {
            <li>
              <a
                [routerLink]="link.path"
                routerLinkActive
                [routerLinkActiveOptions]="{ exact: true }"
                ariaCurrentWhenActive="page"
                >{{ link.label }}</a
              >
            </li>
          }
        </ul>
      </nav>
    </header>
    <main>
      <!-- A new element for every navigation, so focusing it is announced each time. -->
      @for (shown of screens(); track shown) {
        <h1 #heading tabindex="-1">{{ shown.heading }}</h1>
      }
      @if (configurationError) {
        <p role="alert">{{ configurationError }}</p>
      }
      @if (auth.error(); as error) {
        <p role="alert">{{ error }}</p>
      }
      @if (failedUrl(); as url) {
        <!-- A plain link: a full page load also finds the new files after an update. -->
        <p role="alert">This screen could not be loaded. Check your connection and <a [href]="url">try again</a>.</p>
      }
      @if (auth.loading() || !screen()) {
        @if (!failedUrl()) {
          <p role="status">Loading…</p>
        }
      } @else if (entered() || screen()?.open) {
        <!-- Tracked by session, so a change of account starts every screen afresh. -->
        @for (session of [data.session()]; track session) {
          <router-outlet />
        }
      } @else {
        <p>Your readings stay in this browser and are not encrypted.</p>
        <button type="button" (click)="enterGuestMode()">Continue without account</button>
      }
    </main>
  `,
})
export class App {
  protected readonly auth = inject(Auth);
  protected readonly data = inject(AccountData);
  protected readonly configurationError = supabaseConfigurationError;
  protected readonly entered = computed(() => this.auth.identity().accountId !== undefined || this.auth.guestMode());
  protected readonly links = [
    { path: '/', label: 'Home' },
    { path: '/track', label: 'Track' },
    { path: '/plan', label: 'Plan' },
    { path: '/meds', label: 'Meds' },
    { path: '/visits', label: 'Visits' },
    { path: '/routines', label: 'Routines' },
    { path: '/trends', label: 'Trends' },
    { path: '/care', label: 'Care' },
    { path: '/account', label: 'Account' },
    { path: '/sign-in', label: 'Sign in' },
  ];

  /** Unknown until the first navigation ends. */
  protected readonly screen = signal<ScreenData | undefined>(undefined);
  protected readonly screens = computed(() => {
    const screen = this.screen();
    return screen ? [screen] : [];
  });
  protected readonly failedUrl = signal<string | undefined>(undefined);

  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly injector = inject(Injector);

  constructor() {
    // Reminders run for as long as the app is open, whatever is on screen.
    inject(Reminders);

    const router = inject(Router);
    const location = inject(Location);
    router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart || event instanceof NavigationSkipped) this.failedUrl.set(undefined);
      else if (event instanceof NavigationError) {
        this.failedUrl.set(event.url);
        // With no earlier screen to return to, the router has reset the address to Home.
        if (!this.screen()) location.replaceState(event.url);
      } else if (event instanceof NavigationEnd) {
        this.screen.set({ ...(router.routerState.snapshot.root.firstChild!.data as ScreenData) });
        // The browser places focus itself when the page first loads.
        if (event.id !== 1) this.focusHeading();
      }
    });
  }

  protected enterGuestMode(): void {
    this.auth.enterGuestMode();
    // The pressed button is gone, which would send keyboard users back to the top.
    this.focusHeading();
  }

  private focusHeading(): void {
    // The router restores the scroll position, so focus must not move it.
    afterNextRender({ write: () => this.heading()?.nativeElement.focus({ preventScroll: true }) }, { injector: this.injector });
  }
}
