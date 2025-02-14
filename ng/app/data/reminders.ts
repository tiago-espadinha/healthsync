import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { getNotificationPermission, sendNotification } from '../../../src/services/notificationService';
import type { Medication } from '../../../src/types';
import { AccountData, type AccountSession } from './account-data';
import { Auth } from './auth';
import { dayOf } from './days';
import { takenSince } from './doses';

const STORAGE_KEY = 'healthsync_reminders_enabled';
const CHECK_EVERY_MS = 30_000;
/** A reminder is still sent this long after its time. */
const LATE_MINUTES = 5;
const DAY_MINUTES = 24 * 60;

/** The local date of the dose that is due now, or `null` when none is. */
export function dueDay(time: string, now: Date): string | null {
  const [hours, minutes] = time.split(':').map(Number);
  const late = (now.getHours() * 60 + now.getMinutes() - (hours * 60 + minutes) + DAY_MINUTES) % DAY_MINUTES;
  if (!(late >= 0 && late <= LATE_MINUTES)) return null;
  // Just after midnight the dose still belongs to the day before.
  return dayOf(new Date(now.getTime() - late * 60_000));
}

@Injectable({ providedIn: 'root' })
export class Reminders {
  private readonly auth = inject(Auth);
  private readonly data = inject(AccountData);
  /** One setting per device, shared by guest and every account. */
  private readonly on = signal(localStorage.getItem(STORAGE_KEY) === 'true');
  /** Outlives the session, so signing in again does not repeat a reminder. */
  private readonly sent = new Set<string>();

  readonly enabled = this.on.asReadonly();
  private readonly allowed = computed(
    () => this.on() && (this.auth.identity().accountId !== undefined || this.auth.guestMode()),
  );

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

  setEnabled(enabled: boolean): void {
    localStorage.setItem(STORAGE_KEY, String(enabled));
    this.on.set(enabled);
  }

  private check(session: AccountSession, medications: Medication[]): void {
    // The effect that replaces this timer may not have run yet after a change of account.
    if (!session.isCurrent() || getNotificationPermission() !== 'granted') return;

    const now = new Date();
    for (const medication of medications) {
      const day = dueDay(medication.time, now);
      if (day === null || takenSince(medication, day)) continue;
      const tag = `${medication.id}_${day}`;
      if (this.sent.has(tag)) continue;
      try {
        sendNotification('💊 Medication Reminder', {
          body: `Time to take ${medication.name}${medication.dosage ? ` (${medication.dosage})` : ''}`,
          tag,
        });
        this.sent.add(tag);
      } catch (error) {
        // Some mobile browsers refuse this constructor; the timer must still be set up.
        console.error(error);
      }
    }
  }
}
