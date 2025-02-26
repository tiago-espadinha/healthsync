import { Injectable, computed, effect, inject, signal, untracked, type Signal, type WritableSignal } from '@angular/core';
import {
  getNotificationPermission,
  isNotificationSupported,
  requestNotificationPermission,
  sendNotification,
} from '../../../src/services/notificationService';
import type { Medication } from '../../../src/types';
import { AccountData, type AccountSession } from './account-data';
import { Auth } from './auth';
import { Clock } from './clock';
import { EARLY_MINUTES, doseDay, dueAt, isTaken } from './doses';

const CHECK_EVERY_MS = 30_000;
/** A reminder is still sent this long after its time. */
const LATE_MINUTES = 5;
const NUDGE_MINUTES = 30;

export type ReminderKind = 'early' | 'due' | 'nudge';

/** The reminder that `now` is the time for, or `null`. `day` is the dose day, see `doseDay`. */
export function reminderKind(day: string, time: string, now: Date): ReminderKind | null {
  const late = Math.floor((now.getTime() - dueAt(day, time)) / 60_000);
  if (late >= -EARLY_MINUTES && late < 0) return 'early';
  if (late >= 0 && late <= LATE_MINUTES) return 'due';
  return late >= NUDGE_MINUTES && late <= NUDGE_MINUTES + LATE_MINUTES ? 'nudge' : null;
}

/** A switch kept in this browser, shared by guest and every account. */
class DeviceSwitch {
  private readonly state: WritableSignal<boolean>;
  readonly on: Signal<boolean>;

  constructor(private readonly key: string, initial = false) {
    this.state = signal((localStorage.getItem(key) ?? String(initial)) === 'true');
    this.on = this.state.asReadonly();
  }

  set(on: boolean): void {
    this.state.set(on);
    try {
      localStorage.setItem(this.key, String(on));
    } catch (error) {
      // Full storage: the choice still holds until the page closes.
      console.error(error);
    }
  }
}

@Injectable({ providedIn: 'root' })
export class Reminders {
  private readonly auth = inject(Auth);
  private readonly data = inject(AccountData);
  private readonly clock = inject(Clock);
  /** Outlives the session, so signing in again does not repeat a reminder. */
  private readonly sent = new Set<string>();

  readonly notifications = new DeviceSwitch('healthsync_reminders_enabled');
  /** Before the dose instead of on time. */
  readonly early = new DeviceSwitch('healthsync_reminders_early');
  /** Once more when the dose is still not taken. */
  readonly nudge = new DeviceSwitch('healthsync_reminders_nudge');
  /** Shown on the Meds screen only, never as a notification. */
  readonly refillWarning = new DeviceSwitch('healthsync_refill_warning', true);

  private readonly refusal = signal(false);
  /** The browser refused the last reminder, although it allows notifications. */
  readonly refused = this.refusal.asReadonly();
  private readonly answers = signal(0);
  /** Read again with the clock, as not every browser announces a change in its settings. */
  readonly permission = computed(() => {
    this.clock.now();
    this.answers();
    return isNotificationSupported() ? getNotificationPermission() : 'unsupported';
  });
  /** Switched on, and allowed by the browser. */
  readonly active = computed(() => this.notifications.on() && this.permission() === 'granted');
  private readonly allowed = computed(() => this.notifications.on() && this.auth.entered());

  constructor() {
    effect((onCleanup) => {
      if (!this.allowed()) return;
      const session = this.data.session();
      const medications = session.medications.items();
      untracked(() => this.check(session, medications));
      const timer = setInterval(() => this.check(session, medications), CHECK_EVERY_MS);
      onCleanup(() => clearInterval(timer));
    });
  }

  /** Has to follow a click, or the browser does not ask. */
  async askPermission(): Promise<void> {
    try {
      await requestNotificationPermission();
    } catch (error) {
      // `permission` tells what holds now.
      console.error(error);
    }
    this.answers.update((count) => count + 1);
  }

  private check(session: AccountSession, medications: Medication[]): void {
    // The effect that replaces this timer may not have run yet after a change of account.
    if (!session.isCurrent() || getNotificationPermission() !== 'granted') return;

    const now = new Date();
    for (const medication of medications) {
      const day = doseDay(medication.time, now);
      const kind = reminderKind(day, medication.time, now);
      if (kind === null || !this.wants(kind) || isTaken(medication, day)) continue;
      const time = medication.time.slice(0, 5);
      // With the time, so that a dose moved to later today is reminded of again.
      const tagOf = (kind: ReminderKind) => `${medication.id}_${day}_${time}_${kind}`;
      const tag = tagOf(kind);
      // The early reminder replaces the one on time, unless the app was not open for it.
      if (this.sent.has(tag) || (kind === 'due' && this.sent.has(tagOf('early')))) continue;
      const name = `${medication.name}${medication.dosage ? ` (${medication.dosage})` : ''}`;
      const body = {
        early: `Take ${name} at ${time}`,
        due: `Time to take ${name}`,
        nudge: `Not ticked yet: ${name}, due at ${time}`,
      }[kind];
      try {
        sendNotification('Medication reminder', { body, tag });
        this.sent.add(tag);
        this.refusal.set(false);
      } catch (error) {
        // Some mobile browsers refuse this constructor; the timer must still be set up.
        console.error(error);
        this.refusal.set(true);
      }
    }
  }

  private wants(kind: ReminderKind): boolean {
    return kind === 'due' || (kind === 'early' ? this.early.on() : this.nudge.on());
  }
}
