import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EnvironmentInjector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../data/auth';
import { Control, Field } from '../shell/field';

const MIN_PASSWORD = 6;

type Step = 'sign-in' | 'sign-up' | 'check-email';

/**
 * `App` creates this screen again when the account changes, so a successful request may
 * outlive the form that sent it.
 */
@Component({
  selector: 'hs-sign-in',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Control, Field, RouterLink],
  template: `
    @if (auth.identity().accountId) {
      <section class="block block-yellow" aria-labelledby="step">
        <h2 id="step">You are signed in</h2>
        @if (auth.user()?.email; as address) {
          <p class="address">{{ address }}</p>
        }
        @if (error(); as message) {
          <p class="notice" role="alert">{{ message }}</p>
        }
        <div class="actions">
          <a class="pill pill-strong" routerLink="/">Go to Home</a>
          <button type="button" [attr.aria-disabled]="pending() || null" (click)="signOut()">
            {{ pending() ? 'Signing out…' : 'Sign out' }}
          </button>
        </div>
      </section>
    } @else if (!auth.canSignIn) {
      <section class="block block-yellow" aria-labelledby="step">
        <h2 id="step">Sign-in is not available</h2>
        <p>This version of HealthSync has no accounts. {{ guestNote }}</p>
        <button class="pill-strong" type="button" (click)="continueAsGuest()">Continue without account</button>
      </section>
    } @else {
      <section class="block block-yellow" aria-labelledby="step">
        <h2 id="step" tabindex="-1">{{ title() }}</h2>
        @if (step() === 'check-email') {
          <!-- An address that already has an account gets the same answer. -->
          <p>
            If <strong class="address">{{ email() }}</strong> can be used for a new account, we have sent it a link. Open
            the link to confirm your email, then sign in.
          </p>
          <button class="pill-strong" type="button" (click)="show('sign-in')">Back to sign in</button>
        } @else {
          <form novalidate aria-labelledby="step" [attr.aria-busy]="pending()" (submit)="submit($event, address, secret.value)">
            <hs-field label="Email" [error]="errors().email ?? ''">
              <input
                hsControl
                #address
                type="email"
                name="email"
                autocomplete="username"
                required
                [readOnly]="pending()"
                [value]="email()"
              />
            </hs-field>
            <hs-field label="Password" [hint]="creating() ? passwordHint : ''" [error]="errors().password ?? ''">
              <input
                hsControl
                #secret
                type="password"
                name="password"
                [autocomplete]="creating() ? 'new-password' : 'current-password'"
                required
                [readOnly]="pending()"
              />
            </hs-field>
            @if (error(); as message) {
              <p class="notice" role="alert">{{ message }}</p>
            }
            <!-- Not disabled while pending, which would lose the focus. -->
            <button class="pill-strong" type="submit" [attr.aria-disabled]="pending() || null">{{ submitLabel() }}</button>
          </form>
          <!-- Outside the busy form, whose changes a screen reader may hold back. -->
          <p class="visually-hidden" role="status">{{ pending() ? submitLabel() : '' }}</p>
          <div class="switch">
            <p>{{ creating() ? 'Already have an account?' : 'New to HealthSync?' }}</p>
            <button
              type="button"
              [attr.aria-disabled]="pending() || null"
              (click)="email.set(address.value); secret.value = ''; show(creating() ? 'sign-in' : 'sign-up')"
            >
              {{ creating() ? 'Sign in instead' : 'Create an account' }}
            </button>
          </div>
        }
      </section>
      <section class="block" aria-labelledby="guest">
        <h2 id="guest" class="block-label">No account needed</h2>
        <p>{{ guestNote }} After you sign in, Home offers to move them to your account.</p>
        <button type="button" [attr.aria-disabled]="pending() || null" (click)="continueAsGuest()">
          Continue without account
        </button>
      </section>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--gap-block);
    }
    .block {
      flex: 1 1 260px;
    }
    .block-yellow {
      flex: 2 1 300px;
      max-width: 640px;
    }
    form {
      display: flex;
      flex-direction: column;
      gap: 16px;
      width: 100%;
    }
    .address {
      overflow-wrap: anywhere;
      font-weight: 600;
    }
    .actions,
    .switch {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
    }
    .actions > * {
      min-height: 52px;
    }
  `,
})
export class SignIn {
  protected readonly auth = inject(Auth);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  /** Not the injector of this screen, which is gone after a change of account. */
  private readonly injector = inject(EnvironmentInjector);

  protected readonly guestNote = 'Entries you make without an account stay in this browser and are not encrypted.';
  protected readonly passwordHint = `At least ${MIN_PASSWORD} characters.`;

  protected readonly step = signal<Step>('sign-in');
  protected readonly creating = computed(() => this.step() === 'sign-up');
  protected readonly email = signal('');
  protected readonly errors = signal<{ email?: string; password?: string }>({});
  protected readonly error = signal<string | null>(null);
  protected readonly pending = signal(false);

  protected readonly title = computed(
    () =>
      ({ 'sign-in': 'Sign in to your account', 'sign-up': 'Create an account', 'check-email': 'Check your email' })[
        this.step()
      ],
  );
  protected readonly submitLabel = computed(() => {
    if (this.creating()) return this.pending() ? 'Creating account…' : 'Create account';
    return this.pending() ? 'Signing in…' : 'Sign in';
  });

  protected show(step: Step): void {
    if (this.pending()) return;
    this.step.set(step);
    this.errors.set({});
    this.error.set(null);
    this.focus('#step');
  }

  protected async submit(event: Event, address: HTMLInputElement, password: string): Promise<void> {
    event.preventDefault();
    if (this.pending()) return;
    const creating = this.creating();
    const email = address.value.trim();
    this.email.set(email);
    this.error.set(null);
    const errors = {
      email: address.validity.valid ? undefined : 'Enter an email address, such as name@example.com.',
      password: this.passwordError(password),
    };
    this.errors.set(errors);
    if (errors.email || errors.password) {
      this.focus('hs-sign-in [aria-invalid]');
      return;
    }

    this.pending.set(true);
    const { error, confirmEmail } = creating
      ? await this.auth.signUp(email, password)
      : { ...(await this.auth.signIn(email, password)), confirmEmail: false };
    this.pending.set(false);
    if (error) this.error.set(error);
    else if (!confirmEmail) this.openHome();
    // A visitor who left and came back has a new form, which must keep the focus.
    else if (!this.destroyRef.destroyed) this.show('check-email');
  }

  protected async signOut(): Promise<void> {
    if (this.pending()) return;
    this.pending.set(true);
    this.error.set(null);
    const { error } = await this.auth.signOut();
    this.pending.set(false);
    this.error.set(error);
    // The pressed button is gone, which would send keyboard users back to the top.
    if (!error) this.focus('#step');
  }

  protected continueAsGuest(): void {
    if (this.pending()) return;
    this.auth.enterGuestMode();
    void this.router.navigateByUrl('/');
  }

  private passwordError(password: string): string | undefined {
    if (password === '') return 'Enter a password.';
    if (this.creating() && password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
    return undefined;
  }

  /** Leaves visitors alone who went to another screen while they waited. */
  private openHome(): void {
    const here = this.router.url.split(/[?#]/)[0] === '/sign-in';
    if (here && !this.router.currentNavigation()) void this.router.navigateByUrl('/');
  }

  private focus(selector: string): void {
    afterNextRender({ write: () => document.querySelector<HTMLElement>(selector)?.focus() }, { injector: this.injector });
  }
}
