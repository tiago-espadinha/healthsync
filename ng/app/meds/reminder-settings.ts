import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { REFILL_AT } from '../data/doses';
import { Reminders } from '../data/reminders';

/** The reminder switches of this device. */
@Component({
  selector: 'hs-reminder-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block', role: 'region', 'aria-labelledby': 'reminders' },
  template: `
    <h2 id="reminders" class="block-label">Reminders</h2>
    <div class="switches">
      <label>
        <span class="wide">Browser notifications</span>
        <span class="narrow">Notifications on this phone</span>
        <input
          #box
          type="checkbox"
          name="notifications"
          aria-describedby="reminder-note"
          [checked]="reminders.active()"
          [disabled]="blocked()"
          (change)="switchNotifications(box)"
        />
      </label>
      <label>
        <span>Remind 10 minutes early</span>
        <input
          #early
          type="checkbox"
          name="early"
          [checked]="reminders.early.on()"
          [disabled]="!reminders.active()"
          (change)="reminders.early.set(early.checked)"
        />
      </label>
      <label>
        <span>Nudge again after 30 minutes</span>
        <input
          #nudge
          type="checkbox"
          name="nudge"
          [checked]="reminders.nudge.on()"
          [disabled]="!reminders.active()"
          (change)="reminders.nudge.set(nudge.checked)"
        />
      </label>
      <label>
        <span>Refill warning at {{ refillAt }} doses</span>
        <input
          #refill
          type="checkbox"
          name="refill"
          [attr.aria-describedby]="onServer() ? 'refill-note' : null"
          [checked]="reminders.refillWarning.on() && !onServer()"
          [disabled]="onServer()"
          (change)="reminders.refillWarning.set(refill.checked)"
        />
      </label>
    </div>
    <p id="reminder-note" class="meta" role="status">{{ note() }}</p>
    @if (onServer()) {
      <p id="refill-note" class="meta">The refill warning is not available with an account yet.</p>
    }
  `,
  styles: `
    :host {
      gap: 10px;
    }
    .switches {
      width: 100%;
    }
    label {
      display: flex;
      align-items: center;
      gap: 16px;
      min-height: 52px;
      border-bottom: var(--border) solid var(--text);
      font-weight: 600;
      cursor: pointer;
    }
    label:last-child {
      border-bottom: 0;
    }
    label:has(:disabled) {
      cursor: not-allowed;
    }
    span {
      flex: 1;
      min-width: 0;
    }
    input {
      flex: none;
      width: 24px;
      height: 24px;
    }
    .narrow {
      display: none;
    }
    @media (max-width: 767.98px) {
      .wide {
        display: none;
      }
      .narrow {
        display: inline;
      }
    }
  `,
})
export class ReminderSettings {
  /** For an account, whose pills are not counted. */
  readonly onServer = input.required<boolean>();

  protected readonly reminders = inject(Reminders);
  protected readonly refillAt = REFILL_AT;
  private readonly asked = signal(false);

  /** Only the browser's own settings can change this. */
  protected readonly blocked = computed(() => ['denied', 'unsupported'].includes(this.reminders.permission()));
  protected readonly note = computed(() => {
    const permission = this.reminders.permission();
    if (permission === 'unsupported') return 'This browser cannot show notifications.';
    if (permission === 'denied') return 'Notifications are blocked. Allow them for this site in your browser settings.';
    if (permission === 'default' && this.asked()) return 'Your browser has not allowed notifications yet. Switch them on to be asked again.';
    if (this.reminders.active() && this.reminders.refused()) {
      return 'Your browser refused the last reminder, so do not rely on reminders here.';
    }
    return 'Reminders only arrive while HealthSync is open.';
  });

  protected async switchNotifications(box: HTMLInputElement): Promise<void> {
    if (!box.checked) {
      this.reminders.notifications.set(false);
      return;
    }
    await this.reminders.askPermission();
    this.asked.set(true);
    // Switched off again while the browser was asking.
    if (!box.checked) return;
    if (this.reminders.permission() === 'granted') this.reminders.notifications.set(true);
    // The bound value did not change, so nothing else would reset the box.
    else box.checked = false;
  }
}
