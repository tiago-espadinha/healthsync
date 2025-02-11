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
import { ThemeChoice } from './shell/theme-choice';

@Component({
  selector: 'hs-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, RouterOutlet, ThemeChoice],
  template: `
    <a class="skip pill" href="#main" (click)="skipToMain($event)">Skip to content</a>
    <header>
      <p class="name">HealthSync</p>
      <nav aria-label="Main">
        <ul>
          @for (link of links; track link.path) {
            <li [class.on-desktop]="link.more">
              <a
                class="pill"
                [routerLink]="link.path"
                routerLinkActive
                [routerLinkActiveOptions]="exact"
                ariaCurrentWhenActive="page"
                >{{ link.label }}</a
              >
            </li>
          }
          <li class="on-phone">
            <a class="pill" [routerLink]="moreLinks[0].path" [attr.aria-current]="inMore() ? 'true' : null">More</a>
          </li>
        </ul>
      </nav>
      <a class="new-entry pill pill-action" routerLink="/track" fragment="log">
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20">
          <path d="M10 4v12M4 10h12" />
        </svg>
        <span>New entry</span>
      </a>
    </header>
    @if (inMore()) {
      <nav class="more on-phone" aria-label="More sections">
        <ul>
          @for (link of moreLinks; track link.path) {
            <li>
              <a
                class="pill"
                [routerLink]="link.path"
                routerLinkActive
                [routerLinkActiveOptions]="exact"
                ariaCurrentWhenActive="page"
                >{{ link.label }}</a
              >
            </li>
          }
        </ul>
      </nav>
    }
    <main #main id="main" tabindex="-1">
      <!-- A new element for every navigation, so focusing it is announced each time. -->
      @for (shown of screens(); track shown) {
        <h1 #heading tabindex="-1">{{ shown.heading }}</h1>
      }
      @if (configurationError) {
        <p class="notice" role="alert">{{ configurationError }}</p>
      }
      @if (auth.error(); as error) {
        <p class="notice" role="alert">{{ error }}</p>
      }
      @if (failedUrl(); as url) {
        <!-- A plain link: a full page load also finds the new files after an update. -->
        <p class="notice" role="alert">This screen could not be loaded. Check your connection and <a [href]="url">try again</a>.</p>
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
        <section class="block block-yellow">
          <p>Your readings stay in this browser and are not encrypted.</p>
          <button class="pill-strong" type="button" (click)="enterGuestMode()">Continue without account</button>
        </section>
      }
    </main>
    <footer>
      <nav aria-label="Account">
        <ul>
          @for (link of accountLinks; track link.path) {
            <li>
              <a
                class="pill"
                [routerLink]="link.path"
                routerLinkActive
                [routerLinkActiveOptions]="exact"
                ariaCurrentWhenActive="page"
                >{{ link.label }}</a
              >
            </li>
          }
        </ul>
      </nav>
      <hs-theme-choice />
    </footer>
  `,
  styleUrl: './app.css',
})
export class App {
  protected readonly auth = inject(Auth);
  protected readonly data = inject(AccountData);
  protected readonly configurationError = supabaseConfigurationError;
  protected readonly entered = computed(() => this.auth.identity().accountId !== undefined || this.auth.guestMode());
  /** Phones have room for four links and "More", which opens the first of the rest. */
  protected readonly links = [
    { path: '/', label: 'Home', more: false },
    { path: '/track', label: 'Track', more: false },
    { path: '/plan', label: 'Plan', more: false },
    { path: '/meds', label: 'Meds', more: false },
    { path: '/visits', label: 'Visits', more: true },
    { path: '/routines', label: 'Routines', more: true },
    { path: '/trends', label: 'Trends', more: true },
    { path: '/care', label: 'Care', more: true },
  ];
  protected readonly moreLinks = this.links.filter((link) => link.more);
  protected readonly accountLinks = [
    { path: '/account', label: 'Account' },
    { path: '/sign-in', label: 'Sign in' },
  ];
  protected readonly exact = { exact: true };

  private readonly path = signal('');
  protected readonly inMore = computed(() => this.moreLinks.some((link) => link.path === this.path()));

  /** Unknown until the first navigation ends. */
  protected readonly screen = signal<ScreenData | undefined>(undefined);
  protected readonly screens = computed(() => {
    const screen = this.screen();
    return screen ? [screen] : [];
  });
  protected readonly failedUrl = signal<string | undefined>(undefined);

  private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');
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
        const route = router.routerState.snapshot.root.firstChild!;
        this.path.set(`/${route.routeConfig!.path}`);
        this.screen.set({ ...(route.data as ScreenData) });
        // The browser places focus itself when the page first loads.
        if (event.id !== 1) this.focusHeading();
      }
    });
  }

  /** A plain `#main` link would leave the screen, because `<base>` makes it relative to Home. */
  protected skipToMain(event: Event): void {
    event.preventDefault();
    this.main().nativeElement.focus();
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
