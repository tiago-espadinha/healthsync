import { DOCUMENT, DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { dayOf } from './days';

const TICK_MS = 30_000;

/** The time as a signal, so what is on screen follows the day while the app stays open. */
@Injectable({ providedIn: 'root' })
export class Clock {
  private readonly time = signal(new Date());

  readonly now = this.time.asReadonly();
  readonly today = computed(() => dayOf(this.now()));

  constructor() {
    const document = inject(DOCUMENT);
    const tick = () => this.time.set(new Date());
    const timer = setInterval(tick, TICK_MS);
    // Browsers slow or stop timers in a hidden tab.
    document.addEventListener('visibilitychange', tick);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    });
  }
}
